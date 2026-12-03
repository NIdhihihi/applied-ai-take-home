import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { loadAnswers, loadQuestions, type Question } from "./data";
import { gradeAnswerWithMeta } from "./grader";
import { buildConfusionMatrix, summarizeRecords, type EvalRecord, type MetricsSummary } from "./metrics";
import { splitAnswers, type SplitName } from "./split";

type CliOptions = {
  split: "all" | SplitName;
  outPath: string;
  delayMs: number;
  resume: boolean;
};

function parseArgs(argv: string[]): CliOptions {
  let split: "all" | SplitName = "all";
  let outPath = "results/latest.json";
  let delayMs = 4200; // Stays comfortably under Gemini Free Tier's 15 RPM limit.
  let resume = false;

  for (const arg of argv) {
    if (arg.startsWith("--split=")) {
      const val = arg.slice("--split=".length);
      if (val === "all" || val === "dev" || val === "heldout") split = val;
    } else if (arg.startsWith("--out=")) {
      outPath = arg.slice("--out=".length);
    } else if (arg.startsWith("--delay-ms=")) {
      const n = Number(arg.slice("--delay-ms=".length));
      if (!Number.isNaN(n) && n >= 0) delayMs = n;
    } else if (arg === "--resume") {
      resume = true;
    }
  }
  return { split, outPath, delayMs, resume };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function extractRetryDelayMs(err: unknown): number | null {
  const msg = err instanceof Error ? `${err.message} ${JSON.stringify(err)}` : String(err);
  const secMatch = msg.match(/retry in\s+([\d.]+)s/i) ?? msg.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
  if (!secMatch) return null;
  return Math.ceil(Number(secMatch[1]) * 1000) + 1500;
}

async function gradeWithRateLimitRetry(question: Question, answer: string) {
  const maxAttempts = 5;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await gradeAnswerWithMeta(question, answer);
    } catch (err) {
      const retryMs = extractRetryDelayMs(err);
      const isRateLimit = retryMs !== null || String(err).includes("429") || String(err).includes("RESOURCE_EXHAUSTED");
      if (!isRateLimit || attempt === maxAttempts) throw err;
      const waitMs = retryMs ?? 15_000;
      process.stdout.write(`\n[rate-limit, waiting ${(waitMs / 1000).toFixed(1)}s] `);
      await sleep(waitMs);
    }
  }
  throw new Error("Unreachable");
}

function formatSummary(label: string, s: MetricsSummary): string {
  const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
  const num = (v: number | null, d = 2) => (v === null ? "n/a" : v.toFixed(d));
  return [
    `${label} (n=${s.total}, parsed=${s.parsed}, parse_fail=${s.parseFailures}):`,
    `  exact=${s.exactMatchCount}/${s.total} (${pct(s.exactMatchRate)})`,
    `  within1=${s.withinOneCount}/${s.total} (${pct(s.withinOneRate)})`,
    `  severe(|diff|>=2)=${s.severeErrorCount}/${s.total} (${pct(s.severeErrorRate)})`,
    `  MAE=${num(s.mae)}  QWK=${num(s.qwk, 3)}  bias=${num(s.meanBias)}`,
    `  latency(ms): mean=${Math.round(s.latencyMs.mean)} p50=${s.latencyMs.p50} p95=${s.latencyMs.p95}`,
    `  tokens/grade: in=${s.tokens.avgInput.toFixed(1)} out=${s.tokens.avgOutput.toFixed(1)} (reasoning=${s.tokens.avgReasoning.toFixed(1)})`,
    `  paid-tier est cost: $${s.estimatedPaidCostUsd.perGrade.toFixed(6)}/grade ($${s.estimatedPaidCostUsd.per1000Grades.toFixed(3)} per 1k)`,
  ].join("\n");
}

function printConfusionMatrix(records: EvalRecord[]) {
  const matrix = buildConfusionMatrix(records);
  console.log("\nConfusion Matrix (rows = professor 0..4, cols = AI 0..4):");
  console.log("      ai0  ai1  ai2  ai3  ai4");
  for (let p = 0; p <= 4; p++) {
    const row = matrix[p].map((c) => String(c).padStart(4)).join(" ");
    console.log(`prof${p} ${row}`);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const questions = loadQuestions();
  const allAnswers = loadAnswers();
  const { dev, heldout, byId } = splitAnswers(allAnswers);

  const targetAnswers = opts.split === "dev" ? dev : opts.split === "heldout" ? heldout : allAnswers;

  mkdirSync(dirname(opts.outPath), { recursive: true });
  const existingById = new Map<string, EvalRecord>();
  if (opts.resume && existsSync(opts.outPath)) {
    const prev = JSON.parse(readFileSync(opts.outPath, "utf8")) as EvalRecord[];
    for (const rec of prev) existingById.set(rec.id, rec);
  }

  const results: EvalRecord[] = [];
  for (let i = 0; i < targetAnswers.length; i++) {
    const a = targetAnswers[i];
    const cached = existingById.get(a.id);
    if (cached) {
      results.push(cached);
      process.stdout.write("s");
      continue;
    }

    const question = questions.find((q) => q.id === a.questionId)!;
    const res = await gradeWithRateLimitRetry(question, a.answer);
    results.push({
      id: a.id,
      questionId: a.questionId,
      split: byId[a.id],
      professorScore: a.professorScore,
      aiScore: res.score,
      raw: res.raw,
      durationMs: res.durationMs,
      inputTokens: res.inputTokens,
      outputTokens: res.outputTokens,
      reasoningTokens: res.reasoningTokens,
    });
    writeFileSync(opts.outPath, JSON.stringify(results, null, 2));
    process.stdout.write(".");

    if (i < targetAnswers.length - 1 && opts.delayMs > 0) {
      await sleep(opts.delayMs);
    }
  }

  console.log(`\n\nGraded ${results.length} answers -> ${opts.outPath}\n`);
  console.log(formatSummary(`OVERALL [${opts.split}]`, summarizeRecords(results)));

  if (opts.split === "all") {
    console.log("\n" + formatSummary("DEV (practice)", summarizeRecords(results.filter((r) => r.split === "dev"))));
    console.log("\n" + formatSummary("HELDOUT (test)", summarizeRecords(results.filter((r) => r.split === "heldout"))));
  }

  for (const qId of ["q1", "q2", "q3"]) {
    const qRecs = results.filter((r) => r.questionId === qId);
    if (qRecs.length > 0) {
      console.log("\n" + formatSummary(`Question ${qId}`, summarizeRecords(qRecs)));
    }
  }

  printConfusionMatrix(results);
}

main();

import type { SplitName } from "./split";

// Official Gemini 3.5 Flash-Lite Paid Tier (Standard) pricing in USD per 1M tokens.
export const GEMINI_35_FLASH_LITE_PRICING = {
  inputPerMillionUsd: 0.30,
  outputPerMillionUsd: 2.50,
} as const;

export type EvalRecord = {
  id: string;
  questionId: string;
  split?: SplitName;
  professorScore: number;
  aiScore: number | null;
  raw: string;
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens?: number;
};

export type MetricsSummary = {
  total: number;
  parsed: number;
  parseFailures: number;
  parseFailureRate: number;
  exactMatchCount: number;
  exactMatchRate: number;
  withinOneCount: number;
  withinOneRate: number;
  severeErrorCount: number; // |aiScore - professorScore| >= 2
  severeErrorRate: number;
  mae: number | null;
  qwk: number | null; // Quadratic Weighted Kappa on 0-4 scale
  meanBias: number | null; // average(aiScore - professorScore); >0 means too lenient
  latencyMs: {
    mean: number;
    p50: number;
    p95: number;
  };
  tokens: {
    avgInput: number;
    avgOutput: number;
    avgReasoning: number;
    totalInput: number;
    totalOutput: number;
  };
  estimatedPaidCostUsd: {
    total: number;
    perGrade: number;
    per1000Grades: number;
  };
};

export function percentile(sortedValues: number[], p: number): number {
  if (sortedValues.length === 0) return 0;
  const index = Math.ceil((p / 100) * sortedValues.length) - 1;
  return sortedValues[Math.max(0, Math.min(sortedValues.length - 1, index))];
}

/**
 * Computes Quadratic Weighted Kappa (QWK) on integer scores 0..4.
 * Penalizes large errors quadratically: a 4-vs-0 miss hurts 16x more than 4-vs-3.
 */
export function computeQwk(pairs: Array<{ prof: number; ai: number }>): number | null {
  const n = pairs.length;
  if (n === 0) return null;

  const numClasses = 5; // scores 0, 1, 2, 3, 4
  const observed = Array.from({ length: numClasses }, () => Array(numClasses).fill(0));
  const profHist = Array(numClasses).fill(0);
  const aiHist = Array(numClasses).fill(0);

  for (const { prof, ai } of pairs) {
    if (prof < 0 || prof > 4 || ai < 0 || ai > 4) continue;
    observed[prof][ai] += 1;
    profHist[prof] += 1;
    aiHist[ai] += 1;
  }

  let weightedObserved = 0;
  let weightedExpected = 0;
  const maxDiffSq = (numClasses - 1) ** 2;

  for (let i = 0; i < numClasses; i++) {
    for (let j = 0; j < numClasses; j++) {
      const weight = ((i - j) ** 2) / maxDiffSq;
      weightedObserved += weight * observed[i][j];
      const expected = (profHist[i] * aiHist[j]) / n;
      weightedExpected += weight * expected;
    }
  }

  if (weightedExpected === 0) return weightedObserved === 0 ? 1 : 0;
  return 1 - weightedObserved / weightedExpected;
}

export function estimatePaidCostUsd(inputTokens: number, outputTokens: number): number {
  return (
    (inputTokens / 1_000_000) * GEMINI_35_FLASH_LITE_PRICING.inputPerMillionUsd +
    (outputTokens / 1_000_000) * GEMINI_35_FLASH_LITE_PRICING.outputPerMillionUsd
  );
}

export function summarizeRecords(records: EvalRecord[]): MetricsSummary {
  const total = records.length;
  const valid = records.filter((r) => r.aiScore !== null) as Array<EvalRecord & { aiScore: number }>;
  const parsed = valid.length;
  const parseFailures = total - parsed;

  let exactMatchCount = 0;
  let withinOneCount = 0;
  let severeErrorCount = 0;
  let absErrorSum = 0;
  let biasSum = 0;

  for (const r of valid) {
    const diff = r.aiScore - r.professorScore;
    const absDiff = Math.abs(diff);
    if (absDiff === 0) exactMatchCount += 1;
    if (absDiff <= 1) withinOneCount += 1;
    if (absDiff >= 2) severeErrorCount += 1;
    absErrorSum += absDiff;
    biasSum += diff;
  }

  const durations = records.map((r) => r.durationMs).sort((a, b) => a - b);
  const meanLatency = total > 0 ? durations.reduce((s, d) => s + d, 0) / total : 0;

  const totalInput = records.reduce((s, r) => s + r.inputTokens, 0);
  const totalOutput = records.reduce((s, r) => s + r.outputTokens, 0);
  const totalReasoning = records.reduce((s, r) => s + (r.reasoningTokens ?? 0), 0);
  const totalCost = estimatePaidCostUsd(totalInput, totalOutput);

  return {
    total,
    parsed,
    parseFailures,
    parseFailureRate: total > 0 ? parseFailures / total : 0,
    exactMatchCount,
    exactMatchRate: total > 0 ? exactMatchCount / total : 0,
    withinOneCount,
    withinOneRate: total > 0 ? withinOneCount / total : 0,
    severeErrorCount,
    severeErrorRate: total > 0 ? severeErrorCount / total : 0,
    mae: parsed > 0 ? absErrorSum / parsed : null,
    qwk: computeQwk(valid.map((r) => ({ prof: r.professorScore, ai: r.aiScore }))),
    meanBias: parsed > 0 ? biasSum / parsed : null,
    latencyMs: {
      mean: meanLatency,
      p50: percentile(durations, 50),
      p95: percentile(durations, 95),
    },
    tokens: {
      avgInput: total > 0 ? totalInput / total : 0,
      avgOutput: total > 0 ? totalOutput / total : 0,
      avgReasoning: total > 0 ? totalReasoning / total : 0,
      totalInput,
      totalOutput,
    },
    estimatedPaidCostUsd: {
      total: totalCost,
      perGrade: total > 0 ? totalCost / total : 0,
      per1000Grades: total > 0 ? (totalCost / total) * 1000 : 0,
    },
  };
}

export function buildConfusionMatrix(records: EvalRecord[]): number[][] {
  const matrix = Array.from({ length: 5 }, () => Array(5).fill(0));
  for (const r of records) {
    if (r.aiScore !== null && r.aiScore >= 0 && r.aiScore <= 4) {
      matrix[r.professorScore][r.aiScore] += 1;
    }
  }
  return matrix;
}

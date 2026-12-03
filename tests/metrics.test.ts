import { describe, expect, it } from "vitest";
import { computeQwk, estimatePaidCostUsd, summarizeRecords, type EvalRecord } from "../src/metrics";

describe("metrics", () => {
  it("computes QWK = 1 for perfect agreement", () => {
    const qwk = computeQwk([
      { prof: 0, ai: 0 },
      { prof: 2, ai: 2 },
      { prof: 4, ai: 4 },
    ]);
    expect(qwk).toBeCloseTo(1, 5);
  });

  it("summarizes exact, within-1, severe errors, latency, and cost", () => {
    const records: EvalRecord[] = [
      { id: "a1", questionId: "q1", professorScore: 4, aiScore: 4, raw: "4", durationMs: 400, inputTokens: 100, outputTokens: 50 },
      { id: "a2", questionId: "q1", professorScore: 3, aiScore: 2, raw: "2", durationMs: 600, inputTokens: 100, outputTokens: 50 },
      { id: "a3", questionId: "q2", professorScore: 1, aiScore: 3, raw: "3", durationMs: 800, inputTokens: 100, outputTokens: 50 },
      { id: "a4", questionId: "q3", professorScore: 2, aiScore: null, raw: "bad", durationMs: 500, inputTokens: 100, outputTokens: 50 },
    ];

    const s = summarizeRecords(records);
    expect(s.total).toBe(4);
    expect(s.parsed).toBe(3);
    expect(s.parseFailures).toBe(1);
    expect(s.exactMatchCount).toBe(1);
    expect(s.withinOneCount).toBe(2);
    expect(s.severeErrorCount).toBe(1);
    expect(s.mae).toBeCloseTo(1.0, 5); // (0 + 1 + 2) / 3
    expect(s.latencyMs.mean).toBe(575);
    expect(s.estimatedPaidCostUsd.total).toBeCloseTo(estimatePaidCostUsd(400, 200), 8);
  });
});

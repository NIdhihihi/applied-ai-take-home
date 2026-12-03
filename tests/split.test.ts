import { describe, expect, it } from "vitest";
import { loadAnswers } from "../src/data";
import { splitAnswers } from "../src/split";

describe("splitAnswers", () => {
  it("creates a balanced 30/30 stratified split across questions and scores", () => {
    const answers = loadAnswers();
    const { dev, heldout, byId } = splitAnswers(answers);

    expect(dev).toHaveLength(30);
    expect(heldout).toHaveLength(30);
    expect(Object.keys(byId)).toHaveLength(60);

    // Every question has 10 dev and 10 heldout, with no overlap.
    const devIds = new Set(dev.map((a) => a.id));
    for (const h of heldout) expect(devIds.has(h.id)).toBe(false);

    for (const qId of ["q1", "q2", "q3"]) {
      expect(dev.filter((a) => a.questionId === qId)).toHaveLength(10);
      expect(heldout.filter((a) => a.questionId === qId)).toHaveLength(10);
    }
  });
});

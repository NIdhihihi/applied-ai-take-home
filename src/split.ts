import type { StudentAnswer } from "./data";

export type SplitName = "dev" | "heldout";

/**
 * Deterministically splits answers 50/50 into `dev` (30) and `heldout` (30),
 * stratified by `(questionId, professorScore)` so each question gets 10/10
 * and every score tier (0-4) is balanced across both splits without cherry-picking.
 */
export function splitAnswers(answers: StudentAnswer[]): {
  dev: StudentAnswer[];
  heldout: StudentAnswer[];
  byId: Record<string, SplitName>;
} {
  const buckets = new Map<string, StudentAnswer[]>();
  for (const a of answers) {
    const key = `${a.questionId}:${a.professorScore}`;
    const list = buckets.get(key) ?? [];
    list.push(a);
    buckets.set(key, list);
  }

  const dev: StudentAnswer[] = [];
  const heldout: StudentAnswer[] = [];
  const byId: Record<string, SplitName> = {};

  // Track running dev/heldout counts per question so odd-sized buckets alternate
  // and each question finishes with an exact 10/10 split.
  const qDevCount: Record<string, number> = {};
  const qHeldCount: Record<string, number> = {};

  const sortedKeys = [...buckets.keys()].sort();
  for (const key of sortedKeys) {
    const [questionId] = key.split(":");
    const items = [...buckets.get(key)!].sort((a, b) => a.id.localeCompare(b.id));

    for (const item of items) {
      const dCount = qDevCount[questionId] ?? 0;
      const hCount = qHeldCount[questionId] ?? 0;
      const target: SplitName = dCount <= hCount ? "dev" : "heldout";

      if (target === "dev") {
        dev.push(item);
        qDevCount[questionId] = dCount + 1;
      } else {
        heldout.push(item);
        qHeldCount[questionId] = hCount + 1;
      }
      byId[item.id] = target;
    }
  }

  // Restore original dataset ordering for readable logs.
  const order = new Map(answers.map((a, idx) => [a.id, idx]));
  dev.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  heldout.sort((a, b) => order.get(a.id)! - order.get(b.id)!);

  return { dev, heldout, byId };
}

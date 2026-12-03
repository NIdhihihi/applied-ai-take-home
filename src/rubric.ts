import type { Question } from "./data";

// Detailed 0-4 rubrics aligned with data/rubric.md, keyed by questionId.
// Keeping these in code ensures gradeAnswer works regardless of working directory,
// while falling back cleanly to question.rubricSummary for unseen questions.
const QUESTION_RUBRICS: Record<string, string> = {
  q1: `Score 4: Explains BOTH (a) why lookup is fast: hash function maps the key directly to an array slot/bucket instead of scanning, AND (b) when/why it slows down: collisions (many keys landing in the same slot) caused by a bad hash function or a table that is too full, noting worst-case O(n) / checking every item or resizing to fix a full table.
Score 3: Covers both fast direct lookup and collisions slowing it down, but one part is vague (e.g., mentions collisions without explaining what causes them, O(n) worst case, or resizing).
Score 2: Gets only one part right (usually explains fast direct lookup and skips or gets wrong why it gets slow).
Score 1: Mentions hashing or keys without really explaining how lookup works, OR has a major misconception (such as claiming hash tables are sorted or use binary search).
Score 0: Completely wrong, blank, or not answering the question.`,

  q2: `Score 4: Gives a real cost-based reason (frequent inserts or deletes at the front or middle without shifting elements, once at the node) AND explicitly names a downside of linked lists (e.g., no fast access by index / O(n) traversal to reach the Nth item, or extra pointer memory).
Score 3: Gives a good cost-based reason (inserts/deletes at front/middle without shifting, e.g. queue/undo/playlist), but mentions NO downside. (Do not give 4 if no downside is stated.)
Score 2: Gives only a vague reason without explaining why it matters (e.g., "it's dynamic", "you don't need to know the size", "avoid resizing", "data changes a lot").
Score 1: Confused or mostly wrong (e.g., claims linked lists have faster random access or are always faster), while showing some idea of what a linked list is.
Score 0: Completely wrong (e.g., "arrays are better in every case"), blank, or not about the question.`,

  q3: `Score 4: Covers ALL THREE: (a) infinite self-calls add frames until the call stack runs out -> stack overflow / RecursionError, (b) fix by adding a base case that returns without recursing, AND (c) explicitly states each recursive call must move closer to the base case (e.g., n - 1 or smaller input).
Score 3: Gets BOTH stack overflow (running out of stack memory/frames) AND adding a base case / stopping condition, but does NOT state that each call must move closer to the base case. (Do not give 4 without progress toward the base case.)
Score 2: Gets only one of the two main parts (e.g., describes stack overflow without a base-case fix, or says add a base case/if-statement without explaining stack overflow, or suggests replacing recursion with a loop instead of fixing the recursive function).
Score 1: Vague ("it runs forever", "infinite loop", "gives an error") without mentioning stack overflow and without giving the base-case fix.
Score 0: Completely wrong, blank, or not answering the question.`,
};

const GENERIC_RUBRIC = `Score 4: Complete, accurate answer covering all parts of the question and key nuances/mechanisms.
Score 3: Covers the main parts accurately, but misses an important nuance, edge case, or follow-up detail.
Score 2: Partial understanding; answers only one part of a multi-part question or is vague.
Score 1: Minimal relevant terminology or shows some familiarity despite major misconceptions.
Score 0: Completely wrong, blank, or off-topic.`;

export function getRubricForQuestion(question: Question): string {
  const detailed = QUESTION_RUBRICS[question.id];
  if (detailed) {
    return `Summary: ${question.rubricSummary}\n\nDetailed 0-4 rubric:\n${detailed}`;
  }
  return `What a good answer covers: ${question.rubricSummary}\n\nGeneral 0-4 scale:\n${GENERIC_RUBRIC}`;
}

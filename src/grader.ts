import { generateText } from "ai";
import { getModel } from "./model";
import type { Question } from "./data";

export type GradeResult = {
  score: number | null; // 0-4, or null if we couldn't read a score
  raw: string; // the model's full reply
};

export type GradeWithMeta = GradeResult & {
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
};

// Telemetry wrapper for evaluation runs; keeps gradeAnswer's public return shape intact.
export async function gradeAnswerWithMeta(question: Question, answer: string): Promise<GradeWithMeta> {
  const start = performance.now();
  const { text, usage } = await generateText({
    model: getModel(),
    prompt: `You are a teaching assistant grading a short answer from an intro data structures course.

Question: ${question.text}
What a good answer covers: ${question.rubricSummary}

Student answer:
${answer}

Give a score from 0 to 4. Start your reply with the score, then explain briefly.`,
  });
  const durationMs = Math.round(performance.now() - start);

  const match = text.match(/\d/);
  const score = match ? Number(match[0]) : null;
  return {
    score: score !== null && score <= 4 ? score : null,
    raw: text,
    durationMs,
    inputTokens: usage?.inputTokens ?? 0,
    outputTokens: usage?.outputTokens ?? 0,
    reasoningTokens: usage?.outputTokenDetails?.reasoningTokens ?? 0,
  };
}

// We run this exact function on answers you haven't seen.
// Change anything inside it, but keep the name, inputs, and output.
export async function gradeAnswer(question: Question, answer: string): Promise<GradeResult> {
  const { score, raw } = await gradeAnswerWithMeta(question, answer);
  return { score, raw };
}

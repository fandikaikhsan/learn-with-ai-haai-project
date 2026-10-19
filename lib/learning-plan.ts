import { z } from "zod";
import { dimensions, type Topic } from "./curriculum";

const diagnosticSchema = z.object({
  title: z.string().min(1).max(100),
  dimension: z.enum(dimensions),
  question: z.string().min(10).max(1600),
  criteria: z.string().min(10).max(1600),
  notes: z.array(z.string().min(1).max(800)).min(1).max(3),
  followup: z.object({
    question: z.string().min(10).max(1200),
    criteria: z.string().min(10).max(1200),
  }),
});
export const learningPlanSchema = z.object({
  title: z.string().min(1).max(120),
  goal: z.string().min(1).max(500),
  introduction: z.string().min(1).max(1800),
  activities: z.array(diagnosticSchema).length(3),
});
export type LearningPlan = z.infer<typeof learningPlanSchema>;
export const signedPlanSchema = z.object({
  plan: learningPlanSchema,
  signature: z.string().regex(/^[a-f0-9]{64}$/),
});
export type SignedPlan = z.infer<typeof signedPlanSchema>;
export const setupMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(2000),
});
export type SetupMessage = z.infer<typeof setupMessageSchema>;
export const planResponseSchema = z.object({
  message: z.string().min(1).max(2000),
  clarification: z.string().min(1).max(1000).nullable(),
  plan: learningPlanSchema.nullable(),
});

export function validateLearningPlan(value: unknown): LearningPlan {
  const plan = learningPlanSchema.parse(value);
  if (new Set(plan.activities.map((a) => a.dimension)).size !== 3)
    throw new Error(
      "The short check must cover explanation, problem solving, and application once each.",
    );
  return plan;
}

export function planToTopics(plan: LearningPlan): Topic[] {
  return plan.activities.map((a, i) => ({
    id: `check-${i + 1}`,
    title: a.title,
    subtitle: plan.goal,
    question: a.question,
    dimensions: [a.dimension],
    criteria: a.criteria,
    notes: a.notes,
    takeaway: "",
    example: "",
    // Only this activity's dimension is permitted by the assessment endpoint.
    followups: Object.fromEntries(
      dimensions.map((d) => [d, { ...a.followup, example: "" }]),
    ) as Topic["followups"],
  }));
}

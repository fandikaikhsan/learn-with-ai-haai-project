import { z } from "zod";
import { dimensions, topics, type Dimension } from "./curriculum";
import {
  signedPlanSchema,
  setupMessageSchema,
  planToTopics,
  validateLearningPlan,
  type SignedPlan,
  type SetupMessage,
} from "./learning-plan";

export const statusLabels = {
  supported: "Evidence of understanding",
  developing: "Developing",
  insufficient: "More evidence needed",
  unassessed: "Not assessed",
};
export const assessmentSchema = z.object({
  feedback: z.string().min(1).max(1600),
  assessments: z
    .array(
      z.object({
        dimension: z.enum(dimensions),
        status: z.enum(["supported", "developing", "insufficient"]),
        reason: z.string().min(1).max(1000),
        quote: z.string().max(600).nullable(),
        nextStep: z.string().min(1).max(700),
      }),
    )
    .min(1)
    .max(3),
});
export type Assessment = z.infer<typeof assessmentSchema>;
export type Evidence = Assessment & {
  id: string;
  topicId: string;
  answer: string;
  createdAt: string;
  challengeDimension?: Dimension;
  challengeReason?: string;
  reviewedNotes: boolean;
  source: "openai" | "demo";
  model: string;
};
export type Session = {
  version: 1;
  mode: "live" | "demo";
  evidence: Evidence[];
  agreements: string[];
  learningPlan?: SignedPlan;
  setupMessages?: SetupMessage[];
  activeChallenge?: { topicId: string; dimension: Dimension; reason: string };
};
export const emptySession: Session = {
  version: 1,
  mode: "live",
  evidence: [],
  agreements: [],
};

export function currentAssessment(
  evidence: Evidence[],
  topicId: string,
  dimension: Dimension,
) {
  for (const entry of [...evidence].reverse()) {
    if (entry.topicId !== topicId) continue;
    const finding = entry.assessments.find((a) => a.dimension === dimension);
    if (finding) return { ...finding, evidence: entry };
  }
  return null;
}

// Reject out-of-scope dimensions and fabricated excerpts before displaying a judgment.
export function validateAssessment(
  value: unknown,
  answer: string,
  expected: Dimension[],
): Assessment {
  const result = assessmentSchema.parse(value);
  const actual = result.assessments.map((a) => a.dimension);
  if (
    new Set(actual).size !== expected.length ||
    actual.length !== expected.length ||
    expected.some((d) => !actual.includes(d))
  ) {
    throw new Error("Assessment dimensions do not match the activity.");
  }
  for (const finding of result.assessments) {
    if (finding.quote && !answer.includes(finding.quote))
      throw new Error("Assessment contains an unverified excerpt.");
    if (finding.status !== "insufficient" && !finding.quote?.trim())
      throw new Error("A substantive judgment needs supporting evidence.");
  }
  return result;
}

const evidenceSchema = assessmentSchema.extend({
  id: z.string(),
  topicId: z.string().min(1).max(40),
  answer: z.string().max(6000),
  createdAt: z.iso.datetime(),
  challengeDimension: z.enum(dimensions).optional(),
  challengeReason: z.string().max(1000).optional(),
  reviewedNotes: z.boolean(),
  source: z.enum(["openai", "demo"]),
  model: z.string(),
});
export const sessionSchema = z
  .object({
    version: z.literal(1),
    mode: z.enum(["live", "demo"]),
    evidence: z.array(evidenceSchema).max(200),
    agreements: z.array(z.string()).max(600),
    learningPlan: signedPlanSchema.optional(),
    setupMessages: z.array(setupMessageSchema).max(6).optional(),
    activeChallenge: z
      .object({
        topicId: z.string().min(1).max(40),
        dimension: z.enum(dimensions),
        reason: z.string().max(1000),
      })
      .optional(),
  })
  .superRefine((session, ctx) => {
    if (
      session.mode === "live" &&
      !session.learningPlan &&
      (session.evidence.length || session.activeChallenge)
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Choose a topic before collecting evidence.",
      });
      return;
    }
    let available = topics;
    try {
      if (session.learningPlan)
        available = planToTopics(
          validateLearningPlan(session.learningPlan.plan),
        );
    } catch {
      ctx.addIssue({ code: "custom", message: "Invalid learning plan." });
      return;
    }
    for (const entry of session.evidence) {
      const topic = available.find((t) => t.id === entry.topicId);
      if (
        !topic ||
        (entry.challengeDimension &&
          !topic.dimensions.includes(entry.challengeDimension))
      ) {
        ctx.addIssue({
          code: "custom",
          message: "Evidence does not belong to this learning check.",
        });
      }
    }
    if (
      session.activeChallenge &&
      !available.some(
        (t) =>
          t.id === session.activeChallenge!.topicId &&
          t.dimensions.includes(session.activeChallenge!.dimension),
      )
    ) {
      ctx.addIssue({ code: "custom", message: "Invalid pending challenge." });
    }
  });

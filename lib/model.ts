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
  unable: "Unable to assess",
  unassessed: "Not assessed",
};
export const evidenceTypeLabels = {
  reasoning: "Relevant reasoning",
  partial: "Partial reasoning",
  misconception: "Apparent misconception",
  ambiguous: "Ambiguous response",
  irrelevant: "Off-topic response",
  insufficient: "Insufficient evidence",
};
export const assessmentSchema = z.object({
  feedback: z.string().min(1).max(1600),
  assessments: z
    .array(
      z.object({
        dimension: z.enum(dimensions),
        status: z.enum(["supported", "developing", "insufficient", "unable"]),
        evidenceType: z.enum([
          "reasoning",
          "partial",
          "misconception",
          "ambiguous",
          "irrelevant",
          "insufficient",
        ]),
        reason: z.string().min(1).max(1000),
        gap: z.string().min(1).max(1000),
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
  question?: string;
  criteria?: string;
  promptVersion?: string;
  reviewOf?: string;
  reviewKind?: "misread" | "evidence" | "unclear" | "followup";
  clarification?: string;
};
export const challengeKinds = {
  misread: "You misread my answer.",
  evidence: "I want to add evidence.",
  unclear: "The question or criteria were unclear.",
} as const;
export type ChallengeKind = keyof typeof challengeKinds;
const eventSchema = z.object({
  id: z.string(),
  at: z.iso.datetime(),
  type: z.enum([
    "failure",
    "retry",
    "recovered",
    "challenge",
    "cancel",
    "clarification",
    "agreement",
    "reminder",
    "continue",
  ]),
  action: z.string().max(120),
  topicId: z.string().optional(),
  dimension: z.enum(dimensions).optional(),
  detail: z.string().max(1400).optional(),
});
export type SessionEvent = z.infer<typeof eventSchema>;
export type Session = {
  version: 1;
  mode: "live" | "demo";
  evidence: Evidence[];
  agreements: string[];
  learningPlan?: SignedPlan;
  setupMessages?: SetupMessage[];
  planMetadata?: { model: string; promptVersion: string };
  events?: SessionEvent[];
  pendingContinuation?: string;
  activeChallenge?: {
    topicId: string;
    dimension: Dimension;
    reason: string;
    reviewOf?: string;
    kind?: ChallengeKind;
  };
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
  answerParts: string[] = [answer],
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
    if (
      finding.quote &&
      !answerParts.some((part) => part.includes(finding.quote!))
    )
      throw new Error("Assessment contains an unverified excerpt.");
    if (
      ["supported", "developing"].includes(finding.status) &&
      !finding.quote?.trim()
    )
      throw new Error("A substantive judgment needs supporting evidence.");
    if (
      (finding.status === "supported" &&
        finding.evidenceType !== "reasoning") ||
      (finding.status === "developing" &&
        !["partial", "misconception"].includes(finding.evidenceType)) ||
      (["insufficient", "unable"].includes(finding.status) &&
        ["reasoning", "partial", "misconception"].includes(
          finding.evidenceType,
        ))
    )
      throw new Error("Assessment status contradicts its evidence type.");
    if (!answer.trim() && ["supported", "developing"].includes(finding.status))
      throw new Error("Blank responses cannot support a substantive judgment.");
  }
  return result;
}

// Older version-1 sessions lack the new explanatory fields. Preserve their findings
// without pretending those fields were provided by the original evaluator.
const savedFindingSchema = assessmentSchema.shape.assessments.element
  .extend({
    evidenceType:
      assessmentSchema.shape.assessments.element.shape.evidenceType.optional(),
    gap: z.string().min(1).max(1000).optional(),
  })
  .transform((f) => ({
    ...f,
    evidenceType:
      f.evidenceType ??
      (f.status === "supported"
        ? ("reasoning" as const)
        : f.status === "developing"
          ? ("partial" as const)
          : ("insufficient" as const)),
    gap:
      f.gap ??
      "Not separately recorded in this earlier assessment. See the original reason.",
  }));
const evidenceSchema = assessmentSchema.extend({
  assessments: z.array(savedFindingSchema).min(1).max(3),
  id: z.string(),
  topicId: z.string().min(1).max(40),
  answer: z.string().max(13000),
  createdAt: z.iso.datetime(),
  challengeDimension: z.enum(dimensions).optional(),
  challengeReason: z.string().max(1000).optional(),
  reviewedNotes: z.boolean(),
  source: z.enum(["openai", "demo"]),
  model: z.string(),
  question: z.string().max(1600).optional(),
  criteria: z.string().max(1600).optional(),
  promptVersion: z.string().optional(),
  reviewOf: z.string().optional(),
  reviewKind: z.enum(["misread", "evidence", "unclear", "followup"]).optional(),
  clarification: z.string().max(6000).optional(),
});
export const sessionSchema = z
  .object({
    version: z.literal(1),
    mode: z.enum(["live", "demo"]),
    evidence: z.array(evidenceSchema).max(200),
    agreements: z.array(z.string()).max(600),
    learningPlan: signedPlanSchema.optional(),
    setupMessages: z.array(setupMessageSchema).max(6).optional(),
    planMetadata: z
      .object({ model: z.string(), promptVersion: z.string() })
      .optional(),
    events: z.array(eventSchema).max(2000).optional(),
    pendingContinuation: z.string().optional(),
    activeChallenge: z
      .object({
        topicId: z.string().min(1).max(40),
        dimension: z.enum(dimensions),
        reason: z.string().max(1000),
        reviewOf: z.string().optional(),
        kind: z.enum(["misread", "evidence", "unclear"]).optional(),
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
      try {
        validateAssessment(
          entry,
          entry.answer,
          entry.challengeDimension
            ? [entry.challengeDimension]
            : topic!.dimensions,
        );
        if ((session.mode === "demo") !== (entry.source === "demo"))
          throw new Error("Mixed modes");
      } catch {
        ctx.addIssue({
          code: "custom",
          message:
            "Saved evidence is invalid or mixes sample and live findings.",
        });
      }
    }
    if (
      session.pendingContinuation &&
      !session.evidence.some(
        (entry) => entry.id === session.pendingContinuation,
      )
    ) {
      ctx.addIssue({
        code: "custom",
        message: "The pending response is missing from this session.",
      });
    }
    if (
      new Set(session.evidence.map((e) => e.id)).size !==
      session.evidence.length
    )
      ctx.addIssue({
        code: "custom",
        message: "Duplicate evidence identifiers.",
      });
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

export function appendEvidence(session: Session, evidence: Evidence): Session {
  if (session.evidence.some((e) => e.id === evidence.id)) return session;
  if ((session.mode === "demo") !== (evidence.source === "demo"))
    throw new Error("Sample and live evidence must stay separate.");
  return {
    ...session,
    evidence: [...session.evidence, evidence],
    activeChallenge: undefined,
  };
}

export function recordAgreement(session: Session, key: string): Session {
  return session.agreements.includes(key)
    ? session
    : { ...session, agreements: [...session.agreements, key] };
}

export function assessmentHistory(
  evidence: Evidence[],
  topicId: string,
  dimension: Dimension,
) {
  return evidence
    .filter(
      (e) =>
        e.topicId === topicId &&
        e.assessments.some((a) => a.dimension === dimension),
    )
    .map((entry) => ({
      entry,
      finding: entry.assessments.find((a) => a.dimension === dimension)!,
    }));
}

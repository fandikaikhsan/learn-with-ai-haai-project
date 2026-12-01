import assert from "node:assert/strict";
import test from "node:test";
import { demoEvidence, demoReview, createDemoSession } from "../lib/demo";
import {
  appendEvidence,
  assessmentHistory,
  currentAssessment,
  recordAgreement,
  sessionSchema,
  validateAssessment,
} from "../lib/model";

test("agreement is idempotent and never changes an assessment", () => {
  const original = createDemoSession();
  const next = recordAgreement(original, "tokens-explanation");
  assert.equal(next.evidence, original.evidence);
  assert.equal(recordAgreement(next, "tokens-explanation"), next);
  assert.equal(next.agreements.length, 1);
});

test("reconsideration can retain a finding without another learner answer", () => {
  const session = createDemoSession();
  const original = session.evidence[1];
  const review = demoReview(
    original,
    "problem_solving",
    "misread",
    "You misread my answer.",
  );
  const next = appendEvidence(session, review);
  assert.equal(review.answer, original.answer);
  assert.equal(
    currentAssessment(next.evidence, "embeddings", "problem_solving")?.status,
    "developing",
  );
  assert.equal(
    assessmentHistory(next.evidence, "embeddings", "problem_solving").length,
    2,
  );
  assert.equal(next.evidence[1], original);
  assert.equal(review.reviewOf, original.id);
});

test("additional evidence can change a finding and only the challenged dimension", () => {
  const session = createDemoSession();
  const original = session.evidence[1];
  const review = demoReview(
    original,
    "problem_solving",
    "evidence",
    "I want to add evidence.",
  );
  const next = appendEvidence(session, review);
  assert.equal(
    currentAssessment(next.evidence, "embeddings", "problem_solving")?.status,
    "supported",
  );
  assert.equal(
    currentAssessment(next.evidence, "embeddings", "explanation")?.status,
    "developing",
  );
  assert.ok(review.answer.startsWith(original.answer));
  validateAssessment(
    review,
    review.answer,
    ["problem_solving"],
    [original.answer, review.clarification!],
  );
  assert.equal(sessionSchema.safeParse(next).success, true);
});

test("duplicate response identifiers are not appended, and modes cannot mix", () => {
  const session = createDemoSession();
  assert.equal(appendEvidence(session, session.evidence[0]), session);
  assert.throws(
    () => appendEvidence({ ...session, mode: "live" }, demoEvidence("tokens")),
    /separate/,
  );
  assert.equal(
    sessionSchema.safeParse({
      ...session,
      evidence: [...session.evidence, session.evidence[0]],
    }).success,
    false,
  );
});

test("uncertainty has its own status; it cannot be used to claim a misconception", () => {
  const uncertain = {
    feedback: "Please clarify what 'it' means.",
    assessments: [
      {
        dimension: "explanation",
        status: "unable",
        evidenceType: "ambiguous",
        quote: "It stops it.",
        reason: "The referents are unclear.",
        gap: "The stopping condition is not identified.",
        nextStep: "What condition stops the recursive calls?",
      },
    ],
  };
  assert.doesNotThrow(() =>
    validateAssessment(uncertain, "It stops it.", ["explanation"]),
  );
  assert.throws(
    () =>
      validateAssessment(
        {
          ...uncertain,
          assessments: [{ ...uncertain.assessments[0], status: "developing" }],
        },
        "It stops it.",
        ["explanation"],
      ),
    /contradicts/,
  );
  assert.throws(() =>
    validateAssessment(
      {
        ...uncertain,
        assessments: [{ ...uncertain.assessments[0], gap: undefined }],
      },
      "It stops it.",
      ["explanation"],
    ),
  );
});

test("review quotations must be in learner text, not an app-added separator", () => {
  const review = demoReview(
    demoEvidence("embeddings"),
    "explanation",
    "evidence",
    "More evidence",
  );
  review.assessments[0].quote = "Additional evidence:";
  assert.throws(
    () =>
      validateAssessment(
        review,
        review.answer,
        ["explanation"],
        ["Original answer", review.clarification!],
      ),
    /unverified/,
  );
});

test("legacy version-1 sessions migrate explanatory fields but retain original findings", () => {
  const saved = JSON.parse(JSON.stringify(createDemoSession()));
  for (const entry of saved.evidence)
    for (const finding of entry.assessments) {
      delete finding.evidenceType;
      delete finding.gap;
    }
  const restored = sessionSchema.parse(saved);
  assert.equal(restored.evidence[1].assessments[0].status, "developing");
  assert.match(restored.evidence[1].assessments[0].gap, /earlier assessment/);
  const forged = structuredClone(saved);
  forged.evidence[0].assessments[0].quote = "This was never said.";
  assert.equal(sessionSchema.safeParse(forged).success, false);
});

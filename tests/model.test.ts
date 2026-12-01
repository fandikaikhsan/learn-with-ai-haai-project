import assert from "node:assert/strict";
import test from "node:test";
import {
  currentAssessment,
  sessionSchema,
  validateAssessment,
  type Assessment,
} from "../lib/model";
import { demoEvidence } from "../lib/demo";

const valid: Assessment = {
  feedback: "A useful explanation.",
  assessments: [
    {
      dimension: "explanation",
      status: "supported",
      evidenceType: "reasoning",
      gap: "No material gap on this criterion; other activities remain untested.",
      reason: "Distinguishes tokens from words.",
      quote: "Tokens can be word pieces.",
      nextStep: "Apply this to another language.",
    },
  ],
};

test("accepts only exact excerpts actually present in the response", () => {
  assert.equal(
    validateAssessment(valid, "Tokens can be word pieces.", ["explanation"])
      .assessments[0].status,
    "supported",
  );
  assert.throws(
    () => validateAssessment(valid, "I don't know.", ["explanation"]),
    /unverified excerpt/,
  );
});

test("rejects missing, extra, and duplicated dimensions", () => {
  assert.throws(
    () =>
      validateAssessment(valid, "Tokens can be word pieces.", [
        "explanation",
        "application",
      ]),
    /dimensions/,
  );
  assert.throws(
    () =>
      validateAssessment(
        { ...valid, assessments: [...valid.assessments, ...valid.assessments] },
        "Tokens can be word pieces.",
        ["explanation"],
      ),
    /dimensions/,
  );
  assert.throws(
    () =>
      validateAssessment(valid, "Tokens can be word pieces.", ["application"]),
    /dimensions/,
  );
});

test("a substantive judgment requires evidence; insufficient evidence can have no quote", () => {
  const noQuote = {
    ...valid,
    assessments: [{ ...valid.assessments[0], quote: null }],
  };
  assert.throws(
    () => validateAssessment(noQuote, "I don't know.", ["explanation"]),
    /supporting evidence/,
  );
  assert.doesNotThrow(() =>
    validateAssessment(
      {
        ...valid,
        assessments: [
          {
            ...noQuote.assessments[0],
            status: "insufficient",
            evidenceType: "insufficient",
          },
        ],
      },
      "I don't know.",
      ["explanation"],
    ),
  );
});

test("a challenge updates only its dimension and keeps original evidence", () => {
  const original = demoEvidence("embeddings");
  const followup = demoEvidence(
    "embeddings",
    "problem_solving",
    "I can do the calculation.",
  );
  const evidence = [original, followup];
  assert.equal(
    currentAssessment(evidence, "embeddings", "problem_solving")?.status,
    "supported",
  );
  assert.equal(
    currentAssessment(evidence, "embeddings", "explanation")?.status,
    "developing",
  );
  assert.equal(currentAssessment(evidence, "embeddings", "application"), null);
  assert.equal(evidence[0], original);
});

test("latest evidence can lower an earlier assessment as well as raise it", () => {
  const original = demoEvidence("tokens");
  const followup = demoEvidence("tokens", "explanation");
  followup.assessments[0].status = "developing";
  followup.assessments[0].evidenceType = "partial";
  assert.equal(
    currentAssessment([original, followup], "tokens", "explanation")?.status,
    "developing",
  );
  assert.equal(
    currentAssessment([original, followup], "tokens", "application")?.status,
    "supported",
  );
});

test("saved session validates and retains a pending challenge on reload", () => {
  const session = {
    version: 1,
    mode: "demo",
    evidence: [demoEvidence("embeddings")],
    agreements: [],
    activeChallenge: {
      topicId: "embeddings",
      dimension: "problem_solving",
      reason: "Let me show the calculation.",
    },
  };
  assert.equal(
    sessionSchema.parse(JSON.parse(JSON.stringify(session))).activeChallenge
      ?.dimension,
    "problem_solving",
  );
  assert.equal(
    sessionSchema.safeParse({ ...session, evidence: [{ topicId: "unknown" }] })
      .success,
    false,
  );
});

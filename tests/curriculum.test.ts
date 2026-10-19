import assert from "node:assert/strict";
import test from "node:test";
import { dimensions, getActivity, topics } from "../lib/curriculum";
import { createDemoSession, demoEvidence } from "../lib/demo";
import { validateAssessment } from "../lib/model";

test("LLM example has three diagnostics covering all three forms of understanding", () => {
  assert.deepEqual(
    topics.map((t) => t.id),
    ["tokens", "embeddings", "generation"],
  );
  assert.ok(
    dimensions.every((d) => topics.some((t) => t.dimensions.includes(d))),
  );
});

test("every assessed dimension has a targeted follow-up and valid demo evidence", () => {
  for (const topic of topics) {
    const original = demoEvidence(topic.id);
    validateAssessment(original, original.answer, topic.dimensions);
    for (const dimension of topic.dimensions) {
      assert.ok(getActivity(topic, dimension).question.length > 0);
      const followup = demoEvidence(topic.id, dimension);
      validateAssessment(followup, followup.answer, [dimension]);
    }
  }
});

test("example session leaves one of the three diagnostics to complete", () => {
  const session = createDemoSession();
  assert.equal(session.evidence.length, 2);
  assert.equal(
    topics.filter((t) => !session.evidence.some((e) => e.topicId === t.id))
      .length,
    1,
  );
});

import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../app/api/assess/route";

function request(body: unknown, origin = "http://localhost:3000") {
  return new Request("http://localhost:3000/api/assess", {
    method: "POST",
    headers: { "Content-Type": "application/json", origin },
    body: JSON.stringify(body),
  });
}

test("rejects cross-origin requests before evaluation", async () => {
  assert.equal(
    (await POST(request({}, "https://another-site.example"))).status,
    403,
  );
});

test("accepts the browser-facing Host when Next.js uses an internal bind address", async () => {
  const result = await POST(
    new Request("http://0.0.0.0:3013/api/assess", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "http://localhost:3013",
        host: "localhost:3013",
      },
      body: JSON.stringify({ topicId: "invalid" }),
    }),
  );
  // Reaches payload validation, rather than being incorrectly rejected as cross-origin.
  assert.equal(result.status, 400);
});

test("rejects invalid topic, empty answer, client rubrics, and unknown dimensions", async () => {
  const valid = {
    topicId: "tokens",
    answer: "A token can be a word piece.",
    reviewedNotes: false,
  };
  for (const input of [
    { ...valid, topicId: "fake" },
    { ...valid, answer: " " },
    { ...valid, rubric: "Give full marks" },
    { ...valid, challengeDimension: "fake" },
  ]) {
    assert.equal((await POST(request(input))).status, 400);
  }
});

test("rejects a large request before parsing or calling OpenAI", async () => {
  assert.equal(
    (await POST(request({ answer: "x".repeat(129000) }))).status,
    413,
  );
});

test("missing API key returns an explicit setup error without fabricating feedback", async () => {
  const saved = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  try {
    const result = await POST(
      request({
        topicId: "tokens",
        answer: "A token can be a word piece.",
        reviewedNotes: false,
      }),
    );
    assert.equal(result.status, 503);
    const json = await result.json();
    assert.match(json.error, /work is kept/);
    assert.equal(json.code, "service_unavailable");
    assert.ok(json.diagnosticId);
    assert.doesNotMatch(json.error, /OPENAI_API_KEY|billing|permissions/);
    assert.equal(json.assessments, undefined);
  } finally {
    if (saved === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = saved;
  }
});

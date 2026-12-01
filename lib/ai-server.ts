import OpenAI from "openai";
import { NextResponse } from "next/server";

export const ASSESSMENT_PROMPT_VERSION = "evidence-review-v2";
export const PLAN_PROMPT_VERSION = "visible-criteria-v2";
export function aiConfiguration() {
  return {
    apiKey: process.env.OPENAI_API_KEY?.trim(),
    model: process.env.OPENAI_MODEL?.trim() || "gpt-4.1-mini",
    signingSecret:
      process.env.PLAN_SIGNING_SECRET?.trim() ||
      process.env.OPENAI_API_KEY?.trim(),
  };
}
export function aiClient() {
  return new OpenAI({
    apiKey: aiConfiguration().apiKey,
    timeout: 45000,
    maxRetries: 0,
  });
}

// Allowlist metadata only: never log error.message, response bodies, headers,
// request payloads, environment values, or the Error object (which may carry secrets).
export function aiFailure(action: "plan" | "assess", error: unknown) {
  const status = error instanceof OpenAI.APIError ? error.status : undefined;
  const category =
    error === "missing_key"
      ? "missing_key"
      : status === 401
        ? "authentication"
        : status === 403
          ? "permission"
          : status === 404
            ? "model_or_endpoint"
            : status === 429
              ? "rate_or_quota"
              : error instanceof OpenAI.APIConnectionTimeoutError
                ? "timeout"
                : error instanceof OpenAI.APIConnectionError
                  ? "connection"
                  : status === 400
                    ? "request_or_schema"
                    : "invalid_or_incomplete_output";
  const diagnosticId = crypto.randomUUID();
  console.error("[understanding-ai]", {
    diagnosticId,
    action,
    category,
    status,
  });
  return NextResponse.json(
    {
      error:
        category === "rate_or_quota"
          ? "The learning service is busy or temporarily unavailable. Your work is kept. Try again later or explore the LLM example."
          : "The live learning service could not complete this step. Your work is kept. Retry or explore the LLM example.",
      code:
        category === "missing_key" ? "service_unavailable" : "request_failed",
      diagnosticId,
    },
    {
      status:
        status === 429
          ? 429
          : [401, 403, 404].includes(status ?? 0) || category === "missing_key"
            ? 503
            : 502,
      headers: { "Cache-Control": "no-store" },
    },
  );
}

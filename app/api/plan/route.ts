import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { NextResponse } from "next/server";
import { z } from "zod";
import { readJsonRequest } from "@/lib/api-request";
import { planResponseSchema, setupMessageSchema } from "@/lib/learning-plan";
import { signPlan } from "@/lib/plan-signature";
import { TOPIC_PROMPT } from "@/lib/prompts";

export const runtime = "nodejs";
export const maxDuration = 60;
const inputSchema = z
  .object({ messages: z.array(setupMessageSchema).min(1).max(5) })
  .strict();

export async function POST(request: Request) {
  const reply = (error: string, status: number) =>
    NextResponse.json({ error }, { status });
  let input: z.infer<typeof inputSchema>;
  try {
    input = inputSchema.parse(await readJsonRequest(request, 16000));
    if (
      input.messages.length % 2 !== 1 ||
      input.messages.some(
        (m, i) =>
          !m.content.trim() || m.role !== (i % 2 === 0 ? "user" : "assistant"),
      )
    )
      return reply("Please provide the topic conversation in order.", 400);
  } catch (error) {
    return error instanceof Response
      ? error
      : reply("Please describe your topic in 2,000 characters or fewer.", 400);
  }
  if (!process.env.OPENAI_API_KEY)
    return reply(
      "Add OPENAI_API_KEY to the server environment to discuss your own topic. The LLM example works without a key.",
      503,
    );
  try {
    const client = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
      timeout: 45000,
      maxRetries: 0,
    });
    const response = await client.responses.parse({
      model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
      store: false,
      max_output_tokens: 5500,
      input: [
        { role: "system", content: TOPIC_PROMPT },
        {
          role: "user",
          content: JSON.stringify({
            conversation: input.messages,
            alreadyClarified: input.messages.length >= 3,
          }),
        },
      ],
      text: { format: zodTextFormat(planResponseSchema, "topic_setup") },
    });
    const result = response.output_parsed;
    if (
      !result ||
      response.status !== "completed" ||
      Boolean(result.plan) === Boolean(result.clarification)
    )
      return reply(
        "The topic setup was incomplete. Your message is kept; please try again.",
        502,
      );
    if (result.clarification && input.messages.length >= 3)
      return reply(
        "The topic could not be narrowed yet. Please start again with a specific educational topic and goal.",
        422,
      );
    return NextResponse.json(
      {
        message: result.message,
        clarification: result.clarification,
        learningPlan: result.plan
          ? signPlan(
              result.plan,
              process.env.PLAN_SIGNING_SECRET || process.env.OPENAI_API_KEY,
            )
          : null,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof OpenAI.APIError && error.status === 429)
      return reply(
        "OpenAI is rate limited or its quota is exhausted. Please try later or check API billing.",
        429,
      );
    if (
      error instanceof OpenAI.APIError &&
      (error.status === 401 || error.status === 403 || error.status === 404)
    )
      return reply(
        "Check the server's OpenAI key, model name, and project permissions.",
        503,
      );
    return reply(
      "The short learning check could not be prepared. Your topic is still here; please try again.",
      502,
    );
  }
}

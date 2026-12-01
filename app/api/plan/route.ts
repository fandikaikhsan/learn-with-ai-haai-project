import {
  aiClient,
  aiConfiguration,
  aiFailure,
  PLAN_PROMPT_VERSION,
} from "@/lib/ai-server";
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
  const config = aiConfiguration();
  if (!config.apiKey) return aiFailure("plan", "missing_key");
  try {
    const client = aiClient();
    const response = await client.responses.parse({
      model: config.model,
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
      throw new Error("Incomplete setup output");
    if (result.clarification && input.messages.length >= 3)
      return reply(
        "The topic could not be narrowed yet. Please start again with a specific educational topic and goal.",
        422,
      );
    return NextResponse.json(
      {
        model: response.model,
        promptVersion: PLAN_PROMPT_VERSION,
        message: result.message,
        clarification: result.clarification,
        learningPlan: result.plan
          ? signPlan(result.plan, config.signingSecret!)
          : null,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return aiFailure("plan", error);
  }
}

import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { NextResponse } from "next/server";
import { z } from "zod";
import { dimensions, getActivity, topics } from "@/lib/curriculum";
import { assessmentSchema, validateAssessment } from "@/lib/model";
import { EVALUATOR_PROMPT } from "@/lib/prompts";
import { readJsonRequest } from "@/lib/api-request";
import { planToTopics, signedPlanSchema } from "@/lib/learning-plan";
import { verifyPlan } from "@/lib/plan-signature";

export const runtime = "nodejs";
export const maxDuration = 60;
const inputSchema = z
  .object({
    topicId: z.string().min(1).max(40),
    learningPlan: signedPlanSchema.optional(),
    answer: z.string().trim().min(2).max(6000),
    challengeDimension: z.enum(dimensions).optional(),
    challengeReason: z.string().trim().max(1000).optional(),
    reviewedNotes: z.boolean(),
  })
  .strict();

export async function POST(request: Request) {
  const reply = (error: string, status: number) =>
    NextResponse.json({ error }, { status });
  let data: z.infer<typeof inputSchema>;
  try {
    data = inputSchema.parse(await readJsonRequest(request));
    if (!data.learningPlan && !topics.some((t) => t.id === data.topicId))
      return reply("Unknown activity.", 400);
  } catch (error) {
    if (error instanceof Response) return error;
    return reply(
      "Please enter a valid answer between 2 and 6,000 characters.",
      400,
    );
  }
  if (!process.env.OPENAI_API_KEY)
    return reply(
      "OpenAI is not configured yet. Add OPENAI_API_KEY to .env.local (or your Vercel environment settings), then restart or redeploy. You can explore the demo meanwhile.",
      503,
    );
  let availableTopics = topics;
  if (data.learningPlan) {
    try {
      availableTopics = planToTopics(
        verifyPlan(
          data.learningPlan,
          process.env.PLAN_SIGNING_SECRET || process.env.OPENAI_API_KEY,
        ),
      );
    } catch {
      return reply(
        "This learning plan is invalid or the server key changed. Start a new topic to continue.",
        400,
      );
    }
  }
  const topic = availableTopics.find((t) => t.id === data.topicId);
  if (
    !topic ||
    (data.challengeDimension &&
      !topic.dimensions.includes(data.challengeDimension))
  )
    return reply(
      "That activity or dimension is not part of this learning check.",
      400,
    );
  const activity = getActivity(topic, data.challengeDimension);
  const model = process.env.OPENAI_MODEL || "gpt-4.1-mini";
  try {
    const client = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
      timeout: 45000,
      maxRetries: 0,
    });
    const response = await client.responses.parse({
      model,
      store: false,
      max_output_tokens: 2200,
      input: [
        { role: "system", content: EVALUATOR_PROMPT },
        {
          role: "developer",
          content: JSON.stringify({
            topic: topic.title,
            question: activity.question,
            reference: topic.notes,
            rubric: activity.criteria,
            dimensions: activity.dimensions,
          }),
        },
        {
          role: "user",
          content: JSON.stringify({
            answer: data.answer,
            challengeReason: data.challengeReason ?? null,
            reviewedNotes: data.reviewedNotes,
          }),
        },
      ],
      text: {
        format: zodTextFormat(assessmentSchema, "understanding_assessment"),
      },
    });
    if (!response.output_parsed || response.status !== "completed")
      return reply(
        "The model could not complete an assessment. Your answer is still here; please try again.",
        502,
      );
    const assessment = validateAssessment(
      response.output_parsed,
      data.answer,
      activity.dimensions,
    );
    return NextResponse.json(
      { ...assessment, model: response.model, source: "openai" },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof OpenAI.APIError) {
      if (error.status === 429)
        return reply(
          "OpenAI is currently rate limited or its API quota is exhausted. Please try again later or check the project's API billing.",
          429,
        );
      if (error.status === 401 || error.status === 403)
        return reply(
          "The server's OpenAI key could not access the API. Check its key and project permissions.",
          503,
        );
      if (error.status === 404)
        return reply(
          "The configured OpenAI model is unavailable. Check OPENAI_MODEL and your project's model access.",
          503,
        );
    }
    return reply(
      "An evidence-based assessment could not be completed. Your answer has been kept. Please try again.",
      502,
    );
  }
}

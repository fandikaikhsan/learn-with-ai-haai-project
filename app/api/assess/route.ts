import {
  aiClient,
  aiConfiguration,
  aiFailure,
  ASSESSMENT_PROMPT_VERSION,
} from "@/lib/ai-server";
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
    answer: z.string().trim().min(1).max(13000),
    review: z
      .object({
        kind: z.enum(["misread", "evidence"]),
        originalAnswer: z.string().min(1).max(13000),
        originalWasFollowup: z.boolean(),
        clarification: z.string().max(6000),
        previous: assessmentSchema.shape.assessments.element,
      })
      .strict()
      .optional(),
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
      "Please provide an answer (up to 6,000 characters, or 13,000 including original review evidence).",
      400,
    );
  }
  const config = aiConfiguration();
  if (!config.apiKey) return aiFailure("assess", "missing_key");
  let availableTopics = topics;
  if (data.learningPlan) {
    try {
      availableTopics = planToTopics(
        verifyPlan(data.learningPlan, config.signingSecret!),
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
  const originalActivity = getActivity(
    topic,
    data.review?.originalWasFollowup ? data.challengeDimension : undefined,
  );
  const activity = data.review
    ? { ...originalActivity, dimensions: [data.challengeDimension!] }
    : getActivity(topic, data.challengeDimension);
  if (data.review) {
    if (
      !data.challengeDimension ||
      data.review.previous.dimension !== data.challengeDimension
    )
      return reply("Choose the assessment to review.", 400);
    try {
      validateAssessment(
        { feedback: "Previous finding", assessments: [data.review.previous] },
        data.review.originalAnswer,
        [data.challengeDimension],
      );
      const expectedAnswer =
        data.review.kind === "evidence"
          ? `${data.review.originalAnswer}\n\nAdditional evidence:\n${data.review.clarification.trim()}`
          : data.review.originalAnswer;
      if (
        data.answer !== expectedAnswer ||
        (data.review.kind === "evidence" && !data.review.clarification.trim())
      )
        return reply(
          "Keep the original answer with the clarification for review.",
          400,
        );
    } catch {
      return reply(
        "The original evidence could not be verified for review.",
        400,
      );
    }
  }
  const model = config.model;
  try {
    const client = aiClient();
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
            review: data.review ?? null,
          }),
        },
      ],
      text: {
        format: zodTextFormat(assessmentSchema, "understanding_assessment"),
      },
    });
    if (!response.output_parsed || response.status !== "completed")
      throw new Error("Incomplete assessment output");
    const assessment = validateAssessment(
      response.output_parsed,
      data.answer,
      activity.dimensions,
      data.review
        ? [data.review.originalAnswer, data.review.clarification]
        : [data.answer],
    );
    return NextResponse.json(
      {
        ...assessment,
        model: response.model,
        source: "openai",
        promptVersion: ASSESSMENT_PROMPT_VERSION,
        question: activity.question,
        criteria: activity.criteria,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return aiFailure("assess", error);
  }
}

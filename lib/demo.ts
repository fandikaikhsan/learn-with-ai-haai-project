import { getActivity, type Dimension, topics } from "./curriculum";
import { type Evidence, type Session } from "./model";

// Explicitly authored fixtures. No learner response is evaluated by this module.
export function demoEvidence(
  topicId: string,
  dimension?: Dimension,
  reason?: string,
): Evidence {
  const topic = topics.find((t) => t.id === topicId)!;
  const activity = getActivity(topic, dimension);
  const partial = topicId === "embeddings" && !dimension;
  const answer = partial
    ? "Kitten is closer to cat because the numbers look more similar. Close embeddings mean the words are related."
    : activity.example;
  return {
    id: crypto.randomUUID(),
    topicId,
    answer,
    createdAt: new Date().toISOString(),
    source: "demo",
    model: "authored-demo",
    promptVersion: "authored-sample-v2",
    question: activity.question,
    criteria: activity.criteria,
    reviewedNotes: false,
    ...(dimension
      ? { challengeDimension: dimension, challengeReason: reason }
      : {}),
    feedback: partial
      ? "You identified the closer vector and connected distance to relatedness. The distance calculation and the limits of similarity are still missing. Try calculating each distance explicitly."
      : `This sample response demonstrates the requested reasoning. ${topic.takeaway} This is authored demo feedback, not a live AI judgment.`,
    assessments: activity.dimensions.map((d) => ({
      dimension: d,
      status: partial ? ("developing" as const) : ("supported" as const),
      evidenceType: partial ? ("partial" as const) : ("reasoning" as const),
      gap: partial
        ? "The calculation and limits of similarity are not yet demonstrated."
        : "No material gap on this sample criterion. One assisted example does not establish independent mastery.",
      quote: answer,
      reason: partial
        ? d === "problem_solving"
          ? "The nearest vector is identified, but no Euclidean distance calculation is provided."
          : "The response links proximity to relatedness but does not explain the limits of that inference."
        : `The sample response addresses the ${d.replaceAll("_", " ")} criteria for this question. This is evidence from one activity, not a claim of mastery.`,
      nextStep: partial
        ? "Calculate both distances and explain why closeness does not verify truth."
        : "Try explaining the idea again later without reviewing the notes.",
    })),
  };
}

export function createDemoSession(): Session {
  return {
    version: 1,
    mode: "demo",
    setupMessages: [
      { role: "user", content: "I want to learn how language models work." },
      {
        role: "assistant",
        content:
          "Have you used an LLM before, and which part would you like to understand?",
      },
      {
        role: "user",
        content:
          "I've used chatbots. I want to understand tokens, embeddings, and why a model can sound confident but be wrong.",
      },
      {
        role: "assistant",
        content:
          "Let's use three short checks about text pieces, a toy embedding calculation, and checking generated citations. This is a small example, not a complete LLM course.",
      },
    ],
    evidence: [demoEvidence("tokens"), demoEvidence("embeddings")],
    agreements: [],
  };
}

export function demoReview(
  original: Evidence,
  dimension: Dimension,
  kind: "misread" | "evidence",
  reason: string,
): Evidence {
  const topic = topics.find((t) => t.id === original.topicId)!;
  const previous = original.assessments.find((f) => f.dimension === dimension)!;
  const clarification =
    kind === "evidence"
      ? getActivity(
          topic,
          original.question === topic.followups[dimension].question
            ? dimension
            : undefined,
        ).example
      : "";
  const answer = clarification
    ? `${original.answer}\n\nAdditional evidence:\n${clarification}`
    : original.answer;
  return {
    ...original,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    answer,
    clarification,
    reviewOf: original.id,
    reviewKind: kind,
    challengeDimension: dimension,
    challengeReason: reason,
    feedback:
      kind === "misread"
        ? "Sample reconsideration: the original evidence was checked against the same criteria. The finding stays the same. No new quiz answer was required. This outcome is authored, not a live AI review."
        : "Sample evidence review: this authored clarification supplies the previously missing reasoning. The finding now reflects that evidence; agreement or disagreement did not determine the result.",
    assessments: [
      {
        ...previous,
        ...(kind === "evidence"
          ? {
              status: "supported" as const,
              evidenceType: "reasoning" as const,
              quote: clarification,
              gap: "No material gap on this sample criterion; independent recall remains untested.",
              reason:
                "The authored clarification explicitly provides the reasoning requested by the criterion. This is a sample review outcome.",
            }
          : {
              reason: `On reconsideration, the original finding is retained: ${previous.reason}`,
            }),
      },
    ],
  };
}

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

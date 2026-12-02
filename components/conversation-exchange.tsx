import { InfoTooltip } from "./info-tooltip";
import { dimensionLabels, getActivity, type Topic } from "@/lib/curriculum";
import { statusLabels, type Evidence } from "@/lib/model";

export function ConversationExchange({
  entry,
  topic,
  active = false,
}: {
  entry: Evidence;
  topic: Topic;
  active?: boolean;
}) {
  return (
    <article
      className="exchange"
      aria-label={`${topic.title}: ${entry.reviewKind && entry.reviewKind !== "followup" ? "review" : entry.challengeDimension ? "follow-up" : "response"}`}
    >
      {!active && (
        <details className="attempt-context">
          <summary>
            {entry.reviewKind && entry.reviewKind !== "followup"
              ? "Review of original evidence"
              : entry.challengeDimension
                ? `Follow-up: ${dimensionLabels[entry.challengeDimension]}`
                : topic.title}{" "}
            · question and criteria
          </summary>
          {entry.challengeReason && (
            <p className="challenge-context">
              You challenged this: “{entry.challengeReason}”
            </p>
          )}
          <p>
            {entry.question ??
              getActivity(topic, entry.challengeDimension).question}
          </p>
          <p>
            <strong>What this checks:</strong>{" "}
            {entry.criteria ??
              getActivity(topic, entry.challengeDimension).criteria}
          </p>
        </details>
      )}
      <div className="message learner">
        <strong>
          {entry.source === "demo" ? "Sample answer" : "Your answer"}
        </strong>
        <p>{entry.answer}</p>
        {entry.clarification && (
          <small>
            Includes additional evidence. The original answer remains in earlier
            responses and assessment history.
          </small>
        )}
      </div>
      <div className="message assistant assessment-message">
        <div className="feedback-label">
          <strong>
            {entry.source === "demo"
              ? "Authored sample feedback"
              : "AI feedback"}
          </strong>
          <InfoTooltip label="About this feedback">
            {entry.source === "demo"
              ? "This feedback is an authored example. It does not assess your own understanding."
              : "This is a provisional estimate of what this answer demonstrates. Use View evidence to inspect or challenge it; an explanation does not guarantee the estimate is correct."}
          </InfoTooltip>
        </div>
        <p>{entry.feedback}</p>
        {!active && (
          <p className="response-status">
            {entry.assessments.map((a) => (
              <span key={a.dimension} className={`status ${a.status}`}>
                {dimensionLabels[a.dimension]}: {statusLabels[a.status]}
              </span>
            ))}
          </p>
        )}
        {entry.reviewedNotes && (
          <small>Concept reminder used · assisted practice</small>
        )}
      </div>
    </article>
  );
}

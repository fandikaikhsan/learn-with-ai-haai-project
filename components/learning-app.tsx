"use client";

import { useEffect, useRef, useState } from "react";
import {
  dimensionLabels,
  getActivity,
  topics as exampleTopics,
  type Dimension,
} from "@/lib/curriculum";
import {
  currentAssessment,
  appendEvidence,
  assessmentHistory,
  recordAgreement,
  challengeKinds,
  type ChallengeKind,
  type SessionEvent,
  emptySession,
  sessionSchema,
  statusLabels,
  evidenceTypeLabels,
  validateAssessment,
  type Evidence,
  type Session,
} from "@/lib/model";
import { createDemoSession, demoEvidence, demoReview } from "@/lib/demo";
import {
  planToTopics,
  signedPlanSchema,
  validateLearningPlan,
  type SetupMessage,
} from "@/lib/learning-plan";

// Separate storage leaves the earlier, larger prototype's sessions untouched.
const STORAGE = "understand-topic-session-v1";
const DEMO_STORAGE = "understand-topic-example-v1";
const DRAFTS = "understand-topic-drafts-v1";
type Challenge = { topicId: string; dimension: Dimension; evidenceId: string };
class RequestFailure extends Error {
  diagnosticId?: string;
  constructor(result: { error?: string; diagnosticId?: string }) {
    super(
      result.error ||
        "The learning service could not complete this step. Your work is kept.",
    );
    this.diagnosticId = result.diagnosticId;
  }
}

export default function LearningApp() {
  const [session, setSession] = useState<Session>(emptySession);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [ready, setReady] = useState(false);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [diagnosticId, setDiagnosticId] = useState("");
  const [storageNotice, setStorageNotice] = useState("");
  const [challengeTarget, setChallengeTarget] = useState<Challenge | null>(
    null,
  );
  const [challengeReason, setChallengeReason] = useState("");
  const [challengeKind, setChallengeKind] = useState<ChallengeKind>("misread");
  const [clarification, setClarification] = useState("");
  const [status, setStatus] = useState("");
  const [retryAction, setRetryAction] = useState<
    "setup" | "answer" | "review" | null
  >(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const challengeButtonRef = useRef<HTMLButtonElement | null>(null);
  const lock = useRef(false);
  const endOfChat = useRef<HTMLDivElement>(null);

  const isSetup = session.mode === "live" && !session.learningPlan;
  const topics =
    session.mode === "demo"
      ? exampleTopics
      : session.learningPlan
        ? planToTopics(session.learningPlan.plan)
        : [];
  const setupMessages = session.setupMessages ?? [];
  const topicDraft = drafts.setup ?? "";
  const completed = topics.filter((t) =>
    session.evidence.some((e) => e.topicId === t.id && !e.challengeDimension),
  ).length;
  const challenge = session.activeChallenge;
  const topic = challenge
    ? topics.find((t) => t.id === challenge.topicId)
    : topics.find(
        (t) =>
          !session.evidence.some(
            (e) => e.topicId === t.id && !e.challengeDimension,
          ),
      );
  const activity = topic ? getActivity(topic, challenge?.dimension) : null;
  const draftKey = `${session.mode}-${session.learningPlan?.signature.slice(0, 8) ?? "example"}-${topic?.id ?? "done"}-${challenge?.dimension ?? "base"}`;
  const answer = drafts[draftKey] ?? "";
  const reviewedNotes = drafts[`notes-${draftKey}`] === "true";

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE);
      if (saved) {
        const parsed = sessionSchema.safeParse(JSON.parse(saved));
        if (parsed.success) setSession(parsed.data);
        else {
          localStorage.setItem(`${STORAGE}-recovery`, saved);
          setStorageNotice(
            "The saved session could not be restored. A recovery copy was kept in browser storage.",
          );
        }
      }
      const savedDrafts = JSON.parse(localStorage.getItem(DRAFTS) || "{}");
      if (
        savedDrafts &&
        typeof savedDrafts === "object" &&
        !Array.isArray(savedDrafts)
      ) {
        setDrafts(
          Object.fromEntries(
            Object.entries(savedDrafts).filter(
              ([, value]) => typeof value === "string" && value.length <= 6000,
            ),
          ) as Record<string, string>,
        );
      }
    } catch {
      setStorageNotice(
        "Browser storage is unavailable or unreadable. Export your session before leaving.",
      );
    }
    setReady(true);
    fetch("/api/status")
      .then((r) => r.json())
      .then((data) => setConfigured(data.configured === true))
      .catch(() => setConfigured(null));
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(
        session.mode === "demo" ? DEMO_STORAGE : STORAGE,
        JSON.stringify(session),
      );
      localStorage.setItem(DRAFTS, JSON.stringify(drafts));
    } catch {
      setStorageNotice(
        "Progress could not be saved in this browser. Use Export session to keep your work.",
      );
    }
  }, [ready, session, drafts]);

  useEffect(() => {
    if (
      session.evidence.length ||
      challenge ||
      setupMessages.length ||
      challengeTarget
    )
      endOfChat.current?.scrollIntoView({ block: "nearest" });
  }, [
    session.evidence.length,
    challenge,
    setupMessages.length,
    challengeTarget,
  ]);

  function logEvent(
    type: SessionEvent["type"],
    action: string,
    detail?: string,
    target?: { topicId: string; dimension?: Dimension },
  ) {
    const entry: SessionEvent = {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      type,
      action,
      detail,
      ...target,
    };
    setSession((s) => ({
      ...s,
      events: [...(s.events ?? []), entry].slice(-2000),
    }));
  }

  function recover(
    action: "setup" | "answer" | "review",
    message: string,
    cause?: unknown,
  ) {
    setError(message);
    const reference =
      cause instanceof RequestFailure ? cause.diagnosticId : undefined;
    setDiagnosticId(reference ?? "");
    setStatus("This step failed. Your work and previous assessments are kept.");
    setRetryAction(action);
    logEvent(
      "failure",
      action,
      reference ? `${message} Reference: ${reference}` : message,
      action === "review" && challengeTarget
        ? challengeTarget
        : topic
          ? { topicId: topic.id, dimension: challenge?.dimension }
          : undefined,
    );
    requestAnimationFrame(() =>
      document.getElementById("request-error")?.focus(),
    );
  }

  function recovered(action: string) {
    if (retryAction) logEvent("recovered", action);
    setRetryAction(null);
  }

  function exportSession() {
    const file = new Blob(
      [
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            topic:
              session.learningPlan?.plan.title ??
              (session.mode === "demo"
                ? "LLM fundamentals example"
                : "Topic not chosen"),
            ...session,
            exportVersion: 2,
            activities: topics.map((t) => ({
              id: t.id,
              title: t.title,
              ...getActivity(t),
              followups: t.followups,
              notes: t.notes,
            })),
            // Export only this session's drafts; sample exports must not leak a live topic draft.
            drafts: Object.fromEntries(
              Object.entries(drafts).filter(
                ([key]) =>
                  key.startsWith(session.mode + "-") ||
                  key.startsWith("notes-" + session.mode + "-") ||
                  (session.mode === "live" && key === "setup") ||
                  key.startsWith("challenge-" + session.mode),
              ),
            ),
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = `understand-${session.mode}-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function replaceSession(mode: "live" | "demo") {
    if (mode === "demo") {
      try {
        const saved = localStorage.getItem(DEMO_STORAGE);
        const parsed = saved
          ? sessionSchema.safeParse(JSON.parse(saved))
          : null;
        setSession(
          parsed?.success && parsed.data.mode === "demo"
            ? parsed.data
            : createDemoSession(),
        );
      } catch {
        setSession(createDemoSession());
      }
    } else if (session.mode === "demo") {
      try {
        const saved = localStorage.getItem(STORAGE);
        const parsed = saved
          ? sessionSchema.safeParse(JSON.parse(saved))
          : null;
        setSession(
          parsed?.success
            ? parsed.data
            : { ...emptySession, evidence: [], agreements: [] },
        );
      } catch {
        setSession({ ...emptySession, evidence: [], agreements: [] });
      }
    } else {
      if (
        (session.evidence.length ||
          setupMessages.length ||
          Object.values(drafts).some(Boolean)) &&
        !window.confirm(
          "Start a new topic? Export your current session first if you want to keep it.",
        )
      )
        return;
      setSession({ ...emptySession, evidence: [], agreements: [] });
      setDrafts({});
    }
    setError("");
    setStatus("");
    setRetryAction(null);
    setChallengeTarget(null);
    setChallengeReason("");
  }

  async function submitTopic(event?: React.FormEvent) {
    event?.preventDefault();
    if (lock.current || !ready || topicDraft.trim().length < 2) return;
    lock.current = true;
    setPending(true);
    setError("");
    setStatus("Preparing your activities…");
    const messages: SetupMessage[] = [
      ...setupMessages,
      { role: "user", content: topicDraft.trim() },
    ];
    try {
      const response = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages }),
        signal: AbortSignal.timeout(55000),
      });
      const result = await response.json();
      if (!response.ok) throw new RequestFailure(result);
      const learningPlan = result.learningPlan
        ? signedPlanSchema.parse(result.learningPlan)
        : undefined;
      if (learningPlan) validateLearningPlan(learningPlan.plan);
      const assistantMessage = result.clarification || result.message;
      if (
        typeof assistantMessage !== "string" ||
        (!learningPlan && !result.clarification)
      )
        throw new Error("The setup response was incomplete. Please try again.");
      setSession((s) => ({
        ...s,
        setupMessages: [
          ...messages,
          { role: "assistant", content: assistantMessage },
        ],
        learningPlan,
        planMetadata: {
          model: result.model,
          promptVersion: result.promptVersion,
        },
      }));
      setDrafts((d) => ({ ...d, setup: "" }));
      recovered("setup");
      setStatus(
        learningPlan
          ? "Activities ready. Open What this checks before responding."
          : "A little more context will help prepare the activities.",
      );
      requestAnimationFrame(() => composerRef.current?.focus());
    } catch (err) {
      recover(
        "setup",
        err instanceof Error && err.name === "TimeoutError"
          ? "Topic setup took too long. Your message is kept; please retry."
          : err instanceof RequestFailure
            ? err.message
            : "The service returned an incomplete result or could not be reached. Your work is kept; please retry.",
        err,
      );
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  function closeChallenge() {
    if (challengeTarget)
      logEvent("cancel", "challenge", challengeKind, challengeTarget);
    setChallengeTarget(null);
    setError("");
    setRetryAction(null);
    requestAnimationFrame(() => challengeButtonRef.current?.focus());
  }

  function beginChallenge() {
    if (!challengeTarget || lock.current) return;
    logEvent(
      "challenge",
      "followup",
      `${challengeKinds[challengeKind]} ${challengeReason}`,
      challengeTarget,
    );
    setStatus("Preparing a targeted follow-up…");
    setSession((s) => ({
      ...s,
      activeChallenge: {
        ...challengeTarget,
        reason: `${challengeKinds[challengeKind]} ${challengeReason}`
          .trim()
          .slice(0, 1000),
        kind: challengeKind,
        reviewOf: challengeTarget.evidenceId,
      },
    }));
    setChallengeTarget(null);
    setError("");
    setRetryAction(null);
    setStatus("Follow-up ready. Only the selected dimension will be reviewed.");
    requestAnimationFrame(() => composerRef.current?.focus());
  }

  async function reviewChallenge() {
    if (
      !challengeTarget ||
      lock.current ||
      !ready ||
      challengeKind === "unclear"
    )
      return;
    const original = session.evidence.find(
      (e) => e.id === challengeTarget.evidenceId,
    );
    const t = topics.find((t) => t.id === challengeTarget.topicId);
    if (!original || !t) return;
    if (session.evidence.length >= 200) {
      setError("This session is full. Export it and start a new session.");
      return;
    }
    if (
      challengeKind === "evidence" &&
      !clarification.trim() &&
      session.mode === "live"
    ) {
      beginChallenge();
      return;
    }
    const dimension = challengeTarget.dimension;
    const originalActivity = original.question
      ? { question: original.question, criteria: original.criteria! }
      : getActivity(t, original.challengeDimension);
    const reviewAnswer =
      challengeKind === "evidence"
        ? `${original.answer}\n\nAdditional evidence:\n${clarification.trim()}`
        : original.answer;
    if (reviewAnswer.length > 13000) {
      setError(
        "This review is too long. Use a targeted follow-up instead; your text is kept.",
      );
      return;
    }
    const reason = `${challengeKinds[challengeKind]} ${challengeReason}`
      .trim()
      .slice(0, 1000);
    lock.current = true;
    setPending(true);
    setError("");
    setStatus("Reconsidering the evidence against the original criteria…");
    logEvent("challenge", challengeKind, reason, challengeTarget);
    try {
      let evidence: Evidence;
      if (session.mode === "demo")
        evidence = demoReview(original, dimension, challengeKind, reason);
      else {
        const response = await fetch("/api/assess", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(55000),
          body: JSON.stringify({
            topicId: t.id,
            learningPlan: session.learningPlan,
            answer: reviewAnswer,
            reviewedNotes: original.reviewedNotes,
            challengeDimension: dimension,
            challengeReason: reason,
            review: {
              kind: challengeKind,
              originalAnswer: original.answer,
              originalWasFollowup:
                originalActivity.question === t.followups[dimension].question,
              clarification:
                challengeKind === "evidence" ? clarification.trim() : "",
              previous: original.assessments.find(
                (f) => f.dimension === dimension,
              ),
            },
          }),
        });
        const result = await response.json();
        if (!response.ok) throw new RequestFailure(result);
        evidence = {
          ...validateAssessment(
            result,
            reviewAnswer,
            [dimension],
            [
              original.answer,
              challengeKind === "evidence" ? clarification.trim() : "",
            ],
          ),
          id: crypto.randomUUID(),
          topicId: t.id,
          answer: reviewAnswer,
          reviewedNotes: original.reviewedNotes,
          createdAt: new Date().toISOString(),
          source: "openai",
          model: result.model,
          promptVersion: result.promptVersion,
          question: originalActivity.question,
          criteria: originalActivity.criteria,
          reviewOf: original.id,
          reviewKind: challengeKind,
          clarification:
            challengeKind === "evidence" ? clarification.trim() : undefined,
          challengeDimension: dimension,
          challengeReason: reason,
        };
      }
      setSession((s) => appendEvidence(s, evidence));
      setChallengeTarget(null);
      recovered("review");
      setStatus(
        "Review complete. The current finding and its history are in the understanding panel.",
      );
      requestAnimationFrame(() =>
        document.getElementById(`finding-${t.id}-${dimension}`)?.focus(),
      );
    } catch (err) {
      recover(
        "review",
        err instanceof Error && err.name === "TimeoutError"
          ? "Review took too long. Your work is kept; retry when ready."
          : err instanceof RequestFailure
            ? err.message
            : "The service returned an incomplete result or could not be reached. Your work is kept; please retry.",
        err,
      );
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  async function submit(event?: React.FormEvent) {
    event?.preventDefault();
    if (
      lock.current ||
      !ready ||
      challengeTarget ||
      !topic ||
      !activity ||
      (session.mode === "live" && answer.trim().length < 2)
    )
      return;
    if (session.evidence.length >= 200) {
      setError("This session is full. Export it and start a new session.");
      return;
    }
    lock.current = true;
    setPending(true);
    setError("");
    setStatus(
      session.mode === "demo"
        ? "Preparing authored sample feedback…"
        : "Assessing the evidence in your answer…",
    );
    try {
      let evidence: Evidence;
      if (session.mode === "demo")
        evidence = demoEvidence(
          topic.id,
          challenge?.dimension,
          challenge?.reason,
        );
      else {
        const response = await fetch("/api/assess", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            topicId: topic.id,
            learningPlan: session.learningPlan,
            answer: answer.trim(),
            reviewedNotes,
            ...(challenge
              ? {
                  challengeDimension: challenge.dimension,
                  challengeReason: challenge.reason,
                }
              : {}),
          }),
          signal: AbortSignal.timeout(55000),
        });
        const result = await response.json();
        if (!response.ok) throw new RequestFailure(result);
        evidence = {
          ...validateAssessment(result, answer.trim(), activity.dimensions),
          id: crypto.randomUUID(),
          topicId: topic.id,
          answer: answer.trim(),
          createdAt: new Date().toISOString(),
          reviewedNotes,
          source: "openai",
          model: result.model,
          promptVersion: result.promptVersion,
          question: activity.question,
          criteria: activity.criteria,
          ...(challenge
            ? {
                challengeDimension: challenge.dimension,
                challengeReason: challenge.reason,
                reviewOf: challenge.reviewOf,
                reviewKind: "followup",
              }
            : {}),
        };
      }
      evidence = {
        ...evidence,
        reviewedNotes: evidence.reviewedNotes || reviewedNotes,
        ...(challenge
          ? { reviewOf: challenge.reviewOf, reviewKind: "followup" as const }
          : {}),
      };
      setSession((s) => appendEvidence(s, evidence));
      recovered("answer");
      const newCompleted = completed + (challenge ? 0 : 1);
      setStatus(
        challenge
          ? "Follow-up assessed. Inspect the finding and its history in the understanding panel."
          : newCompleted === 3
            ? "Three activities complete. This is limited evidence, not proof of mastery. Inspect or challenge the findings."
            : "Assessment ready. Inspect its evidence in the understanding panel.",
      );
      requestAnimationFrame(() =>
        document
          .getElementById(
            `finding-${evidence.topicId}-${evidence.assessments[0].dimension}`,
          )
          ?.focus(),
      );
      setDrafts((d) => {
        const next = { ...d };
        delete next[draftKey];
        delete next[`notes-${draftKey}`];
        return next;
      });
    } catch (err) {
      recover(
        "answer",
        err instanceof Error && err.name === "TimeoutError"
          ? "The assessment timed out. Your answer is kept; retry when ready."
          : err instanceof RequestFailure
            ? err.message
            : "The service returned an incomplete result or could not be reached. Your work is kept; please retry.",
        err,
      );
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  return (
    <main className="prototype">
      <header className="page-header">
        <div>
          <h1>
            Understanding Model <span>Early prototype</span>
          </h1>
          <p>
            {session.mode === "demo"
              ? "Example project: LLM fundamentals"
              : session.learningPlan
                ? `${session.learningPlan.plan.title} (3 short understanding checks)`
                : "Start with something you want to learn"}
          </p>
        </div>
        <div className="tools">
          <button
            disabled={!ready || pending}
            onClick={() => replaceSession("demo")}
          >
            Explore LLM example
          </button>
          <button disabled={!ready || pending} onClick={exportSession}>
            Export session
          </button>
          <button
            disabled={!ready || pending}
            onClick={() => replaceSession("live")}
          >
            {session.mode === "demo" ? "Back to my topic" : "Start new topic"}
          </button>
        </div>
      </header>
      {storageNotice && (
        <p className="notice" role="status">
          {storageNotice}
        </p>
      )}
      {session.mode === "demo" ? (
        <p className="notice">
          Example project: LLM fundamentals. Explore evidence, agreement, and
          challenges with sample responses. No OpenAI calls are made; your own
          topic is saved separately.
        </p>
      ) : configured === false ? (
        <p className="notice">
          Live learning is currently unavailable. Explore the LLM example while
          keeping your topic draft.
        </p>
      ) : null}

      <div className="workspace">
        <section className="conversation" aria-label="Learning conversation">
          <div className="section-title">
            <h2>Conversation</h2>
            <span>
              {isSetup ? "Choose a topic" : `${completed} / 3 activities`}
            </span>
          </div>
          <div
            className="chat-log"
            role="log"
            aria-label="Conversation history"
          >
            <div className="message assistant">
              <strong>Learning assistant</strong>
              <p>
                {session.mode === "demo"
                  ? "This LLM example shows the full MVP interaction: three diagnostics, visible assessments with evidence, and a challenge with a follow-up. The sample responses and feedback are authored examples."
                  : "What would you like to learn? Tell me a topic and, if you know, what you want to be able to do with it. I may ask a clarification, then we’ll try a short explanation, problem, and application check."}
              </p>
            </div>
            {setupMessages.map((message, i) => (
              <div
                key={`setup-${i}`}
                className={`message ${message.role === "user" ? "learner" : "assistant"}`}
              >
                <strong>
                  {message.role === "user"
                    ? session.mode === "demo"
                      ? "Sample learner"
                      : "You"
                    : session.mode === "demo"
                      ? "Sample clarification"
                      : "Learning assistant"}
                </strong>
                <p>{message.content}</p>
              </div>
            ))}
            {session.learningPlan && (
              <div className="message assistant">
                <strong>
                  A short introduction to {session.learningPlan.plan.title}
                </strong>
                <p>{session.learningPlan.plan.introduction}</p>
                <small>
                  AI-generated learning material. These three checks are an
                  experiment, not a complete course or proof of mastery.
                </small>
              </div>
            )}
            {session.evidence.map((entry) => {
              const t = topics.find((t) => t.id === entry.topicId)!;
              const question =
                entry.question ??
                getActivity(t, entry.challengeDimension).question;
              return (
                <div className="exchange" key={entry.id}>
                  <div className="message assistant">
                    <strong>
                      {entry.reviewKind && entry.reviewKind !== "followup"
                        ? "Review of original evidence"
                        : entry.challengeDimension
                          ? `Follow-up: ${dimensionLabels[entry.challengeDimension]}`
                          : t.title}
                    </strong>
                    {entry.challengeReason && (
                      <p className="challenge-context">
                        You challenged this: “{entry.challengeReason}”
                      </p>
                    )}
                    <p>{question}</p>
                    <details>
                      <summary>What this checks</summary>
                      <p>
                        {entry.criteria ??
                          getActivity(t, entry.challengeDimension).criteria}
                      </p>
                    </details>
                  </div>
                  <div className="message learner">
                    <strong>
                      {entry.source === "demo" ? "Sample learner" : "You"}
                    </strong>
                    <p>{entry.answer}</p>
                    {entry.clarification && (
                      <small>
                        Review includes additional evidence. The original answer
                        remains above in the conversation and history.
                      </small>
                    )}
                  </div>
                  <div className="message assistant">
                    <strong>
                      {entry.source === "demo"
                        ? "Sample assessment"
                        : "Learning assistant"}
                    </strong>
                    <p>{entry.feedback}</p>
                    <p className="response-status">
                      {entry.assessments.map((a) => (
                        <span
                          key={a.dimension}
                          className={`status ${a.status}`}
                        >
                          {dimensionLabels[a.dimension]}:{" "}
                          {statusLabels[a.status]}
                        </span>
                      ))}
                    </p>
                    <small>
                      {entry.reviewedNotes
                        ? "Concept notes opened during this attempt."
                        : "No concept notes opened during this attempt."}{" "}
                      See the evidence in the understanding panel.
                    </small>
                  </div>
                </div>
              );
            })}
            {isSetup ? null : topic && activity ? (
              <div className="message assistant current-question">
                <strong>
                  {challenge
                    ? `Follow-up: ${dimensionLabels[challenge.dimension]}`
                    : `Question ${completed + 1}: ${topic.title}`}
                </strong>
                {challenge && (
                  <p className="challenge-context">
                    Your challenge: “{challenge.reason}”
                  </p>
                )}
                <p>{activity.question}</p>
                <small>
                  Updates:{" "}
                  {activity.dimensions
                    .map((d) => dimensionLabels[d])
                    .join(", ")}{" "}
                  for {topic.title} in the understanding panel.
                </small>
                <details>
                  <summary>What this checks</summary>
                  <p>{activity.criteria}</p>
                </details>
              </div>
            ) : (
              <div className="message assistant">
                <strong>The three activities are complete.</strong>
                <p>
                  Look at the understanding panel. Does an assessment feel
                  wrong? Request a review, add evidence, or clarify a question.
                  This is evidence from a short session, not a final measure of
                  your ability.
                </p>
              </div>
            )}
            <div ref={endOfChat} />
          </div>

          {isSetup && (
            <form className="composer" onSubmit={submitTopic}>
              <label htmlFor="topic-request">
                {setupMessages.length
                  ? "A little more context"
                  : "What would you like to learn?"}
              </label>
              <textarea
                ref={composerRef}
                id="topic-request"
                maxLength={2000}
                disabled={!ready || pending}
                value={topicDraft}
                onChange={(e) =>
                  setDrafts((d) => ({ ...d, setup: e.target.value }))
                }
                placeholder={
                  setupMessages.length
                    ? "Tell me a little about your goal or current level…"
                    : "For example: I want to understand recursion so I can write a simple recursive function."
                }
              />
              <div className="composer-actions">
                <small>{topicDraft.length} / 2,000</small>
                <button
                  type="submit"
                  disabled={!ready || pending || topicDraft.trim().length < 2}
                >
                  {pending
                    ? "Preparing…"
                    : setupMessages.length
                      ? "Continue"
                      : "Discuss this topic"}
                </button>
              </div>
              <div role="status" aria-live="polite">
                {pending && (
                  <p>Finding a small starting point for your topic…</p>
                )}
              </div>
            </form>
          )}
          {topic && activity && (
            <form className="composer" onSubmit={submit}>
              <details
                inert={pending || Boolean(challengeTarget)}
                key={draftKey}
                onToggle={(e) => {
                  if (e.currentTarget.open) {
                    setDrafts((d) => ({ ...d, [`notes-${draftKey}`]: "true" }));
                    if (!reviewedNotes)
                      logEvent("reminder", "opened concept notes", undefined, {
                        topicId: topic.id,
                        dimension: challenge?.dimension,
                      });
                  }
                }}
              >
                <summary>Need a short concept reminder?</summary>
                {topic.notes.map((note) => (
                  <p key={note}>{note}</p>
                ))}
              </details>
              <label htmlFor="answer">
                {session.mode === "demo"
                  ? "Sample response (read-only)"
                  : "Your response"}
              </label>
              <textarea
                ref={composerRef}
                id="answer"
                placeholder="Explain your thinking…"
                maxLength={6000}
                disabled={!ready || pending || Boolean(challengeTarget)}
                readOnly={session.mode === "demo"}
                value={session.mode === "demo" ? activity.example : answer}
                onChange={(e) =>
                  setDrafts((d) => ({ ...d, [draftKey]: e.target.value }))
                }
              />
              <div className="composer-actions">
                <small>
                  {session.mode === "live"
                    ? `${answer.length} / 6,000`
                    : "Illustrative feedback only"}
                </small>
                <button
                  type="submit"
                  disabled={
                    !ready ||
                    pending ||
                    Boolean(challengeTarget) ||
                    (session.mode === "live" && answer.trim().length < 2)
                  }
                >
                  {pending
                    ? "Assessing…"
                    : session.mode === "demo"
                      ? "Show sample feedback"
                      : "Send response"}
                </button>
              </div>
              {challenge && (
                <button
                  type="button"
                  className="plain-button"
                  disabled={pending}
                  onClick={() => {
                    logEvent("cancel", "followup", challenge.reason, challenge);
                    setSession((s) => ({ ...s, activeChallenge: undefined }));
                    setStatus(
                      "Follow-up cancelled. Your draft and the original assessment are kept.",
                    );
                    setRetryAction(null);
                    setError("");
                  }}
                >
                  Cancel follow-up
                </button>
              )}
              <div role="status" aria-live="polite">
                {pending && <p>Looking at the evidence in your response…</p>}
              </div>
            </form>
          )}
          <p className="request-status" role="status" aria-live="polite">
            {status ||
              (!isSetup && !topic
                ? "Three activities complete. This is limited evidence, not proof of mastery."
                : "")}
          </p>
          {error && (
            <div
              role="alert"
              className="error"
              id="request-error"
              tabIndex={-1}
            >
              <p>{error}</p>
              {diagnosticId && <small>Support reference: {diagnosticId}</small>}
              <div className="actions">
                <button
                  disabled={pending || !retryAction}
                  onClick={() => {
                    logEvent("retry", retryAction ?? "request");
                    if (retryAction === "setup") void submitTopic();
                    else if (retryAction === "review") void reviewChallenge();
                    else void submit();
                  }}
                >
                  Retry this step
                </button>
                <button
                  disabled={pending}
                  onClick={() => replaceSession("demo")}
                >
                  Explore LLM example
                </button>
              </div>
            </div>
          )}
        </section>

        <aside className="understanding" aria-label="Understanding model">
          <h2>What the AI thinks so far</h2>
          <p className="panel-intro">
            Provisional findings from your responses. Missing evidence does not
            mean missing ability. Explanations help inspection; they do not
            guarantee correctness.
          </p>
          {isSetup && (
            <p className="empty-model">
              Your understanding model will appear here after you choose a topic
              and share a response. Choosing a topic is not evidence of
              understanding.
            </p>
          )}
          {topics.map((t) => (
            <section className="concept" key={t.id}>
              <h3>{t.title}</h3>
              {t.dimensions.map((dimension) => {
                const finding = currentAssessment(
                  session.evidence,
                  t.id,
                  dimension,
                );
                const agreementKey = finding
                  ? `${finding.evidence.id}-${dimension}`
                  : "";
                const agreed = session.agreements.includes(agreementKey);
                const history = assessmentHistory(
                  session.evidence,
                  t.id,
                  dimension,
                );
                const previous = history.at(-2)?.finding;
                const latest =
                  finding?.evidence.id === session.evidence.at(-1)?.id;
                const targetOpen =
                  challengeTarget?.topicId === t.id &&
                  challengeTarget.dimension === dimension;
                const challengeDraftPrefix = `challenge-${session.mode}-${finding?.evidence.id}-${dimension}`;
                return (
                  <div
                    className={`finding ${latest ? "latest-finding" : ""}`}
                    key={dimension}
                    id={`finding-${t.id}-${dimension}`}
                    tabIndex={-1}
                  >
                    <div className="finding-title">
                      <span>{dimensionLabels[dimension]}</span>
                      <span
                        className={`status ${finding?.status ?? "unassessed"}`}
                      >
                        {statusLabels[finding?.status ?? "unassessed"]}
                      </span>
                    </div>
                    {topic?.id === t.id &&
                      activity?.dimensions.includes(dimension) && (
                        <small>Current activity checks this dimension.</small>
                      )}
                    {finding ? (
                      <>
                        {latest && (
                          <p className="revision">
                            <strong>
                              Latest finding
                              {previous
                                ? previous.status === finding.status
                                  ? " · reviewed, unchanged"
                                  : " · assessment revised"
                                : " · first evidence"}
                            </strong>
                          </p>
                        )}
                        <details>
                          <summary>Why this assessment?</summary>
                          <p>
                            <strong>Criterion:</strong>{" "}
                            {finding.evidence.criteria ??
                              getActivity(
                                t,
                                finding.evidence.challengeDimension,
                              ).criteria}
                          </p>
                          <p>
                            <strong>Reason:</strong> {finding.reason}
                          </p>
                          <p>
                            <strong>Evidence type:</strong>{" "}
                            {evidenceTypeLabels[finding.evidenceType]}
                          </p>
                          {finding.quote ? (
                            <blockquote>{finding.quote}</blockquote>
                          ) : (
                            <p>
                              No reliable quotation supports a substantive
                              judgment.
                            </p>
                          )}
                          <p>
                            <strong>Missing or unclear:</strong> {finding.gap}
                          </p>
                          <p>
                            <strong>Next step:</strong> {finding.nextStep}
                          </p>
                          <small>
                            {finding.evidence.reviewedNotes
                              ? "Concept reminder used. This is assisted practice."
                              : "No concept reminder recorded for this attempt."}
                          </small>
                        </details>
                        <div className="actions finding-actions">
                          <button
                            disabled={pending || agreed}
                            onClick={() => {
                              setSession((s) =>
                                recordAgreement(s, agreementKey),
                              );
                              logEvent(
                                "agreement",
                                "marked fair",
                                agreementKey,
                                { topicId: t.id, dimension },
                              );
                            }}
                          >
                            {agreed ? "Marked as fair" : "This seems fair"}
                          </button>
                          <button
                            disabled={
                              pending ||
                              Boolean(challengeTarget) ||
                              Boolean(challenge)
                            }
                            onClick={(event) => {
                              challengeButtonRef.current = event.currentTarget;
                              setChallengeTarget({
                                topicId: t.id,
                                dimension,
                                evidenceId: finding.evidence.id,
                              });
                              setChallengeReason(
                                drafts[`${challengeDraftPrefix}-reason`] ?? "",
                              );
                              setClarification(
                                drafts[`${challengeDraftPrefix}-evidence`] ??
                                  "",
                              );
                              setChallengeKind(
                                (drafts[
                                  `${challengeDraftPrefix}-kind`
                                ] as ChallengeKind) || "misread",
                              );
                              setError("");
                              setRetryAction(null);
                              requestAnimationFrame(() =>
                                document
                                  .getElementById("challenge-kind")
                                  ?.focus(),
                              );
                            }}
                          >
                            Challenge this
                          </button>
                        </div>
                        {targetOpen && (
                          <div
                            className="challenge-form"
                            role="region"
                            aria-label="Review this assessment"
                          >
                            <h3>
                              Review {t.title}: {dimensionLabels[dimension]}
                            </h3>
                            <p>
                              Current finding: {statusLabels[finding.status]}.
                              Review may change it or leave it unchanged. The
                              original evidence stays available.
                            </p>
                            <label htmlFor="challenge-kind">
                              Reason for disagreement
                            </label>
                            <select
                              id="challenge-kind"
                              disabled={pending}
                              value={challengeKind}
                              onChange={(event) => {
                                const value = event.target
                                  .value as ChallengeKind;
                                setChallengeKind(value);
                                setDrafts((d) => ({
                                  ...d,
                                  [`${challengeDraftPrefix}-kind`]: value,
                                }));
                              }}
                            >
                              {Object.entries(challengeKinds).map(
                                ([value, label]) => (
                                  <option key={value} value={value}>
                                    {label}
                                  </option>
                                ),
                              )}
                            </select>
                            <label htmlFor="challenge-reason">
                              Your perspective (optional)
                            </label>
                            <textarea
                              id="challenge-reason"
                              disabled={pending}
                              maxLength={1000}
                              value={challengeReason}
                              onChange={(event) => {
                                setChallengeReason(event.target.value);
                                setDrafts((d) => ({
                                  ...d,
                                  [`${challengeDraftPrefix}-reason`]:
                                    event.target.value,
                                }));
                              }}
                            />
                            {challengeKind === "misread" && (
                              <p>
                                We will reconsider your existing answer against
                                the same question and criteria. No new answer is
                                required.
                              </p>
                            )}
                            {challengeKind === "evidence" && (
                              <>
                                <label htmlFor="additional-evidence">
                                  {session.mode === "demo"
                                    ? "Authored clarification (read-only)"
                                    : "Add evidence or a clarification (optional)"}
                                </label>
                                <textarea
                                  id="additional-evidence"
                                  disabled={pending}
                                  maxLength={6000}
                                  readOnly={session.mode === "demo"}
                                  value={
                                    session.mode === "demo"
                                      ? getActivity(
                                          t,
                                          finding.evidence.question ===
                                            t.followups[dimension].question
                                            ? dimension
                                            : undefined,
                                        ).example
                                      : clarification
                                  }
                                  onChange={(event) => {
                                    setClarification(event.target.value);
                                    setDrafts((d) => ({
                                      ...d,
                                      [`${challengeDraftPrefix}-evidence`]:
                                        event.target.value,
                                    }));
                                  }}
                                />
                                <p>
                                  Add evidence to the original answer, or choose
                                  a targeted follow-up.
                                </p>
                              </>
                            )}
                            {challengeKind === "unclear" && (
                              <div className="clarification">
                                <p>
                                  <strong>The original question:</strong>{" "}
                                  {finding.evidence.question ??
                                    getActivity(
                                      t,
                                      finding.evidence.challengeDimension,
                                    ).question}
                                </p>
                                <p>
                                  <strong>What to demonstrate:</strong>{" "}
                                  {finding.evidence.criteria ??
                                    getActivity(
                                      t,
                                      finding.evidence.challengeDimension,
                                    ).criteria}
                                </p>
                                <p>
                                  This restates the existing criteria without
                                  changing them. No new attempt is needed to
                                  keep your finding. A targeted follow-up is a
                                  different question and needs a new answer; it
                                  reviews only this dimension.
                                </p>
                              </div>
                            )}
                            <div className="actions">
                              {challengeKind !== "unclear" && (
                                <button
                                  disabled={pending}
                                  onClick={() => void reviewChallenge()}
                                >
                                  {pending
                                    ? "Reviewing…"
                                    : challengeKind === "misread"
                                      ? "Reconsider my answer"
                                      : "Review added evidence"}
                                </button>
                              )}
                              {challengeKind !== "misread" && (
                                <button
                                  disabled={pending}
                                  onClick={beginChallenge}
                                >
                                  Try a targeted follow-up
                                </button>
                              )}
                              {challengeKind === "unclear" && (
                                <button
                                  disabled={pending}
                                  onClick={() => {
                                    logEvent(
                                      "clarification",
                                      "restated original question and criteria; no new attempt",
                                      `${challengeKinds.unclear} ${challengeReason}`,
                                      challengeTarget,
                                    );
                                    setStatus(
                                      "Question and criteria clarified. The assessment stays unchanged; no new answer is required.",
                                    );
                                    setChallengeTarget(null);
                                    requestAnimationFrame(() =>
                                      challengeButtonRef.current?.focus(),
                                    );
                                  }}
                                >
                                  Keep assessment and return
                                </button>
                              )}
                              <button
                                disabled={pending}
                                onClick={closeChallenge}
                              >
                                Cancel review
                              </button>
                            </div>
                          </div>
                        )}
                        <details className="history">
                          <summary>
                            Assessment history ({history.length})
                          </summary>
                          <ol>
                            {history.map(({ entry, finding: item }, index) => {
                              const before = history[index - 1]?.finding;
                              return (
                                <li key={entry.id}>
                                  <p>
                                    <strong>
                                      {index === history.length - 1
                                        ? "Current"
                                        : `Earlier attempt ${index + 1}`}
                                      :
                                    </strong>{" "}
                                    {before
                                      ? `${statusLabels[before.status]} → `
                                      : "Not assessed → "}
                                    {statusLabels[item.status]}
                                    {before && before.status === item.status
                                      ? " (unchanged)"
                                      : ""}
                                  </p>
                                  <p>
                                    <strong>Prompted by:</strong>{" "}
                                    {entry.challengeReason ||
                                      "Initial diagnostic response"}
                                  </p>
                                  <p>
                                    <strong>Criterion:</strong>{" "}
                                    {entry.criteria ??
                                      getActivity(t, entry.challengeDimension)
                                        .criteria}
                                  </p>
                                  <p>
                                    <strong>
                                      {entry.reviewKind === "misread"
                                        ? "Reconsidered evidence"
                                        : "Evidence"}
                                      :
                                    </strong>
                                  </p>
                                  {item.quote ? (
                                    <blockquote>{item.quote}</blockquote>
                                  ) : (
                                    <p>No reliable evidence excerpt.</p>
                                  )}
                                  <p>{item.reason}</p>
                                  <small>
                                    {entry.reviewedNotes
                                      ? "Concept reminder used; assisted response."
                                      : "No concept reminder recorded."}{" "}
                                    {entry.source === "demo"
                                      ? "Authored sample."
                                      : `Live AI · ${entry.model}`}{" "}
                                    {entry.promptVersion ||
                                      "Earlier prompt version not recorded."}
                                  </small>
                                </li>
                              );
                            })}
                          </ol>
                        </details>
                      </>
                    ) : (
                      <p className="unassessed-note">
                        No response collected yet.
                      </p>
                    )}
                  </div>
                );
              })}
            </section>
          ))}
          <p className="panel-footnote">
            The latest response updates only the dimensions it tests. Earlier
            responses stay in the conversation. Agreement records your opinion
            without changing an assessment.
          </p>
        </aside>
      </div>
      <footer>
        No login. Progress stays in this browser. In live mode, topic-setup
        messages, answers, and challenge reasons are sent to OpenAI. Export if
        you want to keep a pilot record.
      </footer>
    </main>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { ConversationExchange } from "./conversation-exchange";
import { InfoTooltip } from "./info-tooltip";
import { SessionProgress, type LearningStep } from "./session-progress";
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
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const [compactHeaderVisible, setCompactHeaderVisible] = useState(false);

  const isSetup = session.mode === "live" && !session.learningPlan;
  const topics =
    session.mode === "demo"
      ? exampleTopics
      : session.learningPlan
        ? planToTopics(session.learningPlan.plan)
        : [];
  const setupMessages = session.setupMessages ?? [];
  const topicDraft = drafts.setup ?? "";
  const sessionTopic =
    session.mode === "demo"
      ? "LLM fundamentals"
      : (session.learningPlan?.plan.title ?? "Choose a topic");
  const completed = topics.filter((t) =>
    session.evidence.some((e) => e.topicId === t.id && !e.challengeDimension),
  ).length;
  const challenge = session.activeChallenge;
  const pendingAttempt = session.evidence.find(
    (entry) => entry.id === session.pendingContinuation,
  );
  const nextTopic = topics.find(
    (t) =>
      !session.evidence.some(
        (entry) => entry.topicId === t.id && !entry.challengeDimension,
      ),
  );
  const topic = challenge
    ? topics.find((t) => t.id === challenge.topicId)
    : pendingAttempt
      ? topics.find((t) => t.id === pendingAttempt.topicId)
      : nextTopic;
  const waitingForContinue = Boolean(pendingAttempt && !challenge);
  const activity = topic
    ? waitingForContinue && pendingAttempt
      ? {
          ...getActivity(topic, pendingAttempt.challengeDimension),
          question:
            pendingAttempt.question ??
            getActivity(topic, pendingAttempt.challengeDimension).question,
          criteria:
            pendingAttempt.criteria ??
            getActivity(topic, pendingAttempt.challengeDimension).criteria,
          dimensions: pendingAttempt.assessments.map(
            (finding) => finding.dimension,
          ),
        }
      : getActivity(topic, challenge?.dimension)
    : null;
  const previousEvidence = session.evidence.filter(
    (entry) => entry.id !== pendingAttempt?.id,
  );
  const draftKey = `${session.mode}-${session.learningPlan?.signature.slice(0, 8) ?? "example"}-${topic?.id ?? "done"}-${challenge?.dimension ?? "base"}`;
  const answer = drafts[draftKey] ?? "";
  const reviewedNotes = drafts[`notes-${draftKey}`] === "true";
  const activeConceptId = challengeTarget?.topicId ?? topic?.id;
  const activeStage = isSetup
    ? 0
    : challengeTarget || challenge || waitingForContinue || completed === 3
      ? 2
      : 1;
  const steps: LearningStep[] = [
    {
      title: "Choose a goal",
      detail: "Set a starting point",
      done: !isSetup,
      current: activeStage === 0,
    },
    {
      title: "Try three activities",
      detail: isSetup
        ? "Explain, work out, apply"
        : `${completed} of 3 responses collected`,
      done: completed === 3,
      current: activeStage === 1,
    },
    {
      title: "Inspect & correct",
      detail: "Available after each response",
      done: false,
      current: activeStage === 2,
    },
  ];

  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const observer = new IntersectionObserver(([entry]) => {
      setCompactHeaderVisible(
        !entry.isIntersecting && entry.boundingClientRect.bottom <= 0,
      );
    });
    observer.observe(header);
    return () => observer.disconnect();
  }, [isSetup]);

  useEffect(() => {
    if (isSetup && ready) composerRef.current?.focus();
  }, [isSetup, ready]);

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
    // Scroll the transcript itself, never move the page away from a review form.
    if (transcriptOpen && endOfChat.current) {
      const log = endOfChat.current.parentElement;
      if (log) log.scrollTop = log.scrollHeight;
    }
  }, [session.evidence.length, setupMessages.length, transcriptOpen]);

  function focusArea(id: string) {
    const area = document.getElementById(id);
    if (id.startsWith("finding-")) {
      const details = area?.querySelector<HTMLDetailsElement>(
        ".assessment-details",
      );
      if (details) details.open = true;
    }
    area?.focus();
  }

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
    setStatus(
      "Session export prepared. It includes your responses, evidence, and review history.",
    );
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
    setTranscriptOpen(false);
    requestAnimationFrame(() => {
      const topicInput = document.getElementById("topic-request");
      if (topicInput) topicInput.focus();
      else focusArea("current-activity");
    });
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
      setSession((s) => {
        const waiting = s.evidence.find(
          (entry) => entry.id === s.pendingContinuation,
        );
        const waitingQuestion =
          waiting && waiting.topicId === t.id
            ? (waiting.question ??
              getActivity(t, waiting.challengeDimension).question)
            : undefined;
        return {
          ...appendEvidence(s, evidence),
          pendingContinuation:
            waitingQuestion === originalActivity.question
              ? evidence.id
              : s.pendingContinuation,
        };
      });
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
      waitingForContinue ||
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
        : "Looking at your response…",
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
      setSession((s) => ({
        ...appendEvidence(s, evidence),
        pendingContinuation: evidence.id,
      }));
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
        document.getElementById("answer-feedback")?.focus(),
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

  function continueActivity() {
    if (lock.current || challengeTarget || challenge || !pendingAttempt) return;
    logEvent(
      "continue",
      nextTopic ? "next activity" : "finish activities",
      pendingAttempt.id,
      { topicId: pendingAttempt.topicId },
    );
    setSession((s) => ({ ...s, pendingContinuation: undefined }));
    setError("");
    setRetryAction(null);
    setStatus(
      nextTopic
        ? `Activity ${topics.findIndex((t) => t.id === nextTopic.id) + 1} ready.`
        : "Three activities complete. Your estimates remain open to review.",
    );
    requestAnimationFrame(() => {
      if (nextTopic) composerRef.current?.focus();
      else focusArea("current-activity");
    });
  }

  if (isSetup) {
    return (
      <main className="topic-start" id="main-content">
        <header className="start-header" ref={headerRef}>
          <span className="start-wordmark">Understanding Model</span>
          <button
            className="start-example"
            disabled={!ready || pending}
            onClick={() => replaceSession("demo")}
          >
            Example
          </button>
        </header>
        <section
          className={`topic-start-body ${setupMessages.length ? "has-conversation" : ""}`}
          id="current-activity"
          tabIndex={-1}
          aria-label="Topic setup"
        >
          <h1
            className={
              setupMessages.length ? "visually-hidden" : "start-question"
            }
          >
            What would you like to learn?
          </h1>
          {setupMessages.length > 0 && (
            <div
              className="start-conversation"
              role="log"
              aria-label="Topic conversation"
            >
              {setupMessages.map((message, i) => (
                <div
                  key={`setup-${i}`}
                  className={`start-message ${message.role === "user" ? "from-learner" : "from-assistant"}`}
                >
                  <span className="visually-hidden">
                    {message.role === "user" ? "You: " : "Learning assistant: "}
                  </span>
                  <p>{message.content}</p>
                </div>
              ))}
            </div>
          )}
          <form
            className="start-composer"
            onSubmit={submitTopic}
            aria-busy={pending}
          >
            <label className="visually-hidden" htmlFor="topic-request">
              {setupMessages.length
                ? "Your reply"
                : "What would you like to learn?"}
            </label>
            <textarea
              ref={composerRef}
              id="topic-request"
              rows={2}
              maxLength={2000}
              disabled={!ready || pending}
              value={topicDraft}
              aria-describedby="start-privacy"
              placeholder={
                setupMessages.length
                  ? "Your reply…"
                  : "Ask a question or name a topic…"
              }
              onChange={(event) => {
                setDrafts((d) => ({ ...d, setup: event.target.value }));
                event.target.style.height = "auto";
                event.target.style.height = `${Math.min(event.target.scrollHeight, 240)}px`;
              }}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <div className="start-composer-bottom">
              <span className="start-composer-hint">
                {pending
                  ? "Preparing your activities…"
                  : topicDraft.length > 1700
                    ? `${topicDraft.length} / 2,000`
                    : ""}
              </span>
              <button
                className="start-send"
                type="submit"
                aria-label={
                  setupMessages.length ? "Send reply" : "Start learning"
                }
                title="Send"
                disabled={!ready || pending || topicDraft.trim().length < 2}
              >
                {pending ? (
                  <span className="start-send-spinner" aria-hidden="true" />
                ) : (
                  <svg
                    aria-hidden="true"
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 19V5m-6 6 6-6 6 6" />
                  </svg>
                )}
              </button>
            </div>
          </form>
          <p className="start-privacy" id="start-privacy">
            Your messages go to OpenAI. Progress stays in this browser.
          </p>
          <p className="start-status" role="status" aria-live="polite">
            {pending
              ? "Preparing your activities…"
              : error
                ? "Your message is kept."
                : ""}
          </p>
          {storageNotice && (
            <p className="start-storage-notice" role="status">
              {storageNotice}
            </p>
          )}
          {error && (
            <div
              className="start-error"
              id="request-error"
              role="alert"
              tabIndex={-1}
            >
              <p>{error}</p>
              <div className="actions">
                <button
                  disabled={pending}
                  onClick={() => {
                    logEvent("retry", "setup");
                    void submitTopic();
                  }}
                >
                  Retry
                </button>
                <button
                  disabled={pending}
                  onClick={() => replaceSession("demo")}
                >
                  Try the example
                </button>
              </div>
              {diagnosticId && (
                <details>
                  <summary>Support reference</summary>
                  <small>{diagnosticId}</small>
                </details>
              )}
            </div>
          )}
        </section>
      </main>
    );
  }

  return (
    <main
      className="prototype learning-workspace"
      id="main-content"
      tabIndex={-1}
    >
      <a
        className="skip-link"
        href="#current-activity"
        onClick={(event) => {
          event.preventDefault();
          focusArea("current-activity");
        }}
      >
        Skip to current activity
      </a>
      {compactHeaderVisible && (
        <div
          className="compact-header"
          role="region"
          aria-label="Session progress"
        >
          <div className="compact-header-inner">
            <span className="compact-title" title={`Topic: ${sessionTopic}`}>
              Topic: {sessionTopic}
            </span>
            <SessionProgress steps={steps} compact />
          </div>
        </div>
      )}
      <header className="learning-header" ref={headerRef}>
        <div className="learning-header-row">
          <div className="learning-heading">
            <h1>{sessionTopic}</h1>
            {session.mode === "demo" && (
              <span className="workspace-sample">
                Example · authored responses
              </span>
            )}
          </div>
          <div className="tools" aria-label="Session actions" role="group">
            <button
              title="Open the authored example"
              disabled={!ready || pending || session.mode === "demo"}
              onClick={() => replaceSession("demo")}
            >
              Example
            </button>
            <button
              className="icon-button"
              aria-label="Export session"
              title="Export session"
              disabled={!ready || pending}
              onClick={exportSession}
            >
              <svg
                aria-hidden="true"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z" />
                <path d="M7 3v6h9V3M7 21v-8h10v8" />
              </svg>
            </button>
            <button
              disabled={!ready || pending}
              onClick={() => replaceSession("live")}
            >
              {session.mode === "demo" ? "Back to my topic" : "Start new topic"}
            </button>
          </div>
        </div>
        <div className="learning-header-progress">
          <SessionProgress steps={steps} compact />
          <span className="learning-phase">{steps[activeStage].title}</span>
        </div>
      </header>
      {storageNotice && (
        <p className="notice" role="status">
          {storageNotice}
        </p>
      )}
      {session.mode === "live" && configured === false && (
        <p className="notice">
          Live learning is currently unavailable. Your work is kept; you can
          explore the example.
        </p>
      )}

      <div className="workspace">
        <section className="conversation" aria-label="Learning conversation">
          <div className="learning-resource-bar">
            {previousEvidence.length > 0 && (
              <details
                className="transcript"
                open={transcriptOpen}
                onToggle={(event) =>
                  setTranscriptOpen(event.currentTarget.open)
                }
              >
                <summary>Previous activities</summary>
                <div
                  className="chat-log"
                  role="region"
                  aria-label="Previous activities"
                  tabIndex={0}
                >
                  {previousEvidence.map((entry) => (
                    <ConversationExchange
                      key={entry.id}
                      entry={entry}
                      topic={topics.find((t) => t.id === entry.topicId)!}
                    />
                  ))}
                  <div ref={endOfChat} />
                </div>
              </details>
            )}
            {session.learningPlan && (
              <details className="topic-introduction">
                <summary>Topic overview</summary>
                <p>
                  <strong>Your goal:</strong> {session.learningPlan.plan.goal}
                </p>
                <p>{session.learningPlan.plan.introduction}</p>
                <details>
                  <summary>Topic setup conversation</summary>
                  {setupMessages.map((message, i) => (
                    <p key={i}>
                      <strong>
                        {message.role === "user" ? "You" : "Assistant"}:
                      </strong>{" "}
                      {message.content}
                    </p>
                  ))}
                </details>
              </details>
            )}
          </div>
          <section
            id="current-activity"
            className="activity-area"
            tabIndex={-1}
            aria-label={
              isSetup
                ? "Topic setup"
                : topic
                  ? "Current activity"
                  : "Session complete"
            }
          >
            {topic && activity ? (
              <div className="current-question">
                <div className="activity-caption">
                  <span>
                    Activity {topics.findIndex((t) => t.id === topic.id) + 1} of{" "}
                    {topics.length}
                    {challenge ||
                    (pendingAttempt?.reviewKind === "followup" &&
                      waitingForContinue)
                      ? " · Follow-up"
                      : ""}
                  </span>
                  <InfoTooltip label="About these activities">
                    Each activity collects limited evidence of your
                    understanding. You can inspect or challenge any estimate; it
                    is not a grade.
                  </InfoTooltip>
                </div>
                <h2 className="activity-question">{activity.question}</h2>
                {(challenge?.reason ||
                  (waitingForContinue && pendingAttempt?.challengeReason)) && (
                  <p className="challenge-context">
                    Review:{" "}
                    {challenge?.reason ?? pendingAttempt?.challengeReason}
                  </p>
                )}
                <div className="activity-help">
                  <details className="activity-criteria">
                    <summary>What this checks</summary>
                    <p>{activity.criteria}</p>
                  </details>
                  {!waitingForContinue && (
                    <details
                      className="activity-hint"
                      inert={pending || Boolean(challengeTarget)}
                      key={draftKey}
                      onToggle={(event) => {
                        if (event.currentTarget.open && !reviewedNotes) {
                          setDrafts((d) => ({
                            ...d,
                            [`notes-${draftKey}`]: "true",
                          }));
                          logEvent(
                            "reminder",
                            "opened concept notes",
                            undefined,
                            {
                              topicId: topic.id,
                              dimension: challenge?.dimension,
                            },
                          );
                        }
                      }}
                    >
                      <summary>Need a hint?</summary>
                      {topic.notes.map((note) => (
                        <p key={note}>{note}</p>
                      ))}
                    </details>
                  )}
                </div>
              </div>
            ) : (
              <div className="completion-card">
                <span className="completion-mark" aria-hidden="true">
                  ✓
                </span>
                <h3>The three activities are complete.</h3>
                <p>
                  Look at the understanding panel. Does an assessment feel
                  wrong? Request a review, add evidence, or clarify a question.
                  This is evidence from a short session, not a final measure of
                  your ability.
                </p>
                <button
                  className="button-primary"
                  onClick={() => focusArea("understanding-panel")}
                >
                  Review your understanding
                </button>
              </div>
            )}

            {waitingForContinue && pendingAttempt && topic && (
              <div
                className="answer-feedback"
                id="answer-feedback"
                tabIndex={-1}
                aria-label="Your answer and feedback"
              >
                <ConversationExchange
                  entry={pendingAttempt}
                  topic={topic}
                  active
                />
                <div className="feedback-next-actions">
                  <button
                    type="button"
                    className="text-button"
                    onClick={() =>
                      focusArea(
                        `finding-${pendingAttempt.topicId}-${pendingAttempt.assessments[0].dimension}`,
                      )
                    }
                  >
                    View evidence
                  </button>
                  <button
                    type="button"
                    className="button-primary"
                    disabled={pending || Boolean(challengeTarget)}
                    onClick={continueActivity}
                  >
                    {nextTopic
                      ? `Continue to activity ${topics.findIndex((t) => t.id === nextTopic.id) + 1}`
                      : "Finish activities"}
                    <span aria-hidden="true"> →</span>
                  </button>
                </div>
              </div>
            )}
            {topic && activity && !waitingForContinue && (
              <form
                className="composer activity-composer"
                onSubmit={submit}
                aria-busy={pending && !challengeTarget}
              >
                {challengeTarget && (
                  <p className="inline-notice">
                    This response is paused while you review a finding. Your
                    draft is kept.{" "}
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => focusArea("challenge-kind")}
                    >
                      Go to your review
                    </button>
                  </p>
                )}
                <label className="visually-hidden" htmlFor="answer">
                  {session.mode === "demo"
                    ? "Sample response (read-only)"
                    : "Your response"}
                </label>
                <textarea
                  ref={composerRef}
                  id="answer"
                  aria-describedby="answer-help"
                  placeholder="Explain your thinking…"
                  rows={3}
                  maxLength={6000}
                  disabled={!ready || pending || Boolean(challengeTarget)}
                  readOnly={session.mode === "demo"}
                  value={session.mode === "demo" ? activity.example : answer}
                  onChange={(event) => {
                    setDrafts((d) => ({
                      ...d,
                      [draftKey]: event.target.value,
                    }));
                    event.target.style.height = "auto";
                    event.target.style.height = `${Math.min(event.target.scrollHeight, 300)}px`;
                  }}
                  onKeyDown={(event) => {
                    if (
                      session.mode === "live" &&
                      event.key === "Enter" &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                />
                <p className="visually-hidden" id="answer-help">
                  {session.mode === "demo"
                    ? "Authored sample answer, read-only."
                    : "Explain your thinking in your own words. Use Shift+Enter for a new line."}
                </p>
                <div className="composer-actions">
                  <small>
                    {session.mode === "demo"
                      ? "Authored sample · read-only"
                      : answer.length > 5500
                        ? `${answer.length} / 6,000`
                        : ""}
                  </small>
                  <button
                    className="activity-send"
                    type="submit"
                    aria-label={
                      pending
                        ? "Assessing response"
                        : session.mode === "demo"
                          ? "Show sample feedback"
                          : "Send response"
                    }
                    disabled={
                      !ready ||
                      pending ||
                      Boolean(challengeTarget) ||
                      (session.mode === "live" && answer.trim().length < 2)
                    }
                  >
                    {pending ? (
                      <span className="start-send-spinner" aria-hidden="true" />
                    ) : session.mode === "demo" ? (
                      "Show sample feedback"
                    ) : (
                      <svg
                        aria-hidden="true"
                        width="22"
                        height="22"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M12 19V5m-6 6 6-6 6 6" />
                      </svg>
                    )}
                  </button>
                </div>
                {challenge && (
                  <button
                    type="button"
                    className="plain-button"
                    disabled={pending}
                    onClick={() => {
                      logEvent(
                        "cancel",
                        "followup",
                        challenge.reason,
                        challenge,
                      );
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
              </form>
            )}
          </section>
          <p
            className={`request-status ${pending ? "is-pending" : !error && !status.startsWith("Session export") ? "visually-hidden" : ""}`}
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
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
                  Example
                </button>
              </div>
            </div>
          )}
        </section>

        <aside
          className="understanding"
          aria-label="Understanding model"
          id="understanding-panel"
          tabIndex={0}
        >
          <div className="panel-heading">
            <h2>Your understanding so far</h2>
            <InfoTooltip label="About your understanding estimates">
              These are provisional AI estimates based on your answers. Open an
              assessment to inspect its evidence or challenge it. Missing
              evidence does not mean missing ability.
            </InfoTooltip>
          </div>
          {topics.map((t, index) => (
            <section
              className={`concept concept-tone-${index + 1} ${activeConceptId === t.id ? "current-concept" : ""}`}
              key={t.id}
              aria-labelledby={`concept-${t.id}`}
            >
              <div className="activity-label-row">
                <span className="activity-order">Activity {index + 1}</span>
                {activeConceptId === t.id && (
                  <span className="current-label">
                    {challengeTarget?.topicId === t.id ||
                    challenge?.topicId === t.id
                      ? "Reviewing"
                      : waitingForContinue
                        ? "Feedback"
                        : "In progress"}
                  </span>
                )}
              </div>
              <div className="concept-heading">
                <h3 id={`concept-${t.id}`}>{t.title}</h3>
              </div>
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
                    role="group"
                    aria-label={`${t.title}: ${dimensionLabels[dimension]}`}
                  >
                    {t.dimensions.length > 1 && (
                      <p className="dimension-label">
                        {
                          {
                            explanation: "Explanation",
                            problem_solving: "Problem solving",
                            application: "Application",
                          }[dimension]
                        }
                      </p>
                    )}
                    {finding ? (
                      <>
                        <p className="finding-verdict">
                          <span className="verdict-label">AI estimate</span>
                          <span
                            className={`status assessment-status ${finding.status}`}
                          >
                            {statusLabels[finding.status]}
                          </span>
                        </p>
                        {latest && previous && (
                          <p className="revision">
                            {previous.status === finding.status
                              ? "Reviewed · assessment unchanged"
                              : "Updated after review"}
                          </p>
                        )}
                        <details className="assessment-details">
                          <summary>View assessment</summary>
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
                              aria-expanded={targetOpen}
                              aria-controls={
                                targetOpen ? "active-review" : undefined
                              }
                              disabled={
                                pending ||
                                Boolean(challengeTarget) ||
                                Boolean(challenge)
                              }
                              onClick={(event) => {
                                challengeButtonRef.current =
                                  event.currentTarget;
                                setChallengeTarget({
                                  topicId: t.id,
                                  dimension,
                                  evidenceId: finding.evidence.id,
                                });
                                setChallengeReason(
                                  drafts[`${challengeDraftPrefix}-reason`] ??
                                    "",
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
                              id="active-review"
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
                                  We will reconsider your existing answer
                                  against the same question and criteria. No new
                                  answer is required.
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
                                    Add evidence to the original answer, or
                                    choose a targeted follow-up.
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
                                    different question and needs a new answer;
                                    it reviews only this dimension.
                                  </p>
                                </div>
                              )}
                              <div className="actions">
                                {challengeKind !== "unclear" && (
                                  <button
                                    className="button-primary"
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
                          {history.length > 1 && (
                            <details className="history">
                              <summary>
                                Assessment history ({history.length})
                              </summary>
                              <ol>
                                {history.map(
                                  ({ entry, finding: item }, index) => {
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
                                          {before &&
                                          before.status === item.status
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
                                            getActivity(
                                              t,
                                              entry.challengeDimension,
                                            ).criteria}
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
                                  },
                                )}
                              </ol>
                            </details>
                          )}
                        </details>
                      </>
                    ) : (
                      <p className="unassessed-note">
                        <span className="status assessment-status unassessed">
                          Not answered yet
                        </span>
                      </p>
                    )}
                  </div>
                );
              })}
            </section>
          ))}
          <p className="panel-footnote">
            These activities provide limited evidence, not a measure of your
            ability.
          </p>
        </aside>
      </div>
    </main>
  );
}

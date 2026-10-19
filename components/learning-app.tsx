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
  emptySession,
  sessionSchema,
  statusLabels,
  validateAssessment,
  type Evidence,
  type Session,
} from "@/lib/model";
import { createDemoSession, demoEvidence } from "@/lib/demo";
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
type Challenge = { topicId: string; dimension: Dimension };

export default function LearningApp() {
  const [session, setSession] = useState<Session>(emptySession);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [ready, setReady] = useState(false);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [storageNotice, setStorageNotice] = useState("");
  const [challengeTarget, setChallengeTarget] = useState<Challenge | null>(
    null,
  );
  const [challengeReason, setChallengeReason] = useState("");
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
            drafts,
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
      setSession(createDemoSession());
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
    setChallengeTarget(null);
    setChallengeReason("");
  }

  async function submitTopic(event: React.FormEvent) {
    event.preventDefault();
    if (lock.current || !ready || topicDraft.trim().length < 2) return;
    lock.current = true;
    setPending(true);
    setError("");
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
      if (!response.ok)
        throw new Error(
          result.error || "Could not prepare your topic. Please try again.",
        );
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
      }));
      setDrafts((d) => ({ ...d, setup: "" }));
    } catch (err) {
      setError(
        err instanceof Error && err.name === "TimeoutError"
          ? "Topic setup took too long. Your message is kept; please try again."
          : err instanceof Error
            ? err.message
            : "Could not connect. Your topic is still here.",
      );
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  function beginChallenge() {
    if (!challengeTarget || !challengeReason.trim()) return;
    setSession((s) => ({
      ...s,
      activeChallenge: { ...challengeTarget, reason: challengeReason.trim() },
    }));
    setChallengeTarget(null);
    setChallengeReason("");
    setError("");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (
      lock.current ||
      !ready ||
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
        if (!response.ok)
          throw new Error(
            result.error ||
              "Assessment failed. Your answer is still here; try again.",
          );
        evidence = {
          ...validateAssessment(result, answer.trim(), activity.dimensions),
          id: crypto.randomUUID(),
          topicId: topic.id,
          answer: answer.trim(),
          createdAt: new Date().toISOString(),
          reviewedNotes,
          source: "openai",
          model: result.model,
          ...(challenge
            ? {
                challengeDimension: challenge.dimension,
                challengeReason: challenge.reason,
              }
            : {}),
        };
      }
      setSession((s) => ({
        ...s,
        evidence: [...s.evidence, evidence],
        activeChallenge: undefined,
      }));
      setDrafts((d) => {
        const next = { ...d };
        delete next[draftKey];
        delete next[`notes-${draftKey}`];
        return next;
      });
    } catch (err) {
      setError(
        err instanceof Error && err.name === "TimeoutError"
          ? "The assessment timed out. Your answer is still here; try again."
          : err instanceof Error
            ? err.message
            : "Could not connect. Your answer is still here.",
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
          Discussing your own topic needs an OpenAI key on the server. The LLM
          example demonstrates the MVP without a key.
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
              const question = getActivity(
                t,
                entry.challengeDimension,
              ).question;
              return (
                <div className="exchange" key={entry.id}>
                  <div className="message assistant">
                    <strong>
                      {entry.challengeDimension
                        ? `Follow-up: ${dimensionLabels[entry.challengeDimension]}`
                        : t.title}
                    </strong>
                    {entry.challengeReason && (
                      <p className="challenge-context">
                        You challenged this: “{entry.challengeReason}”
                      </p>
                    )}
                    <p>{question}</p>
                  </div>
                  <div className="message learner">
                    <strong>
                      {entry.source === "demo" ? "Sample learner" : "You"}
                    </strong>
                    <p>{entry.answer}</p>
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
            {challengeTarget ? (
              <div className="challenge-form">
                <h3>What feels off?</h3>
                <p>
                  Challenge the{" "}
                  {dimensionLabels[challengeTarget.dimension].toLowerCase()}{" "}
                  assessment for{" "}
                  {topics.find((t) => t.id === challengeTarget.topicId)?.title}.
                  New evidence can raise, lower, or leave the assessment
                  unchanged.
                </p>
                <label htmlFor="challenge-reason">Your perspective</label>
                <textarea
                  id="challenge-reason"
                  maxLength={1000}
                  value={challengeReason}
                  onChange={(e) => setChallengeReason(e.target.value)}
                />
                <div className="actions">
                  <button
                    disabled={!challengeReason.trim()}
                    onClick={beginChallenge}
                  >
                    Ask a follow-up
                  </button>
                  <button onClick={() => setChallengeTarget(null)}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : isSetup ? null : topic && activity ? (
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
              </div>
            ) : (
              <div className="message assistant">
                <strong>The three activities are complete.</strong>
                <p>
                  Look at the understanding panel. Does an assessment feel
                  wrong? Challenge one and answer a follow-up. This is evidence
                  from a short session, not a final measure of your ability.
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
          {!challengeTarget && topic && activity && (
            <form className="composer" onSubmit={submit}>
              <details
                key={draftKey}
                onToggle={(e) => {
                  if (e.currentTarget.open)
                    setDrafts((d) => ({ ...d, [`notes-${draftKey}`]: "true" }));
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
                id="answer"
                placeholder="Explain your thinking…"
                maxLength={6000}
                disabled={!ready || pending}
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
                    setSession((s) => ({ ...s, activeChallenge: undefined }));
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
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </section>

        <aside className="understanding" aria-label="Understanding model">
          <h2>What the AI thinks so far</h2>
          <p className="panel-intro">
            Provisional findings from your responses. Missing evidence does not
            mean missing ability.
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
                const previous = finding?.evidence.challengeDimension
                  ? currentAssessment(
                      session.evidence.filter(
                        (e) => e.id !== finding.evidence.id,
                      ),
                      t.id,
                      dimension,
                    )
                  : null;
                return (
                  <div className="finding" key={dimension}>
                    <div className="finding-title">
                      <span>{dimensionLabels[dimension]}</span>
                      <span
                        className={`status ${finding?.status ?? "unassessed"}`}
                      >
                        {statusLabels[finding?.status ?? "unassessed"]}
                      </span>
                    </div>
                    {finding ? (
                      <details>
                        <summary>Why this assessment?</summary>
                        <p>{finding.reason}</p>
                        {finding.quote && (
                          <blockquote>{finding.quote}</blockquote>
                        )}
                        <p>
                          <strong>Next step:</strong> {finding.nextStep}
                        </p>
                        {previous && (
                          <p className="revision">
                            Follow-up changed the assessment from{" "}
                            {statusLabels[previous.status].toLowerCase()} to{" "}
                            {statusLabels[finding.status].toLowerCase()}.
                          </p>
                        )}
                        <div className="actions">
                          <button
                            disabled={
                              pending ||
                              agreed ||
                              Boolean(challengeTarget) ||
                              Boolean(challenge)
                            }
                            onClick={() =>
                              setSession((s) => ({
                                ...s,
                                agreements: [...s.agreements, agreementKey],
                              }))
                            }
                          >
                            {agreed ? "Marked as fair" : "This seems fair"}
                          </button>
                          <button
                            disabled={
                              pending ||
                              Boolean(challengeTarget) ||
                              Boolean(challenge)
                            }
                            onClick={() => {
                              setChallengeTarget({ topicId: t.id, dimension });
                              setChallengeReason("");
                              setError("");
                            }}
                          >
                            Challenge this
                          </button>
                        </div>
                      </details>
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

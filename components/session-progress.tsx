import type { CSSProperties } from "react";

export type LearningStep = {
  title: string;
  detail: string;
  done: boolean;
  current: boolean;
};

export function SessionProgress({
  steps,
  compact = false,
}: {
  steps: LearningStep[];
  compact?: boolean;
}) {
  const activeIndex = Math.max(
    0,
    steps.findIndex((step) => step.current),
  );
  const trackStyle = {
    "--progress-reach": `${((activeIndex + 1.5) / steps.length) * 100}%`,
  } as CSSProperties;
  return (
    <ol
      className={`session-steps${compact ? " compact-steps" : ""}`}
      aria-label={compact ? "Current learning progress" : "Learning flow"}
      data-current-step={activeIndex + 1}
      style={trackStyle}
    >
      {steps.map((step, i) => (
        <li
          key={step.title}
          className={step.current ? "is-current" : step.done ? "is-done" : ""}
          aria-current={step.current ? "step" : undefined}
          aria-label={`Step ${i + 1}: ${step.title}${step.current ? ", current step" : step.done ? ", completed" : ""}`}
        >
          <span className="step-number" aria-hidden="true">
            {step.done ? "✓" : i + 1}
          </span>
          <span className="step-copy">
            <strong>{step.title}</strong>
            {!compact && <small>{step.detail}</small>}
          </span>
          {!compact && step.current && (
            <span className="current-step-label" aria-hidden="true">
              Current
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

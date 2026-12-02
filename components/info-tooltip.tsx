"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

export function InfoTooltip({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const wasOpen = useRef(false);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 12, width: 280 });

  function clearHide() {
    clearTimeout(hideTimer.current);
  }
  function show() {
    clearHide();
    setOpen(true);
  }
  function hideLater() {
    clearHide();
    if (document.activeElement === trigger.current) return;
    hideTimer.current = setTimeout(() => setOpen(false), 140);
  }

  useEffect(() => () => clearTimeout(hideTimer.current), []);

  useLayoutEffect(() => {
    if (!open) return;
    function place() {
      const anchor = trigger.current?.getBoundingClientRect();
      if (!anchor) return;
      if (anchor.bottom < 0 || anchor.top > window.innerHeight) {
        setOpen(false);
        return;
      }
      const width = Math.min(280, window.innerWidth - 24);
      const height = bubble.current?.getBoundingClientRect().height ?? 80;
      const left = Math.max(
        12,
        Math.min(anchor.right - width, window.innerWidth - width - 12),
      );
      const top =
        anchor.bottom + height + 8 <= window.innerHeight - 12
          ? anchor.bottom + 8
          : Math.max(12, anchor.top - height - 8);
      setPosition({ top, left, width });
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        clearHide();
        setOpen(false);
      }
    }
    function onOutside(event: PointerEvent) {
      const target = event.target as Node;
      if (
        !trigger.current?.contains(target) &&
        !bubble.current?.contains(target)
      ) {
        clearHide();
        setOpen(false);
      }
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onOutside);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onOutside);
    };
  }, [open]);

  return (
    <span
      className="info-tooltip-anchor"
      onMouseEnter={show}
      onMouseLeave={hideLater}
    >
      <button
        ref={trigger}
        type="button"
        className="info-trigger"
        aria-label={label}
        aria-describedby={open ? id : undefined}
        onFocus={show}
        onBlur={() => {
          clearHide();
          setOpen(false);
        }}
        onPointerDown={() => {
          wasOpen.current = open;
        }}
        onClick={(event) => {
          clearHide();
          setOpen(event.detail === 0 ? !open : !wasOpen.current);
        }}
      >
        <svg
          aria-hidden="true"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M9.6 9a2.5 2.5 0 0 1 4.8 1c0 1.7-2.4 1.8-2.4 3.5M12 17h.01" />
        </svg>
      </button>
      {open &&
        createPortal(
          <div
            ref={bubble}
            id={id}
            role="tooltip"
            className="info-tooltip"
            style={position}
            onMouseEnter={show}
            onMouseLeave={hideLater}
          >
            {children}
          </div>,
          document.body,
        )}
    </span>
  );
}

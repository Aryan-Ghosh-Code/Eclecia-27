"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { GoldActionButton } from "@/components/common/GoldButton";

/** Shown once per browser session, the first time an event page opens. */
const SEEN_KEY = "eclecia_reg_guide_seen";
/** Any part of the page can bring the guide back (the registration card's "How it works" link). */
const OPEN_EVENT = "eclecia:open-reg-guide";

export function openRegistrationGuide() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

type Step = { title: string; points: ReactNode[]; flow?: string[] };

/** What a visitor needs to know before registering, in the order they'll do it. */
const STEPS: Step[] = [
  {
    title: "Sign in and complete your profile",
    points: [
      "Sign in, or create an account with your email. One account per person.",
      "Add your full name, phone and college. You can't register without them.",
      "Your profile dashboard holds your events, teams, payment status and entry pass.",
    ],
  },
  {
    title: "Register",
    points: [
      <>
        <strong>Solo:</strong> press Register, then Confirm.
      </>,
      <>
        <strong>Team:</strong> one person creates the team and becomes its leader, then shares the team code (<code>ECL-…</code>). Others join with it.
      </>,
      "Each event sets its team size; a team competes once it reaches the minimum.",
      "One registration per event, solo or in one team. Referral codes are optional.",
    ],
  },
  {
    title: "Your registration ID",
    points: [
      <>
        Every registration gets one (<code>REG-…</code>): on the event page, your profile and the confirmation email.
      </>,
      "For teams, only the leader's ID is used to pay.",
    ],
  },
  {
    title: "Pay the fee (paid events)",
    flow: ["Press Pay now", "Enter your registration ID", "Check details and pay"],
    points: [
      "Solo: you pay. Team: the leader pays once for everyone.",
      "Your details (and your team's) fill in from your ID on the payment page.",
      "Member IDs won't work there. Free events need no payment.",
      "Confirmation takes 24 to 48 hours. Until then it shows “Yet to be verified” on your profile.",
      "Don't pay twice. If it shows “Payment failed”, press Pay now again.",
    ],
  },
  {
    title: "Changes",
    points: [
      "Withdraw a solo registration until its fee is verified.",
      "Members can leave until the team has paid; leaders rename the team and remove members from the profile.",
      "A team is locked once its payment is verified.",
    ],
  },
  {
    title: "On the day",
    points: [
      "Show the QR code from your profile's entry pass at the gate.",
      "The pass covers your registered events, not the artist performance nights.",
      "Watch each event's notices for timing and venue changes.",
    ],
  },
];

/**
 * How registration and payment work, for the event pages. Opens on its own the first time an
 * event page is visited in a session (after the first screen has settled); the first time, it
 * asks the visitor to read to the end and tick the box before closing, as the registration
 * rules on other fest sites do. Reopened from the registration card, it closes freely.
 */
export function RegistrationGuide() {
  const [open, setOpen] = useState(false);
  const [mustConfirm, setMustConfirm] = useState(false);
  const [atEnd, setAtEnd] = useState(false);
  const [ticked, setTicked] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  // Closing plays the card's exit (fade, sink, soft blur) before unmounting.
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef(0);

  // First visit this session: open once the site's loader or the page-change curtain has gone and
  // the page's own entrance has played.
  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem(SEEN_KEY) === "1";
    } catch {}
    if (seen) return;
    const covered = () => Boolean(document.querySelector('.site-loader:not(.is-exit), .route-curtain:not([data-state="opening"])'));
    let timer = 0;
    const wait = () => {
      timer = window.setTimeout(
        covered()
          ? wait
          : () => {
              setMustConfirm(true);
              setOpen(true);
            },
        covered() ? 300 : 1800,
      );
    };
    wait();
    return () => window.clearTimeout(timer);
  }, []);

  // Reopened on request: free to close.
  useEffect(() => {
    const reopen = () => {
      window.clearTimeout(closeTimer.current);
      setClosing(false);
      setMustConfirm(false);
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, reopen);
    return () => window.removeEventListener(OPEN_EVENT, reopen);
  }, []);

  const close = useCallback(() => {
    try {
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {}
    const finish = () => {
      setOpen(false);
      setClosing(false);
      setAtEnd(false);
      setTicked(false);
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return finish();
    setClosing(true);
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(finish, 380);
  }, []);

  // While open: no page scroll behind it; Escape closes when closing is allowed.
  useEffect(() => {
    if (!open) return;
    // Lock <html> too: globals clip html's overflow-x, so body's overflow no longer
    // reaches the viewport and locking body alone leaves the page scrolling.
    const root = document.documentElement;
    const before = document.body.style.overflow;
    const beforeRoot = root.style.overflow;
    document.body.style.overflow = "hidden";
    root.style.overflow = "hidden";
    const el = scroller.current;
    if (el && el.scrollHeight <= el.clientHeight + 20) setAtEnd(true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !mustConfirm) close();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = before;
      root.style.overflow = beforeRoot;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, mustConfirm, close]);

  // Eased wheel scrolling inside the guide. Touch keeps the device's own
  // momentum; reduced motion keeps the browser default.
  useEffect(() => {
    const el = scroller.current;
    if (!open || !el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let target = el.scrollTop;
    let frame = 0;
    const max = () => el.scrollHeight - el.clientHeight;
    const step = () => {
      const diff = target - el.scrollTop;
      if (Math.abs(diff) < 0.5) {
        el.scrollTop = target;
        frame = 0;
        return;
      }
      el.scrollTop += diff * 0.14;
      frame = requestAnimationFrame(step);
    };
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return; // pinch zoom
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1;
      if (!frame) target = el.scrollTop; // resync after scrollbar drags or keys
      target = Math.max(0, Math.min(max(), target + e.deltaY * unit));
      if (!frame) frame = requestAnimationFrame(step);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      cancelAnimationFrame(frame);
    };
  }, [open]);

  if (!open) return null;

  const onScroll = () => {
    const el = scroller.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight <= 24) setAtEnd(true);
  };
  const canClose = !mustConfirm || (atEnd && ticked);

  return (
    <div className="ev-guide" data-state={closing ? "closing" : "open"} role="dialog" aria-modal="true" aria-labelledby="ev-guide-title">
      <div className="ev-guide-backdrop" onClick={canClose ? close : undefined} />
      <div className="ev-guide-card">
        <header className="ev-guide-head">
          <p className="ev-guide-kicker">Before you register</p>
          <h2 id="ev-guide-title" className="ev-guide-title">
            How registration and payment work
          </h2>
          {!mustConfirm && (
            <button type="button" className="ev-guide-x" onClick={close} aria-label="Close">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          )}
        </header>

        <div ref={scroller} onScroll={onScroll} className="ev-guide-body">
          <ol className="ev-guide-steps">
            {STEPS.map((s, i) => (
              <li key={s.title} className="ev-guide-step">
                <span className="ev-guide-num" aria-hidden>
                  {i + 1}
                </span>
                <div className="min-w-0">
                  <h3 className="ev-guide-step-title">{s.title}</h3>
                  {s.flow && (
                    <ol className="ev-guide-flow" aria-label="Paying, in three steps">
                      {s.flow.map((f, n) => (
                        <li key={f}>
                          <span aria-hidden>{n + 1}</span>
                          {f}
                        </li>
                      ))}
                    </ol>
                  )}
                  <ul className="ev-guide-points">
                    {s.points.map((p, n) => (
                      <li key={n}>{p}</li>
                    ))}
                  </ul>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <footer className="ev-guide-foot">
          {mustConfirm && !atEnd && (
            <p className="ev-guide-hint" aria-live="polite">
              Scroll to the end to continue
            </p>
          )}
          {mustConfirm && atEnd && (
            <label className="ev-guide-check">
              <input type="checkbox" checked={ticked} onChange={(e) => setTicked(e.target.checked)} />
              <span>I&apos;ve read how registration and payment work.</span>
            </label>
          )}
          <GoldActionButton onClick={canClose ? close : undefined} disabled={!canClose} className="disabled:pointer-events-none disabled:opacity-40">
            {mustConfirm ? "I understand" : "Close"}
          </GoldActionButton>
        </footer>
      </div>
    </div>
  );
}

/**
 * A way back to the guide after its first showing: `card` sits under the
 * registration card, `hero` joins the laptop hero's jump links.
 */
export function RegistrationGuideLink({ variant = "card" }: { variant?: "card" | "hero" }) {
  if (variant === "hero") {
    return (
      <button type="button" onClick={openRegistrationGuide}>
        How to register
      </button>
    );
  }
  return (
    <button type="button" className="ev-guide-link" onClick={openRegistrationGuide}>
      How registration and payment work
    </button>
  );
}

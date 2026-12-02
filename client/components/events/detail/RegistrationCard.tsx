"use client";

import { useState, useEffect, useId, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { GoldActionButton, GoldButton } from "@/components/common/GoldButton";
import { ASSETS } from "@/constants/assets";
import { entryOf, formatOf } from "@/lib/event-format";
import { RegistrationGuideLink } from "./RegistrationGuide";
import type { EventPageData } from "@/lib/event-page";

type Props = Pick<EventPageData, "event" | "viewer"> & {
  /** Results are published: the event is over, so a closed card says so instead of "opening soon". */
  ended?: boolean;
};
type Message = { tone: "error" | "success"; text: string } | null;

/** Registration panel: every state from "sign in" to "you're in, here's your team". */
export function RegistrationCard({ event, viewer, ended = false }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const [refCode, setRefCode] = useState<string>(() => {
    const queryRef = searchParams.get("ref") || searchParams.get("refCode");
    if (queryRef) {
      const code = queryRef.trim().toUpperCase();
      try {
        sessionStorage.setItem("eclecia_ambassador_ref", code);
        localStorage.setItem("eclecia_ambassador_ref", code);
      } catch {}
      return code;
    }
    try {
      const stored =
        sessionStorage.getItem("eclecia_ambassador_ref") ||
        localStorage.getItem("eclecia_ambassador_ref");
      return stored ? stored.trim().toUpperCase() : "";
    } catch {
      return "";
    }
  });
  const here = `/events/${event.slug}`;

  // Keep storage in sync if query param changes later
  useEffect(() => {
    const queryRef = searchParams.get("ref") || searchParams.get("refCode");
    if (queryRef) {
      const code = queryRef.trim().toUpperCase();
      const timer = setTimeout(() => {
        setRefCode(code);
      }, 0);
      try {
        sessionStorage.setItem("eclecia_ambassador_ref", code);
        localStorage.setItem("eclecia_ambassador_ref", code);
      } catch {}
      return () => clearTimeout(timer);
    }
  }, [searchParams]);

  /** Calls a registration route; routes the visitor to sign-in / profile when the API says so. */
  const call = async (url: string, method: "POST" | "PATCH", body?: object) => {
    setBusy(true);
    setMessage(null);
    try {
      const payload = body ? { ...body, ...(refCode ? { refCode } : {}) } : (refCode ? { refCode } : undefined);
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: payload ? JSON.stringify(payload) : undefined,
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string; code?: string };
      if (data.code === "UNAUTHENTICATED") return router.push(`/login?callbackUrl=${encodeURIComponent(here)}`);
      if (data.code === "PROFILE_INCOMPLETE") return router.push(`/profile?returnTo=${encodeURIComponent(here)}`);
      if (!res.ok) {
        setMessage({ tone: "error", text: data.error ?? "Something went wrong. Please try again." });
        return false;
      }
      setMessage({ tone: "success", text: data.message ?? "Done." });
      router.refresh();
      return true;
    } catch {
      setMessage({ tone: "error", text: "Network hiccup. Please try again." });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const { registration, team } = viewer;
  const entry = entryOf(event);
  // Signed in, profile done, open, not registered yet: the register / team forms show.
  const canRegister = !registration && event.isActive && viewer.signedIn && viewer.profileComplete;
  const referral = canRegister ? <ReferralField code={refCode} onChange={setRefCode} /> : null;

  // The heading names where the visitor stands, so the body never repeats it.
  const [kicker, title] = registration
    ? team
      ? ["Your constellation", team.name || "Your team"]
      : ["Registration", "You\u2019re registered"]
    : !event.isActive
      ? ["Registration", ended ? "Registrations have closed" : "Registrations open soon"]
      : !viewer.signedIn
        ? ["Registration", "Take your place on stage"]
        : !viewer.profileComplete
          ? ["Registration", "One step from the stage"]
          : event.isTeamEvent
            ? ["Registration", "Gather your constellation"]
            : ["Registration", "Claim your place on stage"];

  let body: ReactNode;
  if (registration) {
    body = team ? (
      <TeamPanel event={event} team={team} registrationCode={registration.code} busy={busy} onLeave={() => call(`/api/registration/team/leave/${team.id}`, "POST")} />
    ) : (
      <SoloRegistered
        event={event}
        verified={registration.verified}
        registrationCode={registration.code}
        busy={busy}
        onWithdraw={() => call(`/api/registration/my-events/de-register/${registration.id}`, "PATCH")}
      />
    );
  } else if (!event.isActive) {
    body = (
      ended ? (
        <Status>This event is over. The results are posted on this page.</Status>
      ) : (
        <Status>
          Keep an eye on the notices on this page: the opening date, fee and slots are posted there first.
        </Status>
      )
    );
  } else if (!viewer.signedIn) {
    body = (
      <div className="flex flex-col items-center gap-5 text-center">
        <p className="text-[15px] leading-relaxed text-parchment/75">
          Taking part needs an Eclecia account. Sign in and you&apos;ll land straight back on this page.
        </p>
        <GoldButton href={`/login?callbackUrl=${encodeURIComponent(here)}`}>Sign in to register</GoldButton>
      </div>
    );
  } else if (!viewer.profileComplete) {
    body = (
      <div className="flex flex-col items-center gap-5 text-center">
        <p className="text-[15px] leading-relaxed text-parchment/75">
          Coordinators need your full name, phone and college. Finish your profile, then come back here.
        </p>
        <GoldButton href={`/profile?returnTo=${encodeURIComponent(here)}`}>Complete profile</GoldButton>
      </div>
    );
  } else if (event.isTeamEvent) {
    body = (
      <TeamForms
        event={event}
        busy={busy}
        referral={referral}
        onCreate={(teamName) => call(`/api/registration/team/create/${event.slug}`, "POST", { teamName })}
        onJoin={(teamCode) => call(`/api/registration/team/join/${event.slug}`, "POST", { teamCode })}
      />
    );
  } else {
    body = (
      <SoloRegister
        event={event}
        busy={busy}
        referral={referral}
        onRegister={() => call(`/api/registration/solo/${event.slug}`, "POST")}
      />
    );
  }

  return (
    <section id="register" className="ev-card" aria-labelledby="register-heading">
      {/* A small sun riding an orbit across the top of the card. */}
      <span className="ev-card-sky" aria-hidden>
        <svg viewBox="0 0 400 64" preserveAspectRatio="none" className="ev-card-arc">
          <defs>
            <linearGradient id="ev-arc-fade" x1="0" x2="1">
              <stop offset="0" stopColor="#d9a441" stopOpacity="0" />
              <stop offset="0.5" stopColor="#d9a441" stopOpacity="0.55" />
              <stop offset="1" stopColor="#d9a441" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d="M0 62 Q200 -4 400 62" fill="none" stroke="url(#ev-arc-fade)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        </svg>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="ev-card-sun" src={ASSETS.cloudinary.minisun} alt="" draggable={false} />
      </span>
      <header className="ev-reg-head">
        <p className="ev-reg-kicker">{kicker}</p>
        <h2 id="register-heading" className="ev-reg-title">
          {title}
        </h2>
        {/* A team sees its own size; everyone else sees the fee and the format. */}
        <p className="ev-reg-terms">
          {registration && team ? (
            <>
              <span>
                {team.members.length} of {event.maxMembers} members
              </span>
              {team.isLeader && <span>You lead</span>}
            </>
          ) : (
            <>
              <span>{entry.note ? `${entry.value} ${entry.note}` : "Free entry"}</span>
              <span>{formatOf(event)}</span>
            </>
          )}
        </p>
      </header>
      {message && (
        <p role={message.tone === "error" ? "alert" : "status"} className="ev-reg-message" data-tone={message.tone}>
          {message.text}
        </p>
      )}
      {/* Before they can register (signed out, profile, closed): show that the referral is remembered.
          Once they can, the editable field sits above the register button instead. */}
      {!viewer.registration && refCode && !canRegister && (
        <p className="ev-reg-ref">
          <span className="ev-field-label">Ambassador referral</span>
          <span className="ev-reg-ref-code">{refCode}</span>
        </p>
      )}
      {body}
      <RegistrationGuideLink />
    </section>
  );
}

/**
 * Optional campus-ambassador code, sent with the register / team requests
 * (the routes ignore codes that don't exist). A code from a ?ref= link is
 * already filled in; otherwise it stays folded away behind one line.
 */
function ReferralField({ code, onChange }: { code: string; onChange: (code: string) => void }) {
  const [editing, setEditing] = useState(false);
  const inputId = useId();

  if (!editing) {
    return (
      <p className="text-center text-[13px] text-parchment/60">
        {code ? (
          <>
            Referral code <span className="ev-reg-ref-code mr-3">{code}</span>
          </>
        ) : null}
        <button type="button" onClick={() => setEditing(true)} className="underline-offset-4 transition-colors hover:text-gold hover:underline">
          {code ? "Change" : "Have a referral code?"}
        </button>
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2 text-left">
      <label htmlFor={inputId} className="ev-field-label">
        Referral code <span className="ev-field-hint">optional</span>
      </label>
      <input
        id={inputId}
        className="ev-input ev-input-code"
        value={code}
        onChange={(e) => onChange(e.target.value.toUpperCase().replace(/\s+/g, ""))}
        placeholder="ECL27-CAP-XXXX"
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
        maxLength={24}
        autoFocus
      />
      <span className="text-[12.5px] leading-snug text-parchment/50">Got one from a campus ambassador? Add it before you register.</span>
    </div>
  );
}

function Status({ children }: { children: ReactNode }) {
  return <p className="text-center text-[14.5px] leading-relaxed text-parchment/65">{children}</p>;
}

/** A status worth acting on (payment, missing members): its name in coloured caps over one plain line. */
function Note({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ev-note">
      <p className="ev-note-label">{label}</p>
      <p className="ev-note-text">{children}</p>
    </div>
  );
}

/** Two-step: the first press asks, the second registers. */
function SoloRegister({
  event,
  busy,
  referral,
  onRegister,
}: {
  event: Props["event"];
  busy: boolean;
  referral?: ReactNode;
  onRegister: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <p className="text-[15px] leading-relaxed text-parchment/75">
        {confirming
          ? `Register for ${event.name}? You can withdraw later from this page${event.isPaidEvent ? " until your fee is verified" : ""}.`
          : "Solo event: one press and your seat is booked."}
      </p>
      {referral && <div className="w-full">{referral}</div>}
      <div className="mt-1 flex items-center gap-6">
        <GoldActionButton onClick={confirming ? onRegister : () => setConfirming(true)} disabled={busy} className="disabled:pointer-events-none disabled:opacity-50">
          {busy ? "One moment…" : confirming ? "Confirm" : "Register"}
        </GoldActionButton>
        {confirming && !busy && (
          <button type="button" onClick={() => setConfirming(false)} className="text-[13px] text-parchment/60 underline-offset-4 hover:text-gold hover:underline">
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

/** A code to copy (team code, registration ID): small caps label over the code, no box. The letters hop once when copied. */
function SkyCode({ label, code }: { label: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {}
  };
  const dash = code.indexOf("-");
  return (
    <button type="button" onClick={copy} className="ev-code" data-copied={copied || undefined} aria-label={`Copy ${label}: ${code}`}>
      <span className="ev-code-label">{label}</span>
      <span className="ev-code-line">
        <span className="ev-code-chars">
          {[...code].map((c, i) => (
            <span key={i} data-prefix={dash > 0 && i <= dash ? "" : undefined} style={{ "--i": i } as CSSProperties}>
              {c}
            </span>
          ))}
        </span>
        <svg viewBox="0 0 24 24" className="ev-code-icon" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          {copied ? (
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          ) : (
            <>
              <rect x="8.5" y="8.5" width="11" height="11" rx="1.5" />
              <path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" />
            </>
          )}
        </svg>
      </span>
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied" : ""}
      </span>
    </button>
  );
}

function SoloRegistered({
  event,
  verified,
  registrationCode,
  busy,
  onWithdraw,
}: {
  event: Props["event"];
  verified: boolean;
  registrationCode: string;
  busy: boolean;
  onWithdraw: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const pending = event.isPaidEvent && !verified;
  const canWithdraw = !(event.isPaidEvent && verified);
  return (
    <div className="text-center">
      {pending ? (
        <Note label="Payment pending">Pay the ₹{event.fees} fee with your registration ID below. Your seat is confirmed once it&apos;s verified.</Note>
      ) : (
        <p className="text-[14.5px] leading-relaxed text-parchment/70">See you at the event. Updates will appear in the notices on this page.</p>
      )}
      {registrationCode && (
        <div className="ev-codes" data-single="">
          <SkyCode label={pending ? "Pay with this registration ID" : "Registration ID"} code={registrationCode} />
        </div>
      )}
      {canWithdraw && (
        <div className="mt-6 flex items-center justify-center gap-5 text-[13px]">
          {confirming ? (
            <>
              <button type="button" disabled={busy} onClick={onWithdraw} className="text-red-200 underline underline-offset-4 disabled:opacity-50">
                {busy ? "Withdrawing…" : "Yes, withdraw"}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className="text-parchment/60 hover:text-gold">
                Keep my seat
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className="text-parchment/55 underline-offset-4 hover:text-gold hover:underline">
              Withdraw registration
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function TeamForms({
  event,
  busy,
  referral,
  onCreate,
  onJoin,
}: {
  event: Props["event"];
  busy: boolean;
  referral?: ReactNode;
  onCreate: (teamName: string) => void;
  onJoin: (teamCode: string) => void;
}) {
  const [tab, setTab] = useState<"create" | "join">("create");
  const [teamName, setTeamName] = useState("");
  const [teamCode, setTeamCode] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (tab === "create") onCreate(teamName.trim());
    else onJoin(teamCode.trim().toUpperCase());
  };

  return (
    <div>
      <p className="mb-6 text-center text-[14.5px] leading-relaxed text-parchment/70">
        Teams of {event.minMembers === event.maxMembers ? event.maxMembers : `${event.minMembers}–${event.maxMembers}`}. One
        person creates the team and shares its code; everyone else joins with it.
      </p>
      <div role="tablist" className="ev-switch">
        {(["create", "join"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className="ev-tab"
          >
            {t === "create" ? "Create team" : "Join team"}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="mt-6 flex flex-col gap-5">
        {tab === "create" ? (
          <label className="flex flex-col gap-2">
            <span className="ev-field-label">Team name</span>
            <input className="ev-input" value={teamName} onChange={(e) => setTeamName(e.target.value)} maxLength={40} placeholder="e.g. Midnight Raga" />
          </label>
        ) : (
          <label className="flex flex-col gap-2">
            <span className="ev-field-label">Team code</span>
            <input
              className="ev-input ev-input-code"
              value={teamCode}
              onChange={(e) => setTeamCode(e.target.value)}
              placeholder="ECL-XXXXXXXX"
              autoCapitalize="characters"
              spellCheck={false}
            />
          </label>
        )}
        {referral}
        <div className="mt-1 flex justify-center">
          <GoldActionButton
            type="submit"
            disabled={busy || (tab === "create" ? teamName.trim().length < 2 : !teamCode.trim())}
            className="disabled:pointer-events-none disabled:opacity-50"
          >
            {busy ? "One moment…" : tab === "create" ? "Create team" : "Join team"}
          </GoldActionButton>
        </div>
      </form>
    </div>
  );
}

function TeamPanel({
  event,
  team,
  registrationCode,
  busy,
  onLeave,
}: {
  event: Props["event"];
  team: NonNullable<Props["viewer"]["team"]>;
  registrationCode: string;
  busy: boolean;
  onLeave: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const size = team.members.length;
  const short = event.minMembers - size;
  const pending = event.isPaidEvent && team.paymentStatus !== "completed";
  const locked = team.paymentStatus === "completed";
  const soloLeader = team.isLeader && size === 1;

  return (
    <div className="ev-team">
      <div className="ev-codes">
        {team.isLeader && registrationCode && <SkyCode label={pending ? "Pay with this registration ID" : "Registration ID"} code={registrationCode} />}
        <SkyCode label="Team code" code={team.code} />
      </div>

      {short > 0 && (
        <Note label={short === 1 ? "1 more member needed" : `${short} more members needed`}>Share the team code so they can join.</Note>
      )}
      {pending && (
        <Note label="Payment pending">
          {team.isLeader
            ? `Pay the team's ₹${event.fees} fee with your registration ID. Everyone's seat is confirmed once it's verified.`
            : `Your team leader pays the team's ₹${event.fees} fee with their registration ID.`}
        </Note>
      )}

      <p className="ev-crew-title">Members</p>
      <ol className="ev-roster">
        {team.members.map((m, i) => (
          <li key={m.id} className="ev-member">
            <span className="ev-member-no" aria-hidden>
              {i + 1}
            </span>
            <span className="min-w-0">
              <span className="ev-member-name" title={m.name}>
                {m.name}
              </span>
              {(m.isLeader || m.isYou) && (
                <span className="ev-member-tags">
                  {m.isLeader && <span>Leader</span>}
                  {m.isYou && <span>You</span>}
                </span>
              )}
            </span>
          </li>
        ))}
      </ol>

      {!locked && (team.isLeader ? soloLeader : true) && (
        <div className="mt-7 flex items-center justify-center gap-5 text-[13px]">
          {confirming ? (
            <>
              <button type="button" disabled={busy} onClick={onLeave} className="text-red-200 underline underline-offset-4 disabled:opacity-50">
                {busy ? "One moment…" : soloLeader ? "Yes, disband" : "Yes, leave"}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className="text-parchment/60 hover:text-gold">
                Stay
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className="text-parchment/55 underline-offset-4 hover:text-gold hover:underline">
              {soloLeader ? "Disband team" : "Leave team"}
            </button>
          )}
        </div>
      )}
      {team.isLeader && size > 1 && (
        <p className="mt-6 text-center text-[13px] text-parchment/55">
          Rename the team or remove members from{" "}
          <a href="/profile" className="text-gold underline-offset-4 hover:underline">
            your profile
          </a>
          .
        </p>
      )}
    </div>
  );
}

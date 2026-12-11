"use client";

import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import { flushSync } from "react-dom";
import { useAuth } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import {
  BUYING_TIMELINES,
  SIGNED_IN,
  SIGN_IN_CLOSED,
  signInOpen,
  signInProblems,
  type BuyingTimeline,
  type SignInBox,
  type SignInForm,
} from "../../../convex/lib/openHouseSignIn";
import { VISITOR_LIMITS, utcDay } from "../../../convex/lib/openHouseVisits";
import { consentPageDetails } from "@/components/portal/sms-consent-checkbox";
import { BotChallenge } from "@/components/shared/bot-challenge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { reloadPage } from "@/lib/open-page";
import { callPublic, type PublicAnswer } from "@/lib/public-endpoint";

const CARD = "rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-8";
const UNAVAILABLE = "This open house link is unavailable.";
/** On the agent's tablet, how long "you are signed in" stays before the page is ready for the next person. */
export const NEXT_PERSON_MS = 15_000;
/** On the agent's tablet, how long a half-filled form nobody touches stays, and how long before that they are warned. */
export const IDLE_MS = 90_000;
export const IDLE_WARNING_MS = 20_000;
/** How long the page may load before a visitor is told what to do instead. */
export const SLOW_MS = 10_000;
/** How long a sign-in may take to be answered. Past it, it may or may not have arrived: sending it again is safe. */
export const SEND_MS = 20_000;
const SEND_SLOW = "This is taking too long. Please try again, or give your name to the agent at the open house.";

const TIMELINE_LABELS: Record<BuyingTimeline, string> = {
  immediately: "Right away",
  "1-3 months": "In 1 to 3 months",
  "3-6 months": "In 3 to 6 months",
  "6-12 months": "In 6 to 12 months",
  "just looking": "Just looking",
};

/** A name no other filled-in form has, so a second sending of this one is known for what it is. Says nothing of anyone. */
const newFormKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");

/**
 * The public sign-in page of one open house. Many people use it one after another on the same device, so what one
 * typed never reaches the next: the form is made anew for each person, and is emptied when the page is left, before
 * the browser keeps a copy of it to come back to. What it says never depends on whether the agent knows the visitor.
 */
export function OpenHouseSignIn({ code, tablet = false }: { code: string; tablet?: boolean }) {
  const page = useQuery(api.openHouseSignIn.page, { code });
  const { isSignedIn } = useAuth();
  /**
   * Whose turn it is: a new `person` is a new, empty form. `begun` once anything is filled in on it, `signedIn` once
   * they are thanked; both only ever start again with the next person.
   */
  const [{ person, signedIn }, setTurn] = useState({ person: 0, begun: false, signedIn: false });
  const [now, setNow] = useState(() => Date.now());

  const next = useCallback(() => setTurn((turn) => ({ person: turn.person + 1, begun: false, signedIn: false })), []);
  const begin = useCallback(() => setTurn((turn) => (turn.begun ? turn : { ...turn, begun: true })), []);
  /**
   * `who` was signed in. An answer that lands after the form went to the next person says nothing to them. On a
   * visitor's own phone there is no next person while the form is untouched: they left while it was being sent, so
   * the thank-you is theirs.
   */
  const thank = (who: number) =>
    setTurn((turn) => (turn.person === who || (!tablet && !turn.begun) ? { ...turn, signedIn: true } : turn));

  useEffect(() => {
    // On a visitor's own phone it stays: an empty form would look as if it had not gone through.
    if (!signedIn || !tablet) return;
    const timer = setTimeout(next, NEXT_PERSON_MS);
    return () => clearTimeout(timer);
  }, [signedIn, tablet, next]);

  useEffect(() => {
    // Nothing anyone typed is left once they are signed in, so the thank-you can stay.
    if (signedIn) return;
    // At once, not at the next drawing: the browser keeps the page as it is when this returns.
    const left = () => flushSync(next);
    window.addEventListener("pagehide", left);
    return () => window.removeEventListener("pagehide", left);
  }, [signedIn, next]);

  // A page left open on a tablet opens, and closes, by itself.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  if (page === undefined) return <Loading />;
  if (page === null) {
    return (
      <div className={CARD}>
        <h1 className="text-2xl">{UNAVAILABLE}</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">Please give your name to the agent at the open house.</p>
      </div>
    );
  }

  return (
    <>
      <header className="mb-6">
        <p className="text-sm text-muted-foreground">Open house, {page.day}</p>
        <h1 className="mt-1 break-words text-2xl">{page.address}</h1>
        <p className="mt-2 text-sm">{page.agentName && page.agentName !== page.company ? `${page.agentName}, ${page.company}` : page.company}</p>
      </header>
      {tablet && isSignedIn ? (
        <p role="alert" className="mb-5 rounded-lg bg-warning-container px-4 py-3 text-sm leading-6 text-warning">
          For the agent: you are signed in to your account in this browser. Before visitors use this tablet, open this page in a private
          window, so nobody can get to your account from here.
        </p>
      ) : null}
      {signedIn ? (
        <div className={CARD}>
          <p role="status" className="font-display text-2xl">{SIGNED_IN}</p>
          <Button
            size="lg"
            variant="outline"
            className="mt-6 h-12 w-full"
            onClick={() => {
              flushSync(next);
              document.getElementById("visitor-name")?.focus();
            }}
          >
            Sign in the next person
          </Button>
        </div>
      ) : !signInOpen(page.openHouseOn, now) ? (
        <div className={CARD}>
          <p className="font-display text-xl">{page.openHouseOn > utcDay(now) ? `Sign-in is not open yet. This open house is on ${page.day}.` : SIGN_IN_CLOSED}</p>
        </div>
      ) : !process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ? (
        // No bot check is set up, so no sign-in can go through: no form that only looks as if one could.
        <div className={CARD}>
          <p className="font-display text-xl">Online sign-in is not available right now.</p>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">Please give your name to the agent at the open house.</p>
        </div>
      ) : (
        <PersonForm
          key={person}
          code={code}
          tablet={tablet}
          emailWording={page.emailWording}
          textingWording={page.textingWording}
          onBegun={begin}
          onSignedIn={() => thank(person)}
          onLeft={next}
        />
      )}
    </>
  );
}

/** While the page is fetched; after a while with no answer (no internet, usually), what to do instead of waiting. */
function Loading() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!slow) return <p role="status" className="text-sm text-muted-foreground">Loading…</p>;
  return (
    <div className={CARD}>
      <p role="alert" className="text-sm leading-6">This page is taking too long to load. Check the internet connection and try again, or give your name to the agent at the open house.</p>
      <Button size="lg" variant="outline" className="mt-6 h-12 w-full" onClick={reloadPage}>Try again</Button>
    </div>
  );
}

/**
 * On the agent's tablet: a form nobody has touched for IDLE_MS is emptied, so a visitor who walked away leaves nothing
 * for the next one to read. True in the last part of that time, while it is announced. Not watched while it is being
 * sent: then they are waiting for the answer, which comes well before (SEND_MS), and the time starts again after it.
 */
function useLeftAlone(watching: boolean, onLeft: () => void): boolean {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (!watching) return;
    let warning: ReturnType<typeof setTimeout>;
    let emptying: ReturnType<typeof setTimeout>;
    let touchedAt = 0;
    const touched = () => {
      clearTimeout(warning);
      clearTimeout(emptying);
      setLeaving(false);
      touchedAt = Date.now();
      warning = setTimeout(() => setLeaving(true), IDLE_MS - IDLE_WARNING_MS);
      emptying = setTimeout(onLeft, IDLE_MS);
    };
    // A tablet's timers stand still while its screen is off: what was left is gone as soon as it is on again.
    const shown = () => {
      if (document.visibilityState === "visible" && Date.now() - touchedAt >= IDLE_MS) onLeft();
    };
    const touches = ["pointerdown", "keydown", "input"] as const;
    for (const touch of touches) document.addEventListener(touch, touched, true);
    document.addEventListener("visibilitychange", shown);
    touched();
    return () => {
      clearTimeout(warning);
      clearTimeout(emptying);
      for (const touch of touches) document.removeEventListener(touch, touched, true);
      document.removeEventListener("visibilitychange", shown);
      setLeaving(false);
    };
  }, [watching, onLeft]);
  return leaving;
}

function PersonForm({
  code,
  tablet,
  emailWording,
  textingWording,
  onBegun,
  onSignedIn,
  onLeft,
}: {
  code: string;
  tablet: boolean;
  emailWording: string;
  textingWording: string;
  /** Something was filled in. */
  onBegun: () => void;
  onSignedIn: () => void;
  /** They walked away from the tablet with the form half filled. */
  onLeft: () => void;
}) {
  const [form, setForm] = useState<SignInForm>({ name: "", email: "", phone: "" });
  const [timeline, setTimeline] = useState("");
  const [preApproved, setPreApproved] = useState(false);
  const [emailTick, setEmailTick] = useState(false);
  const [smsTick, setSmsTick] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  /** What was wrong when they last pressed Sign in; a box's line goes as soon as it is typed in again. */
  const [problems, setProblems] = useState<Partial<Record<SignInBox, string>>>({});
  const [refused, setRefused] = useState("");
  const [sending, setSending] = useState(false);
  const [token, setToken] = useState("");
  const [attempt, setAttempt] = useState(0);
  const used =
    Boolean(form.name || form.email || form.phone || timeline || preApproved || emailTick || smsTick || refused) || Object.values(problems).some(Boolean);
  const leaving = useLeftAlone(tablet && used && !sending, onLeft);
  useEffect(() => {
    if (used) onBegun();
  }, [used, onBegun]);
  /** Whether this person's form is still the one on the page, and the time limit of what it is sending. */
  const here = useRef(false);
  const limit = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** This form's own key and how many times it was sent: the latest sending is what they agreed to, whichever arrives last. */
  const sendings = useRef({ key: "", press: 0 });
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      clearTimeout(limit.current);
    };
  }, []);

  const type = (box: SignInBox, value: string) => {
    setForm((current) => ({ ...current, [box]: value }));
    // "One of the two" is said under the email: a phone number answers it too.
    setProblems((current) => ({ ...current, [box]: undefined, ...(box === "phone" ? { email: undefined } : {}) }));
    setRefused("");
  };

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (sending || !token) return;
    const wrong = signInProblems(form);
    setProblems(wrong);
    setRefused("");
    const first = (["name", "email", "phone"] as const).find((box) => wrong[box]);
    if (first) {
      document.getElementById(`visitor-${first}`)?.focus();
      return;
    }
    setSending(true);
    // A box counts only with the address or number it is about.
    const agreedToEmail = emailTick && form.email.trim() !== "";
    const agreedToTexts = smsTick && form.phone.trim() !== "";
    const sentAt = Date.now();
    sendings.current = { key: sendings.current.key || newFormKey(), press: sendings.current.press + 1 };
    // With no answer in SEND_MS it is a refusal, so the button never stays on "Signing in…".
    const tooLong = new Promise<PublicAnswer>((resolve) => {
      limit.current = setTimeout(() => resolve({ ok: false, message: SEND_SLOW }), SEND_MS);
    });
    const sent = callPublic("/public/open-house", {
      code,
      ...form,
      challengeToken: token,
      buyingTimeline: timeline || undefined,
      preApproved,
      marketingConsent: agreedToEmail,
      smsConsent: agreedToTexts,
      // Kept with each agreement, whichever of the two it is: the page it was made on, and the browser.
      ...(agreedToEmail || agreedToTexts ? consentPageDetails() : {}),
      formKey: sendings.current.key,
      formPress: sendings.current.press,
      honeypot: honeypot || undefined,
    });
    const answer = await Promise.race([sent, tooLong]);
    clearTimeout(limit.current);
    if (answer.ok) {
      // Said even when this form is gone: whether anyone is thanked for it is the page's to decide.
      onSignedIn();
      return;
    }
    // A refusal is this person's alone: the form on the page may be the next one's by now.
    if (!here.current) return;
    // This long only when the tablet's screen was off meanwhile: whoever it was has gone.
    if (tablet && Date.now() - sentAt >= IDLE_MS) {
      onLeft();
      return;
    }
    // What was typed stays; the bot check is good for one try only.
    setRefused(answer.message);
    setToken("");
    setAttempt((one) => one + 1);
    setSending(false);
  }

  // While it is being sent nothing on the form can change: what they see there is what was sent, above all what they
  // agreed to. The words can still be read and keep the cursor; a tick box would take a click in a switched-off group,
  // so each is switched off itself.
  /** On a shared tablet the browser must neither offer nor keep what anyone typed; on their own phone it may help. */
  const fills = (what: string): ComponentProps<"input"> =>
    tablet ? { autoComplete: "off", autoCorrect: "off", spellCheck: false } : { autoComplete: what };
  const box = (name: SignInBox, hint?: string) => ({
    id: `visitor-${name}`,
    value: form[name],
    readOnly: sending,
    className: "mt-1.5 h-12 text-base md:text-base",
    "aria-invalid": problems[name] ? true : undefined,
    "aria-describedby": [hint, problems[name] && `visitor-${name}-problem`].filter(Boolean).join(" ") || undefined,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => type(name, event.target.value),
  });
  const problem = (name: SignInBox) =>
    problems[name] ? <p id={`visitor-${name}-problem`} role="alert" className="mt-1.5 text-sm text-destructive">{problems[name]}</p> : null;

  return (
    <form onSubmit={(event) => void submit(event)} noValidate autoComplete={tablet ? "off" : undefined} aria-label="Sign in" className={`relative space-y-5 ${CARD}`}>
      {/* For bots only: a person never sees it, and a browser has no reason to fill it. */}
      <div className="absolute -left-[9999px] opacity-0" aria-hidden="true">
        <label htmlFor="visitor-extra">Leave this empty</label>
        <input id="visitor-extra" type="text" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(event) => setHoneypot(event.target.value)} />
      </div>

      <div>
        <Label htmlFor="visitor-name">Name</Label>
        <Input {...box("name")} {...fills("name")} maxLength={VISITOR_LIMITS.name} />
        {problem("name")}
      </div>
      <div className="space-y-4">
        <p id="visitor-either" className="text-sm text-muted-foreground">Your email or your phone number: one of the two is enough.</p>
        <div>
          <Label htmlFor="visitor-email">Email</Label>
          <Input {...box("email", "visitor-either")} {...fills("email")} type="email" inputMode="email" autoCapitalize="none" maxLength={VISITOR_LIMITS.email} />
          {problem("email")}
        </div>
        <div>
          <Label htmlFor="visitor-phone">Phone</Label>
          <Input {...box("phone", "visitor-either")} {...fills("tel")} type="tel" maxLength={VISITOR_LIMITS.phone} />
          {problem("phone")}
        </div>
      </div>

      <div>
        <Label htmlFor="visitor-timeline">When are you looking to buy? (optional)</Label>
        <NativeSelect
          id="visitor-timeline"
          className="mt-1.5 h-12 text-base"
          autoComplete="off"
          disabled={sending}
          value={timeline}
          onChange={(event) => setTimeline(event.target.value)}
        >
          <option value="">No answer</option>
          {BUYING_TIMELINES.map((one) => <option key={one} value={one}>{TIMELINE_LABELS[one]}</option>)}
        </NativeSelect>
      </div>
      <Tick id="visitor-pre-approved" checked={preApproved} onChange={setPreApproved} disabled={sending}>I am pre-approved for a mortgage.</Tick>

      <fieldset className="space-y-4 border-t border-border pt-5">
        <legend className="sr-only">What you agree to (optional)</legend>
        <p className="text-sm text-muted-foreground">These two are optional. You can sign in without them.</p>
        <Tick id="visitor-email-tick" checked={emailTick} onChange={setEmailTick} disabled={sending} missing={form.email.trim() ? null : "This counts only with your email, above."}>
          {emailWording}
        </Tick>
        <Tick id="visitor-sms-tick" checked={smsTick} onChange={setSmsTick} disabled={sending} missing={form.phone.trim() ? null : "This counts only with your phone number, above."}>
          {textingWording}
        </Tick>
      </fieldset>

      <BotChallenge action="open-house" onToken={setToken} resetKey={attempt} />
      {refused ? <p role="alert" className="rounded-lg bg-error-container p-3 text-sm text-error">{refused}</p> : null}
      <div>
        <Button type="submit" size="lg" className="h-12 w-full" disabled={sending || !token} aria-describedby={!token && !sending ? "visitor-waiting" : undefined}>
          {sending ? "Signing in…" : "Sign in"}
        </Button>
        {!token && !sending ? (
          <p id="visitor-waiting" className="mt-2 text-sm text-muted-foreground">You can press this once the check above is done. If it does not finish, give your name to the agent.</p>
        ) : null}
      </div>
      {leaving ? (
        // Over the page, wherever it was left scrolled to. Any touch or key keeps the form, so it needs no button.
        <p role="alert" className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-lg rounded-lg bg-warning-container p-4 text-center text-base text-warning shadow-soft">
          Are you still there? This form will be emptied in {IDLE_WARNING_MS / 1000} seconds. Touch the screen to keep what you typed.
        </p>
      ) : null}
    </form>
  );
}

function Tick({
  id,
  checked,
  onChange,
  disabled,
  missing,
  children,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled: boolean;
  /** Said once it is ticked while it cannot count. */
  missing?: string | null;
  children: React.ReactNode;
}) {
  const said = checked && missing ? missing : null;
  return (
    <div>
      <div className="flex items-start gap-3">
        <Checkbox id={id} className="mt-1" checked={checked} disabled={disabled} onCheckedChange={(value) => onChange(value === true)} aria-describedby={said ? `${id}-missing` : undefined} />
        <label htmlFor={id} className="text-sm leading-6">{children}</label>
      </div>
      {said ? <p id={`${id}-missing`} role="status" className="mt-1 pl-7 text-sm text-muted-foreground">{said}</p> : null}
    </div>
  );
}

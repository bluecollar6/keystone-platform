"use client";

import { useEffect, useState, type ComponentProps } from "react";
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
import { VISITOR_LIMITS } from "../../../convex/lib/openHouseVisits";
import { consentPageDetails } from "@/components/portal/sms-consent-checkbox";
import { BotChallenge } from "@/components/shared/bot-challenge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { callPublic } from "@/lib/public-endpoint";

const CARD = "rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-8";
const UNAVAILABLE = "This open house link is unavailable.";
/** On the agent's tablet, how long "you are signed in" stays before the page is ready for the next person. */
export const NEXT_PERSON_MS = 15_000;

const TIMELINE_LABELS: Record<BuyingTimeline, string> = {
  immediately: "Right away",
  "1-3 months": "In 1 to 3 months",
  "3-6 months": "In 3 to 6 months",
  "6-12 months": "In 6 to 12 months",
  "just looking": "Just looking",
};

/**
 * The public sign-in page of one open house. Many people use it one after another on the same device, so what one
 * typed never reaches the next: the form is made anew for each person, and is emptied when the page is left, before
 * the browser keeps a copy of it to come back to. What it says never depends on whether the agent knows the visitor.
 */
export function OpenHouseSignIn({ code, tablet = false }: { code: string; tablet?: boolean }) {
  const page = useQuery(api.openHouseSignIn.page, { code });
  const { isSignedIn } = useAuth();
  /** The form for one person: a new number is a new, empty form. */
  const [person, setPerson] = useState(0);
  const [signedIn, setSignedIn] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const next = () => {
    setSignedIn(false);
    setPerson((one) => one + 1);
  };

  useEffect(() => {
    // On a visitor's own phone it stays: an empty form would look as if it had not gone through.
    if (!signedIn || !tablet) return;
    const timer = setTimeout(next, NEXT_PERSON_MS);
    return () => clearTimeout(timer);
  }, [signedIn, tablet]);

  useEffect(() => {
    // At once, not at the next drawing: the browser keeps the page as it is when this returns.
    const left = () => flushSync(() => setPerson((one) => one + 1));
    window.addEventListener("pagehide", left);
    return () => window.removeEventListener("pagehide", left);
  }, []);

  // A page left open on a tablet opens, and closes, by itself.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  if (page === undefined) return <p role="status" className="text-sm text-muted-foreground">Loading…</p>;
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
      ) : signInOpen(page.openHouseOn, now) ? (
        <PersonForm key={person} code={code} tablet={tablet} emailWording={page.emailWording} textingWording={page.textingWording} onSignedIn={() => setSignedIn(true)} />
      ) : (
        <div className={CARD}>
          <p className="font-display text-xl">{SIGN_IN_CLOSED}</p>
        </div>
      )}
    </>
  );
}

function PersonForm({
  code,
  tablet,
  emailWording,
  textingWording,
  onSignedIn,
}: {
  code: string;
  tablet: boolean;
  emailWording: string;
  textingWording: string;
  onSignedIn: () => void;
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
    const answer = await callPublic("/public/open-house", {
      code,
      ...form,
      challengeToken: token,
      buyingTimeline: timeline || undefined,
      preApproved,
      marketingConsent: agreedToEmail,
      smsConsent: agreedToTexts,
      // Kept with each agreement, whichever of the two it is: the page it was made on, and the browser.
      ...(agreedToEmail || agreedToTexts ? consentPageDetails() : {}),
      honeypot: honeypot || undefined,
    });
    if (answer.ok) {
      onSignedIn();
      return;
    }
    // What was typed stays; the bot check is good for one try only.
    setRefused(answer.message);
    setToken("");
    setAttempt((one) => one + 1);
    setSending(false);
  }

  /** On a shared tablet the browser must neither offer nor keep what anyone typed; on their own phone it may help. */
  const fills = (what: string): ComponentProps<"input"> =>
    tablet ? { autoComplete: "off", autoCorrect: "off", spellCheck: false } : { autoComplete: what };
  const box = (name: SignInBox, hint?: string) => ({
    id: `visitor-${name}`,
    value: form[name],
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
          value={timeline}
          onChange={(event) => setTimeline(event.target.value)}
        >
          <option value="">No answer</option>
          {BUYING_TIMELINES.map((one) => <option key={one} value={one}>{TIMELINE_LABELS[one]}</option>)}
        </NativeSelect>
      </div>
      <Tick id="visitor-pre-approved" checked={preApproved} onChange={setPreApproved}>I am pre-approved for a mortgage.</Tick>

      <fieldset className="space-y-4 border-t border-border pt-5">
        <legend className="sr-only">What you agree to (optional)</legend>
        <p className="text-sm text-muted-foreground">These two are optional. You can sign in without them.</p>
        <Tick id="visitor-email-tick" checked={emailTick} onChange={setEmailTick} missing={form.email.trim() ? null : "This counts only with your email, above."}>
          {emailWording}
        </Tick>
        <Tick id="visitor-sms-tick" checked={smsTick} onChange={setSmsTick} missing={form.phone.trim() ? null : "This counts only with your phone number, above."}>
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
    </form>
  );
}

function Tick({
  id,
  checked,
  onChange,
  missing,
  children,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Said once it is ticked while it cannot count. */
  missing?: string | null;
  children: React.ReactNode;
}) {
  const said = checked && missing ? missing : null;
  return (
    <div>
      <div className="flex items-start gap-3">
        <Checkbox id={id} className="mt-1" checked={checked} onCheckedChange={(value) => onChange(value === true)} aria-describedby={said ? `${id}-missing` : undefined} />
        <label htmlFor={id} className="text-sm leading-6">{children}</label>
      </div>
      {said ? <p id={`${id}-missing`} role="status" className="mt-1 pl-7 text-sm text-muted-foreground">{said}</p> : null}
    </div>
  );
}

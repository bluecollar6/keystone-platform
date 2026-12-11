"use client";

import { useState, use } from "react";
import { useQuery } from "convex/react";
import { api as _api } from "../../../../../../convex/_generated/api";
import { OPEN_HOUSE_LIMIT_MESSAGE, OPEN_HOUSE_SIGN_INS_PER_MINUTE } from "../../../../../../convex/lib/openHouseLimits";
import { BotChallenge } from "@/components/shared/bot-challenge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { PLATFORM_NAME } from "@/lib/constants";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { SmsConsentCheckbox, consentPageDetails } from "@/components/portal/sms-consent-checkbox";
import { callPublic } from "@/lib/public-endpoint";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

export default function OpenHouseRegistrationPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = use(params);
  const [challengeToken, setChallengeToken] = useState("");
  const [challengeAttempt, setChallengeAttempt] = useState(0);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [smsConsent, setSmsConsent] = useState(false);
  const context = useQuery(api.openHouse.getRegistrationContext, { code });
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Form state
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [buyingTimeline, setBuyingTimeline] = useState("none");
  const [preApproved, setPreApproved] = useState(false);
  const [honeypot, setHoneypot] = useState("");


  // The same number a minute as the server holds one device to at one open house (A18), said in the same words.
  const [submissionTimestamps, setSubmissionTimestamps] = useState<number[]>(
    []
  );

  const isRateLimited = () => {
    const oneMinuteAgo = Date.now() - 60_000;
    const recent = submissionTimestamps.filter((t) => t > oneMinuteAgo);
    return recent.length >= OPEN_HOUSE_SIGN_INS_PER_MINUTE;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (isRateLimited()) {
      setError(OPEN_HOUSE_LIMIT_MESSAGE);
      return;
    }

    if (!name.trim() || !email.trim() || !phone.trim()) {
      setError("Please fill in all required fields.");
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      setError("Please enter a valid email address.");
      return;
    }

    setSubmitting(true);

    try {
      if (!context) throw new Error("This open house link is unavailable");
      // The route finds the workspace and open house from the code, and limits sign-ins per device address.
      const answer = await callPublic("/public/open-house", {
        code,
        challengeToken,
        marketingConsent,
        ...(smsConsent ? { smsConsent: true, ...consentPageDetails() } : {}),
        name: name.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        buyingTimeline: buyingTimeline !== "none" ? buyingTimeline : undefined,
        preApproved,
        honeypot: honeypot || undefined,
      });
      // Refused (at the limit, the bot check, the details): said in plain words; what was typed stays.
      if (!answer.ok) {
        setError(answer.message);
        return;
      }

      setSubmissionTimestamps((prev) => [...prev, Date.now()]);
      setSubmitted(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Registration failed. Please try again."
      );
    } finally {
      setChallengeToken("");
      setChallengeAttempt((attempt) => attempt + 1);
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center px-6 py-16">
        <div className="max-w-md text-center">
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-success-container">
            <svg
              className="h-7 w-7 text-success"
              aria-hidden
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={1.5}
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4.5 12.75l6 6 9-13.5"
              />
            </svg>
          </div>
          <h1 className="text-2xl">Thank You!</h1>
          <p className="mt-3 leading-relaxed text-muted-foreground">
            You have been registered for this open house. Your agent will be in touch
            soon with more information about this property.
          </p>
          <p className="mt-8 border-t border-border pt-4 text-xs text-muted-foreground">
            Powered by {PLATFORM_NAME}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg px-5 py-12 sm:py-20">
      <div className="mb-8">
        <span aria-hidden className="gold-rule mb-5" />
        <h1 className="text-2xl">Open House Registration</h1>
        <p className="mt-2 leading-relaxed text-muted-foreground">
          Welcome! Please sign in so your agent can follow up with you.
        </p>
      </div>

      {/* While it is being sent nothing on it can change: what is seen here is what was sent, above all what was agreed to. */}
      <form onSubmit={handleSubmit} className="space-y-5 rounded-xl bg-card p-6 shadow-soft ring-1 ring-foreground/[0.07] sm:p-8">
        {/* Honeypot field — hidden from humans */}
        <div className="absolute -left-[9999px] opacity-0" aria-hidden="true">
          <label htmlFor="website">Website</label>
          <input
            type="text"
            id="website"
            name="website"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
          />
        </div>

        <div>
          <Label htmlFor="name">
            Full Name <span className="text-destructive">*</span>
          </Label>
          <Input
            type="text"
            id="name"
            readOnly={submitting}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={200}
            className="mt-1.5"
            placeholder="John Smith"
          />
        </div>

        <div>
          <Label htmlFor="email">
            Email <span className="text-destructive">*</span>
          </Label>
          <Input
            type="email"
            id="email"
            readOnly={submitting}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            maxLength={254}
            className="mt-1.5"
            placeholder="john@example.com"
          />
        </div>

        <div>
          <Label htmlFor="phone">
            Phone <span className="text-destructive">*</span>
          </Label>
          <Input
            type="tel"
            id="phone"
            readOnly={submitting}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
            maxLength={20}
            className="mt-1.5"
            placeholder="(555) 123-4567"
          />
        </div>

        <div>
          <Label htmlFor="buyingTimeline">
            Buying Timeline
          </Label>
          <Select value={buyingTimeline} disabled={submitting} onValueChange={(v) => v !== null && setBuyingTimeline(v)}>
            <SelectTrigger className="mt-1.5 w-full">
              <SelectValue placeholder="Select..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Select...</SelectItem>
              <SelectItem value="immediately">Immediately</SelectItem>
              <SelectItem value="1-3 months">1-3 Months</SelectItem>
              <SelectItem value="3-6 months">3-6 Months</SelectItem>
              <SelectItem value="6-12 months">6-12 Months</SelectItem>
              <SelectItem value="just looking">Just Looking</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-2">
          <Checkbox
            id="preApproved"
            checked={preApproved}
            disabled={submitting}
            onCheckedChange={(checked) => setPreApproved(checked === true)}
          />
          <Label htmlFor="preApproved" className="text-sm">
            I am pre-approved for a mortgage
          </Label>
        </div>

        {error && (
          <div className="rounded-md bg-error-container p-3 text-sm text-error">
            {error}
          </div>
        )}

        <label className="flex items-center gap-2 text-sm"><Checkbox checked={marketingConsent} disabled={submitting} onCheckedChange={(checked) => setMarketingConsent(checked === true)} />I agree to receive follow-up marketing emails from this agent.</label>
        <SmsConsentCheckbox organizationId={context?.organizationId} checked={smsConsent} onCheckedChange={(checked) => (submitting ? undefined : setSmsConsent(checked))} />
            <BotChallenge action="open-house" onToken={setChallengeToken} resetKey={challengeAttempt} />
            <Button
          type="submit"
          className="w-full"
          disabled={submitting || !challengeToken || !context}
        >
          {submitting ? "Registering..." : "Register"}
        </Button>

        <p className="text-center text-xs text-muted-foreground">
          By registering, you agree to receive communications from your agent.
          You can unsubscribe at any time with the link at the bottom of every email.
        </p>
      </form>
    </div>
  );
}

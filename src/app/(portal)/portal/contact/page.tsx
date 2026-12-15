"use client";

import { usePortalOrganizationId } from "@/components/providers/portal-tenant-provider";

import { useState } from "react";
import Link from "next/link";
import { BotChallenge } from "@/components/shared/bot-challenge";
import { Button } from "@/components/ui/button";

import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { SmsConsentCheckbox, consentPageDetails } from "@/components/portal/sms-consent-checkbox";
import { callPublic } from "@/lib/public-endpoint";

// TODO: orgId resolved by middleware in production

export default function PortalContactPage() {
  const DEMO_ORG_ID = usePortalOrganizationId();

  const [challengeToken, setChallengeToken] = useState("");
  const [challengeAttempt, setChallengeAttempt] = useState(0);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [smsConsent, setSmsConsent] = useState(false);
  // Honeypot field for bot detection
  const [website, setWebsite] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    // Honeypot check
    if (website) return;

    if (!name.trim() || !email.trim()) {
      setError("Name and email are required.");
      return;
    }

    // Basic email validation
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Please enter a valid email address.");
      return;
    }

    if (!DEMO_ORG_ID) {
      setError("This agent website is not configured yet.");
      return;
    }

    setSubmitting(true);
    try {
      // The route limits messages per connection before anything else.
      const answer = await callPublic("/public/contact", {
        organizationId: DEMO_ORG_ID,
        challengeToken,
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        message: message.trim() || undefined,
        honeypot: website || undefined,
        // The texting box only counts with a phone number.
        ...(smsConsent && phone.trim() ? { smsConsent: true, ...consentPageDetails() } : {}),
      });
      // Refused (at the limit, the bot check, the details): said in plain words; what was typed stays.
      if (!answer.ok) {
        setError(answer.message);
        return;
      }
      setSubmitted(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to send message"
      );
    } finally {
      setChallengeToken("");
      setChallengeAttempt((attempt) => attempt + 1);
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="mx-auto max-w-xl px-6 py-20 text-center sm:py-28">
        <div className="rounded-xl bg-card p-8 shadow-soft ring-1 ring-foreground/[0.07] sm:p-12">
          <h1 className="text-2xl">Thank You!</h1>
          <p className="mt-3 text-muted-foreground">
            Your message has been sent. We will get back to you shortly.
          </p>
          <Link href="/portal">
            <Button variant="outline" className="mt-6">
              Back to Home
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl px-6 py-16 sm:py-24">
      <span aria-hidden className="gold-rule mb-6" />
      <h1 className="text-display-lg">Contact Us</h1>
      <p className="mt-3 leading-relaxed text-muted-foreground">
        Have a question or want to schedule a showing? Fill out the form below
        and we will be in touch.
      </p>

      {/* While it is being sent nothing on it can change: what is seen here is what was sent, above all what was agreed to. */}
      <form onSubmit={handleSubmit} className="mt-10 space-y-5 rounded-xl bg-card p-6 shadow-soft ring-1 ring-foreground/[0.07] sm:p-8">
        <div>
          <Label htmlFor="contact-name" className="mb-1.5">
            Name <span className="text-destructive">*</span>
          </Label>
          <Input
      id="contact-name"
      type="text"
      value={name}
      readOnly={submitting}
      onChange={(e) => setName(e.target.value)}
      required
      
          />
        </div>

        <div>
          <Label htmlFor="contact-email" className="mb-1.5">
            Email <span className="text-destructive">*</span>
          </Label>
          <Input
      id="contact-email"
      type="email"
      value={email}
      readOnly={submitting}
      onChange={(e) => setEmail(e.target.value)}
      required
      
          />
        </div>

        <div>
          <Label htmlFor="contact-phone" className="mb-1.5">Phone</Label>
          <Input
      id="contact-phone"
      type="tel"
      value={phone}
      readOnly={submitting}
      onChange={(e) => setPhone(e.target.value)}
      
          />
        </div>

        {phone.trim() && (
          <SmsConsentCheckbox organizationId={DEMO_ORG_ID} checked={smsConsent} onCheckedChange={(checked) => (submitting ? undefined : setSmsConsent(checked))} />
        )}

        <div>
          <Label htmlFor="contact-message" className="mb-1.5">Message</Label>
          <Textarea
            id="contact-message"
            value={message}
            readOnly={submitting}
            onChange={(e) => setMessage(e.target.value)}
            rows={4}
            placeholder="How can we help you?"
            className="w-full"
          />
        </div>

        {/* Honeypot field — hidden from real users */}
        <div className="hidden" aria-hidden="true">
          <label htmlFor="website">Website</label>
          <input
            id="website"
            type="text"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
          />
        </div>

        {error && <p className="rounded-md bg-error-container p-3 text-sm text-error">{error}</p>}

        <BotChallenge action="contact" onToken={setChallengeToken} resetKey={challengeAttempt} />
        <Button type="submit" disabled={submitting || !challengeToken || !DEMO_ORG_ID}>
          {submitting ? "Sending..." : "Send Message"}
        </Button>
      </form>
    </div>
  );
}

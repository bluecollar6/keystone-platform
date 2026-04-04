"use client";

import { useState, useEffect, use } from "react";
import { useQuery, useMutation } from "convex/react";
import { api as _api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { PLATFORM_NAME } from "@/lib/constants";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

export default function OpenHouseRegistrationPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = use(params);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Form state
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [buyingTimeline, setBuyingTimeline] = useState("");
  const [preApproved, setPreApproved] = useState(false);
  const [honeypot, setHoneypot] = useState("");

  // Look up QR code to get org context
  // We pass the code to get the org info from the QR code
  // For public pages, we need the org from the QR code data
  const register = useMutation(api.openHouse.register);

  // Simple rate limiting on client side (5 submissions per minute)
  const [submissionTimestamps, setSubmissionTimestamps] = useState<number[]>(
    []
  );

  const isRateLimited = () => {
    const oneMinuteAgo = Date.now() - 60_000;
    const recent = submissionTimestamps.filter((t) => t > oneMinuteAgo);
    return recent.length >= 5;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (isRateLimited()) {
      setError("Too many submissions. Please try again in a minute.");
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
      // The organizationId needs to come from the URL/QR code context.
      // For now, we pass a placeholder that the mutation will resolve.
      // In production, the middleware resolves the org from the domain.
      await register({
        // The org is resolved from the domain in production.
        // For the form, we rely on the QR code linking to the correct org domain.
        organizationId: (window as any).__OPEN_HOUSE_ORG_ID ?? "",
        name: name.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        buyingTimeline: buyingTimeline || undefined,
        preApproved,
        propertyAddress: (window as any).__OPEN_HOUSE_ADDRESS ?? undefined,
        honeypot: honeypot || undefined,
      });

      setSubmissionTimestamps((prev) => [...prev, Date.now()]);
      setSubmitted(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Registration failed. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <div className="max-w-md text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-100">
            <svg
              className="h-8 w-8 text-green-600"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4.5 12.75l6 6 9-13.5"
              />
            </svg>
          </div>
          <h1 className="text-2xl font-bold">Thank You!</h1>
          <p className="mt-2 text-muted-foreground">
            You have been registered for this open house. Your agent will be in touch
            soon with more information about this property.
          </p>
          <p className="mt-4 text-sm text-muted-foreground">
            Powered by {PLATFORM_NAME}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Open House Registration</h1>
        <p className="mt-1 text-muted-foreground">
          Welcome! Please sign in so your agent can follow up with you.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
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
          <label htmlFor="name" className="block text-sm font-medium">
            Full Name <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            id="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={200}
            className="mt-1 w-full rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            placeholder="John Smith"
          />
        </div>

        <div>
          <label htmlFor="email" className="block text-sm font-medium">
            Email <span className="text-red-500">*</span>
          </label>
          <input
            type="email"
            id="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            maxLength={254}
            className="mt-1 w-full rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            placeholder="john@example.com"
          />
        </div>

        <div>
          <label htmlFor="phone" className="block text-sm font-medium">
            Phone <span className="text-red-500">*</span>
          </label>
          <input
            type="tel"
            id="phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
            maxLength={20}
            className="mt-1 w-full rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            placeholder="(555) 123-4567"
          />
        </div>

        <div>
          <label htmlFor="buyingTimeline" className="block text-sm font-medium">
            Buying Timeline
          </label>
          <select
            id="buyingTimeline"
            value={buyingTimeline}
            onChange={(e) => setBuyingTimeline(e.target.value)}
            className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
          >
            <option value="">Select...</option>
            <option value="immediately">Immediately</option>
            <option value="1-3 months">1-3 Months</option>
            <option value="3-6 months">3-6 Months</option>
            <option value="6-12 months">6-12 Months</option>
            <option value="just looking">Just Looking</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id="preApproved"
            checked={preApproved}
            onChange={(e) => setPreApproved(e.target.checked)}
            className="rounded border"
          />
          <label htmlFor="preApproved" className="text-sm">
            I am pre-approved for a mortgage
          </label>
        </div>

        {error && (
          <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <Button
          type="submit"
          className="w-full"
          disabled={submitting}
        >
          {submitting ? "Registering..." : "Register"}
        </Button>

        <p className="text-center text-xs text-muted-foreground">
          By registering, you agree to receive communications from your agent.
          You can unsubscribe at any time.
        </p>
      </form>
    </div>
  );
}

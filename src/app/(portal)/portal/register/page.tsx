"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PLATFORM_NAME } from "@/lib/constants";

/**
 * Portal client registration page.
 * Uses Clerk auth — when client signs in, their account is linked to the
 * agent's organization via the contacts table.
 *
 * TODO: Implement actual registration flow with Clerk or custom JWT
 * per docs/portal-auth-decision.md
 */
export default function RegisterPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // TODO: Implement actual registration
    // 1. Create Clerk user or send magic link
    // 2. Check if email matches existing contact -> link
    // 3. If new -> create contact (source: "Portal Registration")
    // 4. Set portalLinked = true on contact
    setSubmitted(true);
  };

  if (submitted) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center px-4">
        <div className="max-w-md text-center">
          <h1 className="text-2xl font-bold">Check Your Email</h1>
          <p className="mt-2 text-muted-foreground">
            We have sent a login link to {email}. Click the link to access your
            account.
          </p>
          <a href="/portal/search" className="mt-4 inline-block text-sm hover:underline">
            Continue browsing
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="w-full max-w-md">
        <h1 className="text-2xl font-bold">Create Your Account</h1>
        <p className="mt-1 text-muted-foreground">
          Sign up to save searches, favorite listings, and request showings.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {/* Honeypot field for bot protection */}
          <input
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            className="absolute -left-[9999px] opacity-0"
            aria-hidden="true"
          />

          <div>
            <label className="mb-1 block text-sm font-medium">Full Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-md border px-3 py-2 text-sm"
              placeholder="John Smith"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-md border px-3 py-2 text-sm"
              placeholder="john@example.com"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">Phone (optional)</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-md border px-3 py-2 text-sm"
              placeholder="(239) 555-0100"
            />
          </div>

          <Button type="submit" className="w-full">
            Create Account
          </Button>

          <p className="text-center text-xs text-muted-foreground">
            Already have an account?{" "}
            <a href="/portal/login" className="hover:underline">
              Sign in
            </a>
          </p>
        </form>
      </div>
    </div>
  );
}

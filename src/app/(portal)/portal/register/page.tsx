"use client";

// DO NOT SWITCH THIS PAGE ON AS IT IS. It is an unbuilt stub: it has no backend, and it shows "submitted"
// without saving anything. Client registration is left unbuilt on purpose. When it is built it must go through
// an HTTP route with a per-address limit of 3 a minute, keyed by workspace and address (CLAUDE.md rule 5; see
// "Public forms and portal search" in convex/http.ts), plus the bot check and the hidden field.

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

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
      <div className="flex min-h-[60vh] items-center justify-center px-4 py-16 sm:py-24">
        <div className="max-w-md rounded-xl bg-card p-8 text-center shadow-soft ring-1 ring-foreground/[0.07] sm:p-10">
          <h1 className="text-2xl">Check Your Email</h1>
          <p className="mt-2 text-muted-foreground">
            We have sent a login link to {email}. Click the link to access your
            account.
          </p>
          <Link href="/portal/search" className="mt-6 inline-block text-sm font-medium text-primary underline decoration-gold underline-offset-4">
            Continue browsing
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-16 sm:py-24">
      <div className="w-full max-w-md rounded-xl bg-card p-6 shadow-soft ring-1 ring-foreground/[0.07] sm:p-10">
        <h1 className="text-2xl">Create Your Account</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Sign up to save searches, favorite listings, and request showings.
        </p>

        <form onSubmit={handleSubmit} className="mt-8 space-y-5">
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
            <Label htmlFor="register-name" className="mb-1.5">Full Name</Label>
            <Input
       id="register-name"
       type="text"
       required
       value={name}
       onChange={(e) => setName(e.target.value)}
       
              placeholder="John Smith"
            />
          </div>

          <div>
            <Label htmlFor="register-email" className="mb-1.5">Email</Label>
            <Input
       id="register-email"
       type="email"
       required
       value={email}
       onChange={(e) => setEmail(e.target.value)}
       
              placeholder="john@example.com"
            />
          </div>

          <div>
            <Label htmlFor="register-phone" className="mb-1.5">Phone (optional)</Label>
            <Input
       id="register-phone"
       type="tel"
       value={phone}
       onChange={(e) => setPhone(e.target.value)}
       
              placeholder="(239) 555-0100"
            />
          </div>

          <Button type="submit" className="w-full">
            Create Account
          </Button>

          <p className="text-center text-xs text-muted-foreground">
            Already have an account?{" "}
            <Link href="/portal/login" className="font-medium text-primary hover:underline">
              Sign in
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}

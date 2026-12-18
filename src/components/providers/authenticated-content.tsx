"use client";

import { Authenticated, AuthLoading, Unauthenticated } from "convex/react";
import type { ReactNode } from "react";
import Link from "next/link";
import { ProblemCard, WaitingState } from "@/components/shared/waiting-state";

export function AuthenticatedContent({ children }: { children: ReactNode }) {
  return <>
    <AuthLoading><WaitingState>Verifying your session…</WaitingState></AuthLoading>
    <Authenticated>{children}</Authenticated>
    <Unauthenticated>
      <ProblemCard>
        <p>Your workspace session could not be verified.</p>
        <Link href="/sign-in" className="inline-flex min-h-11 items-center font-medium text-primary underline decoration-gold/60 underline-offset-4 hover:decoration-gold">Sign in again</Link>
      </ProblemCard>
    </Unauthenticated>
  </>;
}

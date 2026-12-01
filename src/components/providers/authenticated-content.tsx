"use client";

import { Authenticated, AuthLoading, Unauthenticated } from "convex/react";
import type { ReactNode } from "react";
import Link from "next/link";

export function AuthenticatedContent({ children }: { children: ReactNode }) {
  return <>
    <AuthLoading><p role="status" className="p-6">Verifying your session…</p></AuthLoading>
    <Authenticated>{children}</Authenticated>
    <Unauthenticated><div role="alert" className="space-y-3 p-6"><p>Your workspace session could not be verified.</p><Link href="/sign-in">Sign in again</Link></div></Unauthenticated>
  </>;
}

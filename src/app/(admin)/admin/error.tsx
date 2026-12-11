"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

/**
 * A platform page the server would not answer. The site lets a person in by the mark in its own token; the server
 * reads the mark in its own, so one can be set up without the other.
 */
export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
  return (
    <div role="alert">
      <h1 className="text-2xl text-primary">This page could not be loaded</h1>
      <p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground">
        Try again. If it keeps happening, check in Clerk that the platform administrator mark is also in the token made for Convex.
      </p>
      <Button className="mt-6" onClick={() => reset()}>
        Try again
      </Button>
    </div>
  );
}

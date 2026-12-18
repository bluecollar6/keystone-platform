"use client";

import "./globals.css";
import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { EngravedMonogram } from "@/components/shared/engraved";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body className="bg-background text-foreground">
        <main className="flex min-h-screen flex-col items-center justify-center px-6 py-16 text-center">
          <div aria-hidden="true">
            <EngravedMonogram className="h-20 w-auto text-gold" />
          </div>
          <div
            data-problem-card
            className="mt-8 flex w-full max-w-md flex-col items-center rounded-xl bg-card px-6 pb-9 pt-10 shadow-soft ring-1 ring-foreground/[0.07] sm:px-10"
          >
            <span className="gold-rule" aria-hidden="true" />
            <h2 className="mt-7 text-display-lg">Something went wrong!</h2>
            <div className="mt-9">
              <Button size="lg" onClick={() => reset()}>
                Try again
              </Button>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}

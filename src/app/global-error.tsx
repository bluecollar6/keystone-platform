"use client";

import "./globals.css";
import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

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
    <html>
      <body className="bg-background text-foreground">
        <main className="flex min-h-screen flex-col items-center justify-center px-6 py-16 text-center">
          <span className="gold-rule" aria-hidden="true" />
          <h2 className="mt-8 text-display-lg">Something went wrong!</h2>
          <div className="mt-10">
            <Button size="lg" onClick={() => reset()}>
              Try again
            </Button>
          </div>
        </main>
      </body>
    </html>
  );
}

import type { ReactNode } from "react";
import { EngravedMonogram } from "@/components/shared/engraved";

/**
 * The calm wait between screens: the hairline monogram, the words in the display face, and a gold rule that breathes
 * slowly. It fades in only after a moment, so a quick load never flashes it; under reduced motion it simply shows,
 * still. Its height is fixed, so nothing inside it jumps while it waits.
 */
export function WaitingState({ children }: { children: ReactNode }) {
  return (
    <div role="status" data-waiting className="wait-in flex min-h-[60vh] flex-col items-center justify-center px-6 py-16 text-center">
      <div aria-hidden="true" className="flex flex-col items-center">
        <EngravedMonogram className="h-20 w-auto text-gold" />
      </div>
      <p className="mt-7 font-display text-xl leading-8 text-foreground">{children}</p>
      <div aria-hidden="true" className="mt-5">
        <span className="gold-rule rule-breathe" />
      </div>
    </div>
  );
}

/** A problem said on a paper card: a gold rule above the words, which stay an alert. */
export function ProblemCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`flex min-h-[60vh] items-center justify-center px-6 py-16 ${className}`}>
      <div
        role="alert"
        data-problem-card
        className="relative w-full max-w-md space-y-4 rounded-xl bg-card px-6 pb-7 pt-9 text-left text-base leading-7 text-foreground shadow-soft ring-1 ring-foreground/[0.07] before:absolute before:left-6 before:top-5 before:h-px before:w-10 before:bg-gold sm:px-8 sm:before:left-8"
      >
        {children}
      </div>
    </div>
  );
}

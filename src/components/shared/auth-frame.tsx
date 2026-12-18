import type { ReactNode } from "react";
import { Brand } from "@/components/shared/brand";
import { EngravedMonogram } from "@/components/shared/engraved";

const LINE = "A connected workspace for your relationships, transactions, and client experience.";

/**
 * The sign-in and sign-up screens' frame: on a wide screen a forest panel with the engraved linework, the monogram
 * watermark, the logo and one line in the display face, beside the form on ivory; on a phone the panel is a short band
 * above the form. The form itself (Clerk's) is the only heading.
 */
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <main id="main-content" className="grid min-h-screen bg-background lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="surface-forest relative isolate hidden flex-col justify-between overflow-hidden px-14 py-14 lg:flex xl:px-20 xl:py-16">
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          <div className="engraved" />
          <EngravedMonogram className="watermark -right-[18%] top-1/2 h-[118%] w-auto -translate-y-1/2" />
        </div>
        <Brand tone="dark" size="lg" className="min-h-11" />
        <div>
          <span className="gold-rule rule-draw" aria-hidden="true" />
          <p className="mt-8 max-w-lg font-display text-[clamp(2.25rem,3.4vw,3.375rem)] leading-[1.08] tracking-[-0.01em] text-cream">{LINE}</p>
        </div>
        <div className="gold-hairline hairline-shimmer absolute inset-x-0 bottom-0" aria-hidden="true" />
      </aside>
      <div className="flex min-w-0 flex-col">
        <div className="surface-forest relative isolate overflow-hidden px-6 py-6 sm:px-10 lg:hidden">
          <div aria-hidden="true" className="absolute inset-0 -z-10">
            <div className="engraved" />
          </div>
          <Brand tone="dark" className="min-h-11" />
          <div className="gold-hairline absolute inset-x-0 bottom-0" aria-hidden="true" />
        </div>
        <div className="flex flex-1 flex-col items-center justify-center px-4 py-12 sm:py-16">{children}</div>
      </div>
    </main>
  );
}

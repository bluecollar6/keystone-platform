import type { Metadata } from "next";
import { ConvexClientProvider } from "@/components/providers/convex-client-provider";
import { Brand } from "@/components/shared/brand";
import { PLATFORM_NAME } from "@/lib/constants";

// The unsubscribe pages stand alone: no portal navigation (which may not be switched on), no sign-in.
export const metadata: Metadata = { title: "Email preferences", robots: { index: false, follow: false } };

/** Ivory, the small logo and a gold rule above a paper card; the pages inside keep their own words. */
export default function UnsubscribeLayout({ children }: { children: React.ReactNode }) {
  return (
    <ConvexClientProvider>
      <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-5 py-12 sm:py-16">
        <div className="flex flex-col items-center">
          <Brand size="sm" className="min-h-11" />
          <div aria-hidden="true" className="mt-5">
            <span className="gold-rule rule-draw" />
          </div>
        </div>
        <div className="mt-8 rounded-xl bg-card p-6 shadow-soft ring-1 ring-foreground/[0.07] sm:p-9">{children}</div>
        <p className="mt-6 text-center text-xs leading-5 text-muted-foreground">Email preferences, managed by {PLATFORM_NAME}.</p>
      </main>
    </ConvexClientProvider>
  );
}

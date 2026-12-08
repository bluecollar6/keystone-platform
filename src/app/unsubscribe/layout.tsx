import type { Metadata } from "next";
import { ConvexClientProvider } from "@/components/providers/convex-client-provider";
import { PLATFORM_NAME } from "@/lib/constants";

// The unsubscribe pages stand alone: no portal navigation (which may not be switched on), no sign-in.
export const metadata: Metadata = { title: "Email preferences", robots: { index: false, follow: false } };

export default function UnsubscribeLayout({ children }: { children: React.ReactNode }) {
  return (
    <ConvexClientProvider>
      <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-5 py-12">
        <div className="rounded-xl bg-card p-6 shadow-soft ring-1 ring-foreground/[0.07] sm:p-8">{children}</div>
        <p className="mt-6 text-center text-xs text-muted-foreground">Email preferences, managed by {PLATFORM_NAME}.</p>
      </main>
    </ConvexClientProvider>
  );
}

import type { Metadata } from "next";
import { ConvexClientProvider } from "@/components/providers/convex-client-provider";

// The open house sign-in page stands alone: no portal navigation (which may not be switched on), no account needed.
export const metadata: Metadata = { title: "Open house sign-in", robots: { index: false, follow: false } };

export default function OpenHouseLayout({ children }: { children: React.ReactNode }) {
  return (
    <ConvexClientProvider>
      <main id="main-content" className="mx-auto w-full max-w-xl px-5 py-8 sm:py-14">{children}</main>
    </ConvexClientProvider>
  );
}

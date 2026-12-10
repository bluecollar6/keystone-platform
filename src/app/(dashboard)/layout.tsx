import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { Bell, Settings } from "lucide-react";
import { ConvexClientProvider } from "@/components/providers/convex-client-provider";
import { MobileNavigation } from "@/components/dashboard/mobile-navigation";
import { WorkspaceNavigation } from "@/components/dashboard/workspace-navigation";
import { DashboardGuard } from "@/components/dashboard/dashboard-guard";
import { featureOn, oldPageShown } from "@/lib/feature-readiness";
import { Brand } from "@/components/shared/brand";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ConvexClientProvider>
      <div className="min-h-screen bg-background">
        <header className="surface-forest sticky top-0 z-30 shadow-md">
          <div className="mx-auto flex h-18 max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-8">
            <div className="flex items-center gap-3">
              <MobileNavigation />
              <Brand href="/dashboard" tone="dark" />
            </div>
            <WorkspaceNavigation />
            <div className="flex shrink-0 items-center gap-1 sm:gap-3">
              {featureOn("alerts") && (
                <Link
                  href="/dashboard/alerts"
                  aria-label="Notifications"
                  className="rounded-md p-2 text-cream/70 transition-colors hover:bg-white/10 hover:text-cream"
                >
                  <Bell className="h-5 w-5" strokeWidth={1.5} />
                </Link>
              )}
              {/* In the focused scope Settings is already in the main navigation; the icon goes with the old Settings overview. */}
              {oldPageShown("settingsOverview") && (
                <Link
                  href="/dashboard/settings"
                  aria-label="Settings"
                  className="hidden rounded-md p-2 text-cream/70 transition-colors hover:bg-white/10 hover:text-cream sm:inline-flex"
                >
                  <Settings className="h-5 w-5" strokeWidth={1.5} />
                </Link>
              )}
              <UserButton appearance={{ elements: { avatarBox: "h-8 w-8 ring-1 ring-gold-bright/60 ring-offset-2 ring-offset-forest" } }} />
            </div>
          </div>
          <div aria-hidden="true" className="gold-hairline opacity-70" />
        </header>
        <main
          id="main-content"
          className="mx-auto w-full min-w-0 max-w-[1600px] px-4 py-6 sm:px-8 sm:py-10"
        >
          <DashboardGuard>{children}</DashboardGuard>
        </main>
      </div>
    </ConvexClientProvider>
  );
}

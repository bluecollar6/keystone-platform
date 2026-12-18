import { UserButton } from "@clerk/nextjs";
import { NotificationsBell } from "@/components/dashboard/notifications-bell";
import { ConvexClientProvider } from "@/components/providers/convex-client-provider";
import { DashboardTopBar } from "@/components/dashboard/top-bar";
import { DashboardGuard } from "@/components/dashboard/dashboard-guard";
import { featureOn } from "@/lib/feature-readiness";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ConvexClientProvider>
      <div className="min-h-screen bg-background">
        {/* Settings is the small word at the right in every mode now, so the old gear icon is gone. */}
        <DashboardTopBar
          tools={
            <>
              {featureOn("alerts") && <NotificationsBell />}
              {/* Its place is held before Clerk draws it, so nothing beside it moves; its focus is the bar's gold
                  outline, drawn clear of the avatar's own ring. */}
              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring has-[:focus-visible]:outline-offset-[5px]">
                <UserButton
                  appearance={{
                    elements: {
                      avatarBox: "h-8 w-8 ring-1 ring-gold-bright/60 ring-offset-2 ring-offset-forest",
                      userButtonTrigger: "focus:shadow-none! focus-visible:outline-none!",
                    },
                  }}
                />
              </span>
            </>
          }
        />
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

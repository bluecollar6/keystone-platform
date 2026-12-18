import { SettingsNav } from "@/components/dashboard/settings-nav";
import { DashboardPage } from "@/components/dashboard/page-shell";
import { oldPageShown } from "@/lib/feature-readiness";

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // In the page shell like every tool, but "Settings" stays an h2: each tab below has its own h1.
    <DashboardPage
      title="Settings"
      titleAs="h2"
      description={
        oldPageShown("settingsOverview")
          ? "Manage your account, integrations, and preferences."
          : "Your account, your contact tags and what the assistant has cost."
      }
    >

      {/* Pill navigation + back link */}
      <SettingsNav />

      {/* Settings page content */}
      {children}
    </DashboardPage>
  );
}

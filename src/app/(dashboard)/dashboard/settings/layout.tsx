import { SettingsNav } from "@/components/dashboard/settings-nav";
import { developmentFeaturesEnabled } from "@/lib/feature-readiness";

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl">
      {/* Page header */}
      <div className="mb-8">
        <h2 className="text-3xl tracking-tight">
          Settings
        </h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          {developmentFeaturesEnabled
            ? "Manage your account, integrations, and preferences."
            : "Your account, your contact tags and what the assistant has cost."}
        </p>
      </div>

      {/* Pill navigation + back link */}
      <SettingsNav />

      {/* Settings page content */}
      {children}
    </div>
  );
}

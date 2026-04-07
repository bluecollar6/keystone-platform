import { SettingsNav } from "@/components/dashboard/settings-nav";

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-5xl">
      {/* Page header */}
      <div className="mb-6">
        <h2 className="font-heading text-4xl font-bold italic text-primary-gold">
          Settings
        </h2>
        <p className="mt-1 text-on-surface-variant">
          Manage your account, integrations, and preferences.
        </p>
      </div>

      {/* Pill navigation + back link */}
      <SettingsNav />

      {/* Settings page content */}
      {children}
    </div>
  );
}

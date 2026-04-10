"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";

const SETTINGS_TABS = [
  { href: "/dashboard/settings", label: "Overview" },
  { href: "/dashboard/settings/team", label: "Team" },
  { href: "/dashboard/settings/billing", label: "Billing" },
  { href: "/dashboard/settings/tags", label: "Tags" },
  { href: "/dashboard/settings/domain", label: "Domain" },
  { href: "/dashboard/settings/website", label: "Website" },
  { href: "/dashboard/settings/integrations", label: "Integrations" },
];

export function SettingsNav() {
  const pathname = usePathname();
  const isRoot = pathname === "/dashboard/settings";

  return (
    <div className="mb-8 space-y-4">
      {/* Back link — shown on sub-pages, not on root */}
      {!isRoot && (
        <Link
          href="/dashboard/settings"
          className="inline-flex items-center gap-2 text-sm font-medium text-primary-gold transition-colors hover:text-primary-gold/80"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
          Back to Settings
        </Link>
      )}

      {/* Pill nav */}
      <div className="flex flex-wrap gap-2">
        {SETTINGS_TABS.map((tab) => {
          const isActive = pathname === tab.href;

          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`rounded-full px-5 py-2 text-xs font-bold uppercase tracking-widest transition-colors ${
                isActive
                  ? "bg-primary text-on-primary shadow-md"
                  : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

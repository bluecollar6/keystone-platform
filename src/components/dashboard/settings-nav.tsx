"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { isFeatureRouteAvailable } from "@/lib/feature-readiness";

const SETTINGS_TABS = [
  { href: "/dashboard/settings", label: "Overview" },
  { href: "/dashboard/settings/team", label: "Team" },
  { href: "/dashboard/settings/billing", label: "Sent this month" },
  { href: "/dashboard/settings/tags", label: "Tags" },
  { href: "/dashboard/settings/domain", label: "Domain" },
  { href: "/dashboard/settings/website", label: "Website" },
  { href: "/dashboard/settings/texting", label: "Texting" },
  { href: "/dashboard/settings/integrations", label: "Integrations" },
].filter((tab) => isFeatureRouteAvailable(tab.href));

export function SettingsNav() {
  const pathname = usePathname();
  const isRoot = pathname === "/dashboard/settings";

  return (
    <div className="mb-10 space-y-5">
      {/* Back link — shown on sub-pages, not on root */}
      {!isRoot && (
        <Link
          href="/dashboard/settings"
          className="inline-flex min-h-9 items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
          Back to Settings
        </Link>
      )}

      {/* Pill nav */}
      <div className="flex gap-x-7 overflow-x-auto border-b">
        {SETTINGS_TABS.map((tab) => {
          const isActive = pathname === tab.href;

          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={isActive ? "page" : undefined}
              className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-0.5 py-3 text-sm font-medium transition-colors ${
                isActive
                  ? "border-gold text-foreground"
                  : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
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

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { isFeatureRouteAvailable } from "@/lib/feature-readiness";

const SETTINGS_TABS = [
  { href: "/dashboard/settings", label: "Overview" },
  { href: "/dashboard/settings/team", label: "Team" },
  { href: "/dashboard/settings/billing", label: "Billing" },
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
    <div className="mb-8 space-y-4">
      {/* Back link — shown on sub-pages, not on root */}
      {!isRoot && (
        <Link
          href="/dashboard/settings"
          className="inline-flex items-center gap-2 text-sm font-medium text-primary transition-colors hover:text-primary/80"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
          Back to Settings
        </Link>
      )}

      {/* Pill nav */}
      <div className="flex flex-wrap gap-x-6 gap-y-1 border-b">
        {SETTINGS_TABS.map((tab) => {
          const isActive = pathname === tab.href;

          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`border-b-2 px-1 py-3 text-sm font-medium transition-colors ${
                isActive
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-primary"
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

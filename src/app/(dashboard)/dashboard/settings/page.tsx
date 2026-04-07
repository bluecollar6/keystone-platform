"use client";

import Link from "next/link";
import {
  CreditCard,
  Tag,
  Globe,
  Paintbrush,
  Plug,
  ChevronRight,
} from "lucide-react";

const SETTINGS_SECTIONS = [
  {
    title: "Billing & Usage",
    description:
      "Manage your subscription, view usage, and update payment methods.",
    href: "/dashboard/settings/billing",
    icon: CreditCard,
  },
  {
    title: "Tags",
    description: "Manage contact tags, rename, delete, and view tag counts.",
    href: "/dashboard/settings/tags",
    icon: Tag,
  },
  {
    title: "Domain",
    description:
      "Configure your custom domain and email sending domain.",
    href: "/dashboard/settings/domain",
    icon: Globe,
  },
  {
    title: "Website",
    description:
      "Customize your branded agent website — branding, homepage, and blog.",
    href: "/dashboard/settings/website",
    icon: Paintbrush,
  },
  {
    title: "Integrations",
    description:
      "Connect MLS, email sync, social accounts, and other services.",
    href: "/dashboard/settings/integrations",
    icon: Plug,
  },
];

export default function SettingsPage() {
  return (
    <div className="space-y-4">
      {SETTINGS_SECTIONS.map((section) => {
        const Icon = section.icon;
        return (
          <Link
            key={section.href}
            href={section.href}
            className="group flex items-center gap-5 rounded-xl border border-outline-variant/30 bg-surface-container-lowest p-6 shadow-sm transition-all hover:shadow-md hover:border-primary-gold/30"
          >
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-fixed text-primary-gold">
              <Icon className="h-5 w-5" strokeWidth={1.5} />
            </div>
            <div className="flex-1">
              <h3 className="font-heading text-base font-semibold text-on-surface">
                {section.title}
              </h3>
              <p className="mt-0.5 text-sm text-on-surface-variant">
                {section.description}
              </p>
            </div>
            <ChevronRight className="h-5 w-5 text-on-surface-variant/40 transition-colors group-hover:text-primary-gold" strokeWidth={1.5} />
          </Link>
        );
      })}
    </div>
  );
}

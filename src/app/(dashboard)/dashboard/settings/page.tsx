"use client";

const SETTINGS_SECTIONS = [
  {
    title: "Billing & Usage",
    description: "Manage your subscription, view usage, and update payment methods.",
    href: "/dashboard/settings/billing",
  },
  {
    title: "Tags",
    description: "Manage contact tags, rename, delete, and view tag counts.",
    href: "/dashboard/settings/tags",
  },
  {
    title: "Domain",
    description: "Configure your custom domain and email sending domain.",
    href: "/dashboard/settings/domain",
  },
  {
    title: "Website",
    description: "Customize your branded agent website — branding, homepage, and blog.",
    href: "/dashboard/settings/website",
  },
  {
    title: "Integrations",
    description: "Connect MLS, email sync, social accounts, and other services.",
    href: "/dashboard/settings/integrations",
  },
];

export default function SettingsPage() {
  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold">Settings</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Manage your account, integrations, and preferences.
      </p>

      <div className="mt-6 space-y-2">
        {SETTINGS_SECTIONS.map((section) => (
          <a
            key={section.href}
            href={section.href}
            className="block rounded-lg border p-4 hover:bg-muted/40 transition-colors"
          >
            <h2 className="font-medium">{section.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {section.description}
            </p>
          </a>
        ))}
      </div>
    </div>
  );
}

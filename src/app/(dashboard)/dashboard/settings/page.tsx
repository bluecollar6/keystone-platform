"use client";

import { oldPageShown } from "@/lib/feature-readiness";
import { useState } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import { useClerk } from "@clerk/nextjs";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AssistantSpendCard } from "@/components/dashboard/assistant-spend-card";
import { MailingAddressSettings } from "@/components/dashboard/mailing-address-settings";
import { toast } from "sonner";
import {
  CreditCard,
  Tag,
  UserRound,
  Globe,
  Paintbrush,
  Plug,
  MessageSquare,
  ChevronRight,
  Database,
  Loader2,
  AlertTriangle,
} from "lucide-react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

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
    description: "Configure your custom domain and email sending domain.",
    href: "/dashboard/settings/domain",
    icon: Globe,
  },
  {
    title: "Website",
    description:
      "Choose what goes on your one-page website and see it as visitors would. It is not on the internet yet.",
    href: "/dashboard/settings/website",
    icon: Paintbrush,
  },
  {
    title: "Texting",
    description: "Not available yet. Fill in the details the phone carriers will ask for, so they are ready.",
    href: "/dashboard/settings/texting",
    icon: MessageSquare,
  },
  {
    title: "Integrations",
    description:
      "Connect MLS, email sync, social accounts, and other services.",
    href: "/dashboard/settings/integrations",
    icon: Plug,
  },
];

function FullSettingsPage() {
  const [confirmAction, setConfirmAction] = useState<"seed" | "clear" | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  const resetAndSeed = useMutation(api.seedTestData.resetAndSeed);
  const clearOrgData = useMutation(api.seedTestData.clearOrgData);

  const handleSeed = async () => {
    setLoading(true);
    try {
      const result = await resetAndSeed({});
      toast.success(`Demo data loaded: ${result.seeded} records created.`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load demo data",
      );
    } finally {
      setLoading(false);
      setConfirmAction(null);
    }
  };

  const handleClear = async () => {
    setLoading(true);
    try {
      const result = await clearOrgData({});
      toast.success(`Cleared ${result.deleted} records.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to clear data");
    } finally {
      setLoading(false);
      setConfirmAction(null);
    }
  };

  return (
    <div className="space-y-10">
      <div className="divide-y divide-border overflow-hidden rounded-xl bg-card shadow-soft ring-1 ring-foreground/[0.07]">
      {SETTINGS_SECTIONS.map((section) => {
        const Icon = section.icon;
        return (
          <Link
            key={section.href}
            href={section.href}
            className="group flex items-center gap-4 px-5 py-5 transition-colors hover:bg-secondary-fixed sm:gap-5 sm:px-6"
          >
            <div aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gold-wash text-gold-deep ring-1 ring-gold/25">
              <Icon className="h-5 w-5" strokeWidth={1.5} />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-[1.0625rem] font-normal text-foreground">
                {section.title}
              </h3>
              <p className="mt-0.5 text-sm leading-6 text-muted-foreground">
                {section.description}
              </p>
            </div>
            <ChevronRight
              aria-hidden="true"
              className="h-5 w-5 shrink-0 text-muted-foreground transition-all group-hover:translate-x-0.5 group-hover:text-gold-deep"
              strokeWidth={1.5}
            />
          </Link>
        );
      })}
      </div>

      <MailingAddressSettings />

      <AssistantSpendCard />

      {/* Demo Data Card */}
      <div>
        <Card className="border border-dashed border-input bg-transparent p-5 shadow-none ring-0 sm:p-6">
          <div className="flex items-start gap-4 sm:gap-5">
            <div aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-warning-container text-warning">
              <Database className="h-5 w-5" strokeWidth={1.5} />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-[1.0625rem] font-normal text-foreground">
                Demo Data
              </h3>
              <p className="mt-0.5 max-w-2xl text-sm leading-6 text-muted-foreground">
                Load sample contacts, transactions, QR codes, and activity data
                to explore the platform. Clearing removes all data from your
                account.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setConfirmAction("seed")}
                  disabled={loading}
                  className="px-4"
                >
                  {loading && confirmAction === "seed" ? (
                    <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                  ) : null}
                  Load Demo Data
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setConfirmAction("clear")}
                  disabled={loading}
                  className="px-4 text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  {loading && confirmAction === "clear" ? (
                    <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                  ) : null}
                  Clear All Data
                </Button>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Confirmation Dialog */}
      {confirmAction && !loading && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-forest-deep/50 backdrop-blur-[2px]">
          <Card className="mx-4 max-w-sm space-y-4 p-6 shadow-lg">
            <div className="flex items-center gap-3">
              <AlertTriangle
                className={`h-5 w-5 ${confirmAction === "clear" ? "text-error" : "text-warning"}`}
                strokeWidth={1.5}
              />
              <h3 className="text-lg">
                {confirmAction === "seed"
                  ? "Load Demo Data?"
                  : "Clear All Data?"}
              </h3>
            </div>
            <p className="text-sm leading-6 text-muted-foreground">
              {confirmAction === "seed"
                ? "This will replace all existing data with sample demo data. Any current contacts, transactions, and other records will be removed first."
                : "This will permanently delete all contacts, transactions, QR codes, templates, campaigns, and other data in your account. This cannot be undone."}
            </p>
            <div className="flex gap-2 justify-end">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setConfirmAction(null)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                variant={confirmAction === "clear" ? "destructive" : "default"}
                onClick={confirmAction === "seed" ? handleSeed : handleClear}
              >
                {confirmAction === "seed" ? "Load Demo Data" : "Clear All Data"}
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

function AccountRow() {
  const clerk = useClerk();
  return (
    <button
      type="button"
      onClick={() => clerk.openUserProfile()}
      className="group flex w-full items-center gap-4 px-5 py-5 text-left transition-colors hover:bg-secondary-fixed sm:gap-5 sm:px-6"
    >
      <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gold-wash text-gold-deep ring-1 ring-gold/25">
        <UserRound className="h-5 w-5" strokeWidth={1.5} />
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="font-display text-[1.0625rem] font-normal">Your account</h3>
        <p className="mt-0.5 text-sm leading-6 text-muted-foreground">
          Change your name, email, phone, or password.
        </p>
      </div>
      <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground transition-all group-hover:translate-x-0.5 group-hover:text-gold-deep" strokeWidth={1.5} />
    </button>
  );
}

export default function SettingsPage() {
  return oldPageShown("settingsOverview") ? (
    <FullSettingsPage />
  ) : (
    <div className="max-w-3xl space-y-10">
    <section className="max-w-3xl divide-y divide-border overflow-hidden rounded-xl bg-card shadow-soft ring-1 ring-foreground/[0.07]">
      <AccountRow />
      <Link
        href="/dashboard/settings/tags"
        className="group flex items-center gap-4 px-5 py-5 transition-colors hover:bg-secondary-fixed sm:gap-5 sm:px-6"
      >
        <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gold-wash text-gold-deep ring-1 ring-gold/25">
          <Tag className="h-5 w-5" strokeWidth={1.5} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-[1.0625rem] font-normal">Contact tags</h3>
          <p className="mt-0.5 text-sm leading-6 text-muted-foreground">
            Rename or remove the labels you put on contacts.
          </p>
        </div>
        <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground transition-all group-hover:translate-x-0.5 group-hover:text-gold-deep" strokeWidth={1.5} />
      </Link>
    </section>
    <MailingAddressSettings />
    <AssistantSpendCard />
    </div>
  );
}

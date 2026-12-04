"use client";

import { developmentFeaturesEnabled } from "@/lib/feature-readiness";
import { useState } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import { useClerk } from "@clerk/nextjs";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import {
  CreditCard,
  Tag,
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
      "Customize your branded agent website — branding, homepage, and blog.",
    href: "/dashboard/settings/website",
    icon: Paintbrush,
  },
  {
    title: "Texting",
    description: "Get approved by the phone carriers so you can text your contacts.",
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
    <div className="space-y-4">
      {SETTINGS_SECTIONS.map((section) => {
        const Icon = section.icon;
        return (
          <Link
            key={section.href}
            href={section.href}
            className="group flex items-center gap-5 rounded-xl border border-outline-variant/30 bg-surface-container-lowest p-6 shadow-sm transition-all hover:shadow-md hover:border-primary/30"
          >
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-fixed text-primary">
              <Icon className="h-5 w-5" strokeWidth={1.5} />
            </div>
            <div className="flex-1">
              <h3 className="font-sans text-base font-semibold text-on-surface">
                {section.title}
              </h3>
              <p className="mt-0.5 text-sm text-on-surface-variant">
                {section.description}
              </p>
            </div>
            <ChevronRight
              className="h-5 w-5 text-on-surface-variant transition-colors group-hover:text-primary"
              strokeWidth={1.5}
            />
          </Link>
        );
      })}

      {/* Demo Data Card */}
      <div className="pt-4">
        <Card className="border-dashed border-outline-variant/50 p-6">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-warning/10 text-warning">
              <Database className="h-5 w-5" strokeWidth={1.5} />
            </div>
            <div className="flex-1">
              <h3 className="font-sans text-base font-semibold text-on-surface">
                Demo Data
              </h3>
              <p className="mt-0.5 text-sm text-on-surface-variant">
                Load sample contacts, transactions, QR codes, and activity data
                to explore the platform. Clearing removes all data from your
                account.
              </p>
              <div className="mt-4 flex gap-3">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setConfirmAction("seed")}
                  disabled={loading}
                  className="rounded-md px-5"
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
                  className="rounded-md px-5 text-error/70 hover:text-error"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <Card className="mx-4 max-w-sm p-6 space-y-4">
            <div className="flex items-center gap-3">
              <AlertTriangle
                className={`h-5 w-5 ${confirmAction === "clear" ? "text-error" : "text-warning"}`}
                strokeWidth={1.5}
              />
              <h3 className="font-sans text-lg font-semibold">
                {confirmAction === "seed"
                  ? "Load Demo Data?"
                  : "Clear All Data?"}
              </h3>
            </div>
            <p className="text-sm text-on-surface-variant">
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
      className="flex w-full items-center justify-between gap-4 rounded-md p-3 text-left hover:bg-accent"
    >
      <div>
        <h3 className="font-semibold">Your account</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Change your name, email, phone, or password.
        </p>
      </div>
      <ChevronRight aria-hidden="true" className="h-5 w-5" />
    </button>
  );
}

export default function SettingsPage() {
  return developmentFeaturesEnabled ? (
    <FullSettingsPage />
  ) : (
    <section className="space-y-1 border-y py-6">
      <AccountRow />
      <Link
        href="/dashboard/settings/tags"
        className="flex items-center justify-between gap-4 rounded-md p-3 hover:bg-accent"
      >
        <div>
          <h3 className="font-semibold">Contact tags</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Rename or remove the labels you put on contacts.
          </p>
        </div>
        <ChevronRight aria-hidden="true" className="h-5 w-5" />
      </Link>
    </section>
  );
}

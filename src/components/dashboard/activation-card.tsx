"use client";

import Link from "next/link";
import { useMutation } from "convex/react";
import { api as _api } from "../../../convex/_generated/api";
import {
  Upload,
  QrCode,
  Mail,
  Globe,
  Check,
  Sparkles,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

interface OnboardingProgress {
  contactsImported?: boolean;
  qrCodeCreated?: boolean;
  firstEmailSent?: boolean;
  websiteConfigured?: boolean;
}

interface ActivationStep {
  key: keyof OnboardingProgress;
  label: string;
  description: string;
  href: string;
  icon: LucideIcon;
}

const STEPS: ActivationStep[] = [
  {
    key: "contactsImported",
    label: "Import your contacts",
    description: "Upload a CSV to get your CRM started",
    href: "/dashboard/contacts/import",
    icon: Upload,
  },
  {
    key: "qrCodeCreated",
    label: "Create a QR code",
    description: "Generate a trackable code for your signs",
    href: "/dashboard/qrcodes",
    icon: QrCode,
  },
  {
    key: "firstEmailSent",
    label: "Send your first email",
    description: "Reach out to a contact from the platform",
    href: "/dashboard/contacts",
    icon: Mail,
  },
  {
    key: "websiteConfigured",
    label: "Set up your website",
    description: "Configure your branded agent site",
    href: "/dashboard/settings",
    icon: Globe,
  },
];

interface ActivationCardProps {
  progress: OnboardingProgress | undefined;
  orgCreatedAt: number;
}

export function ActivationCard({ progress, orgCreatedAt }: ActivationCardProps) {
  const completedSteps = STEPS.filter(
    (s) => progress?.[s.key]
  ).length;
  const allDone = completedSteps === STEPS.length;

  // Hide after 7 days
  const daysSinceCreation = (Date.now() - orgCreatedAt) / (1000 * 60 * 60 * 24);
  if (daysSinceCreation > 7 && !allDone) return null;
  if (allDone) return null;

  const pct = Math.round((completedSteps / STEPS.length) * 100);

  return (
    <div className="rounded-xl border border-outline-variant bg-surface-container-lowest p-6 shadow-soft">
      <div className="flex items-center gap-3 mb-4">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl gold-leaf-gradient">
          <Sparkles className="h-5 w-5 text-on-primary" strokeWidth={1.5} />
        </div>
        <div>
          <h3 className="font-heading text-lg font-bold text-on-surface">
            Get started in your first week
          </h3>
          <p className="text-sm text-on-surface-variant">
            {completedSteps} of {STEPS.length} steps complete
          </p>
        </div>
      </div>

      {/* Progress bar */}
      <div className="h-2 w-full rounded-full bg-surface-container-high mb-5">
        <div
          className="h-2 rounded-full gold-leaf-gradient transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>

      <ul className="space-y-2">
        {STEPS.map((step) => {
          const done = progress?.[step.key] ?? false;
          const Icon = step.icon;
          return (
            <li key={step.key}>
              <Link
                href={done ? "#" : step.href}
                className={`flex items-center gap-4 rounded-lg px-4 py-3 transition-colors ${
                  done
                    ? "bg-surface-container-low opacity-60"
                    : "hover:bg-surface-container-low"
                }`}
              >
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                    done
                      ? "bg-success/10 text-success"
                      : "bg-primary-container text-on-primary-container"
                  }`}
                >
                  {done ? (
                    <Check className="h-4 w-4" strokeWidth={2.5} />
                  ) : (
                    <Icon className="h-4 w-4" strokeWidth={1.5} />
                  )}
                </div>
                <div className="min-w-0">
                  <p
                    className={`text-sm font-medium ${
                      done
                        ? "line-through text-on-surface-variant"
                        : "text-on-surface"
                    }`}
                  >
                    {step.label}
                  </p>
                  {!done && (
                    <p className="text-xs text-on-surface-variant">
                      {step.description}
                    </p>
                  )}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

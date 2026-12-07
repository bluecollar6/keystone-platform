"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Upload,
  QrCode,
  Mail,
  Globe,
  Check,
  Sparkles,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";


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
    description: "Upload Excel or CSV contacts to get started",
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
  const [now] = useState(() => Date.now());
  const completedSteps = STEPS.filter(
    (s) => progress?.[s.key]
  ).length;
  const allDone = completedSteps === STEPS.length;

  // Hide after 7 days
  const daysSinceCreation = (now - orgCreatedAt) / (1000 * 60 * 60 * 24);
  if (daysSinceCreation > 7 && !allDone) return null;
  if (allDone) return null;

  const pct = Math.round((completedSteps / STEPS.length) * 100);

  return (
    <div className="rounded-xl bg-card p-6 shadow-soft ring-1 ring-foreground/[0.07] sm:p-8">
      <div className="mb-5 flex items-center gap-4">
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gold-wash ring-1 ring-gold-bright/50">
          <Sparkles className="h-5 w-5 text-gold-deep" strokeWidth={1.25} />
        </div>
        <div>
          <h3 className="font-sans text-lg font-semibold text-on-surface">
            Get started in your first week
          </h3>
          <p className="text-sm text-on-surface-variant">
            {completedSteps} of {STEPS.length} steps complete
          </p>
        </div>
      </div>

      {/* Progress bar */}
      <div className="mb-5 h-0.5 w-full rounded-full bg-surface-container-high">
        <div
          className="h-0.5 rounded-full bg-gold transition-all duration-500"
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
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${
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

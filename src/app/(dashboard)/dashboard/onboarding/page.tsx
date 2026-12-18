"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PLATFORM_DOMAIN, PLATFORM_NAME } from "@/lib/constants";
import { UserPlus, Search, Mail, Paintbrush, CheckCircle, ArrowRight } from "lucide-react";
import { EngravedMonogram } from "@/components/shared/engraved";
import { WaitingState } from "@/components/shared/waiting-state";
import { PlanSelection } from "@/components/dashboard/plan-selection";
import { TextingSetup } from "@/components/dashboard/texting-setup";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useOrganization, useOrganizationList, useUser } from "@clerk/nextjs";
import { useMutation, useQuery, useConvexAuth } from "convex/react";
import { api } from "../../../../../convex/_generated/api";
import { bioProblem } from "../../../../../convex/lib/website";

import {
  isFeatureRouteAvailable,
  oldPageShown,
} from "@/lib/feature-readiness";

// The older, longer sign-up steps: shown only to developers, never by a switch (see OLD_PAGES).
const oldOnboarding = oldPageShown("onboarding");

const FULL_STEPS = [
  { key: "welcome", title: "Welcome", description: "Tell us about yourself" },
  {
    key: "plan",
    title: "Select Plan",
    description: "Choose your subscription",
  },
  {
    key: "subdomain",
    title: "Subdomain",
    description: "Claim your web address",
  },
  { key: "branding", title: "Branding", description: "Customize your look" },
  { key: "mls", title: "Connect MLS", description: "Link your MLS board" },
  {
    key: "email",
    title: "Email Domain",
    description: "Verify your sending domain",
  },
  {
    key: "sms",
    title: "Texting",
    description: "Details for texting, when it opens",
  },
  {
    key: "import",
    title: "Import Contacts",
    description: "Bring your contacts",
  },
  { key: "website", title: "Website Content", description: "Set up your site" },
] as const;

const STEPS = oldOnboarding
  ? FULL_STEPS
  : FULL_STEPS.filter((step) => step.key === "welcome");
type StepKey = (typeof FULL_STEPS)[number]["key"];

function ProgressBar({
  currentStep,
  totalSteps,
}: {
  currentStep: number;
  totalSteps: number;
}) {
  const progress = ((currentStep + 1) / totalSteps) * 100;
  return (
    <div className="w-full">
      <div className="mb-3 flex justify-between text-xs tabular-nums text-muted-foreground">
        <span>
          Step {currentStep + 1} of {totalSteps}
        </span>
        <span>{Math.round(progress)}% complete</span>
      </div>
      <div className="h-0.5 w-full overflow-hidden rounded-full bg-border">
        <div
          className="h-full bg-gold transition-all duration-500"
          style={{ width: `${progress}%` }}
        />
      </div>
      <div className="mt-2 flex gap-1">
        {STEPS.map((step, i) => (
          <Button
            key={step.key}
            variant="ghost"
            size="sm"
            onClick={() => {}}
            className={`min-w-0 flex-1 px-1 text-center text-[0.6875rem] transition-colors hover:bg-transparent ${
              i === currentStep
                ? "font-semibold text-foreground underline decoration-gold decoration-1 underline-offset-[6px]"
                : i < currentStep
                  ? "font-medium text-primary"
                  : "font-normal text-muted-foreground"
            }`}
            title={step.title}
          >
            <span className="hidden truncate sm:inline">{step.title}</span>
            <span className="sm:hidden">{i + 1}</span>
          </Button>
        ))}
      </div>
    </div>
  );
}

function WelcomeStep({
  data,
  onChange,
  onSubmit,
}: {
  data: Record<string, string>;
  onChange: (field: string, value: string) => void;
  onSubmit: () => void;
}) {
  return (
    <form
      className="space-y-10"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div className="text-center">
        <span aria-hidden="true" className="gold-rule mx-auto mb-6" />
        {oldOnboarding ? (
          <h2 className="text-display-lg">Welcome to {PLATFORM_NAME}!</h2>
        ) : (
          <h1 className="text-display-lg">Welcome to {PLATFORM_NAME}!</h1>
        )}
        <p className="mx-auto mt-4 max-w-md text-sm leading-6 text-muted-foreground">
          {oldOnboarding
            ? "Tell us who you are. Only your name is needed; the rest can wait."
            : "One quick question and your workspace is ready."}
        </p>
      </div>

      <div className="mx-auto max-w-sm space-y-5">
        <div>
          <Label htmlFor="onboarding-name">Your name</Label>
          <Input
            id="onboarding-name"
            type="text"
            autoFocus
            autoComplete="name"
            value={data.agentName ?? ""}
            onChange={(e) => onChange("agentName", e.target.value)}
            className="mt-2"
            aria-describedby={data.nameError ? "onboarding-name-hint onboarding-name-error" : "onboarding-name-hint"}
            aria-invalid={data.nameError ? true : undefined}
          />
          <p id="onboarding-name-hint" className="mt-1.5 text-xs text-muted-foreground">For example: Jane Smith</p>
          {data.nameError && (
            <p id="onboarding-name-error" role="alert" className="mt-2 text-sm text-destructive">
              {data.nameError}
            </p>
          )}
        </div>
        {oldOnboarding && (
          <>
            <div>
              <Label htmlFor="onboarding-license">License number (optional)</Label>
              <Input
                id="onboarding-license"
                type="text"
                value={data.licenseNumber ?? ""}
                onChange={(e) => onChange("licenseNumber", e.target.value)}
                placeholder="SL1234567"
                className="mt-2"
              />
            </div>
            <div>
              <Label htmlFor="onboarding-brokerage">Brokerage (optional)</Label>
              <Input
                id="onboarding-brokerage"
                type="text"
                value={data.brokerage ?? ""}
                onChange={(e) => onChange("brokerage", e.target.value)}
                placeholder="ABC Realty"
                className="mt-2"
              />
            </div>
            <div>
              <Label htmlFor="onboarding-phone">Phone (optional)</Label>
              <Input
                id="onboarding-phone"
                type="tel"
                autoComplete="tel"
                value={data.phone ?? ""}
                onChange={(e) => onChange("phone", e.target.value)}
                placeholder="(555) 123-4567"
                className="mt-2"
              />
            </div>
          </>
        )}
      </div>
    </form>
  );
}

/** A web address made from the person's name, e.g. "Jane Smith" -> "janesmith". */
function suggestSubdomain(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 32);
}
/** Addresses the backend assigns before the person picks one are long random strings. */
const looksGenerated = (subdomain: string) => /^[a-z0-9]{20,}$/.test(subdomain);

function PlanStep() {
  const handlePlanSelect = (tier: string, isAnnual: boolean) => {
    // TODO: Initiate Stripe Checkout session and redirect
    // After successful payment, Stripe webhook updates the org record
    toast.info(
      `Selected ${tier} (${isAnnual ? "annual" : "monthly"}). Stripe Checkout integration pending.`,
    );
  };

  return (
    <div className="space-y-8">
      <div className="text-center">
        <span aria-hidden="true" className="gold-rule mx-auto mb-5" />
        <h2 className="text-2xl">Choose Your Plan</h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
          All plans include a 14-day free trial. No credit card required to
          start.
        </p>
      </div>
      <PlanSelection onSelect={handlePlanSelect} />
    </div>
  );
}

function SubdomainStep({
  data,
  onChange,
}: {
  data: Record<string, string>;
  onChange: (field: string, value: string) => void;
}) {
  const subdomain = data.subdomain ?? "";
  // Simple client-side validation pattern
  const isValid = /^[a-z0-9]([a-z0-9-]{0,30}[a-z0-9])?$/.test(subdomain);

  return (
    <div className="space-y-8">
      <div className="text-center">
        <span aria-hidden="true" className="gold-rule mx-auto mb-5" />
        <h2 className="text-2xl">Choose Your Subdomain</h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
          This will be your website URL. You can add a custom domain later.
        </p>
      </div>

      <div className="mx-auto max-w-md">
        <div className="flex items-center gap-0">
          <Input
            type="text"
            value={subdomain}
            onChange={(e) =>
              onChange(
                "subdomain",
                e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""),
              )
            }
            placeholder="yourname"
            className="w-full rounded-r-none"
          />
          <span className="flex h-10 shrink-0 items-center rounded-r-lg border border-l-0 border-input bg-muted px-3 text-sm text-muted-foreground">
            .{PLATFORM_DOMAIN}
          </span>
        </div>
        {subdomain && (
          <p
            className={`mt-2 text-xs ${isValid ? "text-success" : "text-destructive"}`}
          >
            {isValid
              ? `Your site will be at https://${subdomain}.${PLATFORM_DOMAIN}`
              : "Use only lowercase letters, numbers, and hyphens (2-32 characters)."}
          </p>
        )}
      </div>
    </div>
  );
}

function BrandingStep({
  data,
  onChange,
}: {
  data: Record<string, string>;
  onChange: (field: string, value: string) => void;
}) {
  return (
    <div className="space-y-8">
      <div className="text-center">
        <span aria-hidden="true" className="gold-rule mx-auto mb-5" />
        <h2 className="text-2xl">Brand Your Platform</h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
          Customize colors and branding. You can always change these later in
          Settings.
        </p>
      </div>

      <div className="mx-auto max-w-md space-y-5">
        <div>
          <Label>Primary Color</Label>
          <div className="mt-3 flex flex-wrap gap-3">
            {[
              "#173e38",
              "#059669",
              "#dc2626",
              "#7c3aed",
              "#d97706",
              "#0f172a",
            ].map((color) => (
              <Button
                key={color}
                variant="ghost"
                size="icon-sm"
                onClick={() => onChange("primaryColor", color)}
                className={`h-10 w-10 rounded-lg ring-offset-2 ring-offset-background transition-shadow ${
                  data.primaryColor === color
                    ? "ring-2 ring-gold"
                    : "ring-1 ring-foreground/10 hover:ring-gold/60"
                }`}
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
        </div>

        <div>
          <Label>Logo</Label>
          <div className="mt-2 flex h-24 items-center justify-center rounded-lg border border-dashed border-input bg-card px-4 text-center">
            <div className="text-center">
              <p className="text-sm text-muted-foreground">
                Drag and drop or click to upload
              </p>
              <p className="text-xs text-muted-foreground">
                PNG, JPG, or SVG (max 2MB)
              </p>
              {/* TODO: Implement file upload with Convex file storage */}
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              onChange("primaryColor", "#173e38");
            }}
          >
            Use Defaults
          </Button>
        </div>
      </div>
    </div>
  );
}

function MlsStep() {
  const [mlsBoard, setMlsBoard] = useState("none");

  return (
    <div className="space-y-8">
      <div className="text-center">
        <span aria-hidden="true" className="gold-rule mx-auto mb-5" />
        <h2 className="text-2xl">Connect Your MLS</h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
          Link your MLS board to enable IDX search and listing sync.
        </p>
      </div>

      <div className="mx-auto max-w-md space-y-5">
        <div>
          <Label>MLS Board</Label>
          <Select
            value={mlsBoard}
            onValueChange={(v) => v !== null && setMlsBoard(v)}
          >
            <SelectTrigger className="mt-2 w-full">
              <SelectValue placeholder="Select your MLS board..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Select your MLS board...</SelectItem>
              <SelectItem value="fgcmls">
                FGCMLS (Florida Gulf Coast)
              </SelectItem>
              <SelectItem value="other">Other (contact support)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div>
          <Label>Agent MLS ID</Label>
          <Input type="text" placeholder="Your MLS agent ID" className="mt-2" />
        </div>

        <div className="rounded-lg bg-muted/70 p-4 text-center text-sm leading-6 text-muted-foreground">
          MLS connection requires API credentials. Contact support if you need
          help setting this up.
          {/* TODO: Implement MLS credential testing and connection flow */}
        </div>
      </div>
    </div>
  );
}

function EmailDomainStep() {
  return (
    <div className="space-y-8">
      <div className="text-center">
        <span aria-hidden="true" className="gold-rule mx-auto mb-5" />
        <h2 className="text-2xl">Email Domain Verification</h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
          Verify a sending domain to deliver emails from your own address.
        </p>
      </div>

      <div className="mx-auto max-w-md space-y-5">
        <div>
          <Label>Sending Domain</Label>
          <Input type="text" placeholder="yourdomain.com" className="mt-2" />
        </div>

        <div className="rounded-lg bg-muted/70 p-4 text-sm leading-6 text-muted-foreground">
          <p className="font-medium text-foreground">How it works:</p>
          <ol className="mt-2 list-inside list-decimal space-y-1">
            <li>Enter your domain above</li>
            <li>Add the DNS records we provide to your domain registrar</li>
            <li>Click verify to confirm the records are live</li>
          </ol>
          <p className="mt-2">
            {/* TODO: Implement Resend domain verification flow */}
            Domain verification powered by Resend.
          </p>
        </div>
      </div>
    </div>
  );
}

function SmsSetupStep() {
  return (
    <div className="space-y-8">
      <div className="text-center">
        <span aria-hidden="true" className="gold-rule mx-auto mb-5" />
        <h2 className="text-2xl">Texting</h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
          Phone carriers only deliver business texts from senders they have
          approved. Texting is not available yet: answer these now and they are
          ready for when it is. You can skip this and do it later in Settings.
        </p>
      </div>

      <div className="mx-auto max-w-xl">
        <TextingSetup signup />
      </div>
    </div>
  );
}

function ImportContactsStep() {
  return (
    <div className="space-y-8">
      <div className="text-center">
        <span aria-hidden="true" className="gold-rule mx-auto mb-5" />
        <h2 className="text-2xl">Import Your Contacts</h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
          Bring your existing contacts into {PLATFORM_NAME} via CSV upload.
        </p>
      </div>

      <div className="mx-auto max-w-md space-y-5">
        {/* The working import (Contacts → Import). Coming back to setup later picks up at this step. */}
        <Link
          href="/dashboard/contacts/import"
          className="flex h-36 items-center justify-center rounded-lg border border-dashed border-input bg-card px-4 transition-colors hover:border-gold hover:bg-secondary-fixed"
        >
          <div className="text-center">
            <svg
              className="mx-auto h-7 w-7 text-gold-deep"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"
              />
            </svg>
            <p className="mt-2 text-sm font-medium text-primary">
              Open the contact import
            </p>
            <p className="text-xs text-muted-foreground">
              Supports exports from Follow Up Boss, kvCORE, Realvolve, and
              generic CSV
            </p>
          </div>
        </Link>

        <div className="text-center">
          <Button variant="outline" size="sm" disabled>
            Download Sample CSV
          </Button>
        </div>
      </div>
    </div>
  );
}

function WebsiteContentStep({
  data,
  onChange,
}: {
  data: Record<string, string>;
  onChange: (field: string, value: string) => void;
}) {
  return (
    <div className="space-y-8">
      <div className="text-center">
        <span aria-hidden="true" className="gold-rule mx-auto mb-5" />
        <h2 className="text-2xl">Your Website Content</h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
          Set up your agent website headline and bio. You can customize
          everything later.
        </p>
      </div>

      <div className="mx-auto max-w-md space-y-5">
        <div>
          <Label>Headline</Label>
          <Input
            type="text"
            value={data.websiteHeadline ?? ""}
            onChange={(e) => onChange("websiteHeadline", e.target.value)}
            placeholder="Your Trusted Real Estate Partner"
            className="mt-2"
          />
        </div>

        <div>
          <Label>Bio</Label>
          <Textarea
            value={data.websiteBio ?? ""}
            onChange={(e) => onChange("websiteBio", e.target.value)}
            placeholder="Tell potential clients about yourself and your experience..."
            rows={4}
            className="mt-2 w-full"
          />
        </div>

        <div>
          <Label>Hero Image</Label>
          <div className="mt-2 flex h-24 items-center justify-center rounded-lg border border-dashed border-input bg-card px-4 text-center">
            <p className="text-sm text-muted-foreground">
              Upload a hero image for your website
            </p>
            {/* TODO: Implement hero image upload */}
          </div>
        </div>

        <div className="flex justify-end">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              onChange("websiteHeadline", "Your Trusted Real Estate Partner");
              onChange("websiteBio", "");
            }}
          >
            Use Defaults
          </Button>
        </div>
      </div>
    </div>
  );
}

function CompletionStep() {
  return (
    <div className="text-center">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-gold-wash text-gold-deep">
        <CheckCircle className="h-7 w-7" strokeWidth={1.25} />
      </div>
      <h2 className="mt-8 text-display-lg">
        You&apos;re All Set!
      </h2>
      <p className="mx-auto mt-4 max-w-md text-sm leading-6 text-muted-foreground">
        Your {PLATFORM_NAME} account is ready. Here are some suggested first
        actions:
      </p>

      <div className="mx-auto mt-10 grid max-w-lg grid-cols-1 gap-3 text-left sm:grid-cols-2">
        {[
          {
            title: "Add your first contact",
            href: "/dashboard/contacts",
            icon: UserPlus,
          },
          {
            title: "Manage follow-up tasks",
            href: "/dashboard/tasks",
            icon: Search,
          },
          {
            title: "Set up a drip campaign",
            href: "/dashboard/campaigns",
            icon: Mail,
          },
          {
            title: "Customize your website",
            href: "/dashboard/settings/website",
            icon: Paintbrush,
          },
        ]
          .filter((action) => isFeatureRouteAvailable(action.href))
          .map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.title}
                href={action.href}
                data-action-card
                className="group flex min-h-16 items-center gap-3 rounded-xl bg-card px-4 py-4 shadow-soft ring-1 ring-foreground/[0.07] transition-shadow hover:ring-gold/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-wash text-gold-deep">
                  <Icon className="h-4 w-4" strokeWidth={1.5} />
                </span>
                <span className="text-sm font-medium text-foreground">
                  {action.title}
                </span>
                <ArrowRight
                  aria-hidden="true"
                  className="ml-auto h-4 w-4 shrink-0 text-gold-deep transition-transform group-hover:translate-x-0.5"
                  strokeWidth={1.5}
                />
              </Link>
            );
          })}
      </div>

      <div className="mt-10">
        <Link
          href="/dashboard"
          className="inline-flex h-12 w-full items-center justify-center rounded-lg bg-primary px-8 text-sm font-medium tracking-[0.01em] text-primary-foreground shadow-sm transition-all duration-200 hover:bg-forest-soft hover:shadow-md active:translate-y-px sm:w-auto"
        >
          Go to Dashboard
        </Link>
      </div>
    </div>
  );
}

export default function OnboardingPage() {
  const router = useRouter();
  const { isLoaded: userLoaded, isSignedIn, user } = useUser();
  const { organization: clerkOrg, isLoaded: clerkOrgLoaded } =
    useOrganization();
  const orgList = useOrganizationList();
  const { isAuthenticated } = useConvexAuth();

  const convexOrg = useQuery(
    api.organizations.getCurrentOrNull,
    isAuthenticated ? {} : "skip",
  );

  const bootstrap = useMutation(api.organizations.bootstrapFromIdentity);
  const saveProfile = useMutation(api.organizations.saveOnboardingProfile);
  const saveSubdomain = useMutation(api.organizations.saveSubdomain);
  const saveBranding = useMutation(api.organizations.saveBranding);
  const saveWebsiteContent = useMutation(api.organizations.saveWebsiteContent);
  const setStep = useMutation(api.organizations.setOnboardingStep);
  const markComplete = useMutation(api.organizations.markOnboardingComplete);

  const [currentStep, setCurrentStep] = useState(0);
  const [formData, setFormData] = useState<Record<string, string>>({});
  const [isComplete, setIsComplete] = useState(false);
  const [busy, setBusy] = useState(false);

  // Backfill when a Clerk org exists but the Convex row doesn't (e.g.
  // the org.created webhook hasn't been delivered yet, or never wired).
  const backfilledRef = useRef(false);
  useEffect(() => {
    if (backfilledRef.current) return;
    if (!isAuthenticated) return;
    if (convexOrg !== null) return; // undefined = loading; truthy = already exists
    if (!clerkOrg) return; // welcome step will create one
    backfilledRef.current = true;
    bootstrap({ name: clerkOrg.name }).catch((err) => {
      backfilledRef.current = false;
      toast.error(
        `Couldn't initialize your workspace: ${err instanceof Error ? err.message : String(err)}`,
      );
    });
  }, [isAuthenticated, convexOrg, clerkOrg, bootstrap]);

  // Resume: hydrate form + jump to saved step the first time the org loads.
  const resumedRef = useRef(false);
  useEffect(() => {
    if (resumedRef.current) return;
    if (!convexOrg) return;
    resumedRef.current = true;
    if (convexOrg.onboardingCompletedAt) {
      // Hydrate the saved server state once after the organization loads.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIsComplete(true);
      return;
    }
    if (convexOrg.onboardingStep) {
      const idx = STEPS.findIndex((s) => s.key === convexOrg.onboardingStep);
      if (idx > 0) setCurrentStep(idx);
    }
    setFormData((prev) => ({
      subdomain: convexOrg.subdomain ?? "",
      primaryColor: convexOrg.primaryColor ?? "",
      websiteHeadline: convexOrg.heroHeadline ?? "",
      websiteBio: convexOrg.agentBio ?? "",
      brokerage: convexOrg.agentBrokerage ?? "",
      licenseNumber: convexOrg.agentLicense ?? "",
      ...prev,
    }));
  }, [convexOrg]);

  const updateField = useCallback((field: string, value: string) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
      ...(field === "agentName" ? { nameError: "" } : {}),
    }));
  }, []);

  // What is already known about them, so a late answer never wipes it: their own record first (once their workspace
  // exists it is waited for, so the sign-in service's never gets there before it), else what sign-up asked. A record
  // holding the workspace's name as theirs (an old fault) is not their name.
  const me = useQuery(api.users.getCurrent, convexOrg ? {} : "skip");
  const ready = userLoaded && convexOrg !== undefined && (convexOrg === null || me !== undefined);
  const ownName = me?.name?.trim() && me.name.trim() !== convexOrg?.name?.trim() ? me.name.trim() : "";
  const knownName = ownName || user?.fullName || "";
  const knownPhone = me?.phone?.trim() || user?.primaryPhoneNumber?.phoneNumber || "";
  const knownLicense = me?.licenseNumber?.trim() ?? "";
  const knownBrokerage = me?.brokerageName?.trim() ?? "";
  useEffect(() => {
    if (!ready) return;
    if (!knownName && !knownPhone && !knownLicense && !knownBrokerage) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFormData((prev) => ({
      ...prev,
      agentName: prev.agentName ?? knownName,
      phone: prev.phone ?? knownPhone,
      // What the workspace holds (filled in on load) comes first; their record only fills what it left empty.
      ...(knownLicense && !prev.licenseNumber ? { licenseNumber: knownLicense } : {}),
      ...(knownBrokerage && !prev.brokerage ? { brokerage: knownBrokerage } : {}),
    }));
  }, [ready, knownName, knownPhone, knownLicense, knownBrokerage]);

  const ensureClerkOrg = async (orgName: string) => {
    if (clerkOrg) return;
    if (
      !orgList.isLoaded ||
      !orgList.createOrganization ||
      !orgList.setActive
    ) {
      throw new Error("Account not ready yet — please try again in a moment.");
    }
    const created = await orgList.createOrganization({ name: orgName });
    await orgList.setActive({ organization: created.id });
  };

  const handleNext = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const stepKey = STEPS[currentStep].key;
      switch (stepKey) {
        case "welcome": {
          // Not before what is known about them is in the form: the answer would save blanks over it, for good.
          if (!ready) return;
          const name = (formData.agentName ?? "").trim();
          if (!name) {
            updateField("nameError", "Enter your name to continue.");
            return;
          }
          const orgName = `${name}'s Real Estate`;
          await ensureClerkOrg(orgName);
          await bootstrap({ name: orgName });
          await saveProfile({
            agentName: name,
            licenseNumber: formData.licenseNumber || undefined,
            brokerage: formData.brokerage || undefined,
            phone: formData.phone || undefined,
          });
          // Offer a readable web address instead of the random one assigned at creation.
          setFormData((prev) =>
            !prev.subdomain || looksGenerated(prev.subdomain)
              ? { ...prev, subdomain: suggestSubdomain(name) }
              : prev,
          );
          break;
        }
        case "subdomain": {
          const sub = (formData.subdomain ?? "").trim();
          if (!sub) {
            toast.error("Pick a subdomain to continue");
            return;
          }
          await saveSubdomain({ subdomain: sub });
          break;
        }
        case "branding": {
          await saveBranding({
            primaryColor: formData.primaryColor || undefined,
          });
          break;
        }
        case "website": {
          const tooLong = bioProblem(formData.websiteBio ?? "");
          if (tooLong) {
            toast.error(tooLong);
            return;
          }
          await saveWebsiteContent({
            heroHeadline: formData.websiteHeadline || undefined,
            bio: formData.websiteBio || undefined,
          });
          break;
        }
        // plan / mls / email / sms / import: integrations land in later phases.
      }

      if (currentStep < STEPS.length - 1) {
        const nextKey = STEPS[currentStep + 1].key;
        try {
          await setStep({ step: nextKey });
        } catch {
          // Non-fatal — resume convenience only.
        }
        setCurrentStep(currentStep + 1);
      } else {
        await markComplete({});
        if (oldOnboarding) {
          setIsComplete(true);
        } else {
          // One question asked: go straight to the workspace, where the first step is waiting.
          router.push("/dashboard");
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const handleBack = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  const handleSkip = () => {
    handleNext();
  };

  const handleCompleteLater = async () => {
    try {
      // Mark complete so the dashboard guard lets them in. They can revisit
      // remaining steps from Settings later.
      if (convexOrg) {
        await markComplete({});
      }
    } catch {
      // Non-fatal for leaving: the dashboard guard sends the owner back here until the welcome question is answered.
    }
    router.push("/dashboard");
  };

  if (!userLoaded || !clerkOrgLoaded) {
    return <WaitingState>Loading...</WaitingState>;
  }

  if (!isSignedIn) {
    router.replace("/sign-in");
    return null;
  }

  if (isComplete) {
    return (
      <div className="mx-auto max-w-2xl py-10 sm:py-20">
        <CompletionStep />
      </div>
    );
  }

  const skippableSteps: StepKey[] = ["mls", "email", "sms", "import"];
  const canSkip = skippableSteps.includes(STEPS[currentStep].key);

  const renderStep = () => {
    switch (STEPS[currentStep].key) {
      case "welcome":
        return (
          <WelcomeStep
            data={formData}
            onChange={updateField}
            onSubmit={() => void handleNext()}
          />
        );
      case "plan":
        return <PlanStep />;
      case "subdomain":
        return <SubdomainStep data={formData} onChange={updateField} />;
      case "branding":
        return <BrandingStep data={formData} onChange={updateField} />;
      case "mls":
        return <MlsStep />;
      case "email":
        return <EmailDomainStep />;
      case "sms":
        return <SmsSetupStep />;
      case "import":
        return <ImportContactsStep />;
      case "website":
        return <WebsiteContentStep data={formData} onChange={updateField} />;
      default:
        return null;
    }
  };

  const nextLabel = busy
    ? "Saving..."
    : STEPS[currentStep].key === "welcome" && !ready
      ? "Getting your details…"
      : currentStep === STEPS.length - 1
        ? oldOnboarding
          ? "Finish Setup"
          : "Open my workspace"
        : "Continue";
  const nextDisabled = busy || (STEPS[currentStep].key === "welcome" && !ready);

  if (!oldOnboarding) {
    // The name box is the first thing on the card and its button the only thing to press. The button keeps one size
    // whatever it says, so "Getting your details…" never moves the card.
    return (
      <div className="flex min-h-[70svh] flex-col items-center justify-center py-2 sm:py-8">
        <div data-welcome-monogram aria-hidden="true">
          <EngravedMonogram className="h-14 w-auto text-gold sm:h-16" />
        </div>
        <div
          data-welcome-card
          className="settle mt-6 w-full max-w-lg rounded-xl bg-card px-6 pb-9 pt-10 shadow-soft ring-1 ring-foreground/[0.07] sm:px-10 sm:pb-11 sm:pt-12"
        >
          {renderStep()}
          <div className="mx-auto mt-8 max-w-sm">
            <Button onClick={handleNext} disabled={nextDisabled} size="lg" className="w-full">
              {nextLabel}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl py-6 sm:py-12">
      {oldOnboarding && (
        <ProgressBar currentStep={currentStep} totalSteps={STEPS.length} />
      )}

      <div
        className={
          oldOnboarding ? "mt-12 min-h-[400px]" : "sm:mt-8"
        }
      >
        {renderStep()}
      </div>

      <div
        className={
          oldOnboarding
            ? "mt-8 flex flex-wrap items-center justify-between gap-3 border-t pt-6"
            : "mx-auto mt-8 max-w-sm"
        }
      >
        <div className="flex gap-2 empty:hidden">
          {oldOnboarding && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleCompleteLater}
              disabled={busy || !convexOrg}
            >
              Finish this later
            </Button>
          )}
        </div>

        <div className="flex gap-2">
          {currentStep > 0 && (
            <Button variant="outline" onClick={handleBack} disabled={busy}>
              Back
            </Button>
          )}
          {canSkip && (
            <Button variant="ghost" onClick={handleSkip} disabled={busy}>
              Skip
            </Button>
          )}
          <Button
            onClick={handleNext}
            disabled={busy || (STEPS[currentStep].key === "welcome" && !ready)}
            size={oldOnboarding ? "default" : "lg"}
            className={oldOnboarding ? undefined : "w-full"}
          >
            {busy
              ? "Saving..."
              : STEPS[currentStep].key === "welcome" && !ready
                ? "Getting your details…"
              : currentStep === STEPS.length - 1
                ? oldOnboarding
                  ? "Finish Setup"
                  : "Open my workspace"
                : "Continue"}
          </Button>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PLATFORM_NAME } from "@/lib/constants";
import { UserPlus, Search, Mail, Paintbrush, CheckCircle } from "lucide-react";
import { PlanSelection } from "@/components/dashboard/plan-selection";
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

import {
  developmentFeaturesEnabled,
  isFeatureRouteAvailable,
} from "@/lib/feature-readiness";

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
    title: "SMS Setup",
    description: "Provision your phone number",
  },
  {
    key: "import",
    title: "Import Contacts",
    description: "Bring your contacts",
  },
  { key: "website", title: "Website Content", description: "Set up your site" },
] as const;

const STEPS = developmentFeaturesEnabled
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
      <div className="mb-2 flex justify-between text-xs text-on-surface-variant">
        <span>
          Step {currentStep + 1} of {totalSteps}
        </span>
        <span>{Math.round(progress)}% complete</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-md bg-surface-container-high">
        <div
          className="h-full rounded-md bg-primary transition-all duration-300"
          style={{ width: `${progress}%` }}
        />
      </div>
      <div className="mt-3 flex gap-1">
        {STEPS.map((step, i) => (
          <Button
            key={step.key}
            variant="ghost"
            size="sm"
            onClick={() => {}}
            className={`flex-1 rounded-sm py-1 text-center text-[10px] transition-colors ${
              i === currentStep
                ? "bg-primary text-primary-foreground font-medium"
                : i < currentStep
                  ? "bg-primary/20 text-primary"
                  : "bg-surface-container-high text-on-surface-variant"
            }`}
            title={step.title}
          >
            <span className="hidden sm:inline">{step.title}</span>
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
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div className="text-center">
        <h2 className="text-2xl font-semibold">Welcome to {PLATFORM_NAME}!</h2>
        <p className="mt-2 text-on-surface-variant">
          {developmentFeaturesEnabled
            ? "Tell us who you are. Only your name is needed; the rest can wait."
            : "One quick question and your workspace is ready."}
        </p>
      </div>

      <div className="mx-auto max-w-md space-y-4">
        <div>
          <Label htmlFor="onboarding-name">Your name</Label>
          <Input
            id="onboarding-name"
            type="text"
            autoFocus
            autoComplete="name"
            value={data.agentName ?? ""}
            onChange={(e) => onChange("agentName", e.target.value)}
            placeholder="Jane Smith"
            className="mt-1"
            aria-describedby={data.nameError ? "onboarding-name-error" : undefined}
            aria-invalid={data.nameError ? true : undefined}
          />
          {data.nameError && (
            <p id="onboarding-name-error" role="alert" className="mt-1 text-sm text-error">
              {data.nameError}
            </p>
          )}
        </div>
        {developmentFeaturesEnabled && (
          <>
            <div>
              <Label htmlFor="onboarding-license">License number (optional)</Label>
              <Input
                id="onboarding-license"
                type="text"
                value={data.licenseNumber ?? ""}
                onChange={(e) => onChange("licenseNumber", e.target.value)}
                placeholder="SL1234567"
                className="mt-1"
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
                className="mt-1"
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
                className="mt-1"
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
    <div className="space-y-4">
      <div className="text-center">
        <h2 className="text-xl font-semibold">Choose Your Plan</h2>
        <p className="mt-1 text-sm text-on-surface-variant">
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
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="text-xl font-semibold">Choose Your Subdomain</h2>
        <p className="mt-1 text-sm text-on-surface-variant">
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
            className="w-full rounded-l-md border px-3 py-2 text-sm"
          />
          <span className="rounded-r-md border border-l-0 bg-surface-container-high px-3 py-2 text-sm text-on-surface-variant">
            .realplatform.com
          </span>
        </div>
        {subdomain && (
          <p
            className={`mt-2 text-xs ${isValid ? "text-success" : "text-error"}`}
          >
            {isValid
              ? `Your site will be at https://${subdomain}.realplatform.com`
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
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="text-xl font-semibold">Brand Your Platform</h2>
        <p className="mt-1 text-sm text-on-surface-variant">
          Customize colors and branding. You can always change these later in
          Settings.
        </p>
      </div>

      <div className="mx-auto max-w-md space-y-4">
        <div>
          <Label>Primary Color</Label>
          <div className="mt-2 flex gap-2">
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
                className={`h-10 w-10 rounded-md border-2 ${
                  data.primaryColor === color
                    ? "border-foreground ring-2 ring-offset-2"
                    : "border-transparent"
                }`}
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
        </div>

        <div>
          <Label>Logo</Label>
          <div className="mt-1 flex h-24 items-center justify-center rounded-md border-2 border-dashed">
            <div className="text-center">
              <p className="text-sm text-on-surface-variant">
                Drag and drop or click to upload
              </p>
              <p className="text-xs text-on-surface-variant">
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
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="text-xl font-semibold">Connect Your MLS</h2>
        <p className="mt-1 text-sm text-on-surface-variant">
          Link your MLS board to enable IDX search and listing sync.
        </p>
      </div>

      <div className="mx-auto max-w-md space-y-4">
        <div>
          <Label>MLS Board</Label>
          <Select
            value={mlsBoard}
            onValueChange={(v) => v !== null && setMlsBoard(v)}
          >
            <SelectTrigger className="mt-1 w-full">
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
          <Input type="text" placeholder="Your MLS agent ID" className="mt-1" />
        </div>

        <div className="rounded-md border bg-surface-container-high/30 p-4 text-center text-sm text-on-surface-variant">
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
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="text-xl font-semibold">Email Domain Verification</h2>
        <p className="mt-1 text-sm text-on-surface-variant">
          Verify a sending domain to deliver emails from your own address.
        </p>
      </div>

      <div className="mx-auto max-w-md space-y-4">
        <div>
          <Label>Sending Domain</Label>
          <Input type="text" placeholder="yourdomain.com" className="mt-1" />
        </div>

        <div className="rounded-md border bg-surface-container-high/30 p-4 text-sm text-on-surface-variant">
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
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="text-xl font-semibold">SMS Phone Number</h2>
        <p className="mt-1 text-sm text-on-surface-variant">
          Provision a local phone number for sending and receiving SMS messages.
        </p>
      </div>

      <div className="mx-auto max-w-md space-y-4">
        <div>
          <Label>Area Code Preference</Label>
          <Input type="text" placeholder="239" maxLength={3} className="mt-1" />
          <p className="mt-1 text-xs text-on-surface-variant">
            We&apos;ll find an available number with this area code.
          </p>
        </div>

        <div className="rounded-md border bg-surface-container-high/30 p-4 text-sm text-on-surface-variant">
          {/* TODO: Implement Twilio phone number provisioning */}
          Phone number provisioning requires Twilio sub-account setup and 10DLC
          registration. This will be completed after your account is active.
        </div>
      </div>
    </div>
  );
}

function ImportContactsStep() {
  return (
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="text-xl font-semibold">Import Your Contacts</h2>
        <p className="mt-1 text-sm text-on-surface-variant">
          Bring your existing contacts into {PLATFORM_NAME} via CSV upload.
        </p>
      </div>

      <div className="mx-auto max-w-md space-y-4">
        <div className="flex h-32 items-center justify-center rounded-md border-2 border-dashed">
          <div className="text-center">
            <svg
              className="mx-auto h-8 w-8 text-on-surface-variant"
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
            <p className="mt-2 text-sm text-on-surface-variant">
              Drag and drop a CSV file, or click to browse
            </p>
            <p className="text-xs text-on-surface-variant">
              Supports exports from Follow Up Boss, kvCORE, Realvolve, and
              generic CSV
            </p>
          </div>
        </div>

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
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="text-xl font-semibold">Your Website Content</h2>
        <p className="mt-1 text-sm text-on-surface-variant">
          Set up your agent website headline and bio. You can customize
          everything later.
        </p>
      </div>

      <div className="mx-auto max-w-md space-y-4">
        <div>
          <Label>Headline</Label>
          <Input
            type="text"
            value={data.websiteHeadline ?? ""}
            onChange={(e) => onChange("websiteHeadline", e.target.value)}
            placeholder="Your Trusted Real Estate Partner"
            className="mt-1"
          />
        </div>

        <div>
          <Label>Bio</Label>
          <Textarea
            value={data.websiteBio ?? ""}
            onChange={(e) => onChange("websiteBio", e.target.value)}
            placeholder="Tell potential clients about yourself and your experience..."
            rows={4}
            className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
          />
        </div>

        <div>
          <Label>Hero Image</Label>
          <div className="mt-1 flex h-24 items-center justify-center rounded-md border-2 border-dashed">
            <p className="text-sm text-on-surface-variant">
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
    <div className="space-y-6 text-center">
      <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-md bg-success/10">
        <CheckCircle className="h-10 w-10 text-success" strokeWidth={1.5} />
      </div>
      <h2 className="font-sans text-2xl font-semibold text-on-surface">
        You&apos;re All Set!
      </h2>
      <p className="mx-auto max-w-md text-on-surface-variant">
        Your {PLATFORM_NAME} account is ready. Here are some suggested first
        actions:
      </p>

      <div className="mx-auto grid max-w-lg grid-cols-1 gap-3 text-left sm:grid-cols-2">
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
                className="flex items-center gap-3 rounded-xl border border-outline-variant/30 p-4 hover:bg-surface-container-high/50 transition-colors"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-fixed text-primary">
                  <Icon className="h-4 w-4" strokeWidth={1.5} />
                </span>
                <span className="text-sm font-medium text-on-surface">
                  {action.title}
                </span>
              </Link>
            );
          })}
      </div>

      <div className="pt-4">
        <Link
          href="/dashboard"
          className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-8 text-sm font-semibold text-on-primary shadow-md transition-all hover:shadow-sm active:scale-[0.98]"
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

  // Sign-up already asked for a name and phone on some setups: do not ask twice.
  const knownName = user?.fullName ?? "";
  const knownPhone = user?.primaryPhoneNumber?.phoneNumber ?? "";
  useEffect(() => {
    if (!knownName && !knownPhone) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFormData((prev) => ({
      ...prev,
      agentName: prev.agentName ?? knownName,
      phone: prev.phone ?? knownPhone,
    }));
  }, [knownName, knownPhone]);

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
        if (developmentFeaturesEnabled) {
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
      // Non-fatal — guard only blocks on missing Convex row, not completion.
    }
    router.push("/dashboard");
  };

  if (!userLoaded || !clerkOrgLoaded) {
    return (
      <div className="mx-auto max-w-2xl py-12 text-center text-on-surface-variant">
        Loading...
      </div>
    );
  }

  if (!isSignedIn) {
    router.replace("/sign-in");
    return null;
  }

  if (isComplete) {
    return (
      <div className="mx-auto max-w-2xl py-12">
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

  return (
    <div className="mx-auto max-w-3xl py-8">
      {developmentFeaturesEnabled && (
        <ProgressBar currentStep={currentStep} totalSteps={STEPS.length} />
      )}

      <div className="mt-8 min-h-[400px]">{renderStep()}</div>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t pt-6">
        <div className="flex gap-2">
          {developmentFeaturesEnabled && (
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
          <Button onClick={handleNext} disabled={busy}>
            {busy
              ? "Saving..."
              : currentStep === STEPS.length - 1
                ? developmentFeaturesEnabled
                  ? "Finish Setup"
                  : "Open my workspace"
                : "Continue"}
          </Button>
        </div>
      </div>
    </div>
  );
}

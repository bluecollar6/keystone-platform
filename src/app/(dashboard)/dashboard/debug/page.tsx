"use client";

import { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { useAuth, useOrganization, useUser } from "@clerk/nextjs";
import { api as _api } from "../../../../../convex/_generated/api";
import { logger } from "@/lib/logger";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

export default function DebugPage() {
  // Clerk client-side state
  const { isLoaded, isSignedIn, orgId, userId, getToken } = useAuth();
  const { organization } = useOrganization();
  const { user } = useUser();

  // Convex server-side identity check
  const convexAuth = useQuery(api.organizations.debugAuth);

  const handleCheckToken = async () => {
    try {
      const token = await getToken({ template: "convex" });
      if (token) {
        // Decode JWT payload (base64)
        const payload = JSON.parse(atob(token.split(".")[1]));
        logger.info("Convex JWT payload", payload);
        toast.success(
          `JWT decoded successfully! iss: ${payload.iss} | org_id: ${payload.org_id ?? "NOT SET"} — Full payload logged to console.`
        );
      } else {
        toast.error(
          'No token returned for template "convex". Create a JWT Template named "convex" in the Clerk Dashboard → JWT Templates.'
        );
      }
    } catch (err) {
      toast.error(
        `Token error: ${err instanceof Error ? err.message : String(err)} — This usually means the "convex" JWT template doesn't exist in Clerk.`
      );
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl text-primary">Auth Debug</h1>
        <p className="mt-1.5 text-sm text-on-surface-variant">
          This page diagnoses Clerk → Convex authentication.
        </p>
      </div>

      {/* Step 1: Clerk loaded? */}
      <Section title="1. Clerk SDK Loaded">
        <Status ok={isLoaded} label={isLoaded ? "Yes" : "Loading..."} />
      </Section>

      {/* Step 2: Signed in? */}
      <Section title="2. Clerk Signed In">
        <Status
          ok={!!isSignedIn}
          label={isSignedIn ? `Yes (${userId})` : "No — user is not signed in"}
        />
        {user && (
          <Detail label="Email" value={user.primaryEmailAddress?.emailAddress} />
        )}
      </Section>

      {/* Step 3: Org selected? */}
      <Section title="3. Clerk Organization Selected">
        <Status
          ok={!!orgId}
          label={
            orgId
              ? `Yes (${orgId})`
              : "No — no organization selected. User must create or select an org."
          }
        />
        {organization && (
          <>
            <Detail label="Org Name" value={organization.name} />
            <Detail label="Org Slug" value={organization.slug} />
          </>
        )}
        {!orgId && isSignedIn && (
          <p className="mt-2 text-sm text-error">
            Fix: The user needs to create an organization in Clerk, or you
            need to enable &quot;Personal accounts are organizations&quot; in Clerk
            settings.
          </p>
        )}
      </Section>

      {/* Step 4: JWT Token */}
      <Section title='4. Clerk JWT Token (template: "convex")'>
        <Button size="sm" onClick={handleCheckToken}>
          Check Token
        </Button>
        <p className="mt-2 text-xs text-on-surface-variant">
          Clicks above will attempt to get a JWT with template=&quot;convex&quot;.
          If this fails, you need to create the Convex JWT template in
          Clerk Dashboard → JWT Templates.
        </p>
      </Section>

      {/* Step 5: Convex sees identity? */}
      <Section title="5. Convex Server Identity">
        {convexAuth === undefined ? (
          <p className="text-on-surface-variant">Loading query...</p>
        ) : (
          <>
            <Status
              ok={convexAuth.hasIdentity}
              label={
                convexAuth.hasIdentity
                  ? "Convex sees authenticated user"
                  : "Convex sees NO identity — JWT is not reaching Convex"
              }
            />
            {convexAuth.hasIdentity && (
              <>
                <Detail label="Subject" value={convexAuth.subject} />
                <Detail label="Issuer" value={convexAuth.issuer} />
                <Detail label="Org ID" value={convexAuth.orgId} />
                <Detail
                  label="Token Identifier"
                  value={convexAuth.tokenIdentifier}
                />
              </>
            )}
            {!convexAuth.hasIdentity && (
              <div className="mt-2 rounded-md bg-error-container p-3 text-sm text-on-error-container">
                <p className="font-medium">Common causes:</p>
                <ul className="mt-1 list-disc pl-5 space-y-1">
                  <li>
                    Missing JWT Template: Create a &quot;convex&quot; template in Clerk
                    Dashboard → JWT Templates
                  </li>
                  <li>
                    Issuer mismatch: Convex env CLERK_JWT_ISSUER_DOMAIN must
                    match the Clerk issuer URL
                  </li>
                  <li>
                    auth.config.ts: applicationID must be &quot;convex&quot;
                  </li>
                  <li>
                    ConvexProviderWithClerk not wrapping the page
                  </li>
                </ul>
              </div>
            )}
          </>
        )}
      </Section>

      {/* Step 6: Org exists in Convex? */}
      <Section title="6. Organization in Convex DB">
        {convexAuth?.orgId ? (
          <OrgCheck clerkOrgId={convexAuth.orgId} />
        ) : (
          <p className="text-on-surface-variant">
            Skipped — need Convex identity with orgId first.
          </p>
        )}
      </Section>

      {/* TODO: Remove this section before go-to-market launch */}
      <Section title="7. Seed Data">
        <p className="text-sm text-on-surface-variant mb-3">
          Wipe all org data and re-seed with fresh demo data. This deletes
          contacts, transactions, showings, listings, tasks, and all other
          org-scoped records, then creates a clean set.
        </p>
        <ResetAndSeedButton />
      </Section>
    </div>
  );
}

// TODO: Remove ResetAndSeedButton before go-to-market launch
function ResetAndSeedButton() {
  const resetAndSeed = useMutation(_api.seedTestData.resetAndSeed);
  const [isRunning, setIsRunning] = useState(false);

  const handleReset = async () => {
    if (!confirm("This will DELETE all org data and re-seed. Are you sure?")) return;
    setIsRunning(true);
    try {
      const result = await resetAndSeed();
      toast.success(
        `Reset complete! Deleted ${result.deleted} rows, re-seeded ${Object.values(result.seeded).filter((v): v is number => typeof v === "number").reduce((a, b) => a + b, 0)} records.`
      );
    } catch (err) {
      toast.error(`Reset failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <Button
      size="sm"
      variant="destructive"
      onClick={handleReset}
      disabled={isRunning}
    >
      {isRunning ? "Resetting..." : "Reset & Re-seed All Data"}
    </Button>
  );
}

function OrgCheck({ clerkOrgId }: { clerkOrgId: string }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const org = useQuery((_api as any).organizations.getCurrent);

  if (org === undefined) {
    return <p className="text-on-surface-variant">Loading org query...</p>;
  }

  if (org === null) {
    return (
      <div>
        <Status ok={false} label={`No org found for clerkOrgId: ${clerkOrgId}`} />
        <p className="mt-2 text-sm text-error">
          Fix: Run the seed command:
          <code className="ml-1 rounded bg-surface-container-high px-1 text-xs">
            npx convex run organizations:seed {`'{"clerkOrgId":"${clerkOrgId}",...}'`}
          </code>
        </p>
      </div>
    );
  }

  return (
    <div>
      <Status ok={true} label={`Found: ${org.name} (${org.subdomain})`} />
      <Detail label="Tier" value={org.tier} />
      <Detail label="Status" value={org.status} />
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07]">
      <h2 className="text-sm font-medium text-on-surface-variant">
        {title}
      </h2>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function Status({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <span
        className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${ok ? "bg-success" : "bg-error"}`}
      />
      <span className="text-sm">{label}</span>
    </div>
  );
}

function Detail({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="mt-1 text-sm">
      <span className="text-on-surface-variant">{label}:</span>{" "}
      <code className="rounded bg-surface-container-high px-1 text-xs">{value ?? "null"}</code>
    </div>
  );
}

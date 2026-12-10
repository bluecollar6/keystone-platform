"use client";

import { useState } from "react";
import { useMutation, useAction } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input"
import { toast } from "sonner"
import { PLATFORM_DOMAIN } from "@/lib/constants"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Button variant="outline" size="sm" onClick={handleCopy}>
      {copied ? "Copied!" : "Copy"}
    </Button>
  );
}

function DnsRecordRow({
  type,
  name,
  value,
}: {
  type: string;
  name: string;
  value: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-paper px-4 py-3 text-sm">
      <span className="w-16 shrink-0 font-mono text-xs font-semibold tracking-wide text-gold-deep">{type}</span>
      <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
        {name}
      </span>
      <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
        {value}
      </span>
      <CopyButton text={value} />
    </div>
  );
}

function StatusBadge({
  verified,
  label,
}: {
  verified: boolean;
  label?: string;
}) {
  return (
    <Badge
      className={`rounded-md ${
        verified
          ? "bg-success-container text-success"
          : "bg-warning-container text-warning"
      }`}
    >
      {label ?? (verified ? "Verified" : "Waiting")}
    </Badge>
  );
}

export default function DomainSettingsPage() {
  const domainSettings = useAuthedQuery(api.domains.getDomainSettings);
  const setCustomDomain = useAction(api.domainActions.configureWebsite);
  const verifyCustomDomain = useAction(api.domainActions.verifyWebsite);
  const removeCustomDomain = useMutation(api.domains.removeCustomDomain);
  const setEmailDomain = useAction(api.domainActions.configureEmail);
  const updateEmailDomainStatus = useAction(api.domainActions.verifyEmail);

  const [domainInput, setDomainInput] = useState("");
  const [domainError, setDomainError] = useState("");
  const [domainLoading, setDomainLoading] = useState(false);
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailVerifyLoading, setEmailVerifyLoading] = useState(false);

  if (!domainSettings) {
    return <p className="text-sm text-muted-foreground">Loading...</p>;
  }
  // They are not sent what is set up, so nothing here may look as if it is not.
  if (domainSettings.canEdit === false) {
    return (
      <div className="max-w-4xl space-y-2">
        <h1 className="text-xl">Domain Settings</h1>
        <p className="text-sm leading-6 text-muted-foreground">Only the workspace&apos;s owner or an admin can see or change these settings.</p>
      </div>
    );
  }

  const handleAddDomain = async () => {
    setDomainError("");
    const domain = domainInput.toLowerCase().trim();
    if (!domain) {
      setDomainError("Please enter a domain.");
      return;
    }
    if (
      !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/.test(
        domain
      )
    ) {
      setDomainError("Invalid domain format. Example: www.yourdomain.com");
      return;
    }

    setDomainLoading(true);
    try {
      await setCustomDomain({ domain });
      setDomainInput("");
    } catch (err) {
      setDomainError(
        err instanceof Error ? err.message : "Failed to set domain"
      );
    } finally {
      setDomainLoading(false);
    }
  };

  const handleVerifyDomain = async () => {
    setVerifyLoading(true);
    try {
      // In production, this would call a Convex action that checks Cloudflare API.
      if (!domainSettings.cloudflareHostnameId && domainSettings.customDomain) {
        await setCustomDomain({ domain: domainSettings.customDomain });
      }
      const result = await verifyCustomDomain({});
      if (!result.verified) setDomainError("DNS or SSL is still pending. Check the records and retry.");
    } catch (err) {
      setDomainError(
        err instanceof Error ? err.message : "Verification failed"
      );
    } finally {
      setVerifyLoading(false);
    }
  };

  const handleRemoveDomain = async () => {
    try {
      await removeCustomDomain({});
    } catch (err) {
      setDomainError(
        err instanceof Error ? err.message : "Failed to remove domain"
      );
    }
  };

  const handleAddEmailDomain = async () => {
    setEmailLoading(true);
    try {
      await setEmailDomain({});
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to add email domain"
      );
    } finally {
      setEmailLoading(false);
    }
  };

  const handleVerifyEmailDomain = async () => {
    setEmailVerifyLoading(true);
    try {
      // In production, this calls a Convex action that checks Resend domain status.
      const result = await updateEmailDomainStatus({});
      if (!result.verified) toast.info("Email DNS verification is still pending.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Email verification failed"
      );
    } finally {
      setEmailVerifyLoading(false);
    }
  };

  const cnameTarget = domainSettings.cnameTarget ?? "Contact your platform administrator for the hosting CNAME target";
  const currentDomain = domainSettings.customDomain;

  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="text-xl">Domain Settings</h1>

      {/* Custom Domain Section */}
      <Card className="gap-4 p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg">Custom Domain</h2>
          {currentDomain && (
            <StatusBadge verified={domainSettings.customDomainVerified} />
          )}
        </div>
        <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
          Connect your own domain to serve your agent website (e.g.
          www.yourdomain.com). Your site is always accessible at{" "}
          <span className="font-mono text-[0.8125rem] text-foreground">
            {domainSettings.subdomain}.{PLATFORM_DOMAIN}
          </span>
          .
        </p>

        {!currentDomain ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <Input
                type="text"
                value={domainInput}
                onChange={(e) => setDomainInput(e.target.value)}
                placeholder="www.yourdomain.com"
                className="min-w-52 flex-1"
              />
              <Button onClick={handleAddDomain} disabled={domainLoading}>
                {domainLoading ? "Adding..." : "Add Domain"}
              </Button>
            </div>
            {domainError && (
              <p className="rounded-lg bg-error-container px-4 py-3 text-sm text-error">{domainError}</p>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-lg bg-muted/70 p-4 sm:p-5">
              <p className="mb-2 text-sm font-medium">
                Current domain:{" "}
                <span className="font-mono">{currentDomain}</span>
              </p>
              {!domainSettings.customDomainVerified && (
                <>
                  <p className="mb-3 text-sm text-muted-foreground">
                    Add the following CNAME record to your DNS provider:
                  </p>
                  <DnsRecordRow
                    type="CNAME"
                    name={currentDomain}
                    value={cnameTarget}
                  />
                </>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {!domainSettings.customDomainVerified && (
                <Button
                  onClick={handleVerifyDomain}
                  disabled={verifyLoading}
                >
                  {verifyLoading ? "Verifying..." : "Verify DNS"}
                </Button>
              )}
              <Button variant="outline" onClick={handleRemoveDomain}>
                Remove Domain
              </Button>
            </div>
            {domainError && (
              <p className="rounded-lg bg-error-container px-4 py-3 text-sm text-error">{domainError}</p>
            )}
          </div>
        )}
      </Card>

      {/* Email Domain Section (4E) */}
      <Card className="gap-4 p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg">Email Domain (Resend)</h2>
          {domainSettings.resendDomainId && (
            <StatusBadge verified={domainSettings.resendDomainVerified} />
          )}
        </div>
        <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
          Configure a custom email sending domain so emails come from your
          brand instead of {PLATFORM_DOMAIN}. Requires a custom domain to be
          set first.
        </p>

        {!currentDomain ? (
          <p className="rounded-lg bg-warning-container px-4 py-3 text-sm text-warning">
            Add a custom domain above before configuring email.
          </p>
        ) : !domainSettings.resendDomainId ? (
          <Button className="self-start" onClick={handleAddEmailDomain} disabled={emailLoading}>
            {emailLoading ? "Setting up..." : "Configure Email Domain"}
          </Button>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Add these DNS records to verify your email domain:
            </p>
            <div className="space-y-2">
              {domainSettings.emailDnsRecords.map((record: { type: string; name: string; value: string }, index: number) => (
                <DnsRecordRow key={index} type={record.type} name={record.name} value={record.value} />
              ))}
            </div>
            <div className="flex gap-2">
              {!domainSettings.resendDomainVerified && (
                <Button
                  onClick={handleVerifyEmailDomain}
                  disabled={emailVerifyLoading}
                >
                  {emailVerifyLoading ? "Verifying..." : "Verify Email DNS"}
                </Button>
              )}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input"
import { toast } from "sonner"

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
    <div className="flex items-center gap-4 rounded-xl border border-outline-variant/20 p-4 text-sm">
      <span className="w-16 shrink-0 font-mono font-semibold">{type}</span>
      <span className="min-w-0 flex-1 truncate font-mono text-on-surface-variant">
        {name}
      </span>
      <span className="min-w-0 flex-1 truncate font-mono text-on-surface-variant">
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
      className={
        verified
          ? "bg-success-container text-success"
          : "bg-warning-container text-warning"
      }
    >
      {label ?? (verified ? "Verified" : "Waiting")}
    </Badge>
  );
}

export default function DomainSettingsPage() {
  const domainSettings = useAuthedQuery(api.domains.getDomainSettings);
  const setCustomDomain = useMutation(api.domains.setCustomDomain);
  const verifyCustomDomain = useMutation(api.domains.verifyCustomDomain);
  const removeCustomDomain = useMutation(api.domains.removeCustomDomain);
  const setEmailDomain = useMutation(api.domains.setEmailDomain);
  const updateEmailDomainStatus = useMutation(
    api.domains.updateEmailDomainStatus
  );

  const [domainInput, setDomainInput] = useState("");
  const [domainError, setDomainError] = useState("");
  const [domainLoading, setDomainLoading] = useState(false);
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailVerifyLoading, setEmailVerifyLoading] = useState(false);

  if (!domainSettings) {
    return <p className="text-on-surface-variant">Loading...</p>;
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
      // For now, we mark as verified via the mutation (the action would set this based on CF status).
      await verifyCustomDomain({ verified: true });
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
      // In production, this calls a Convex action that creates a domain via Resend API
      // and stores the returned domain ID + DNS records.
      // For now, we store a placeholder domain ID.
      await setEmailDomain({
        resendDomainId: "placeholder_resend_domain_id",
        verified: false,
      });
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
      await updateEmailDomainStatus({ verified: true });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Email verification failed"
      );
    } finally {
      setEmailVerifyLoading(false);
    }
  };

  const cnameTarget = "proxy-fallback.realplatform.com";
  const currentDomain = domainSettings.customDomain;

  return (
    <div className="max-w-4xl space-y-8">
      <h1 className="font-heading text-2xl font-bold text-on-surface">Domain Settings</h1>

      {/* Custom Domain Section */}
      <Card className="space-y-4 p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-lg font-semibold text-on-surface">Custom Domain</h2>
          {currentDomain && (
            <StatusBadge verified={domainSettings.customDomainVerified} />
          )}
        </div>
        <p className="text-sm text-on-surface-variant">
          Connect your own domain to serve your agent website (e.g.
          www.yourdomain.com). Your site is always accessible at{" "}
          <span className="font-mono">
            {domainSettings.subdomain}.realplatform.com
          </span>
          .
        </p>

        {!currentDomain ? (
          <div className="space-y-2">
            <div className="flex gap-2">
              <Input
                type="text"
                value={domainInput}
                onChange={(e) => setDomainInput(e.target.value)}
                placeholder="www.yourdomain.com"
                className="flex-1"
              />
              <Button onClick={handleAddDomain} disabled={domainLoading}>
                {domainLoading ? "Adding..." : "Add Domain"}
              </Button>
            </div>
            {domainError && (
              <p className="text-sm text-error">{domainError}</p>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded border bg-surface-container-low/30 p-4">
              <p className="mb-2 text-sm font-medium">
                Current domain:{" "}
                <span className="font-mono">{currentDomain}</span>
              </p>
              {!domainSettings.customDomainVerified && (
                <>
                  <p className="mb-3 text-sm text-on-surface-variant">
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

            <div className="flex gap-2">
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
              <p className="text-sm text-error">{domainError}</p>
            )}
          </div>
        )}
      </Card>

      {/* Email Domain Section (4E) */}
      <Card className="space-y-4 p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-lg font-semibold text-on-surface">Email Domain (Resend)</h2>
          {domainSettings.resendDomainId && (
            <StatusBadge verified={domainSettings.resendDomainVerified} />
          )}
        </div>
        <p className="text-sm text-on-surface-variant">
          Configure a custom email sending domain so emails come from your
          brand instead of realplatform.com. Requires a custom domain to be
          set first.
        </p>

        {!currentDomain ? (
          <p className="text-sm text-warning">
            Add a custom domain above before configuring email.
          </p>
        ) : !domainSettings.resendDomainId ? (
          <Button onClick={handleAddEmailDomain} disabled={emailLoading}>
            {emailLoading ? "Setting up..." : "Configure Email Domain"}
          </Button>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-on-surface-variant">
              Add these DNS records to verify your email domain:
            </p>
            <div className="space-y-2">
              <DnsRecordRow
                type="TXT"
                name={`_resend.${currentDomain}`}
                value="v=spf1 include:_spf.resend.com ~all"
              />
              <DnsRecordRow
                type="CNAME"
                name={`resend._domainkey.${currentDomain}`}
                value="resend._domainkey.resend.com"
              />
              <DnsRecordRow
                type="TXT"
                name={`_dmarc.${currentDomain}`}
                value={`v=DMARC1; p=none; rua=mailto:dmarc@${currentDomain}`}
              />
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

"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

/**
 * Integrations settings page.
 * Manages MLS, LEEPA, Social Media, and Email Sync connections.
 */
export default function IntegrationsPage() {
  // ─── MLS State ──────────────────────────────────────────────────────
  const [board, setBoard] = useState("fgcmls");
  const [endpoint, setEndpoint] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [connectionStatus, setConnectionStatus] = useState<
    "disconnected" | "testing" | "connected" | "error"
  >("disconnected");
  const [statusMessage, setStatusMessage] = useState("");

  // ─── LEEPA State ────────────────────────────────────────────────────
  const [leepaCounty, setLeepaCounty] = useState("lee");
  const [leepaEnabled, setLeepaEnabled] = useState(true);

  // ─── Social & Email Sync Queries ────────────────────────────────────
  const socialAccounts = useAuthedQuery(api.social.listAccounts, {});
  const emailSyncAccounts = useAuthedQuery(api.emailSync.listAccounts, {});
  const disconnectSocial = useMutation(api.social.disconnectAccount);
  const disconnectEmailSync = useMutation(api.emailSync.disconnectAccount);
  const toggleEmailSync = useMutation(api.emailSync.toggleSync);
  const updateSyncMode = useMutation(api.emailSync.updateSyncMode);

  const handleTestConnection = async () => {
    setConnectionStatus("error");
    setStatusMessage(
      "MLS connection testing is not available yet. Contact support to configure a supported MLS integration."
    );
  };

  const handleSeedData = () => {
    toast.info(
      "Sample listing creation is unavailable from this page."
    );
  };

  return (
    <div className="max-w-3xl">
      <h1 className="text-xl">Integrations</h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        Connect external services to enhance your platform.
      </p>

      <Tabs defaultValue="mls" className="mt-6">
        <div className="overflow-x-auto pb-1.5">
        <TabsList>
          <TabsTrigger value="mls">MLS</TabsTrigger>
          <TabsTrigger value="leepa">Property Appraiser</TabsTrigger>
          <TabsTrigger value="social">Social Media</TabsTrigger>
          <TabsTrigger value="email-sync">Email Sync</TabsTrigger>
        </TabsList>
        </div>

        {/* ─── MLS Section ──────────────────────────────────────────── */}
        <TabsContent value="mls">
          <div className="mt-6 space-y-6">
          <div>
            <Label className="mb-1.5">MLS Board</Label>
            <Select value={board} onValueChange={(v) => v !== null && setBoard(v)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="fgcmls">FGCMLS (Florida Gulf Coast MLS)</SelectItem>
                <SelectItem value="mock">Mock Data (Development)</SelectItem>
              </SelectContent>
            </Select>
            <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
              Currently using mock data. Additional boards will be supported in
              future updates.
            </p>
          </div>

          <Card className="gap-0 p-6 sm:p-7">
            <h2 className="text-lg">RESO Web API Credentials</h2>
            <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
              Enter your RESO Web API credentials provided by your MLS board.
            </p>
            <div className="mt-5 space-y-4">
              <div>
                <Label className="mb-1.5">
                  Endpoint URL
                </Label>
                <Input
                  type="url"
                  value={endpoint}
                  onChange={(e) => setEndpoint(e.target.value)}
                  placeholder="https://api.fgcmls.com/reso/odata"
                  className="w-full"
                />
              </div>
              <div>
                <Label className="mb-1.5">
                  Client ID
                </Label>
                <Input
         type="text"
         value={clientId}
         onChange={(e) => setClientId(e.target.value)}
         placeholder="Your client ID"
         
                />
              </div>
              <div>
                <Label className="mb-1.5">
                  Client Secret
                </Label>
                <Input
         type="password"
         value={clientSecret}
         onChange={(e) => setClientSecret(e.target.value)}
         placeholder="Your client secret"
         
                />
              </div>
            </div>
          </Card>

          <div className="flex items-center gap-4">
            <Button
              onClick={handleTestConnection}
              disabled={connectionStatus === "testing"}
            >
              {connectionStatus === "testing" ? "Testing..." : "Test Connection"}
            </Button>
            {connectionStatus !== "disconnected" && (
              <div
                className={`flex items-center gap-2 text-sm ${
                  connectionStatus === "connected"
                    ? "text-success"
                    : connectionStatus === "error"
                      ? "text-error"
                      : "text-muted-foreground"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    connectionStatus === "connected"
                      ? "bg-success"
                      : connectionStatus === "error"
                        ? "bg-error"
                        : "bg-warning"
                  }`}
                />
                {connectionStatus === "connected"
                  ? "Connected"
                  : connectionStatus === "error"
                    ? "Error"
                    : "Testing..."}
              </div>
            )}
          </div>

          {statusMessage && (
            <p className="rounded-lg bg-muted/70 px-4 py-3 text-sm leading-6">
              {statusMessage}
            </p>
          )}

          {connectionStatus === "connected" && (
            <Card className="gap-0 p-6 sm:p-7">
              <h2 className="text-lg">Sync Status</h2>
              <div className="mt-3 space-y-2 text-sm">
                <p>
                  <span className="font-medium">Last sync:</span>{" "}
                  <span className="text-muted-foreground">
                    Using mock data (no sync required)
                  </span>
                </p>
                <p>
                  <span className="font-medium">Listings:</span>{" "}
                  <span className="text-muted-foreground">
                    20 mock listings
                  </span>
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={handleSeedData}
              >
                Sync Now
              </Button>
            </Card>
          )}
          </div>
        </TabsContent>

        {/* ─── LEEPA Section ────────────────────────────────────────── */}
        <TabsContent value="leepa">
          <div className="mt-6 space-y-6">
          <Card className="gap-0 p-6 sm:p-7">
            <h2 className="text-lg">Property Appraiser Configuration</h2>
            <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
              Configure property appraiser data lookups for owner information,
              tax records, and community bulk searches.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <Label className="mb-1.5">
                  County
                </Label>
                <Select value={leepaCounty} onValueChange={(v) => v !== null && setLeepaCounty(v)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="lee">Lee County (LEEPA)</SelectItem>
                    <SelectItem value="collier" disabled>Collier County (coming soon)</SelectItem>
                    <SelectItem value="charlotte" disabled>Charlotte County (coming soon)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-2">
                <Checkbox
                  id="leepaEnabled"
                  checked={leepaEnabled}
                  onCheckedChange={(checked) => setLeepaEnabled(checked === true)}
                />
                <Label htmlFor="leepaEnabled" className="text-sm">Enable property appraiser lookups</Label>
              </div>

              <div className="rounded-lg bg-muted/70 px-4 py-3.5 text-sm">
                <p className="font-medium">Current Status: Mock Data</p>
                <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
                  Using mock property records for development. Real LEEPA
                  integration will use GIS data and web scraping when
                  configured.
                </p>
              </div>

              <div className="text-sm">
                <p className="font-medium">Features</p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 text-muted-foreground">
                  <li>Individual address lookup: owner name, parcel ID, assessed value</li>
                  <li>Community bulk lookup: all parcels in a subdivision</li>
                  <li>CSV export for mail merge</li>
                  <li>Monthly refresh of previously retrieved communities</li>
                </ul>
              </div>
            </div>
          </Card>
          </div>
        </TabsContent>

        {/* ─── Social Media Section ─────────────────────────────────── */}
        <TabsContent value="social">
          <div className="mt-6 space-y-6">
          <Card className="gap-0 p-6 sm:p-7">
            <h2 className="text-lg">Social Media Accounts</h2>
            <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
              Connect your social media accounts to schedule and publish posts
              directly from the dashboard.
            </p>

            <div className="mt-5 space-y-4">
              {/* Facebook */}
              <SocialAccountRow
                platform="Facebook Page"
                icon="FB"
                account={socialAccounts?.find(
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  (a: any) => a.platform === "facebook"
                )}
                onConnect={() => {
                  // TODO: Trigger Meta OAuth flow
                  toast.info(
                    "Meta OAuth not yet configured. Set META_APP_ID and META_APP_SECRET environment variables."
                  );
                }}
                onDisconnect={(id) => disconnectSocial({ id })}
              />

              {/* Instagram */}
              <SocialAccountRow
                platform="Instagram Business"
                icon="IG"
                account={socialAccounts?.find(
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  (a: any) => a.platform === "instagram"
                )}
                onConnect={() => {
                  toast.info(
                    "Instagram connects through Meta Graph API. Connect Facebook first."
                  );
                }}
                onDisconnect={(id) => disconnectSocial({ id })}
              />

              {/* LinkedIn */}
              <SocialAccountRow
                platform="LinkedIn"
                icon="LI"
                account={socialAccounts?.find(
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  (a: any) => a.platform === "linkedin"
                )}
                onConnect={() => {
                  toast.info(
                    "LinkedIn OAuth not yet configured. Set LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET environment variables."
                  );
                }}
                onDisconnect={(id) => disconnectSocial({ id })}
              />
            </div>
          </Card>
          </div>
        </TabsContent>

        {/* ─── Email Sync Section ───────────────────────────────────── */}
        <TabsContent value="email-sync">
          <div className="mt-6 space-y-6">
          <Card className="gap-0 p-6 sm:p-7">
            <h2 className="text-lg">Email Sync</h2>
            <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
              Connect Gmail or Outlook to automatically sync emails with your
              CRM contacts. Synced emails appear in the contact communication
              timeline.
            </p>

            <div className="mt-5 space-y-4">
              {/* Gmail */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-paper px-4 py-3.5">
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-wash font-display text-sm text-gold-deep ring-1 ring-gold/25">
                    G
                  </span>
                  <div>
                    <p className="text-sm font-medium">Gmail</p>
                    <p className="text-xs text-muted-foreground">
                      Sync emails via Gmail API
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    toast.info(
                      "Gmail OAuth not yet configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET environment variables."
                    );
                  }}
                >
                  Connect
                </Button>
              </div>

              {/* Outlook */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-paper px-4 py-3.5">
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-wash font-display text-sm text-gold-deep ring-1 ring-gold/25">
                    O
                  </span>
                  <div>
                    <p className="text-sm font-medium">Outlook</p>
                    <p className="text-xs text-muted-foreground">
                      Sync emails via Microsoft Graph
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    toast.info(
                      "Outlook OAuth not yet configured. Set MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET environment variables."
                    );
                  }}
                >
                  Connect
                </Button>
              </div>

              {/* Connected accounts */}
              {emailSyncAccounts && emailSyncAccounts.length > 0 && (
                <div className="mt-4">
                  <h3 className="mb-3 text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                    Connected Accounts
                  </h3>
                  {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                  {emailSyncAccounts.map((account: any) => (
                    <div
                      key={account._id}
                      className="mb-2 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-paper px-4 py-3.5"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          aria-hidden="true"
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-wash font-display text-sm text-gold-deep ring-1 ring-gold/25"
                        >
                          {account.provider === "gmail" ? "G" : "O"}
                        </span>
                        <div>
                          <p className="text-sm font-medium">
                            {account.emailAddress}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                            <span>
                              Sync:{" "}
                              {account.syncEnabled ? "Enabled" : "Disabled"}
                            </span>
                            <span>
                              Mode:{" "}
                              {account.syncMode === "all"
                                ? "All emails"
                                : "CRM contacts only"}
                            </span>
                            {account.lastSyncAt && (
                              <span>
                                Last sync:{" "}
                                {new Date(
                                  account.lastSyncAt
                                ).toLocaleString()}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Select
                          value={account.syncMode}
                          onValueChange={(v) =>
                            updateSyncMode({
                              id: account._id,
                              syncMode: v as "all" | "contacts_only",
                            })
                          }
                        >
                          <SelectTrigger size="sm">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="contacts_only">CRM Contacts Only</SelectItem>
                            <SelectItem value="all">All Emails</SelectItem>
                          </SelectContent>
                        </Select>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => toggleEmailSync({ id: account._id })}
                        >
                          {account.syncEnabled ? "Pause" : "Resume"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            disconnectEmailSync({ id: account._id })
                          }
                        >
                          Disconnect
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>

          <div className="rounded-lg bg-muted/70 px-4 py-3.5 text-sm">
            <p className="font-medium">How Email Sync Works</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 text-muted-foreground">
              <li>Syncs new emails every 15 minutes</li>
              <li>
                Matches sender/recipient against contact emails in your CRM
              </li>
              <li>
                Matched emails appear in the contact&apos;s communication timeline
              </li>
              <li>Initial sync imports the last 30 days of email</li>
              <li>Choose to sync all emails or only those matching CRM contacts</li>
            </ul>
          </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function SocialAccountRow({
  platform,
  icon,
  account,
  onConnect,
  onDisconnect,
}: {
  platform: string;
  icon: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  account?: any;
  onConnect: () => void;
  onDisconnect: (id: string) => void;
}) {
  const isConnected = account?.isConnected;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-paper px-4 py-3.5">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-wash font-display text-xs text-gold-deep ring-1 ring-gold/25">
          {icon}
        </span>
        <div>
          <p className="text-sm font-medium">{platform}</p>
          {isConnected ? (
            <p className="text-xs text-success">
              Connected as {account.accountName}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">Not connected</p>
          )}
        </div>
      </div>
      {isConnected ? (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => onDisconnect(account._id)}
        >
          Disconnect
        </Button>
      ) : (
        <Button size="sm" variant="outline" onClick={onConnect}>
          Connect
        </Button>
      )}
    </div>
  );
}

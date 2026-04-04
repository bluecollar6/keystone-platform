"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";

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

  // ─── Section Toggle ─────────────────────────────────────────────────
  const [activeSection, setActiveSection] = useState<string>("mls");

  const handleTestConnection = async () => {
    setConnectionStatus("testing");
    setStatusMessage("Testing connection...");
    await new Promise((resolve) => setTimeout(resolve, 1500));
    setConnectionStatus("connected");
    setStatusMessage(
      "Connected to mock MLS data source. 20 sample listings available. Switch to real RESO Web API when FGCMLS access is confirmed."
    );
  };

  const handleSeedData = () => {
    alert(
      "Mock listing seed would be triggered here. In production, this syncs from the MLS."
    );
  };

  const sections = [
    { id: "mls", label: "MLS" },
    { id: "leepa", label: "Property Appraiser" },
    { id: "social", label: "Social Media" },
    { id: "email-sync", label: "Email Sync" },
  ];

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-bold">Integrations</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Connect external services to enhance your platform.
      </p>

      {/* Tab navigation */}
      <div className="mt-4 flex gap-1 border-b">
        {sections.map((section) => (
          <button
            key={section.id}
            onClick={() => setActiveSection(section.id)}
            className={`px-4 py-2 text-sm font-medium transition-colors ${
              activeSection === section.id
                ? "border-b-2 border-blue-500 text-blue-600"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {section.label}
          </button>
        ))}
      </div>

      {/* ─── MLS Section ──────────────────────────────────────────── */}
      {activeSection === "mls" && (
        <div className="mt-6 space-y-6">
          <div>
            <label className="mb-1 block text-sm font-medium">MLS Board</label>
            <select
              value={board}
              onChange={(e) => setBoard(e.target.value)}
              className="w-full rounded-md border px-3 py-2 text-sm"
            >
              <option value="fgcmls">FGCMLS (Florida Gulf Coast MLS)</option>
              <option value="mock">Mock Data (Development)</option>
            </select>
            <p className="mt-1 text-xs text-muted-foreground">
              Currently using mock data. Additional boards will be supported in
              future updates.
            </p>
          </div>

          <div className="rounded-lg border p-4">
            <h2 className="font-semibold">RESO Web API Credentials</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Enter your RESO Web API credentials provided by your MLS board.
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-sm font-medium">
                  Endpoint URL
                </label>
                <input
                  type="url"
                  value={endpoint}
                  onChange={(e) => setEndpoint(e.target.value)}
                  placeholder="https://api.fgcmls.com/reso/odata"
                  className="w-full rounded-md border px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">
                  Client ID
                </label>
                <input
                  type="text"
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  placeholder="Your client ID"
                  className="w-full rounded-md border px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">
                  Client Secret
                </label>
                <input
                  type="password"
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                  placeholder="Your client secret"
                  className="w-full rounded-md border px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>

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
                    ? "text-green-600"
                    : connectionStatus === "error"
                      ? "text-red-600"
                      : "text-muted-foreground"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    connectionStatus === "connected"
                      ? "bg-green-500"
                      : connectionStatus === "error"
                        ? "bg-red-500"
                        : "bg-yellow-500"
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
            <p className="rounded-lg bg-muted/40 p-3 text-sm">
              {statusMessage}
            </p>
          )}

          {connectionStatus === "connected" && (
            <div className="rounded-lg border p-4">
              <h2 className="font-semibold">Sync Status</h2>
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
            </div>
          )}
        </div>
      )}

      {/* ─── LEEPA Section ────────────────────────────────────────── */}
      {activeSection === "leepa" && (
        <div className="mt-6 space-y-6">
          <div className="rounded-lg border p-4">
            <h2 className="font-semibold">Property Appraiser Configuration</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Configure property appraiser data lookups for owner information,
              tax records, and community bulk searches.
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-sm font-medium">
                  County
                </label>
                <select
                  value={leepaCounty}
                  onChange={(e) => setLeepaCounty(e.target.value)}
                  className="w-full rounded-md border px-3 py-2 text-sm"
                >
                  <option value="lee">Lee County (LEEPA)</option>
                  <option value="collier" disabled>
                    Collier County (coming soon)
                  </option>
                  <option value="charlotte" disabled>
                    Charlotte County (coming soon)
                  </option>
                </select>
              </div>

              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={leepaEnabled}
                  onChange={(e) => setLeepaEnabled(e.target.checked)}
                />
                Enable property appraiser lookups
              </label>

              <div className="rounded-lg bg-muted/40 p-3 text-sm">
                <p className="font-medium">Current Status: Mock Data</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Using mock property records for development. Real LEEPA
                  integration will use GIS data and web scraping when
                  configured.
                </p>
              </div>

              <div className="text-sm">
                <p className="font-medium">Features</p>
                <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground space-y-1">
                  <li>Individual address lookup: owner name, parcel ID, assessed value</li>
                  <li>Community bulk lookup: all parcels in a subdivision</li>
                  <li>CSV export for mail merge</li>
                  <li>Monthly refresh of previously retrieved communities</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── Social Media Section ─────────────────────────────────── */}
      {activeSection === "social" && (
        <div className="mt-6 space-y-6">
          <div className="rounded-lg border p-4">
            <h2 className="font-semibold">Social Media Accounts</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Connect your social media accounts to schedule and publish posts
              directly from the dashboard.
            </p>

            <div className="mt-4 space-y-3">
              {/* Facebook */}
              <SocialAccountRow
                platform="Facebook Page"
                icon="FB"
                account={socialAccounts?.find(
                  (a: any) => a.platform === "facebook"
                )}
                onConnect={() => {
                  // TODO: Trigger Meta OAuth flow
                  alert(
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
                  (a: any) => a.platform === "instagram"
                )}
                onConnect={() => {
                  alert(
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
                  (a: any) => a.platform === "linkedin"
                )}
                onConnect={() => {
                  alert(
                    "LinkedIn OAuth not yet configured. Set LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET environment variables."
                  );
                }}
                onDisconnect={(id) => disconnectSocial({ id })}
              />
            </div>
          </div>
        </div>
      )}

      {/* ─── Email Sync Section ───────────────────────────────────── */}
      {activeSection === "email-sync" && (
        <div className="mt-6 space-y-6">
          <div className="rounded-lg border p-4">
            <h2 className="font-semibold">Email Sync</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Connect Gmail or Outlook to automatically sync emails with your
              CRM contacts. Synced emails appear in the contact communication
              timeline.
            </p>

            <div className="mt-4 space-y-3">
              {/* Gmail */}
              <div className="flex items-center justify-between rounded-lg border p-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded bg-red-100 text-xs font-bold text-red-700">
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
                    alert(
                      "Gmail OAuth not yet configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET environment variables."
                    );
                  }}
                >
                  Connect
                </Button>
              </div>

              {/* Outlook */}
              <div className="flex items-center justify-between rounded-lg border p-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded bg-blue-100 text-xs font-bold text-blue-700">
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
                    alert(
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
                  <h3 className="mb-2 text-sm font-medium">
                    Connected Accounts
                  </h3>
                  {emailSyncAccounts.map((account: any) => (
                    <div
                      key={account._id}
                      className="mb-2 flex items-center justify-between rounded-lg border p-3"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`flex h-8 w-8 items-center justify-center rounded text-xs font-bold ${
                            account.provider === "gmail"
                              ? "bg-red-100 text-red-700"
                              : "bg-blue-100 text-blue-700"
                          }`}
                        >
                          {account.provider === "gmail" ? "G" : "O"}
                        </span>
                        <div>
                          <p className="text-sm font-medium">
                            {account.emailAddress}
                          </p>
                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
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
                      <div className="flex gap-1">
                        <select
                          value={account.syncMode}
                          onChange={(e) =>
                            updateSyncMode({
                              id: account._id,
                              syncMode: e.target.value as
                                | "all"
                                | "contacts_only",
                            })
                          }
                          className="rounded border px-2 py-1 text-xs"
                        >
                          <option value="contacts_only">
                            CRM Contacts Only
                          </option>
                          <option value="all">All Emails</option>
                        </select>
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
          </div>

          <div className="rounded-lg bg-muted/40 p-3 text-sm">
            <p className="font-medium">How Email Sync Works</p>
            <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground space-y-1">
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
      )}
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
  account?: any;
  onConnect: () => void;
  onDisconnect: (id: string) => void;
}) {
  const isConnected = account?.isConnected;

  return (
    <div className="flex items-center justify-between rounded-lg border p-3">
      <div className="flex items-center gap-3">
        <span className="flex h-8 w-8 items-center justify-center rounded bg-gray-100 text-xs font-bold">
          {icon}
        </span>
        <div>
          <p className="text-sm font-medium">{platform}</p>
          {isConnected ? (
            <p className="text-xs text-green-600">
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

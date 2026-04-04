"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

/**
 * MLS integration settings page.
 * Allows agent to configure RESO Web API connection to their MLS board.
 *
 * TODO: Wire up to actual MLS connection config stored on the org.
 * Currently uses mock data — no real API calls are made.
 */
export default function IntegrationsPage() {
  const [board, setBoard] = useState("fgcmls");
  const [endpoint, setEndpoint] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [connectionStatus, setConnectionStatus] = useState<
    "disconnected" | "testing" | "connected" | "error"
  >("disconnected");
  const [statusMessage, setStatusMessage] = useState("");

  const handleTestConnection = async () => {
    setConnectionStatus("testing");
    setStatusMessage("Testing connection...");

    // Simulate connection test
    await new Promise((resolve) => setTimeout(resolve, 1500));

    // Since we're using mock data, always succeed
    setConnectionStatus("connected");
    setStatusMessage(
      "Connected to mock MLS data source. 20 sample listings available. Switch to real RESO Web API when FGCMLS access is confirmed."
    );
  };

  const handleSeedData = () => {
    // TODO: Call internal mutation to seed mock listings for this org
    alert(
      "Mock listing seed would be triggered here. In production, this syncs from the MLS."
    );
  };

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold">MLS Integration</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Configure your MLS connection to sync property listings.
      </p>

      <div className="mt-6 space-y-6">
        {/* Board selection */}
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

        {/* RESO Web API credentials */}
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

        {/* Connection test */}
        <div className="flex items-center gap-4">
          <Button onClick={handleTestConnection} disabled={connectionStatus === "testing"}>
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
          <p className="rounded-lg bg-muted/40 p-3 text-sm">{statusMessage}</p>
        )}

        {/* Sync controls */}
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
                <span className="text-muted-foreground">20 mock listings</span>
              </p>
              <p>
                <span className="font-medium">Sync frequency:</span>{" "}
                <span className="text-muted-foreground">Hourly (when using real MLS)</span>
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
    </div>
  );
}

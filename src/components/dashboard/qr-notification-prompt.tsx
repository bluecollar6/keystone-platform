"use client";

import { useState, useEffect, useCallback } from "react";
import { Bell, X } from "lucide-react";
import { Button } from "@/components/ui/button";

const SW_REGISTERED_KEY = "rp_sw_registered";
const PROMPT_DISMISSED_KEY = "rp_notification_prompt_dismissed";

/**
 * In-app pre-prompt card for QR scan notifications.
 * Shows once, dismissible. Uses localStorage to track state.
 */
export function QRNotificationPrompt() {
  const [visible, setVisible] = useState(false);
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    // Don't show if already registered or dismissed
    if (
      typeof window === "undefined" ||
      !("Notification" in window) ||
      !("serviceWorker" in navigator)
    ) {
      return;
    }

    const dismissed = localStorage.getItem(PROMPT_DISMISSED_KEY);
    const registered = localStorage.getItem(SW_REGISTERED_KEY);

    if (Notification.permission === "granted" && registered) {
      setEnabled(true);
      return;
    }

    if (Notification.permission === "denied" || dismissed) {
      return;
    }

    // Show the prompt after a short delay
    const timer = setTimeout(() => setVisible(true), 3000);
    return () => clearTimeout(timer);
  }, []);

  const handleEnable = useCallback(async () => {
    try {
      const permission = await Notification.requestPermission();
      if (permission === "granted") {
        await navigator.serviceWorker.register("/sw.js");
        localStorage.setItem(SW_REGISTERED_KEY, "true");
        setEnabled(true);
        setVisible(false);
      } else {
        localStorage.setItem(PROMPT_DISMISSED_KEY, "true");
        setVisible(false);
      }
    } catch {
      setVisible(false);
    }
  }, []);

  const handleDismiss = useCallback(() => {
    localStorage.setItem(PROMPT_DISMISSED_KEY, "true");
    setVisible(false);
  }, []);

  if (!visible) return null;

  return (
    <div className="rounded-xl border border-outline-variant bg-surface-container-lowest p-4 shadow-soft">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary-container text-secondary-purple">
          <Bell className="h-4 w-4" strokeWidth={1.5} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-on-surface">
            Get real-time QR scan alerts
          </p>
          <p className="mt-0.5 text-xs text-on-surface-variant">
            Know instantly when a client scans one of your QR codes.
          </p>
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              onClick={handleEnable}
              className="rounded-full gold-leaf-gradient px-4 py-1.5 text-xs text-on-primary"
            >
              Enable Notifications
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={handleDismiss}
              className="rounded-full px-3 py-1.5 text-xs"
            >
              Not now
            </Button>
          </div>
        </div>
        <button
          onClick={handleDismiss}
          className="shrink-0 text-on-surface-variant/40 hover:text-on-surface-variant"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/**
 * Post a QR scan event to the service worker for browser notification.
 * Call this from a Convex subscription callback when a qr_scan activity is created.
 */
export async function notifyQRScan(contactName: string, qrCode: string) {
  if (
    typeof window === "undefined" ||
    !("serviceWorker" in navigator) ||
    Notification.permission !== "granted"
  ) {
    return;
  }

  const registration = await navigator.serviceWorker.ready;
  registration.active?.postMessage({
    type: "QR_SCAN",
    contactName,
    qrCode,
    timestamp: Date.now(),
  });
}

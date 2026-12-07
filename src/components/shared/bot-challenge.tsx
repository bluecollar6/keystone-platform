"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (element: HTMLElement, options: { sitekey: string; action: string; callback: (token: string) => void; "expired-callback": () => void; "error-callback": () => void }) => string;
      remove: (id: string) => void;
    };
  }
}
export function BotChallenge({ action, onToken, resetKey = 0 }: { action: string; onToken: (token: string) => void; resetKey?: number }) {
  const element = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  useEffect(() => {
    if (!ready || !sitekey || !element.current || !window.turnstile) return;
    const id = window.turnstile.render(element.current, {
      sitekey, action, callback: onToken,
      "expired-callback": () => onToken(""), "error-callback": () => onToken(""),
    });
    return () => window.turnstile?.remove(id);
  }, [ready, sitekey, action, onToken, resetKey]);
  if (!sitekey) return <p role="alert" className="rounded-lg border border-warning/30 bg-warning-container p-3 text-sm text-warning">This form is temporarily unavailable. Please contact the agent directly.</p>;
  return <><Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" strategy="afterInteractive" onReady={() => setReady(true)} /><div ref={element} /></>;
}

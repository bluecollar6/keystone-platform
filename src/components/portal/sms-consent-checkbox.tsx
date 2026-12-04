"use client";

import { useId } from "react";
import { useQuery } from "convex/react";
import { api as _api } from "../../../convex/_generated/api";
import { Checkbox } from "@/components/ui/checkbox";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

/**
 * The optional texting box on public forms. It starts unticked, is never
 * required, and shows the same words the backend stores as proof of consent.
 * Nothing is rendered until those words have loaded, so a visitor can never
 * tick a box without seeing what they are agreeing to.
 */
export function SmsConsentCheckbox({
  organizationId,
  checked,
  onCheckedChange,
}: {
  organizationId: string | null | undefined;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const id = useId();
  const disclosure = useQuery(
    api.consent.publicDisclosure,
    organizationId ? { organizationId } : "skip",
  ) as string | null | undefined;

  if (!disclosure) return null;

  return (
    <div className="flex items-start gap-2">
      <Checkbox
        id={id}
        className="mt-0.5"
        checked={checked}
        onCheckedChange={(value) => onCheckedChange(value === true)}
      />
      <label htmlFor={id} className="text-xs leading-relaxed text-muted-foreground">
        <span className="font-medium text-foreground">Text me too (optional).</span>{" "}
        {disclosure}
      </label>
    </div>
  );
}

/** Details about the page the box was ticked on, stored with the consent record. */
export function consentPageDetails(): { pageUrl?: string; userAgent?: string } {
  if (typeof window === "undefined") return {};
  return {
    pageUrl: window.location.href.slice(0, 500),
    userAgent: window.navigator.userAgent.slice(0, 500),
  };
}

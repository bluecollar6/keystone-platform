"use client";

import { TextingSetup } from "@/components/dashboard/texting-setup";

export default function TextingSettingsPage() {
  return (
    <div className="max-w-2xl">
      <h1 className="font-sans text-2xl font-semibold text-on-surface">Texting</h1>
      <p className="mb-6 mt-1 text-sm text-on-surface-variant">
        Phone carriers only deliver business texts from senders they have approved.
        Answer these once and we handle the rest.
      </p>
      <TextingSetup />
    </div>
  );
}

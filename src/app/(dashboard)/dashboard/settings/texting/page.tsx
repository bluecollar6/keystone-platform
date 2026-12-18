"use client";

import { TextingSetup } from "@/components/dashboard/texting-setup";

export default function TextingSettingsPage() {
  return (
    <div className="max-w-2xl">
      <h1 className="text-display-lg">Texting</h1>
      <p className="mb-8 mt-2 text-sm leading-6 text-muted-foreground">
        Phone carriers only deliver business texts from senders they have approved.
        Fill in the details they will ask for now, so they are ready.
      </p>
      <TextingSetup />
    </div>
  );
}

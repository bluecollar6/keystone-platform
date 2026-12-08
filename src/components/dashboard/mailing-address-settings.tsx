"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { serverMessage } from "@/lib/server-message";

/**
 * The mailing address printed at the bottom of every newsletter and follow-up
 * email. The law requires one, so marketing email is not sent while it is empty.
 */
export function MailingAddressSettings() {
  const settings = useAuthedQuery(api.websiteSettings.get, {}) as { physicalAddress: string | null } | null | undefined;
  // The office address from Personalize, offered while the box is empty (it fills the box; Save still saves it).
  const card = useAuthedQuery(api.personalize.get, {}) as { officeAddress?: string } | null | undefined;
  const office = card?.officeAddress?.trim() ?? "";
  const save = useMutation(api.websiteSettings.updateMailingAddress);
  const [address, setAddress] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  if (settings === undefined) return null;
  const current = address ?? settings?.physicalAddress ?? "";
  const saved = settings?.physicalAddress ?? "";

  const handleSave = async () => {
    setSaving(true);
    try {
      await save({ physicalAddress: current });
      toast.success(current.trim() ? "Mailing address saved." : "Mailing address removed. Marketing emails will not be sent until you add one.");
      setAddress(null);
    } catch (error) {
      const message = serverMessage(error, "The address could not be saved. Please try again.");
      toast.error(message.startsWith("Forbidden") ? "Only the owner or an admin can change the mailing address." : message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      aria-labelledby="mailing-address-heading"
      className="max-w-3xl rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-6"
    >
      <h2 id="mailing-address-heading" className="text-lg">Mailing address for your emails</h2>
      <Label htmlFor="mailing-address" className="mt-3 block text-sm">Mailing address</Label>
      <Textarea
        id="mailing-address"
        value={current}
        onChange={(event) => setAddress(event.target.value)}
        rows={2}
        maxLength={300}
        aria-describedby="mailing-address-help mailing-address-example mailing-address-missing"
        className="mt-1.5"
      />
      <p id="mailing-address-help" className="mt-1.5 text-xs leading-5 text-muted-foreground">
        Printed at the bottom of every newsletter and follow-up email, as the law requires. Use a street address, a P.O. box
        registered with USPS, or a private mailbox at a commercial mail receiving agency.
      </p>
      <p id="mailing-address-example" className="text-xs leading-5 text-muted-foreground">
        For example: 123 Main St, Suite 4, Fort Myers, FL 33901
      </p>
      {office && !current.trim() ? (
        <button
          type="button"
          className="mt-1 inline-flex min-h-11 items-center text-left text-xs font-medium text-primary hover:underline sm:min-h-0"
          onClick={() => setAddress(office)}
        >
          Use your office address: {office}
        </button>
      ) : null}
      <p id="mailing-address-missing" role="status" className="text-xs font-medium leading-5">
        {saved.trim() ? "" : "Until this is filled in, no newsletter or follow-up email is sent."}
      </p>
      <Button className="mt-3" size="sm" onClick={() => void handleSave()} disabled={saving || current.trim() === saved.trim()}>
        {saving ? "Saving…" : "Save mailing address"}
      </Button>
    </section>
  );
}

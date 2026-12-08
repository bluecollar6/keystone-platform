"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Fields = {
  businessType: "sole_proprietor" | "business";
  legalName: string;
  ein: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  website: string;
  contactFirstName: string;
  contactLastName: string;
  contactEmail: string;
  contactPhone: string;
};

type Setup = {
  stage: "not_started" | "draft" | "waiting" | "approved" | "rejected";
  canEdit: boolean;
  rejectionReason: string | null;
  submittedAt: number | null;
  carrierConnected: boolean;
  fields: Fields;
  knownAddress: string | null;
  filedForYou: { useCase: string; howPeopleAgree: string; sampleMessages: string[] };
};

/** Splits "12 Palm Way, Cape Coral, FL 33904" into its parts when it has that shape. */
export function splitAddress(address: string | null) {
  const match = address?.match(/^\s*(.+?),\s*(.+?),\s*([A-Za-z]{2})\s+(\d{5})(?:-\d{4})?\s*$/);
  if (!match) return null;
  return { street: match[1], city: match[2], state: match[3].toUpperCase(), zip: match[4] };
}

const text = (fields: Fields) => ({
  ...fields,
  ein: fields.businessType === "business" && fields.ein.trim() ? fields.ein : undefined,
  website: fields.website.trim() ? fields.website : undefined,
});

/**
 * Texting signup. Phone carriers only deliver business texts from senders they
 * have approved, so every account answers these questions once. Everything we
 * already know is filled in, and the wording the carriers ask for is written
 * for the agent.
 */
export function TextingSetup() {
  const setup = useAuthedQuery(api.smsRegistration.get, {}) as Setup | undefined;
  const saveDraft = useMutation(api.smsRegistration.saveDraft);
  const submit = useMutation(api.smsRegistration.submit);

  // What the agent has typed in this visit, laid over the saved answers (or
  // what we already know about them).
  const [edits, setEdits] = useState<Partial<Fields>>({});
  const [busy, setBusy] = useState<"save" | "send" | null>(null);
  const [problem, setProblem] = useState("");
  const [showFiled, setShowFiled] = useState(false);

  if (!setup) return <p role="status" className="text-sm text-muted-foreground">Loading texting setup…</p>;

  const known = setup.fields.street ? null : splitAddress(setup.knownAddress);
  const fields: Fields = { ...setup.fields, ...(known ?? {}), ...edits };

  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => {
    setProblem("");
    setEdits((current) => ({ ...current, [key]: value }));
  };
  const locked = !setup.canEdit || setup.stage === "waiting" || setup.stage === "approved";

  const run = async (kind: "save" | "send") => {
    setBusy(kind);
    setProblem("");
    try {
      if (kind === "save") {
        await saveDraft(text(fields));
        toast.success("Saved. You can finish this later.");
      } else {
        await submit(text(fields));
        toast.success("Texting application saved and ready");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Something went wrong";
      // Convex wraps thrown errors; keep only our own sentence.
      setProblem(message.replace(/^[\s\S]*Uncaught Error:\s*/, "").replace(/\s+at handler[\s\S]*$/, ""));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-7">
      {setup.stage === "approved" && (
        <p role="status" className="rounded-lg bg-success-container px-4 py-3 text-sm leading-6 text-success">
          Texting is approved. You can text contacts who have agreed to receive texts.
        </p>
      )}
      {setup.stage === "waiting" && (
        <p role="status" className="rounded-lg bg-info-container px-4 py-3 text-sm leading-6 text-info">
          {setup.carrierConnected
            ? "Your application is with the phone carriers. Approval usually takes a few days, and texting stays off until then. Nothing more is needed from you."
            : "Your answers are saved and ready. They will go to the phone carriers as soon as texting opens on this platform. Texting stays off until you are approved."}
        </p>
      )}
      {setup.stage === "rejected" && (
        <p role="alert" className="rounded-lg bg-warning-container px-4 py-3 text-sm leading-6 text-warning">
          The carriers did not approve the application{setup.rejectionReason ? `: ${setup.rejectionReason}` : "."} Correct the details below and send it again.
        </p>
      )}
      {!setup.canEdit && (
        <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Only the account owner or an admin can fill this in.</p>
      )}

      <fieldset disabled={locked} className="min-w-0 space-y-6 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] disabled:opacity-80 sm:p-7">
        <div>
          <Label className="mb-2 block">Do you have a business tax ID (EIN)?</Label>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {(
              [
                ["sole_proprietor", "No, I work under my own name", "Uses your own name. One texting number."],
                ["business", "Yes, I have an EIN", "For an LLC, corporation or brokerage."],
              ] as const
            ).map(([value, title, hint]) => (
              <label
                key={value}
                className={`cursor-pointer rounded-lg border p-4 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/50 ${fields.businessType === value ? "border-gold bg-gold-wash/50 shadow-[inset_2px_0_0_var(--color-gold)]" : "border-input bg-paper hover:border-gold/60"}`}
              >
                <input
                  type="radio"
                  name="businessType"
                  className="sr-only"
                  checked={fields.businessType === value}
                  onChange={() => set("businessType", value)}
                />
                <span className="font-medium">{title}</span>
                <span className="mt-1 block text-xs leading-5 text-muted-foreground">{hint}</span>
              </label>
            ))}
          </div>
        </div>

        <div>
          <Label htmlFor="legalName">
            {fields.businessType === "business" ? "Legal business name" : "Your full legal name"}
          </Label>
          <Input id="legalName" className="mt-1.5" value={fields.legalName} onChange={(e) => set("legalName", e.target.value)} />
          <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
            {fields.businessType === "business"
              ? "Exactly as it appears on your IRS paperwork. A mismatch is the most common reason for rejection."
              : "As it appears on your ID, not a team or brand name."}
          </p>
        </div>

        {fields.businessType === "business" && (
          <div>
            <Label htmlFor="ein">Business tax ID (EIN)</Label>
            <Input id="ein" className="mt-1.5" inputMode="numeric" aria-describedby="ein-hint" value={fields.ein} onChange={(e) => set("ein", e.target.value)} />
            <p id="ein-hint" className="mt-1.5 text-xs leading-5 text-muted-foreground">For example: 12-3456789</p>
          </div>
        )}

        <div>
          <Label htmlFor="street">Street address</Label>
          <Input id="street" className="mt-1.5" autoComplete="street-address" value={fields.street} onChange={(e) => set("street", e.target.value)} />
          {/* Each box has a visible name above it: grey words inside a box were read as a saved value. */}
          <div className="mt-2.5 grid grid-cols-6 gap-2.5">
            <div className="col-span-3">
              <Label htmlFor="city">City</Label>
              <Input id="city" className="mt-1.5" value={fields.city} onChange={(e) => set("city", e.target.value)} />
            </div>
            <div className="col-span-1">
              <Label htmlFor="state">State</Label>
              <Input id="state" className="mt-1.5" maxLength={2} aria-describedby="state-hint" value={fields.state} onChange={(e) => set("state", e.target.value.toUpperCase())} />
            </div>
            <div className="col-span-2">
              <Label htmlFor="zip">ZIP code</Label>
              <Input id="zip" className="mt-1.5" inputMode="numeric" value={fields.zip} onChange={(e) => set("zip", e.target.value)} />
            </div>
          </div>
          <p id="state-hint" className="mt-1.5 text-xs leading-5 text-muted-foreground">State as two letters, for example: FL</p>
        </div>

        <div>
          <Label htmlFor="website">Website</Label>
          <Input id="website" className="mt-1.5" value={fields.website} onChange={(e) => set("website", e.target.value)} />
          <p className="mt-1.5 text-xs leading-5 text-muted-foreground">Your site here is already filled in. The carriers look at it to see the texting box on your forms.</p>
        </div>

        <div>
          <Label className="mb-1.5 block">Person to contact</Label>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <Label htmlFor="contact-first">First name</Label>
              <Input id="contact-first" className="mt-1.5" value={fields.contactFirstName} onChange={(e) => set("contactFirstName", e.target.value)} />
            </div>
            <div>
              <Label htmlFor="contact-last">Last name</Label>
              <Input id="contact-last" className="mt-1.5" value={fields.contactLastName} onChange={(e) => set("contactLastName", e.target.value)} />
            </div>
            <div>
              <Label htmlFor="contact-email">Email</Label>
              <Input id="contact-email" className="mt-1.5" type="email" value={fields.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} />
            </div>
            <div>
              <Label htmlFor="contact-mobile">Mobile number</Label>
              <Input id="contact-mobile" className="mt-1.5" type="tel" value={fields.contactPhone} onChange={(e) => set("contactPhone", e.target.value)} />
            </div>
          </div>
          <p className="mt-1.5 text-xs leading-5 text-muted-foreground">The carriers text a code to this mobile number to confirm it is you.</p>
        </div>
      </fieldset>

      <div className="rounded-xl bg-muted/70 p-5 text-sm">
        <p className="font-display text-lg">We write the rest for you</p>
        <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
          The carriers also ask what you will text, how people agree to it, and for sample messages. These are filed with your answers.
        </p>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => setShowFiled((open) => !open)}>
          {showFiled ? "Hide what is filed" : "See what is filed"}
        </Button>
        {showFiled && (
          <dl className="mt-4 space-y-3 border-t pt-4 text-xs leading-5">
            <div><dt className="font-medium">What you will text</dt><dd className="text-muted-foreground">{setup.filedForYou.useCase}</dd></div>
            <div><dt className="font-medium">How people agree</dt><dd className="text-muted-foreground">{setup.filedForYou.howPeopleAgree}</dd></div>
            <div>
              <dt className="font-medium">Sample messages</dt>
              {setup.filedForYou.sampleMessages.map((message) => (
                <dd key={message} className="mt-1 text-muted-foreground">“{message}”</dd>
              ))}
            </div>
          </dl>
        )}
      </div>

      {problem && <p role="alert" className="rounded-lg bg-warning-container px-4 py-3 text-sm leading-6 text-warning">{problem}</p>}

      {!locked && (
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy !== null} onClick={() => run("send")}>
            {busy === "send" ? "Checking…" : "Check and finish"}
          </Button>
          <Button variant="outline" disabled={busy !== null} onClick={() => run("save")}>
            {busy === "save" ? "Saving…" : "Save and finish later"}
          </Button>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Until you are approved, texting stays off and no texts are sent.
      </p>
    </div>
  );
}

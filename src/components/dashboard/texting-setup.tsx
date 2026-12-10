"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import { detailNeeds, type DetailNeeds, type TextingDetails } from "../../../convex/lib/textingDetails";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { serverMessage } from "@/lib/server-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Every box holds text, so an answer not given is an empty one. */
type Fields = { [K in keyof Required<TextingDetails>]: Required<TextingDetails>[K] };

type Setup = {
  stage: "not_started" | "draft" | "approved" | "rejected";
  canEdit: boolean;
  /** Whether the workspace has a number to text from: approval alone sends nothing. Missing is taken as no. */
  hasNumber?: boolean;
  rejectionReason: string | null;
  /** The workspace's own working web address, when it has one. */
  ownWebsite: string | null;
  /** A saved website that was not kept as an answer, because it does not work yet. */
  websiteLeftOut?: string | null;
  /** The answers (a tax ID among them) come only to the owner and admins; null for everyone else. */
  fields: Fields | null;
  knownAddress: string | null;
  filedForYou: { useCase: string; howPeopleAgree: string; sampleMessages: string[] };
};

const SAVED = "Your details are saved. They have not been sent to anyone.";
const HINT = "mt-1.5 text-xs leading-5 text-muted-foreground";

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

/** What has to happen before a text can be sent, and who does it. Nothing here is promised or dated. */
function StillMissing({ canEdit }: { canEdit: boolean }) {
  const rows = [
    ["The phone carriers' approval", `They check who is texting before they deliver anything. ${canEdit ? "Your part is the details below." : "The workspace's owner or an admin fills in the details."} Sending them to the carriers is our part, and it is not ready yet.`],
    ["A phone number to text from", "We set this up, after the approval."],
    ["Each person's own yes", "Only the person can agree, by ticking the texting box on your contact form or open house sign-in. You cannot agree for them."],
  ];
  return (
    <section aria-labelledby="texting-missing" className="rounded-xl bg-info-container px-5 py-4 text-sm leading-6 text-info">
      <p className="font-medium">Texting is not available yet, and no texts are sent.</p>
      <h2 id="texting-missing" className="mt-3 font-sans text-sm font-medium">What is still missing</h2>
      <ul className="mt-1.5 list-disc space-y-1.5 pl-5">
        {rows.map(([what, who]) => (
          <li key={what}><span className="font-medium">{what}.</span> {who}</li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The details the phone carriers will ask for before they deliver a business's texts. Everything we already know is
 * filled in, and the wording the carriers ask for is written for the agent. Nothing sends the details anywhere yet,
 * so nothing here may say they were sent, and they can always be changed.
 *
 * `signup`: the same form as a step of signing up, which keeps that step's own two buttons.
 */
export function TextingSetup({ signup = false }: { signup?: boolean }) {
  const setup = useAuthedQuery(api.smsRegistration.get, {}) as Setup | undefined;
  const saveDraft = useMutation(api.smsRegistration.saveDraft);
  const submit = useMutation(api.smsRegistration.submit);

  // What the agent has typed in this visit, laid over the saved answers (or
  // what we already know about them).
  const [edits, setEdits] = useState<Partial<Fields>>({});
  const [busy, setBusy] = useState<"save" | "send" | null>(null);
  const [problem, setProblem] = useState("");
  const [showFiled, setShowFiled] = useState(false);
  const [checked, setChecked] = useState(false);

  if (!setup) return <p role="status" className="text-sm text-muted-foreground">Loading texting setup…</p>;

  const approved = setup.stage === "approved" && (
    <p role="status" className="rounded-lg bg-success-container px-4 py-3 text-sm leading-6 text-success">
      {setup.hasNumber
        ? "Texting is approved. You can text contacts who have agreed to receive texts."
        : "The phone carriers have approved your details. Your workspace has no phone number to text from yet, so no texts are sent. We set the number up."}
    </p>
  );
  const status = approved || (!signup && <StillMissing canEdit={setup.canEdit} />);

  if (!setup.fields) {
    return (
      <div className="space-y-4">
        {status}
        <p className="text-sm leading-6 text-muted-foreground">Only the workspace&apos;s owner or an admin can see or fill in these details.</p>
      </div>
    );
  }

  // The mailing address is a first guess. Once something is saved, an emptied box stays empty.
  const known = setup.stage === "not_started" ? splitAddress(setup.knownAddress) : null;
  const fields: Fields = { ...setup.fields, ...(known ?? {}), ...edits };
  const business = fields.businessType === "business";
  const locked = !setup.canEdit || setup.stage === "approved";
  const unsaved = Object.keys(edits).length > 0;
  const leftOut = locked || fields.website ? null : setup.websiteLeftOut;

  // Nobody is told off about a form they have not started: what is missing shows once something was saved or, in
  // sign-up, once they asked for it to be checked.
  const needs: DetailNeeds = !locked && (signup ? checked : setup.stage !== "not_started") ? detailNeeds(text(fields)) : {};
  const needed = Object.keys(needs).length;

  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => {
    setProblem("");
    setEdits((current) => ({ ...current, [key]: value }));
  };

  /** One box: its value, and what describes it (its hint, and what it still needs). */
  const box = (key: Exclude<keyof Fields, "businessType">, id: string, hint?: string) => ({
    id,
    className: "mt-1.5",
    value: fields[key],
    "aria-describedby": [hint, needs[key] && `${id}-needs`].filter(Boolean).join(" ") || undefined,
    "aria-invalid": needs[key] ? true : undefined,
  });
  const need = (key: keyof Fields, id: string) =>
    needs[key] ? <p id={`${id}-needs`} className="mt-1.5 text-xs leading-5 text-warning">{needs[key]}</p> : null;

  const run = async (kind: "save" | "send") => {
    const sent = edits;
    setProblem("");
    // Checked here first, by the same rules as the server: in production its own reasons do not reach the screen.
    if (kind === "send") {
      setChecked(true);
      const missing = Object.keys(detailNeeds(text(fields))).length;
      if (missing > 0) {
        setProblem(
          `Not saved yet. ${missing === 1 ? "One answer needs attention: it is marked by its box." : `${missing} answers need attention: each is marked by its box.`} You can also save and finish later.`,
        );
        return;
      }
    }
    setBusy(kind);
    try {
      if (kind === "save") await saveDraft(text(fields));
      else await submit(text(fields));
      // Anything typed while it was saving is still unsaved.
      setEdits((current) => Object.fromEntries(Object.entries(current).filter(([key, value]) => sent[key as keyof Fields] !== value)));
      toast.success(signup && kind === "save" ? "Saved. You can finish this later." : SAVED);
    } catch (error) {
      setProblem(serverMessage(error, "Your details could not be saved. Please try again."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-7">
      {status}
      {setup.stage === "rejected" && (
        <p role="alert" className="rounded-lg bg-warning-container px-4 py-3 text-sm leading-6 text-warning">
          The carriers did not approve these details{setup.rejectionReason ? `: ${setup.rejectionReason.trim().replace(/\.$/, "")}.` : "."} Correct them below and save them.
        </p>
      )}

      <fieldset disabled={locked} className="min-w-0 space-y-6 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] disabled:opacity-80 sm:p-7">
        <div role="radiogroup" aria-labelledby="business-type">
          <p id="business-type" className="mb-2 text-sm leading-none font-medium">Do you have a business tax ID (EIN)?</p>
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
          <Label htmlFor="legalName">{business ? "Legal business name" : "Your full legal name"}</Label>
          <Input {...box("legalName", "legalName", "legalName-hint")} onChange={(e) => set("legalName", e.target.value)} />
          <p id="legalName-hint" className={HINT}>
            {business
              ? "Exactly as it appears on your IRS paperwork."
              : "As it appears on your ID, not a team or brand name."}
          </p>
          {need("legalName", "legalName")}
        </div>

        {business && (
          <div>
            <Label htmlFor="ein">Business tax ID (EIN)</Label>
            <Input {...box("ein", "ein", "ein-hint")} inputMode="numeric" onChange={(e) => set("ein", e.target.value)} />
            <p id="ein-hint" className={HINT}>For example: 12-3456789</p>
            {need("ein", "ein")}
          </div>
        )}

        <div>
          <Label htmlFor="street">Street address</Label>
          <Input {...box("street", "street")} autoComplete="street-address" onChange={(e) => set("street", e.target.value)} />
          {need("street", "street")}
          {/* Each box has a visible name above it: grey words inside a box were read as a saved value. */}
          <div className="mt-2.5 grid grid-cols-6 gap-2.5">
            {/* On a phone the city has its own line: beside it, the State box was too narrow for its two letters. */}
            <div className="col-span-6 sm:col-span-3">
              <Label htmlFor="city">City</Label>
              <Input {...box("city", "city")} onChange={(e) => set("city", e.target.value)} />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <Label htmlFor="state">State</Label>
              <Input {...box("state", "state", "state-hint")} maxLength={2} onChange={(e) => set("state", e.target.value.toUpperCase())} />
            </div>
            <div className="col-span-4 sm:col-span-2">
              <Label htmlFor="zip">ZIP code</Label>
              <Input {...box("zip", "zip")} inputMode="numeric" onChange={(e) => set("zip", e.target.value)} />
            </div>
          </div>
          <p id="state-hint" className={HINT}>State as two letters, for example: FL</p>
          {/* Under the row, not under each narrow box, so they can be read on a phone. */}
          {need("city", "city")}
          {need("state", "state")}
          {need("zip", "zip")}
        </div>

        <div>
          <Label htmlFor="website">Website</Label>
          <Input {...box("website", "website", leftOut ? "website-hint website-left-out" : "website-hint")} onChange={(e) => set("website", e.target.value)} />
          <p id="website-hint" className={HINT}>
            {setup.ownWebsite
              ? `Your site here is ${setup.ownWebsite}. The carriers will look at the website to see the texting box on your forms.`
              : "Your site here does not have its own web address yet. If you have another website, enter it starting with https://, or leave this empty."}
          </p>
          {leftOut ? (
            <p id="website-left-out" className="mt-1.5 break-words text-xs leading-5 text-warning">
              {leftOut} was left out because it does not work yet. Enter another website, or leave the box empty.
            </p>
          ) : null}
          {need("website", "website")}
        </div>

        <div>
          <p className="mb-1.5 text-sm leading-none font-medium">Person to contact</p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <Label htmlFor="contact-first">First name</Label>
              <Input {...box("contactFirstName", "contact-first")} onChange={(e) => set("contactFirstName", e.target.value)} />
              {need("contactFirstName", "contact-first")}
            </div>
            <div>
              <Label htmlFor="contact-last">Last name</Label>
              <Input {...box("contactLastName", "contact-last")} onChange={(e) => set("contactLastName", e.target.value)} />
              {need("contactLastName", "contact-last")}
            </div>
            <div>
              <Label htmlFor="contact-email">Email</Label>
              <Input {...box("contactEmail", "contact-email")} type="email" onChange={(e) => set("contactEmail", e.target.value)} />
              {need("contactEmail", "contact-email")}
            </div>
            <div>
              <Label htmlFor="contact-mobile">Mobile number</Label>
              <Input {...box("contactPhone", "contact-mobile", "contact-mobile-hint")} type="tel" onChange={(e) => set("contactPhone", e.target.value)} />
              {need("contactPhone", "contact-mobile")}
            </div>
          </div>
          <p id="contact-mobile-hint" className={HINT}>When your details go to the carriers, they text a code to this mobile number to confirm it is you.</p>
        </div>
      </fieldset>

      <div className="rounded-xl bg-muted/70 p-5 text-sm">
        <p className="font-display text-lg">We write the rest for you</p>
        <p className={HINT}>
          The carriers also ask what you will text, how people agree to it, and for sample messages. We keep these ready to go with your details.
        </p>
        <Button variant="outline" size="sm" className="mt-3" aria-expanded={showFiled} onClick={() => setShowFiled((open) => !open)}>
          {showFiled ? "Hide what we wrote" : "See what we wrote"}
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

      {!locked && signup && (
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy !== null} onClick={() => run("send")}>
            {busy === "send" ? "Checking…" : "Check and finish"}
          </Button>
          <Button variant="outline" disabled={busy !== null} onClick={() => run("save")}>
            {busy === "save" ? "Saving…" : "Save and finish later"}
          </Button>
        </div>
      )}
      {!locked && !signup && (
        <div className="space-y-3">
          <Button disabled={busy !== null} onClick={() => run("save")}>
            {busy ? "Saving…" : "Save my details"}
          </Button>
          <p role="status" className="text-sm leading-6 text-muted-foreground">
            {unsaved
              ? "You have changes that are not saved yet."
              : setup.stage === "draft"
                ? `${SAVED} You can change them at any time.${needed === 0 ? "" : needed === 1 ? " One answer still needs attention: it is marked by its box." : ` ${needed} answers still need attention: each is marked by its box.`}`
                : "Saving keeps your details here. It does not send them to anyone."}
          </p>
        </div>
      )}
      {signup && !approved && (
        <p className="text-xs text-muted-foreground">
          Your details are only kept here. They are not sent to anyone yet, and no texts are sent.
        </p>
      )}
    </div>
  );
}

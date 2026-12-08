"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAction, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { prepareLogo } from "@/lib/design-image";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { FLYER_DETAIL_LABELS, type FlyerDetails } from "../../../convex/lib/flyerCopy";
import { DEFAULT_ACCENT } from "../../../convex/lib/look";

type Read = FunctionReturnType<typeof api.brandWebsiteActions.read>;
type Found = Extract<Read, { ok: true }>;
type Colours = { accentColor: string; secondColor: string | null };

/** The contact lines a website may state, in the order they are offered. */
const FIELDS = ["brokerageName", "phone", "email", "website"] as const;
type Field = (typeof FIELDS)[number];

/** What the website has that Personalize is still missing, and what it does not have. */
type Offer = {
  site: string;
  details: { field: Field; value: string }[];
  logo: { blob: Blob; url: string; shared: boolean } | null;
  colours: Colours | null;
  /** The colours on the form when the offer was made, so a change made since is noticed. */
  coloursThen: Colours;
  /** Found, but the agent already has their own: named so nothing looks missed. */
  kept: string[];
  /** Looked for and not on the page. */
  missing: string[];
  /** Not found, but only because reading stopped early, so it may be there after all. */
  unchecked: string[];
  /** Why reading stopped early: the page was too large, too slow, or the pictures and stylesheets ran out of time. */
  why: "large" | "slow" | "late" | null;
};

const join = (items: string[]) =>
  items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

/** What could not be checked, and why, said truthfully. Empty when everything was checked. */
const uncheckedWords = (offer: Pick<Offer, "site" | "unchecked" | "why">, site = offer.site) => {
  if (!offer.unchecked.length) return "";
  const these = join(offer.unchecked);
  if (offer.why === "large") return `${site} is too large to read to the end, so these could not be checked: ${these}.`;
  if (offer.why === "slow") return `${site} took too long to read to the end, so these could not be checked: ${these}.`;
  return `${site} took too long to send its pictures and styles, so these could not be checked: ${these}.`;
};

/** What was not found and what could not be checked, each said truthfully. */
const notFoundWords = (offer: Pick<Offer, "site" | "missing" | "unchecked" | "why">) =>
  [offer.missing.length ? `Not found on ${offer.site}: ${join(offer.missing)}.` : "", uncheckedWords(offer)].filter(Boolean).join(" ");

/** What Personalize holds at this moment, including anything typed but not saved yet. */
type Now = { agent: Partial<Record<Field, string>>; logoUrl: string | null; colours: Colours; coloursChosen: boolean };

const sameColours = (a: Colours, b: Colours) => a.accentColor === b.accentColor && a.secondColor === b.secondColor;

/**
 * Compare what the website shows with what Personalize holds now. Whatever the
 * agent has already filled in is theirs: it is never offered and never replaced.
 * Colours are missing while they are still the starting green and the agent has
 * never picked any (a Save that only wrote the starting green does not count).
 */
async function offerFrom(found: Found, now: Now): Promise<Offer> {
  const { agent, logoUrl, colours } = now;
  const kept: string[] = [];
  const missing: string[] = [];
  const unchecked: string[] = [];
  const starting = sameColours(colours, { accentColor: DEFAULT_ACCENT, secondColor: null });
  // Only what Personalize lacks too is named as not found: a detail the agent already has is not missing.
  // When the page itself was cut short, nothing missing can be called "not found".
  const notThere = (what: string, have: boolean, part?: "logo" | "colours") => {
    if (have) return;
    (found.pageCut || (part && found.unchecked.includes(part)) ? unchecked : missing).push(what);
  };

  let logo: Offer["logo"] = null;
  if (!found.logo) notThere("logo", Boolean(logoUrl), "logo");
  else if (logoUrl) kept.push("logo");
  else {
    // Turned into a PNG here, the same as a logo the agent uploads; a file the browser cannot open is not offered.
    const blob = await prepareLogo(new Blob([found.logo.data], { type: found.logo.contentType }));
    if (blob) logo = { blob, url: URL.createObjectURL(blob), shared: found.logo.from === "share" };
    else missing.push("logo (one was found but could not be opened)");
  }

  let offered: Offer["colours"] = null;
  if (!found.colors.length) notThere("colours", !starting || now.coloursChosen, "colours");
  else {
    const website = { accentColor: found.colors[0], secondColor: found.colors[1] ?? null };
    if (sameColours(colours, website)) {
      // Already the website's colours: nothing to offer, but named so the agent sees they were looked at.
      kept.push("colours");
    } else if (starting && !now.coloursChosen) offered = website;
    else kept.push("colours");
  }

  const details: Offer["details"] = [];
  for (const field of FIELDS) {
    const value = found.details[field];
    const label = FLYER_DETAIL_LABELS[field].toLowerCase();
    if (!value) {
      if (field !== "website") notThere(field === "brokerageName" ? "brokerage name" : label, Boolean(agent[field]?.trim()));
    } else if (agent[field]?.trim()) {
      if (field !== "website") kept.push(label);
    } else details.push({ field, value });
  }
  const why = found.pageCut ?? (unchecked.length ? "late" : null);
  return { site: found.site, details, logo, colours: offered, coloursThen: colours, kept, missing, unchecked, why };
}

/** A colour swatch. Its code is its name for a screen reader and shows on hover; the words beside it say which colour it is. */
function Dot({ hex }: { hex: string }) {
  return (
    <span
      role="img"
      aria-label={hex}
      title={hex}
      className="h-5 w-5 shrink-0 rounded-full border border-foreground/10 shadow-sm"
      style={{ backgroundColor: hex }}
    />
  );
}

/**
 * "Bring in your brand from your website": the agent types their own website's
 * address and presses one button. That one page is read (free), and whatever
 * it plainly shows that Personalize is missing is offered in a pop-up, the same
 * way as the details read off the agent's own flyer. Nothing is saved until
 * the agent says yes.
 */
export function WebsiteBrand({
  agent,
  logoUrl,
  colours,
  coloursChosen,
  focusSignal,
  onFilled,
  onColours,
  onLogo,
}: {
  /** What Personalize holds now (including anything typed but not saved yet). */
  agent: Partial<Record<Field, string>>;
  logoUrl: string | null;
  colours: Colours;
  /** Whether the agent picked their colours themselves; the starting green otherwise looks the same as a chosen one. */
  coloursChosen: boolean;
  /** Changes when another part of Personalize sends the agent here, so the address box is ready to type in. */
  focusSignal: number;
  onFilled: (details: FlyerDetails) => void;
  onColours: (colours: Colours) => void;
  /** Told when the website's logo was saved, and whether its colours came in at the same time. */
  onLogo?: (coloursToo: boolean) => void;
}) {
  const read = useAction(api.brandWebsiteActions.read);
  const fillFromWebsite = useMutation(api.personalize.fillFromWebsite);
  const generateUploadUrl = useMutation(api.personalize.generateDesignUploadUrl);
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [note, setNote] = useState("");
  const [offer, setOffer] = useState<Offer | null>(null);
  // What the pop-up shows: kept until it has finished closing, so it never flashes empty on the way out.
  const [shown, setShown] = useState<Offer | null>(null);
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [filling, setFilling] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // Reading a website can take a while and the form stays usable, so the offer is
  // built, and checked again on a yes, against what the form holds at that moment.
  const now = useRef<Now>({ agent, logoUrl, colours, coloursChosen });
  useEffect(() => {
    now.current = { agent, logoUrl, colours, coloursChosen };
  });
  const address = typed ?? agent.website ?? "";
  const logoPreview = shown?.logo?.url;

  useEffect(() => () => { if (logoPreview) URL.revokeObjectURL(logoPreview); }, [logoPreview]);
  useEffect(() => {
    if (!focusSignal) return;
    // The Design part has only just been shown; wait a frame for it to be on screen.
    const frame = requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusSignal]);

  const keys = shown ? [...shown.details.map((line) => line.field), ...(shown.logo ? ["logo"] : []), ...(shown.colours ? ["colours"] : [])] : [];
  const tickedCount = keys.filter((key) => ticked[key]).length;

  async function look(event?: FormEvent) {
    event?.preventDefault();
    setProblem("");
    setNote("");
    setBusy(true);
    try {
      const result = await read({ address });
      if (!result.ok) {
        setProblem(result.message);
        return;
      }
      const next = await offerFrom(result, now.current);
      const notFound = next.missing.length || next.unchecked.length ? ` ${notFoundWords(next)}` : "";
      if (!next.details.length && !next.logo && !next.colours) {
        setNote(
          next.kept.length
            ? `Nothing new to bring in from ${next.site}. It shows your ${join(next.kept)}, which you already have here.${notFound}`
            : next.why === "large"
              ? `${next.site} is too large to read to the end, so nothing could be brought in. Add your logo, colours, phone and email by hand.`
              : next.why === "slow"
                ? `${next.site} took too long to read, so nothing could be brought in. Try again in a minute, or add your logo, colours, phone and email by hand.`
                : next.why === "late"
                  ? `${notFoundWords(next)} Try again in a minute, or add them by hand: your logo above, your colours below, your phone and email under Contact line.`
                  : next.missing.length === 5
                    ? `No logo, colours, phone, email or brokerage name could be found on ${next.site}. Add them by hand: your logo above, your colours below, your phone and email under Contact line.`
                    : next.missing.length
                      ? `${notFoundWords(next)} Add ${next.missing.length === 1 ? "it" : "them"} by hand here in Personalize.`
                      : `Nothing new to bring in from ${next.site}.`,
        );
        return;
      }
      setTicked(Object.fromEntries([
        ...next.details.map((line) => [line.field, true]),
        // The picture a site shows when shared is often a photo, so it starts unticked.
        ...(next.logo ? [["logo", !next.logo.shared]] : []),
        ...(next.colours ? [["colours", true]] : []),
      ]));
      setOffer(next);
      setShown(next);
    } catch {
      setProblem("Your website could not be read. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function fill() {
    if (!offer) return;
    setFilling(true);
    // Anything the agent filled in since the offer was made is theirs: it is dropped, not replaced.
    const latest = now.current;
    const meanwhile: string[] = [];
    const lines = offer.details.filter((line) => {
      if (!ticked[line.field]) return false;
      if (latest.agent[line.field]?.trim()) meanwhile.push(FLYER_DETAIL_LABELS[line.field].toLowerCase());
      return !latest.agent[line.field]?.trim();
    });
    const logo = offer.logo && ticked.logo ? offer.logo : null;
    if (logo && latest.logoUrl) meanwhile.push("logo");
    const colours = offer.colours && ticked.colours ? offer.colours : null;
    if (colours && !sameColours(latest.colours, offer.coloursThen)) meanwhile.push("colours");
    const useColours = colours && sameColours(latest.colours, offer.coloursThen) ? colours : null;
    const useLogo = logo && !latest.logoUrl ? logo : null;

    let failed = 0;
    let saved: string[] = [];
    let kept: string[] = [];
    try {
      let logoStorageId: Id<"_storage"> | undefined;
      if (useLogo) {
        try {
          const uploadUrl = await generateUploadUrl({});
          const response = await fetch(uploadUrl, { method: "POST", headers: { "Content-Type": useLogo.blob.type }, body: useLogo.blob });
          if (!response.ok) throw new Error("upload failed");
          logoStorageId = ((await response.json()) as { storageId: Id<"_storage"> }).storageId;
        } catch {
          failed++;
        }
      }
      if (lines.length || logoStorageId || useColours) {
        // The server fills only what is still empty when it saves, so a change made in another tab is kept too.
        const result = await fillFromWebsite({
          details: Object.fromEntries(lines.map((line) => [line.field, line.value])),
          ...(logoStorageId ? { logoStorageId } : {}),
          ...(useColours ? { colors: { accentColor: useColours.accentColor, secondColor: useColours.secondColor } } : {}),
        });
        saved = result.saved;
        kept = result.kept;
        if (result.problem) failed++;
        onFilled(Object.fromEntries(lines.filter((line) => saved.includes(line.field)).map((line) => [line.field, line.value])));
        if (useColours && saved.includes("colours")) onColours({ accentColor: useColours.accentColor, secondColor: useColours.secondColor });
        if (saved.includes("logo")) onLogo?.(saved.includes("colours"));
      }
    } catch {
      failed += lines.length + (useColours ? 1 : 0);
    }

    const labelOf = (key: string) => (key === "logo" || key === "colours" ? key : FLYER_DETAIL_LABELS[key as Field].toLowerCase());
    const leftAlone = [...new Set([...meanwhile, ...kept.map(labelOf)])];
    const alone = leftAlone.length ? ` Already filled in, so left as you have it: ${join(leftAlone)}.` : "";
    const notFound = offer.missing.length || offer.unchecked.length ? ` ${notFoundWords(offer)}` : "";
    if (saved.length) {
      toast.success(
        `${saved.length === 1 ? "One thing was" : `${saved.length} things were`} added to Personalize.${failed ? ` ${failed === 1 ? "One" : failed} could not be saved; add ${failed === 1 ? "it" : "them"} by hand.` : ""}`,
      );
      // Named here, beside the button, because on a phone the logo box is off the top of the screen.
      const names = saved.map((key) => (key === "logo" ? "your logo" : key === "colours" ? "your colours" : `your ${labelOf(key)}`));
      setNote(`Brought in from ${offer.site}: ${join(names)}. You can see ${saved.length === 1 ? "it" : "them"} in Personalize now.${alone}${notFound}`);
    } else if (failed) {
      toast.error("Those could not be saved. Add them by hand instead.");
    } else {
      setNote(`Nothing was changed.${alone}`);
    }
    setOffer(null);
    setFilling(false);
  }

  function decline() {
    if (filling) return;
    setNote("Nothing was changed.");
    setOffer(null);
  }

  return (
    <section aria-labelledby="website-brand-heading" className="mt-5 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-6">
      <h3 id="website-brand-heading" className="font-display text-lg font-normal">Bring in your brand from your website</h3>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
        Type your own website&apos;s address. That one page is looked at, and your logo, colours, phone, email and brokerage
        are offered for anything still missing here. Free. Nothing changes until you say yes.
      </p>
      {/* Not a <form>: this sits inside the Personalize form, and Enter here should look, not save. */}
      <div className="mt-4 flex max-w-2xl flex-col gap-2 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <Label htmlFor="brand-website">Your website address</Label>
          <Input
            ref={input}
            id="brand-website"
            className="mt-1.5"
            inputMode="url"
            autoComplete="url"
            maxLength={300}
            aria-describedby="brand-website-hint"
            value={address}
            disabled={busy}
            onChange={(e) => {
              setTyped(e.target.value);
              // What was said about the last address no longer applies.
              setProblem("");
              setNote("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (address.trim() && !busy) void look();
              }
            }}
          />
        </div>
        <Button type="button" variant="outline" disabled={busy || !address.trim()} onClick={() => void look()}>
          {busy ? "Reading your website…" : "Read my website"}
        </Button>
      </div>
      {/* The example under the box, never grey text in it: grey text was taken for a saved value. */}
      <p id="brand-website-hint" className="mt-1.5 text-xs text-muted-foreground">For example: janesmith.com</p>
      {busy ? <p role="status" className="mt-2 text-xs text-muted-foreground">This usually takes a few seconds.</p> : null}
      {!busy && !address.trim() ? <p className="mt-2 text-xs text-muted-foreground">Type your website address first.</p> : null}
      {problem ? <p role="alert" className="mt-3 max-w-2xl text-sm font-medium">{problem}</p> : null}
      {note ? <p role="status" className="mt-3 max-w-2xl text-sm leading-6">{note}</p> : null}

      <AlertDialog
        open={Boolean(offer)}
        onOpenChange={(open) => (open ? undefined : decline())}
        onOpenChangeComplete={(open) => (open ? undefined : setShown(null))}
      >
        <AlertDialogContent className="data-[size=default]:sm:max-w-lg [&>*]:min-w-0">
          <AlertDialogHeader>
            <AlertDialogTitle>Use what is on your website to fill in Personalize?</AlertDialogTitle>
            <AlertDialogDescription>
              {shown?.site} shows these, and Personalize does not have them yet. Say yes and they go on everything made for
              you. Untick anything that is wrong. What you have already filled in stays as it is.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="space-y-2.5">
            {(shown?.details ?? []).map((line) => (
              <li key={line.field}>
                <label className="flex cursor-pointer items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 accent-primary"
                    checked={Boolean(ticked[line.field])}
                    onChange={(e) => setTicked((now) => ({ ...now, [line.field]: e.target.checked }))}
                  />
                  <span className="min-w-0 break-words">
                    <span className="text-muted-foreground">{FLYER_DETAIL_LABELS[line.field]}: </span>
                    <span className="font-medium">{line.value}</span>
                  </span>
                </label>
              </li>
            ))}
            {shown?.logo ? (
              <li>
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-primary"
                    checked={Boolean(ticked.logo)}
                    onChange={(e) => setTicked((now) => ({ ...now, logo: e.target.checked }))}
                  />
                  {/* eslint-disable-next-line @next/next/no-img-element -- a picture made in the browser from the website's file */}
                  <img src={shown.logo.url} alt="" className="h-10 max-w-24 shrink-0 rounded-sm bg-card object-contain ring-1 ring-foreground/10" />
                  <span className="min-w-0">
                    <span className="font-medium">Your logo</span>
                    <span className="block text-xs text-muted-foreground">
                      {shown.logo.shared
                        ? "This is the picture your website shows when it is shared. It may not be your logo, so tick it only if it is."
                        : "Taken from your website."}
                    </span>
                  </span>
                </label>
              </li>
            ) : null}
            {shown?.colours ? (
              <li>
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-primary"
                    checked={Boolean(ticked.colours)}
                    onChange={(e) => setTicked((now) => ({ ...now, colours: e.target.checked }))}
                  />
                  <span className="min-w-0">
                    <span className="font-medium">Your colours</span>
                    <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <Dot hex={shown.colours.accentColor} />
                        Main colour
                      </span>
                      {shown.colours.secondColor ? (
                        <span className="flex items-center gap-1.5">
                          <Dot hex={shown.colours.secondColor} />
                          Second colour
                        </span>
                      ) : (
                        <span>No second colour</span>
                      )}
                    </span>
                  </span>
                </label>
              </li>
            ) : null}
          </ul>
          {shown?.kept.length ? (
            <p className="text-xs text-muted-foreground">
              Also on your website, but you already have {shown.kept.length === 1 ? "this" : "these"}, so yours{" "}
              {shown.kept.length === 1 ? "stays" : "stay"}: {join(shown.kept)}.
            </p>
          ) : null}
          {shown?.missing.length ? (
            <p className="text-xs text-muted-foreground">Not found on your website: {join(shown.missing)}.</p>
          ) : null}
          {shown?.unchecked.length ? <p className="text-xs text-muted-foreground">{uncheckedWords(shown, "Your website")}</p> : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={filling}>No thanks</AlertDialogCancel>
            <AlertDialogAction
              disabled={filling || tickedCount === 0}
              onClick={(event) => {
                event.preventDefault();
                void fill();
              }}
            >
              {filling ? "Saving…" : "Yes, fill them in"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

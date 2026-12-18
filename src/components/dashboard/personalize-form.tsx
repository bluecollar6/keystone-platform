"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import { useMutation } from "convex/react";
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
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { ArrowDown, ArrowUp, Upload } from "lucide-react";
import { DesignImages, LearnLook, LogoColoursOffer, LookPreview } from "@/components/dashboard/personalize-design";
import { WebsiteBrand } from "@/components/dashboard/personalize-website";
import { FlyerCopyPanel } from "@/components/dashboard/property-flyer-copy";
import type { FlyerCopy } from "../../../convex/lib/flyerCopy";
import { LOOK_FONTS, cssFont, loadLookFonts } from "@/lib/look-fonts";
import { api } from "../../../convex/_generated/api";
import { MAX_TEAM_PEOPLE, TEAM_MAX } from "../../../convex/lib/agentTeam";
import { USUAL_MAX } from "../../../convex/lib/usualProperty";
import { PHOTO_GROUPS, PHOTO_GROUP_LABELS, type PhotoGroup, usualPhotoOrder } from "../../../convex/lib/photoOrder";
import { clearPersonalizeDraft, readPersonalizeDraft, writePersonalizeDraft, type PersonalizeDraft } from "@/lib/personalize-drafts";
import { DashboardPage } from "@/components/dashboard/page-shell";
import { samePersonalizeCopy, sameStoredValue, storedPersonalize } from "../../../convex/lib/personalizeSave";
import {
  FONT_STYLES,
  FONT_STYLE_LABELS,
  POST_LAYOUTS,
  POST_LAYOUT_LABELS,
  type FontStyle,
  type PostLayout,
  lookOf,
} from "../../../convex/lib/look";

type Saved = FunctionReturnType<typeof api.personalize.get>;

const COLOURS = [
  ["#17403a", "Deep green"], ["#1f3a5f", "Navy"], ["#111111", "Black"], ["#7a1f2b", "Burgundy"],
  ["#8a6d1d", "Gold"], ["#3b3f8f", "Indigo"], ["#0f6b6b", "Teal"], ["#5a4634", "Walnut"],
] as const;

/** Small tracked capitals above each group of choices. */
const LEGEND = "text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground";
/** One selectable card. The chosen one gets a gold edge and wash, so it is not shown by colour alone. */
const CHOICE =
  "cursor-pointer rounded-lg border border-input bg-paper transition-colors hover:border-gold/60 has-[:checked]:border-gold has-[:checked]:bg-gold-wash/60 has-[:checked]:shadow-[inset_0_0_0_1px_var(--color-gold)] has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/40";

/** One other person on the agent's team, as typed. `key` stays on screen and is never saved. */
type TeamRow = { key: number; name: string; phone: string; email: string };
let teamRowKeys = 0;
const teamRow = (person: { name?: string; phone?: string; email?: string } = {}): TeamRow => ({
  key: ++teamRowKeys,
  name: person.name ?? "",
  phone: person.phone ?? "",
  email: person.email ?? "",
});
const hasAnything = (row: TeamRow) => Boolean(row.name.trim() || row.phone.trim() || row.email.trim());

/** The boxes whose value must be one of a few choices, and what those are. */
const DRAFT_CHOICES: Record<string, readonly (string | null)[]> = {
  fontStyle: FONT_STYLES,
  postLayout: POST_LAYOUTS,
  writingStyle: ["", "plain", "warm", "luxury"],
  descriptionLength: ["short", "medium", "long"],
};
/**
 * A kept draft's boxes put over the form, each only where it is the kind of value that box holds (and one of its
 * choices, for a box of choices). Anything else keeps what the form has.
 */
function formFromDraft<F extends Record<string, unknown>>(form: F, kept: PersonalizeDraft["form"]): F {
  const next: Record<string, unknown> = { ...form };
  for (const [key, value] of Object.entries(kept)) {
    if (!Object.hasOwn(form, key)) continue;
    const fits =
      key === "secondColor"
        ? value === null || typeof value === "string"
        : value !== null && typeof value === typeof form[key] && (!DRAFT_CHOICES[key] || DRAFT_CHOICES[key].includes(value as string));
    if (fits) next[key] = value;
  }
  return next as F;
}

/**
 * The agent's own team: its name and the other people on it. Kept for them,
 * never printed. Fields stay as plain text boxes: a native email or required
 * check on a hidden part would make Save silently do nothing.
 */
function TeamBlock({
  teamName,
  onTeamName,
  people,
  onPeople,
  onAdded,
  onRemoved,
}: {
  teamName: string;
  onTeamName: (value: string) => void;
  people: TeamRow[];
  onPeople: (update: (rows: TeamRow[]) => TeamRow[]) => void;
  onAdded: () => void;
  /** After a person is removed: where the cursor goes, since their Remove button is gone. */
  onRemoved: (next: number | "add") => void;
}) {
  const full = people.length >= MAX_TEAM_PEOPLE;
  const change = (key: number, part: "name" | "phone" | "email", value: string) =>
    onPeople((rows) => rows.map((row) => (row.key === key ? { ...row, [part]: value } : row)));
  return (
    <div role="group" aria-labelledby="team-heading" id="your-team" tabIndex={-1} className="mt-10 border-t pt-10 outline-none">
      <h3 id="team-heading" className="text-xl">Your team (optional)</h3>
      {/* The reassurance comes first and in plain text: as small grey text it was skipped, and people feared the team was printed. */}
      <p className="mt-2 text-base leading-7 text-foreground">
        Kept on file only. It is not printed on your flyers, pictures or posts, and nobody listed is sent anything.
      </p>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">
        If you work on a team, keep its name and the other people on it here.
      </p>
      <div className="mt-7 space-y-5 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-7">
        <div>
          <Label htmlFor="me-teamName">Team name</Label>
          <Input
            id="me-teamName"
            className="mt-1.5"
            maxLength={TEAM_MAX.teamName}
            value={teamName}
            aria-describedby="me-teamName-hint"
            onChange={(e) => onTeamName(e.target.value)}
          />
          {/* An example as a line of its own, never grey text in the box: grey text was taken for a saved value. */}
          <p id="me-teamName-hint" className="mt-1.5 text-xs text-muted-foreground">For example: The Palmetto Group</p>
        </div>
        {people.map((row, index) => (
          <fieldset key={row.key} aria-labelledby={`team-person-${row.key}`} className="border-t pt-5">
            <div className="flex items-center justify-between gap-4">
              <span id={`team-person-${row.key}`} className={LEGEND}>Person {index + 1}</span>
              <button
                type="button"
                className="text-sm font-medium text-primary hover:underline"
                aria-label={`Remove ${row.name.trim() || `person ${index + 1}`}`}
                onClick={() => {
                  // The cursor moves to the next person, else the one before, else "Add a person".
                  const next = people[index + 1] ?? people[index - 1];
                  onPeople((rows) => rows.filter((other) => other.key !== row.key));
                  onRemoved(next ? next.key : "add");
                }}
              >
                Remove
              </button>
            </div>
            <div className="mt-3 grid gap-4 sm:grid-cols-3">
              <div>
                <Label htmlFor={`team-name-${row.key}`}>Their name</Label>
                <Input
                  id={`team-name-${row.key}`}
                  className="mt-1.5"
                  maxLength={TEAM_MAX.name}
                  value={row.name}
                  onChange={(e) => change(row.key, "name", e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor={`team-phone-${row.key}`}>Their phone (optional)</Label>
                <Input
                  id={`team-phone-${row.key}`}
                  className="mt-1.5"
                  maxLength={TEAM_MAX.phone}
                  value={row.phone}
                  onChange={(e) => change(row.key, "phone", e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor={`team-email-${row.key}`}>Their email (optional)</Label>
                <Input
                  id={`team-email-${row.key}`}
                  type="text"
                  inputMode="email"
                  className="mt-1.5"
                  maxLength={TEAM_MAX.email}
                  value={row.email}
                  onChange={(e) => change(row.key, "email", e.target.value)}
                />
              </div>
            </div>
          </fieldset>
        ))}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button id="team-add" type="button" variant="outline" size="sm" disabled={full} onClick={onAdded}>
            Add a person
          </Button>
          {full ? <span className="text-sm text-muted-foreground">Up to {MAX_TEAM_PEOPLE} people.</span> : null}
        </div>
      </div>
    </div>
  );
}

/**
 * The agent's usual photo order: the room groups first to last, moved with up
 * and down buttons. "Put in walkthrough order" on a property follows it.
 */
function PhotoOrderBlock({ order, onOrder }: { order: PhotoGroup[]; onOrder: (order: PhotoGroup[]) => void }) {
  // The button just pressed: focus stays there, or moves to the other arrow in its row once it is at an end.
  const pressed = useRef<{ group: PhotoGroup; dir: "up" | "down" } | null>(null);
  useEffect(() => {
    if (!pressed.current) return;
    const { group, dir } = pressed.current;
    pressed.current = null;
    const button = document.getElementById(`order-${group}-${dir}`) as HTMLButtonElement | null;
    const other = document.getElementById(`order-${group}-${dir === "up" ? "down" : "up"}`) as HTMLButtonElement | null;
    (button && !button.disabled ? button : other)?.focus();
  });
  const move = (index: number, dir: "up" | "down") => {
    const to = dir === "up" ? index - 1 : index + 1;
    const next = [...order];
    [next[index], next[to]] = [next[to], next[index]];
    pressed.current = { group: order[index], dir };
    onOrder(next);
  };
  const standard = order.every((group, index) => group === PHOTO_GROUPS[index]);
  return (
    <div
      role="group"
      aria-labelledby="photo-order-heading"
      id="usual-photo-order"
      tabIndex={-1}
      className="mt-10 border-t pt-10 outline-none"
    >
      <h3 id="photo-order-heading" className="text-xl">Usual photo order</h3>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        “Put in walkthrough order” appears on a property&apos;s photos once they have been read, and follows this list from the
        top. The first photo becomes the
        cover. Within each group the photos keep their order.
      </p>
      <div className="mt-7 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-7">
        <ol aria-labelledby="photo-order-heading" className="divide-y divide-border">
          {order.map((group, index) => {
            const label = PHOTO_GROUP_LABELS[group];
            return (
              <li key={group} className="flex items-center gap-3 py-2">
                <span className="w-6 text-right text-sm tabular-nums text-muted-foreground">{index + 1}</span>
                <span className="min-w-0 flex-1 text-sm">{label}</span>
                <Button
                  id={`order-${group}-up`}
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Move ${label} up`}
                  disabled={index === 0}
                  onClick={() => move(index, "up")}
                >
                  <ArrowUp strokeWidth={1.5} />
                </Button>
                <Button
                  id={`order-${group}-down`}
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Move ${label} down`}
                  disabled={index === order.length - 1}
                  onClick={() => move(index, "down")}
                >
                  <ArrowDown strokeWidth={1.5} />
                </Button>
              </li>
            );
          })}
        </ol>
      </div>
      {standard ? (
        <p className="mt-4 text-sm text-muted-foreground">This is the standard order: the way a buyer walks through a house.</p>
      ) : (
        <button
          type="button"
          className="mt-4 text-sm font-medium text-primary hover:underline"
          onClick={() => onOrder([...PHOTO_GROUPS])}
        >
          Use the standard order
        </button>
      )}
    </div>
  );
}

/**
 * Personalize: set once, used on every new listing. The agent's contact line,
 * the look of their flyers and how the assistant writes for them.
 */
/** Bring a block of the Contact line part into view with the cursor on it, so a screen reader names it. */
function showBlock(id: string) {
  const block = document.getElementById(id);
  block?.focus();
  block?.scrollIntoView?.({ block: "start" });
}

/** The blocks below the contact line, linked from the top of that part. Each `show` value opens at its block. */
const CONTACT_BLOCKS = [
  { id: "your-team", show: "team", label: "your team" },
  { id: "usual-values", show: "usual", label: "your usual city, state and property type" },
  { id: "usual-photo-order", show: "photo-order", label: "your usual photo order" },
] as const;

/** The parts of Personalize. Each is one button in the row, and one is on screen at a time. */
const PARTS = { contact: "Contact line", design: "Design", writing: "Writing style" } as const;
type Part = keyof typeof PARTS;

/**
 * `show` names the part to open first ("design"), which is how other screens link to one.
 * "usual" opens Contact line with the cursor in the usual city box; "team" and
 * "photo-order" open it at that block.
 */
export function PersonalizeForm({ show }: { show?: string } = {}) {
  const saved = useAuthedQuery(api.personalize.get, {}) as Saved | undefined;
  if (saved === undefined) {
    return (
      <p role="status" className="max-w-[1280px] text-sm text-muted-foreground">
        Loading your preferences…
      </p>
    );
  }
  return (
    <Loaded
      saved={saved}
      first={show && show in PARTS ? (show as Part) : "contact"}
      focusUsual={show === "usual"}
      focusPhotoOrder={show === "photo-order"}
      focusTeam={show === "team"}
    />
  );
}

function Loaded({
  saved,
  first,
  focusUsual = false,
  focusPhotoOrder = false,
  focusTeam = false,
}: {
  saved: Saved;
  first: Part;
  focusUsual?: boolean;
  focusPhotoOrder?: boolean;
  focusTeam?: boolean;
}) {
  const save = useMutation(api.personalize.save);
  const [part, setPart] = useState<Part>(first);
  const [form, setForm] = useState({
    name: saved.name, phone: saved.phone, email: saved.email, brokerageName: saved.brokerageName,
    licenseNumber: saved.licenseNumber, website: saved.website, title: saved.title ?? "", officePhone: saved.officePhone ?? "",
    officeAddress: saved.officeAddress ?? "", accentColor: saved.accentColor,
    secondColor: saved.secondColor, fontStyle: saved.fontStyle as FontStyle, postLayout: saved.postLayout as PostLayout,
    flyerShowPrice: saved.flyerShowPrice, flyerSmallPrint: saved.flyerSmallPrint,
    writingStyle: saved.writingStyle ?? "", descriptionLength: saved.descriptionLength,
    closingLine: saved.closingLine, avoidWords: saved.avoidWords.join(", "), hashtags: saved.hashtags,
    usualCity: saved.usualCity ?? "", usualState: saved.usualState ?? "", usualPropertyType: saved.usualPropertyType ?? "",
  });
  // Sent here from Add property: start in the usual city box.
  useEffect(() => {
    if (focusUsual) document.getElementById("me-usualCity")?.focus();
  }, [focusUsual]);
  // The agent's usual photo order, kept apart from `form` like the team. Sent here from a property's Photos: start there.
  const [photoOrder, setPhotoOrder] = useState<PhotoGroup[]>(() => saved.photoOrder ?? [...PHOTO_GROUPS]);
  useEffect(() => {
    if (focusPhotoOrder) showBlock("usual-photo-order");
  }, [focusPhotoOrder]);
  // Sent to the team (?show=team): start at that block.
  useEffect(() => {
    if (focusTeam) showBlock("your-team");
  }, [focusTeam]);
  const [saving, setSaving] = useState(false);
  // The agent's team. People are kept apart from `form` so their on-screen keys never reach Save.
  const [teamName, setTeamName] = useState(saved.teamName ?? "");
  const [people, setPeople] = useState<TeamRow[]>(() => (saved.teamMembers ?? []).map((person) => teamRow(person)));
  // The name box to move to once it is on screen: a new person's, or one that needs a name.
  const focusName = useRef<number | "add" | null>(null);
  const focusWhenShown = () => {
    const target = focusName.current;
    const box = target === null ? null : document.getElementById(target === "add" ? "team-add" : `team-name-${target}`);
    if (box && !box.closest("[hidden]")) {
      box.focus();
      focusName.current = null;
    }
  };
  useEffect(focusWhenShown);
  // Copying the agent's own flyer: the panel is open, and a layout that was read but not yet kept.
  const [copying, setCopying] = useState(false);
  const [trial, setTrial] = useState<FlyerCopy | null>(null);
  // Bumped when the Contact part sends the agent to "Bring in your brand from your website".
  const [toWebsite, setToWebsite] = useState(0);
  // Whether the colours are the agent's own pick (a swatch, their own, or a suggestion they used), not just the starting green.
  const [coloursChosen, setColoursChosen] = useState(Boolean(saved.colorsChosen));
  // A logo that just came in from the website: its colour card stays quiet until the logo changes again.
  const [quietLogo, setQuietLogo] = useState<{ before: string | null; coloursToo: boolean; after?: string } | null>(null);
  const pickColour = <K extends "accentColor" | "secondColor">(key: K) => (value: (typeof form)[K]) => {
    setColoursChosen(true);
    set(key)(value);
  };
  // When the saved logo changes: the website's logo arriving is remembered; any later change makes the card speak again.
  const [seenLogo, setSeenLogo] = useState(saved.logoUrl);
  if (saved.logoUrl !== seenLogo) {
    setSeenLogo(saved.logoUrl);
    if (quietLogo && saved.logoUrl !== quietLogo.before && saved.logoUrl !== quietLogo.after) {
      setQuietLogo(quietLogo.after === undefined && saved.logoUrl ? { ...quietLogo, after: saved.logoUrl } : null);
    }
  }
  // The font cards show each style in its own lettering, so all of them are fetched once.
  const [, setFontsReady] = useState(false);
  useEffect(() => {
    let current = true;
    void Promise.all(FONT_STYLES.map(loadLookFonts)).then(() => {
      if (current) setFontsReady(true);
    });
    return () => {
      current = false;
    };
  }, []);
  const set = <K extends keyof typeof form>(key: K) => (value: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  // What Save would send, built from the inputs. Unsaved changes are any difference from the baseline: the inputs as
  // loaded or last saved, patched by the parts that save straight to the server (colours, look, website, flyer details).
  type Inputs = { form: typeof form; coloursChosen: boolean; teamName: string; people: TeamRow[]; photoOrder: PhotoGroup[] };
  const build = (inputs: Inputs) => ({
    ...inputs.form,
    writingStyle: inputs.form.writingStyle === "" ? null : (inputs.form.writingStyle as "plain" | "warm" | "luxury"),
    avoidWords: inputs.form.avoidWords.split(/[,\n]/).map((word) => word.trim()).filter(Boolean),
    ...(inputs.coloursChosen ? { colorsChosen: true as const } : {}),
    teamName: inputs.teamName,
    // Rows left completely blank are dropped quietly.
    teamMembers: inputs.people
      .filter(hasAnything)
      .map(({ name, phone, email }) => ({ name: name.trim(), phone: phone.trim(), email: email.trim() })),
    photoOrder: inputs.photoOrder,
  });
  const inputs: Inputs = { form, coloursChosen, teamName, people, photoOrder };
  const [baseline, setBaseline] = useState<Inputs>(inputs);
  // No email known at all: the box starts with the sign-in's. Nothing made for the agent uses it until Save (the
  // baseline keeps the empty one) and a line under the box says so. The agent changed nothing, though, so on its own
  // it does not count as a change: leaving is not questioned and it is not kept as a draft. Save still sends it.
  const { user } = useUser();
  const signInEmail = user?.primaryEmailAddress?.emailAddress?.trim() ?? "";
  const [offeredSignIn, setOfferedSignIn] = useState(false);
  if (!offeredSignIn && !saved.email && signInEmail) {
    setOfferedSignIn(true);
    setForm((f) => (f.email ? f : { ...f, email: signInEmail }));
  }
  const fromSignIn = Boolean(signInEmail) && !baseline.form.email && form.email === signInEmail;
  const agentsInputs = fromSignIn ? { ...inputs, form: { ...form, email: baseline.form.email } } : inputs;
  const changed = JSON.stringify(build(agentsInputs)) !== JSON.stringify(build(baseline));
  // A part that saved to the server itself: the same values go into the form and the baseline, so they are not
  // "unsaved", while anything else typed meanwhile still is.
  const savedByPart = (values: Partial<typeof form>, colours = false) => {
    if (colours) setColoursChosen(true);
    setForm((f) => ({ ...f, ...values }));
    setBaseline((b) => ({ ...b, form: { ...b.form, ...values }, coloursChosen: b.coloursChosen || colours }));
  };
  // Unsaved changes are kept in this tab for this person (lib/personalize-drafts), so a link, Back or a reload loses
  // nothing. Read once, as soon as it is known who is signed in, and put back only if Personalize is still saved as it
  // was when they were made; otherwise they are left out, and a line says so.
  const userId = user?.id ?? null;
  // The saved copy, as Save stores it (lib/personalizeSave): after a Save here the baseline is what was sent, which
  // the server trims and tidies, so both sides are compared on that one cleaning. Whether the colours are the agent's
  // own is worked out again when read (colorsAreOwn), so it is left out.
  const savedCopyOf = (inputs: Inputs): Record<string, unknown> => {
    const copy: Record<string, unknown> = { ...storedPersonalize(build(inputs)) };
    delete copy.colorsChosen;
    return copy;
  };
  const loadedCopy = JSON.stringify(savedCopyOf(baseline));
  const [draftRead, setDraftRead] = useState<string | null>(null);
  const [draftLeftOut, setDraftLeftOut] = useState(false);
  if (userId && draftRead !== userId) {
    setDraftRead(userId);
    const kept = readPersonalizeDraft(userId);
    let same = false;
    try {
      same = kept !== null && samePersonalizeCopy(JSON.parse(kept.loaded) as Record<string, unknown>, savedCopyOf(baseline));
    } catch {
      same = false;
    }
    // Never over anything already changed here (who is signed in can be known only after typing has started).
    if (kept && same && !changed) {
      // Only what the agent changed in the draft comes back: each value, as stored, against the draft's own saved
      // copy. Anything else keeps what the page has now, which may be newer (a detail saved in another tab while it
      // was empty in the draft's copy).
      const drafted: Inputs = {
        form: formFromDraft(form, kept.form),
        coloursChosen: kept.coloursChosen,
        teamName: kept.teamName,
        people: kept.people.map((person) => teamRow(person)),
        // Made whole with today's photo groups.
        photoOrder: usualPhotoOrder(kept.photoOrder),
      };
      const earlier = JSON.parse(kept.loaded) as Record<string, unknown>;
      const draftedCopy = savedCopyOf(drafted);
      const madeHere = (key: string) => !sameStoredValue(key, earlier[key], draftedCopy[key]);
      setForm((current) => {
        const next: Record<string, unknown> = { ...current };
        for (const key of Object.keys(current)) if (madeHere(key)) next[key] = drafted.form[key as keyof typeof form];
        return next as typeof current;
      });
      setColoursChosen((current) => current || kept.coloursChosen);
      if (madeHere("teamName")) setTeamName(drafted.teamName);
      if (madeHere("teamMembers")) setPeople(drafted.people);
      if (madeHere("photoOrder")) setPhotoOrder(drafted.photoOrder);
    } else if (kept && !same) {
      setDraftLeftOut(true);
    }
  }
  // Said until the agent changes something here; it does not come back after that.
  if (draftLeftOut && changed) setDraftLeftOut(false);
  // Shown at the top (where someone coming back lands) and by Save; only the one by Save is read out.
  const draftNote = changed
    ? "Not saved yet: what you changed here is kept while this tab stays open. Press Save to keep it."
    : draftLeftOut
      ? "Changes you had not saved were left out, because Personalize was saved elsewhere since."
      : "";
  useEffect(() => {
    if (!userId || draftRead !== userId) return;
    if (!changed) {
      clearPersonalizeDraft(userId);
      return;
    }
    writePersonalizeDraft(userId, {
      // The agent's own changes: the sign-in email offered in an empty box is not one (it is offered again on return,
      // and must never be put back over an email saved in another tab since).
      form: fromSignIn ? { ...form, email: "" } : form,
      coloursChosen,
      teamName,
      people: people.map(({ name, phone, email }) => ({ name, phone, email })),
      photoOrder,
      loaded: loadedCopy,
    });
  }, [userId, draftRead, changed, form, fromSignIn, coloursChosen, teamName, people, photoOrder, loadedCopy]);
  // With unsaved changes, a link to another page asks here first, and the browser asks before the tab is closed or
  // reloaded (closing the tab loses what is kept in it). The browser's Back button is not caught: the changes are kept.
  const router = useRouter();
  const [leavingTo, setLeavingTo] = useState<string | null>(null);
  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const click = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      // Another site, or another part of this page (which keeps what is typed): not asked.
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      // Not stopped from going on: menus still close on the click, and Next's Link does nothing once default is prevented.
      event.preventDefault();
      setLeavingTo(url.pathname + url.search + url.hash);
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", click, true);
    };
  }, [changed]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const unnamed = people.find((row) => !row.name.trim() && hasAnything(row));
    if (unnamed) {
      setPart("contact");
      toast.error("Give each person on your team a name, or remove them.");
      focusName.current = unnamed.key;
      focusWhenShown();
      return;
    }
    setSaving(true);
    try {
      // The inputs as they were when sent: anything typed while saving still counts as unsaved.
      // A part that saves by itself and lands while this is on its way was sent before it (one client's mutations run
      // in the order sent), so this Save wrote over what that part saved: rightly, it still counts as unsaved here.
      const sentFrom = inputs;
      await save(build(sentFrom));
      setBaseline(sentFrom);
      toast.success("Saved. New flyers, pictures, descriptions and posts will follow this.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      toast.error(/colour|website/.test(message) ? message.replace(/^.*Error: /, "") : "That could not be saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const field = (
    key: "name" | "title" | "phone" | "officePhone" | "email" | "brokerageName" | "officeAddress" | "licenseNumber" | "website",
    label: string,
    example?: string,
    wide = false,
    note?: string,
  ) => (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <Label htmlFor={`me-${key}`}>{label}</Label>
      {/* An example is a line under the box, never grey text in it: grey text was read as a saved value. */}
      <Input
        id={`me-${key}`}
        className="mt-1.5"
        value={form[key]}
        aria-describedby={[example ? `me-${key}-hint` : "", note ? `me-${key}-note` : ""].filter(Boolean).join(" ") || undefined}
        onChange={(e) => set(key)(e.target.value)}
      />
      {example ? <p id={`me-${key}-hint`} className="mt-1.5 text-xs text-muted-foreground">For example: {example}</p> : null}
      {note ? <p id={`me-${key}-note`} className="mt-1.5 text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );

  const usualField = (key: "usualCity" | "usualState" | "usualPropertyType", label: string, hint: string, max: number) => (
    <div>
      <Label htmlFor={`me-${key}`}>{label}</Label>
      <Input
        id={`me-${key}`}
        className="mt-1.5"
        maxLength={max}
        value={form[key]}
        aria-describedby={`me-${key}-hint`}
        onChange={(e) => set(key)(e.target.value)}
      />
      {/* An example as a line of its own, never grey text in the box: grey text was taken for a saved value. */}
      <p id={`me-${key}-hint`} className="mt-1.5 text-xs text-muted-foreground">For example: {hint}</p>
    </div>
  );

  return (
    <form onSubmit={submit} aria-label="Personalize" className="w-full min-w-0">
      <DashboardPage
        title="Personalize"
        description={
          <>
            <p className="max-w-2xl">
              Set these once. Every flyer, picture, description and social post made for you follows them, on every listing.
            </p>
            {draftNote ? (
              <p aria-hidden="true" className="max-w-2xl pt-2 font-medium text-foreground">
                {draftNote}
              </p>
            ) : null}
          </>
        }
      >
      <div role="group" aria-label="Parts of Personalize" className="flex gap-x-7 overflow-x-auto border-b">
        {(Object.keys(PARTS) as Part[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={key === part}
            onClick={() => setPart(key)}
            className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-0.5 py-3 text-sm font-medium transition-colors ${
              key === part ? "border-gold text-foreground" : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
            }`}
          >
            {PARTS[key]}
          </button>
        ))}
      </div>

      {/* Every part stays in the form while hidden, so one Save keeps them all. */}
      <section hidden={part !== "contact"} aria-labelledby="who-heading" className="mt-10 max-w-3xl">
        <h2 id="who-heading" className="text-2xl">Your contact line</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">Printed at the bottom of your flyers and pictures, and used in your posts.</p>
        {/* The blocks further down are easy to miss under this heading, so they are named here. */}
        <nav aria-label="Also on this page" className="mt-3 text-sm leading-6 text-muted-foreground">
          Also on this page:{" "}
          {CONTACT_BLOCKS.map((block, index) => (
            <span key={block.id}>
              {index > 0 ? " · " : null}
              <a
                href={`/dashboard/personalize?show=${block.show}`}
                className="font-medium text-primary hover:underline"
                onClick={(event) => {
                  event.preventDefault();
                  showBlock(block.id);
                }}
              >
                {block.label}
              </a>
            </span>
          ))}
        </nav>
        <div className="mt-7 grid gap-5 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:grid-cols-2 sm:p-7">
          {field("name", "Name")}
          {field("title", "Title (optional)", "Broker Associate")}
          {field("brokerageName", "Brokerage")}
          {field("email", "Email", undefined, false, fromSignIn ? "From your sign-in. Press Save to use it on everything made for you." : undefined)}
          {field("phone", "Phone", "(239) 555-0100")}
          {field("officePhone", "Office phone (optional)", "(239) 555-0199")}
          {field("officeAddress", "Office address (optional)", "100 Main St, Suite 2, Cape Coral, FL 33904", true)}
          {field("licenseNumber", "Licence number")}
          {field("website", "Website", "yourname.com")}
        </div>
        <button
          type="button"
          className="mt-4 block text-left text-sm font-medium text-primary hover:underline"
          onClick={() => {
            setPart("design");
            setCopying(true);
          }}
        >
          Have a flyer with these on it? Fill them in from the flyer
        </button>
        <button
          type="button"
          className="mt-2 block text-left text-sm font-medium text-primary hover:underline"
          onClick={() => {
            setPart("design");
            setToWebsite((count) => count + 1);
          }}
        >
          Have a website? Fill these in from it
        </button>
        <TeamBlock
          teamName={teamName}
          onTeamName={setTeamName}
          people={people}
          onPeople={setPeople}
          onAdded={() => {
            const row = teamRow();
            focusName.current = row.key;
            setPeople((rows) => (rows.length >= MAX_TEAM_PEOPLE ? rows : [...rows, row]));
          }}
          onRemoved={(next) => {
            focusName.current = next;
          }}
        />
        <div role="group" aria-labelledby="usual-heading" id="usual-values" tabIndex={-1} className="mt-10 border-t pt-10 outline-none">
          <h3 id="usual-heading" className="text-xl">Usual city, state and property type</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Add property fills these in for each new house. A listing you bring in comes first, and you can change them on any house.
          </p>
          <div className="mt-7 grid gap-5 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:grid-cols-2 sm:p-7">
            {usualField("usualCity", "City", "Cape Coral", USUAL_MAX.city)}
            {usualField("usualState", "State", "FL or Florida", USUAL_MAX.state)}
            {usualField("usualPropertyType", "Property type", "Single family", USUAL_MAX.propertyType)}
          </div>
        </div>
        <PhotoOrderBlock order={photoOrder} onOrder={setPhotoOrder} />
      </section>

      <section hidden={part !== "design"} id="design" aria-labelledby="look-heading" className="mt-10">
        <h2 id="look-heading" className="text-2xl">Design: one look for everything</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          Your logo, headshot, colours and fonts, picked once. Flyers and picture posts are made in this look.
        </p>

        <DesignImages logoUrl={saved.logoUrl} headshotUrl={saved.headshotUrl} />
        <LogoColoursOffer
          logoUrl={saved.logoUrl}
          current={{ accentColor: form.accentColor, secondColor: form.secondColor }}
          afterWebsite={quietLogo && saved.logoUrl !== quietLogo.before ? (quietLogo.coloursToo ? "all" : "plain") : undefined}
          onUse={(colours) => savedByPart(colours, true)}
        />
        <WebsiteBrand
          // The sign-in address offered in the box is not the agent's choice yet, so the website's email is still offered.
          agent={{ brokerageName: form.brokerageName, phone: form.phone, email: fromSignIn ? "" : form.email, website: form.website }}
          logoUrl={saved.logoUrl}
          colours={{ accentColor: form.accentColor, secondColor: form.secondColor }}
          coloursChosen={coloursChosen}
          focusSignal={toWebsite}
          onFilled={(details) => savedByPart(details)}
          onColours={(colours) => savedByPart(colours, true)}
          onLogo={(coloursToo) => setQuietLogo({ before: saved.logoUrl, coloursToo })}
        />

        <LearnLook
          settings={saved.look}
          summary={saved.lookSummary}
          onUse={(look) => savedByPart(look, true)}
        />
        {/* The same "copy my flyer" as on a property's flyer, here because this is where an agent looks to set their style. */}
        <div className="mt-6">
          {copying ? (
            <FlyerCopyPanel
              place="personalize"
              agent={{
                name: form.name, phone: form.phone, email: form.email, brokerageName: form.brokerageName,
                licenseNumber: form.licenseNumber, website: form.website, title: form.title, officePhone: form.officePhone,
                officeAddress: form.officeAddress, logoUrl: saved.logoUrl, headshotUrl: saved.headshotUrl,
              }}
              hasCopy={false}
              trial={trial}
              onTry={setTrial}
              onFilled={(details) => savedByPart(details)}
              onKept={() => {
                setTrial(null);
                setCopying(false);
              }}
              onClose={() => {
                setTrial(null);
                setCopying(false);
              }}
            />
          ) : (
            <button
              type="button"
              aria-label="Use my own flyer: upload one to copy its layout and fill in my details"
              onClick={() => setCopying(true)}
              className="flex w-full max-w-xl items-center gap-3 rounded-lg border border-dashed bg-card p-3 text-left transition-colors hover:border-gold/60"
            >
              <span aria-hidden="true" className="flex h-[66px] w-[51px] shrink-0 items-center justify-center rounded-sm border border-dashed">
                <Upload className="h-5 w-5 text-muted-foreground" />
              </span>
              <span>
                <span className="block text-sm font-medium">Use my own flyer</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  Upload a flyer you already use. Every new flyer is laid out the same way, and your name, phone, brokerage,
                  headshot and logo are filled in from it if they are missing here.
                </span>
              </span>
            </button>
          )}
        </div>

        <div className="mt-10 grid gap-10 border-t pt-10 md:grid-cols-[minmax(0,1fr)_minmax(0,17rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:gap-14">
          <div className="min-w-0 space-y-9">
            <fieldset>
              <legend className={LEGEND}>Main colour</legend>
              <div className="mt-3 flex flex-wrap gap-2">
                {COLOURS.map(([value, name]) => (
                  <label key={value} className={`flex items-center gap-2.5 py-2 pl-2 pr-3 text-sm ${CHOICE}`}>
                    <input
                      type="radio"
                      name="accent"
                      className="sr-only"
                      checked={form.accentColor === value}
                      onChange={() => pickColour("accentColor")(value)}
                      // Clicking the one already picked (the starting Deep green) is a choice too.
                      onClick={() => setColoursChosen(true)}
                    />
                    <span aria-hidden="true" className="h-6 w-6 rounded-full border border-foreground/10 shadow-sm" style={{ backgroundColor: value }} />
                    {name}
                  </label>
                ))}
                <label className="flex items-center gap-2.5 rounded-lg border border-dashed border-input bg-paper py-2 pl-2 pr-3 text-sm transition-colors hover:border-gold/60">
                  <input
                    type="color"
                    aria-label="Your own main colour"
                    className="h-5 w-7 cursor-pointer border-0 bg-transparent p-0"
                    value={form.accentColor}
                    onChange={(e) => pickColour("accentColor")(e.target.value)}
                  />
                  Your own
                </label>
              </div>
            </fieldset>

            <fieldset>
              <legend className={LEGEND}>Second colour</legend>
              <p className="mt-1.5 text-xs leading-5 text-muted-foreground">For small touches: the label on a picture, the line above your name.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <label className={`flex items-center gap-2.5 px-3 py-2 text-sm ${CHOICE}`}>
                  <input
                    type="radio"
                    name="second"
                    className="sr-only"
                    checked={form.secondColor === null}
                    onChange={() => pickColour("secondColor")(null)}
                    onClick={() => setColoursChosen(true)}
                  />
                  Same as the main colour
                </label>
                <label className={`flex items-center gap-2.5 px-3 py-2 text-sm ${CHOICE}`}>
                  <input
                    type="radio"
                    name="second"
                    className="sr-only"
                    checked={form.secondColor !== null}
                    onChange={() => pickColour("secondColor")(form.secondColor ?? "#c9a24b")}
                  />
                  <input
                    type="color"
                    aria-label="Your own second colour"
                    className="h-5 w-7 cursor-pointer border-0 bg-transparent p-0"
                    value={form.secondColor ?? "#c9a24b"}
                    onChange={(e) => pickColour("secondColor")(e.target.value)}
                  />
                  A different colour (click the square to choose it)
                </label>
              </div>
            </fieldset>

            <fieldset>
              <legend className={LEGEND}>Fonts</legend>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {FONT_STYLES.map((value) => (
                  <label key={value} className={`px-4 py-3.5 ${CHOICE}`}>
                    <input
                      type="radio"
                      name="font-style"
                      className="sr-only"
                      checked={form.fontStyle === value}
                      onChange={() => set("fontStyle")(value)}
                    />
                    <span
                      className="block leading-tight"
                      style={{
                        font: cssFont(LOOK_FONTS[value].heading, 22),
                        textTransform: LOOK_FONTS[value].upperHeadings ? "uppercase" : undefined,
                      }}
                    >
                      {FONT_STYLE_LABELS[value].name}
                    </span>
                    <span className="mt-1.5 block text-xs leading-5 text-muted-foreground">{FONT_STYLE_LABELS[value].blurb}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className={LEGEND}>Picture post layout</legend>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
                {POST_LAYOUTS.map((value) => (
                  <label key={value} className={`px-4 py-3.5 ${CHOICE}`}>
                    <input
                      type="radio"
                      name="post-layout"
                      className="sr-only"
                      checked={form.postLayout === value}
                      onChange={() => set("postLayout")(value)}
                    />
                    <span className="block text-sm font-medium">{POST_LAYOUT_LABELS[value].name}</span>
                    <span className="mt-1 block text-xs leading-5 text-muted-foreground">{POST_LAYOUT_LABELS[value].blurb}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <LookPreview
            look={lookOf(form)}
            agent={{ name: form.name, brokerageName: form.brokerageName, phone: form.phone, flyerShowPrice: form.flyerShowPrice }}
            logoUrl={saved.logoUrl}
            headshotUrl={saved.headshotUrl}
          />
        </div>
        <label className="mt-10 flex items-center gap-2.5 border-t pt-8 text-sm">
          <input type="checkbox" className="h-4 w-4 shrink-0" checked={form.flyerShowPrice} onChange={(e) => set("flyerShowPrice")(e.target.checked)} />
          Show the asking price on flyers and pictures
        </label>
        <div className="mt-6 max-w-3xl">
          <Label htmlFor="me-small">Small print (optional)</Label>
          <Input
            id="me-small"
            className="mt-1.5"
            maxLength={300}
            aria-describedby="me-small-hint"
            value={form.flyerSmallPrint}
            onChange={(e) => set("flyerSmallPrint")(e.target.value)}
          />
          <p id="me-small-hint" className="mt-1.5 text-xs leading-5 text-muted-foreground">
            Printed in small type at the very bottom of each flyer. Ask your broker what is required. For example: Equal
            Housing Opportunity. Information deemed reliable but not guaranteed.
          </p>
        </div>
      </section>

      <section hidden={part !== "writing"} aria-labelledby="write-heading" className="mt-10 max-w-3xl">
        <h2 id="write-heading" className="text-2xl">How the assistant writes for you</h2>
        <div className="mt-7 space-y-5 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-7">
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <Label htmlFor="me-style">Tone</Label>
            <NativeSelect id="me-style" className="mt-1.5" value={form.writingStyle} onChange={(e) => set("writingStyle")(e.target.value)}>
              <option value="">No preference</option>
              <option value="plain">Plain and factual</option>
              <option value="warm">Warm and welcoming</option>
              <option value="luxury">Polished, for high-end homes</option>
            </NativeSelect>
          </div>
          <div>
            <Label htmlFor="me-length">Description length</Label>
            <NativeSelect
              id="me-length"
              className="mt-1.5"
              value={form.descriptionLength}
              onChange={(e) => set("descriptionLength")(e.target.value as "short" | "medium" | "long")}
            >
              <option value="short">Short (about 100 words)</option>
              <option value="medium">Medium (about 150 words)</option>
              <option value="long">Long (about 230 words)</option>
            </NativeSelect>
          </div>
        </div>
        <div>
          <Label htmlFor="me-closing">Closing line (optional)</Label>
          <Input
            id="me-closing"
            className="mt-1.5"
            maxLength={160}
            aria-describedby="me-closing-hint"
            value={form.closingLine}
            onChange={(e) => set("closingLine")(e.target.value)}
          />
          <p id="me-closing-hint" className="mt-1.5 text-xs text-muted-foreground">For example: Call me today for a private showing.</p>
        </div>
        <div>
          <Label htmlFor="me-avoid">Words you never use (optional)</Label>
          <Textarea
            id="me-avoid"
            className="mt-1.5 min-h-16"
            aria-describedby="me-avoid-hint"
            value={form.avoidWords}
            onChange={(e) => set("avoidWords")(e.target.value)}
          />
          <p id="me-avoid-hint" className="mt-1.5 text-xs text-muted-foreground">For example: nestled, boasts, stunning. Separate them with commas.</p>
        </div>
        <div>
          <Label htmlFor="me-tags">Your hashtags (optional)</Label>
          <Input
            id="me-tags"
            className="mt-1.5"
            maxLength={300}
            aria-describedby="me-tags-hint"
            value={form.hashtags}
            onChange={(e) => set("hashtags")(e.target.value)}
          />
          <p id="me-tags-hint" className="mt-1.5 text-xs text-muted-foreground">For example: #CapeCoralRealEstate #SWFLhomes</p>
        </div>
        </div>
      </section>

      <div className="mt-10 flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-6">
        <Button type="submit" disabled={saving} className="min-w-28">
          {saving ? "Saving…" : "Save"}
        </Button>
        <span className="text-sm text-muted-foreground">Saves all three parts at once.</span>
        <p role="status" className="w-full text-sm text-muted-foreground">
          {draftNote}
        </p>
      </div>
      <AlertDialog open={leavingTo !== null} onOpenChange={(open) => (open ? undefined : setLeavingTo(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave with changes not saved?</AlertDialogTitle>
            <AlertDialogDescription>
              What you changed is kept in this tab until you close it or sign out, but it is not used on anything until you
              press Save at the bottom of the page.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="default">Stay here</AlertDialogCancel>
            <AlertDialogAction variant="outline" onClick={() => {
                // A plain button here, so the dialog is closed by hand before going.
                const to = leavingTo;
                setLeavingTo(null);
                if (to) router.push(to);
              }}>
              Leave
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      </DashboardPage>
    </form>
  );
}

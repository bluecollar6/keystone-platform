"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import { useUser } from "@clerk/nextjs";
import { toast } from "sonner";
import { FileText } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import type { FlyerAgent } from "@/lib/flyer-content";
import { featureOn } from "@/lib/feature-readiness";
import { ONLINE_WORDS, OpenHousePageCard, type SignInProperty } from "@/components/dashboard/property-open-house-page";
import { OnlineDetails, WhoIsThis, type OnlineAnswers } from "@/components/dashboard/property-open-house-online";
import {
  clearOpenHouseDraft,
  hasVisitorTyped,
  readOpenHouseDraft,
  readSheetDate,
  writeOpenHouseDraft,
  writeSheetDate,
} from "@/lib/open-house-drafts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import {
  OPEN_HOUSE_VISITS_MAX,
  VISITOR_LIMITS,
  TEXTING_OFF_LINE,
  displayPhone,
  visitorTextingLine,
  VISITOR_MESSAGES,
  OPEN_HOUSE_HELD_TICKED,
  isRealDate,
  visitDateLabel,
  visitorCountLine,
  visitorProblems,
  type VisitorBox,
  type VisitorForm,
  type VisitorTexting,
} from "../../../convex/lib/openHouseVisits";

export type OpenHouseProperty = { _id: Id<"properties">; address: string; city?: string; state?: string; zip?: string };

type Visitor = {
  _id: Id<"openHouseVisits">;
  visitedOn: string;
  contactId: Id<"contacts"> | null;
  name: string;
  /** The name on the sheet, when the contact goes by another. */
  sheetName: string | null;
  email: string | null;
  phone: string | null;
  /** The sheet's email or phone, while it still differs from the contact's. */
  sheetEmail: string | null;
  sheetPhone: string | null;
  texting: VisitorTexting;
  /** Set when they signed in online. */
  online?: OnlineAnswers | null;
};
/** Who the line is about: someone who signed in under another name than the contact's is not that contact yet. */
const shownName = (visitor: Visitor) => (visitor.online?.askWho ? (visitor.sheetName ?? visitor.name) : visitor.name);

type Added = {
  contactId: Id<"contacts">;
  name: string;
  outcome: "new" | "matched" | "already";
  sheetEmail: string | null;
  sheetPhone: string | null;
  visitedOn: string;
  /** Adding them ticked "First open house held" on the checklist. */
  heldTicked?: boolean;
};
/** The name on the sheet is not the name of any contact holding the email or phone: who is this? */
type Question = {
  sheetName: string;
  /** Every contact read holding them, the likelier first; for a name-only line, those going by the name. */
  candidates: { contactId: Id<"contacts">; name: string; detail?: string | null }[];
  holds: "email" | "phone" | "both" | "name";
  /** More may hold them than were read. */
  more: boolean;
  /** Asked about a line added with the name only: the answer is sent the same way. */
  nameOnly?: boolean;
};

/** The most contacts offered as a button when several hold the email or phone; the rest are counted. */
export const QUESTION_BUTTONS = 5;

/** The words the screen uses, in one place (the tests read them from here). */
export const OPEN_HOUSE_WORDS = {
  intro: "Print the sign-in sheet for the table. After the open house, type in who signed it: each visitor goes into your contacts.",
  introViewer: "Who came to the open houses at this property.",
  sheetDateHelp: "Printed at the top of the sheet: pick the day of the open house, even if it is still to come. Leave it empty to print a line to write the date on.",
  sheetDateFar: "The open house date can be up to a year ahead.",
  visitDateHelp: "The day of the open house they signed in at. It cannot be after today.",
  visitDateFromSheet: "From the date on your sheet.",
  visitDateToday: "Today: change it if the open house was another day.",
  notYet: (date: string) => `The open house on ${visitDateLabel(date)} has not happened yet. Type the sign-ins in here afterwards.`,
  pdfFailed: "The PDF could not be made. Try again.",
  sign: "A sign with a scan code is not available yet: the page visitors would open is not ready. There is nothing for you to switch on. For now, print the paper sheet.",
  nameOnlyAsk: (name: string) => `No email or phone you can read? Add ${name} with the name only.`,
  removed: (name: string | null) => (name ? `Taken off the list. ${name} is still in your contacts.` : "Taken off the list."),
  typeIn: "Each visitor goes into your contacts, or joins the contact they already are. Nothing is sent to them.",
  textingWhy: "Agreeing to texts has to come from the visitor, on a form: a tick on paper does not count.",
  nameHelp: "For example: Maria Lopez",
  emailHelp: "For example: maria@example.com. Leave it empty if the sheet only has a phone number.",
  phoneHelp: "For example: (239) 555-0142. Leave it empty if the sheet only has an email.",
  viewerCannotAdd: "Only agents and owners can add visitors.",
  empty: "Nobody added yet. Print the sheet, then type the sign-ins in here after the open house.",
  emptyViewer: "Nobody added yet.",
  signedAs: (sheetName: string) => `Signed the sheet as ${sheetName}.`,
  question: ({ sheetName, candidates, holds, more }: Question) => {
    if (holds === "name") {
      const name = candidates[0]?.name ?? sheetName;
      if (candidates.length === 1 && !more) return `You have ${name} in your contacts. Same person?`;
      return `You have ${more ? `more than ${candidates.length}` : candidates.length} contacts named ${name}. Is it one of them?`;
    }
    const held = holds === "email" ? "This email is" : holds === "phone" ? "This phone number is" : "The email and the phone number are";
    if (candidates.length === 1 && !more) {
      const thing = holds === "email" ? "This email" : holds === "phone" ? "This phone number" : "The email or the phone number";
      return `The sheet says ${sheetName}. ${thing} ${holds === "both" ? "belong" : "belongs"} to ${candidates[0].name} in your contacts.`;
    }
    return `The sheet says ${sheetName}. ${held} shared by ${more ? "at least " : ""}${candidates.length} of your contacts.`;
  },
  answerNew: (sheetName: string) => `Add ${sheetName} as a new contact`,
  answerSame: (contactName: string) => `It is the same person: add the visit to ${contactName}`,
  answerOne: (contactName: string) => `It is ${contactName}: add the visit to them`,
  answerMore: (count: number, more: boolean) => `and ${more ? "at least " : ""}${count} more: open `,
  /** A same-name contact told apart by their email or phone. */
  namedAs: (name: string, detail: string | null | undefined) => `${name} (${detail || "no email or phone"})`,
  answerMoreNamed: "More of your contacts have this name: open ",
  notSaved: "These details are not saved yet.",
  full: `This property holds up to ${OPEN_HOUSE_VISITS_MAX} visitors. Remove one to add another.`,
  fix: "Some boxes need fixing. Each one says what is wrong under it.",
} as const;

const EMPTY: VisitorForm = { name: "", email: "", phone: "", date: "" };
/** Every box in the order of the page: the first one wrong gets the focus on a refused add. */
const BOX_ORDER: VisitorBox[] = ["date", "name", "email", "phone"];
const boxId = (box: VisitorBox) => `open-house-${box}`;

/** A day on the agent's own calendar, "YYYY-MM-DD": today, or that many days from today. */
function localDay(daysAhead = 0): string {
  const day = new Date();
  day.setDate(day.getDate() + daysAhead);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
}

/** What is wrong with the sheet's date, or "": any real day up to a year ahead, or none (a line to write it on). */
function sheetDateProblem(date: string, yearAhead: string): string {
  if (!date) return "";
  if (!isRealDate(date)) return VISITOR_MESSAGES.dateReal;
  return date > yearAhead ? OPEN_HOUSE_WORDS.sheetDateFar : "";
}

const errorText = (error: unknown, fallback: string) =>
  (error instanceof Error ? error.message.match(/Uncaught Error: ([^\n]+)/)?.[1]?.trim() : undefined) || fallback;

/** What the agent's contact block is missing on the sheet, in plain words. */
function missingFromSheet(agent: FlyerAgent | null | undefined): string[] {
  return [
    agent?.name?.trim() ? "" : "your name",
    agent?.phone?.trim() ? "" : "your phone number",
    agent?.email?.trim() ? "" : "your email",
  ].filter(Boolean);
}

/**
 * The open house on a property: the paper sign-in sheet, typing its sign-ins in afterwards, and who came. Nothing
 * here sends anything, enrols anyone or records consent. Viewers can print the sheet and read the list.
 */
export function OpenHouseSection({
  property,
  agent,
  canEdit,
}: {
  property: SignInProperty;
  agent?: FlyerAgent | null;
  canEdit: boolean;
}) {
  const list = useAuthedQuery(api.openHouseVisits.list, { propertyId: property._id }) as
    | { visitors: Visitor[]; full: boolean; textingSetUp: boolean }
    | undefined;
  // The visitor being typed is kept for this person only, so the form waits until it knows who is signed in.
  const { user } = useUser();
  return (
    <section id="open-house" aria-labelledby="open-house-heading" className="mt-10 scroll-mt-6">
      {/* Focusable so a link at the top of the stage can move the reader here. */}
      <h2 id="open-house-heading" tabIndex={-1} className="scroll-mt-24 text-2xl focus:outline-none">
        Open house
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">{!canEdit ? OPEN_HOUSE_WORDS.introViewer : featureOn("openHouseSignIn") ? ONLINE_WORDS.intro : OPEN_HOUSE_WORDS.intro}</p>
      {list === undefined || user === undefined ? (
        <p role="status" className="mt-6 text-sm text-muted-foreground">
          Loading the visitors…
        </p>
      ) : (
        <OpenHouseBoard property={property} agent={agent} canEdit={canEdit} list={list} userId={user?.id ?? null} />
      )}
    </section>
  );
}

function OpenHouseBoard({
  property,
  agent,
  canEdit,
  list,
  userId,
}: {
  property: SignInProperty;
  agent?: FlyerAgent | null;
  canEdit: boolean;
  list: { visitors: Visitor[]; full: boolean; textingSetUp: boolean };
  userId: string | null;
}) {
  // While it is off, everything here reads and works as it did before there was an online page.
  const onlinePage = featureOn("openHouseSignIn");
  const addVisitor = useMutation(api.openHouseVisits.addFromPaper);
  const removeVisit = useMutation(api.openHouseVisits.remove);
  const draftKey = canEdit && userId ? userId : null;
  // A visitor left half typed in this tab comes back.
  const [form, setForm] = useState<VisitorForm>(() => (draftKey ? readOpenHouseDraft(draftKey, property._id) : null) ?? EMPTY);
  const [touched, setTouched] = useState<Partial<Record<VisitorBox, boolean>>>({});
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refusal, setRefusal] = useState("");
  const [added, setAdded] = useState<Added | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  // Neither an email nor a phone typed: asked before a visitor is added with the name only.
  const [askNameOnly, setAskNameOnly] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [removing, setRemoving] = useState<Visitor | null>(null);
  const [busy, setBusy] = useState(false);
  const nameBox = useRef<HTMLInputElement>(null);
  // The sheet's date is picked before the open house and kept for this tab, for typing the sign-ins in afterwards.
  const [sheetDate, setSheetDate] = useState(() => (userId ? readSheetDate(userId, property._id) : ""));
  const [sheetTouched, setSheetTouched] = useState(false);
  const [pdfFailed, setPdfFailed] = useState(false);
  const sheetBox = useRef<HTMLInputElement>(null);

  const today = localDay();
  const yearAhead = localDay(365);
  const sheetProblem = sheetDateProblem(sheetDate, yearAhead);
  const sheetShown = sheetTouched ? sheetProblem : "";
  // The sheet's open house still to come: visitors are added under today (or an earlier day) until it has happened.
  const sheetUpcoming = Boolean(sheetDate) && !sheetProblem && sheetDate > today;
  // Adding: the date picked in the type-in card, else the sheet's date once it has come, else today.
  const fromSheet = Boolean(sheetDate) && !sheetProblem && !sheetUpcoming;
  const visitDate = form.date || (fromSheet ? sheetDate : today);
  // Said under the box while the date was chosen for the agent, not picked: which rule chose it.
  const visitDateRule = form.date ? "" : fromSheet ? OPEN_HOUSE_WORDS.visitDateFromSheet : OPEN_HOUSE_WORDS.visitDateToday;
  // A visitor with neither an email nor a phone is not wrong: the agent is asked, on adding, to add the name only.
  const problems = visitorProblems({ ...form, date: visitDate }, today, { nameOnly: true });
  const shown = (box: VisitorBox) => ((touched[box] || checked) && problems[box]) || "";
  const typed = hasVisitorTyped(form);

  useEffect(() => {
    if (userId) writeSheetDate(userId, property._id, sheetDate);
  }, [userId, property._id, sheetDate]);
  useEffect(() => {
    if (!draftKey) return;
    if (typed) writeOpenHouseDraft(draftKey, property._id, form);
    else clearOpenHouseDraft(draftKey, property._id);
  }, [draftKey, property._id, form, typed]);
  useEffect(() => {
    if (!typed) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [typed]);

  const set = (box: VisitorBox, value: string) => {
    setForm((current) => ({ ...current, [box]: value }));
    setRefusal("");
    // The question was about what was typed: typing something else answers it.
    setQuestion(null);
    setAskNameOnly(false);
  };
  const touch = (box: VisitorBox) => setTouched((current) => ({ ...current, [box]: true }));

  async function download() {
    // Never a silent refusal: what is wrong shows under the date box, and the focus goes to it.
    setSheetTouched(true);
    setPdfFailed(false);
    if (sheetProblem) {
      sheetBox.current?.focus({ preventScroll: true });
      sheetBox.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
      return;
    }
    setPrinting(true);
    try {
      const { downloadOpenHouseSheetPdf } = await import("@/components/dashboard/property-open-house-pdf");
      await downloadOpenHouseSheetPdf({ ...property, date: sheetDate, agent, preparedOn: new Date() });
    } catch {
      setPdfFailed(true);
      toast.error(OPEN_HOUSE_WORDS.pdfFailed);
    } finally {
      setPrinting(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    await add();
  }

  /**
   * Adds the visitor typed in; `choice` is the agent's answer to the question, when one was asked, and `nameOnly`
   * their answer that the sheet has no email or phone they can read.
   */
  async function add(choice?: { kind: "new" } | { kind: "same"; contactId: Id<"contacts"> }, nameOnly = false) {
    setChecked(true);
    setRefusal("");
    const bad = BOX_ORDER.find((box) => problems[box]);
    if (bad) {
      toast.error(OPEN_HOUSE_WORDS.fix);
      const box = document.getElementById(boxId(bad));
      box?.focus({ preventScroll: true });
      box?.scrollIntoView?.({ behavior: "smooth", block: "center" });
      return;
    }
    if (!nameOnly && !form.email.trim() && !form.phone.trim()) {
      // Never make the agent invent an email to keep a visitor: ask, in place.
      setAdded(null);
      setAskNameOnly(true);
      window.setTimeout(() => document.getElementById("open-house-name-only")?.focus(), 0);
      return;
    }
    setAskNameOnly(false);
    const visitedOn = visitDate;
    setSaving(true);
    try {
      const result = await addVisitor({
        propertyId: property._id,
        name: form.name,
        email: form.email,
        phone: form.phone,
        visitedOn,
        ...(choice ? { choice } : {}),
        ...(nameOnly ? { nameOnly: true } : {}),
        // Whether the open house day has come is the agent's calendar's call, not the server's clock.
        today: localDay(),
      });
      if (result.outcome === "ask") {
        // Nothing was written: the agent says who this is.
        setAdded(null);
        setQuestion({ sheetName: result.sheetName, candidates: result.candidates, holds: result.holds, more: result.more, nameOnly });
        window.setTimeout(() => document.getElementById("open-house-question")?.focus(), 0);
        return;
      }
      setQuestion(null);
      setAdded({ ...result, visitedOn });
      // Ready for the next line of the sheet: the date stays.
      setForm({ ...EMPTY, date: form.date });
      setTouched({});
      setChecked(false);
      if (draftKey) clearOpenHouseDraft(draftKey, property._id);
      window.setTimeout(() => nameBox.current?.focus(), 0);
    } catch (error) {
      setAdded(null);
      setRefusal(errorText(error, "The visitor could not be added. Try again."));
      window.setTimeout(() => nameBox.current?.focus(), 0);
    } finally {
      setSaving(false);
    }
  }

  async function confirmRemove() {
    if (!removing) return;
    setBusy(true);
    try {
      await removeVisit({ id: removing._id });
      toast.success(OPEN_HOUSE_WORDS.removed(removing.contactId && !removing.online?.askWho ? removing.name : null));
      setRemoving(null);
    } catch (error) {
      toast.error(errorText(error, "The visitor could not be taken off the list. Try again."));
    } finally {
      setBusy(false);
    }
  }

  const help = (box: VisitorBox, words: string) => (
    <p id={`${boxId(box)}-help`} className="mt-1.5 text-sm text-muted-foreground">
      {words}
    </p>
  );
  const error = (box: VisitorBox) =>
    shown(box) ? (
      <p id={`${boxId(box)}-error`} className="mt-1.5 text-sm text-error">
        {shown(box)}
      </p>
    ) : null;
  const describedBy = (box: VisitorBox) => [`${boxId(box)}-help`, shown(box) ? `${boxId(box)}-error` : ""].filter(Boolean).join(" ");
  const textBox = (box: "name" | "email" | "phone", label: string, words: string, extra: { type?: string; inputMode?: "email" | "tel" } = {}) => (
    <div className="min-w-0">
      <Label htmlFor={boxId(box)}>{label}</Label>
      <Input
        ref={box === "name" ? nameBox : undefined}
        id={boxId(box)}
        className="mt-1.5"
        type={extra.type ?? "text"}
        inputMode={extra.inputMode}
        autoComplete="off"
        maxLength={VISITOR_LIMITS[box]}
        value={form[box]}
        aria-invalid={Boolean(shown(box)) || undefined}
        aria-describedby={describedBy(box)}
        onChange={(e) => set(box, e.target.value)}
        onBlur={() => touch(box)}
      />
      {help(box, words)}
      {error(box)}
    </div>
  );

  const missing = missingFromSheet(agent);
  const card = "mt-6 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-7";
  const small = "min-h-11 sm:min-h-9";

  // Newest open house first; within one, in the order they were typed in (the order of the sheet).
  const groups: { date: string; visitors: Visitor[] }[] = [];
  for (const visitor of list.visitors) {
    const group = groups.find((each) => each.date === visitor.visitedOn);
    if (group) group.visitors.unshift(visitor);
    else groups.push({ date: visitor.visitedOn, visitors: [visitor] });
  }
  // While texting is off, said once above the list, which is then the page's one statement that paper does not count.
  const textingOffShown = !list.textingSetUp && groups.length > 0;

  return (
    <>
      <div className={card}>
        <h3 className="font-display text-lg">Sign-in sheet</h3>
        <div className="mt-4 max-w-xs">
          <Label htmlFor="open-house-sheet-date">Open house date</Label>
          <Input
            ref={sheetBox}
            id="open-house-sheet-date"
            className="mt-1.5"
            type="date"
            max={yearAhead}
            value={sheetDate}
            aria-invalid={Boolean(sheetShown) || undefined}
            aria-describedby={["open-house-sheet-date-help", sheetShown ? "open-house-sheet-date-error" : ""].filter(Boolean).join(" ")}
            onChange={(e) => {
              setSheetDate(e.target.value);
              setPdfFailed(false);
            }}
            onBlur={() => setSheetTouched(true)}
          />
        </div>
        <p id="open-house-sheet-date-help" className="mt-1.5 text-sm text-muted-foreground">
          {OPEN_HOUSE_WORDS.sheetDateHelp}
        </p>
        {sheetShown ? (
          <p id="open-house-sheet-date-error" className="mt-1.5 text-sm text-error">
            {sheetShown}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" className={small} disabled={printing} onClick={() => void download()}>
            <FileText className="h-4 w-4" strokeWidth={1.5} />
            {printing ? "Making the PDF…" : "Download sign-in sheet"}
          </Button>
        </div>
        {pdfFailed ? (
          <p role="alert" className="mt-2 text-sm text-error">
            {OPEN_HOUSE_WORDS.pdfFailed}
          </p>
        ) : null}
        {missing.length > 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Not on the sheet yet: {missing.join(", ")}. Add {missing.length === 1 ? "it" : "them"} in{" "}
            <Link href="/dashboard/personalize" className="font-medium text-primary hover:underline">
              Personalize
            </Link>
            .
          </p>
        ) : null}
      </div>

      {onlinePage ? (
        <OpenHousePageCard
          property={property}
          agent={agent}
          date={sheetProblem ? "" : sheetDate}
          today={today}
          canEdit={canEdit}
          className={card}
          buttonClass={small}
        />
      ) : (
        <div className={card}>
          <h3 className="font-display text-lg">Sign with a scan code</h3>
          <p className="mt-2 text-sm text-muted-foreground">{OPEN_HOUSE_WORDS.sign}</p>
        </div>
      )}

      {canEdit ? (
        <form onSubmit={submit} noValidate aria-labelledby="open-house-type-heading" className={card}>
          <h3 id="open-house-type-heading" className="font-display text-lg">
            Type in the paper sign-ins
          </h3>
          <p className="mt-2 text-sm text-muted-foreground">{OPEN_HOUSE_WORDS.typeIn}</p>
          {/* One statement on the page that a tick on paper does not count: the list says it while texting is off. */}
          {textingOffShown ? null : <p className="mt-1 text-sm text-muted-foreground">{OPEN_HOUSE_WORDS.textingWhy}</p>}
          {sheetUpcoming ? <p className="mt-3 text-sm font-medium">{OPEN_HOUSE_WORDS.notYet(sheetDate)}</p> : null}
          {/* Nothing can be typed while the visitor is on their way, so nothing typed is lost. */}
          <fieldset disabled={saving || list.full} className="min-w-0">
            <div className="mt-5 max-w-xs">
              <Label htmlFor={boxId("date")}>Date they came</Label>
              <Input
                id={boxId("date")}
                className="mt-1.5"
                type="date"
                max={today}
                value={visitDate}
                aria-invalid={Boolean(shown("date")) || undefined}
                aria-describedby={describedBy("date")}
                onChange={(e) => set("date", e.target.value)}
                onBlur={() => touch("date")}
              />
              {help("date", visitDateRule ? `${OPEN_HOUSE_WORDS.visitDateHelp} ${visitDateRule}` : OPEN_HOUSE_WORDS.visitDateHelp)}
              {error("date")}
            </div>
            <div className="mt-5 grid gap-5 sm:grid-cols-3">
              {textBox("name", "Name", OPEN_HOUSE_WORDS.nameHelp)}
              {textBox("email", "Email", OPEN_HOUSE_WORDS.emailHelp, { type: "email", inputMode: "email" })}
              {textBox("phone", "Phone", OPEN_HOUSE_WORDS.phoneHelp, { type: "tel", inputMode: "tel" })}
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Button type="submit" className={small}>
                {saving ? "Adding…" : "Add visitor"}
              </Button>
            </div>
          </fieldset>
          {list.full ? <p className="mt-2 text-sm text-muted-foreground">{OPEN_HOUSE_WORDS.full}</p> : null}
          {askNameOnly ? (
            <div role="group" aria-labelledby="open-house-name-only" className="mt-4 rounded-lg bg-muted p-4">
              <p id="open-house-name-only" tabIndex={-1} className="text-sm font-medium focus:outline-none">
                {OPEN_HOUSE_WORDS.nameOnlyAsk(form.name.trim())}
              </p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                <Button type="button" className={small} disabled={saving} onClick={() => void add(undefined, true)}>
                  Add with the name only
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className={small}
                  disabled={saving}
                  onClick={() => {
                    setAskNameOnly(false);
                    document.getElementById(boxId("email"))?.focus();
                  }}
                >
                  Go back
                </Button>
              </div>
            </div>
          ) : null}
          {question ? (
            <div role="group" aria-labelledby="open-house-question" className="mt-4 rounded-lg bg-muted p-4">
              <p id="open-house-question" tabIndex={-1} className="text-sm font-medium focus:outline-none">
                {OPEN_HOUSE_WORDS.question(question)}
              </p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                {question.candidates.slice(0, QUESTION_BUTTONS).map((candidate) => (
                  <Button
                    key={candidate.contactId}
                    type="button"
                    variant="outline"
                    className={`${small} h-auto whitespace-normal text-left`}
                    disabled={saving}
                    onClick={() => void add({ kind: "same", contactId: candidate.contactId }, question.nameOnly)}
                  >
                    {(() => {
                      // Same-name contacts are told apart by their email or phone.
                      const who = question.holds === "name" ? OPEN_HOUSE_WORDS.namedAs(candidate.name, candidate.detail) : candidate.name;
                      return question.candidates.length === 1 && !question.more ? OPEN_HOUSE_WORDS.answerSame(who) : OPEN_HOUSE_WORDS.answerOne(who);
                    })()}
                  </Button>
                ))}
              </div>
              {question.candidates.length > QUESTION_BUTTONS || question.more ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  {question.holds === "name"
                    ? OPEN_HOUSE_WORDS.answerMoreNamed
                    : OPEN_HOUSE_WORDS.answerMore(Math.max(0, question.candidates.length - QUESTION_BUTTONS), question.more)}
                  <Link href="/dashboard/contacts" className="font-medium text-primary hover:underline">
                    Contacts
                  </Link>{" "}
                  to find them.
                </p>
              ) : null}
              <div className="mt-2">
                <Button type="button" variant="outline" className={`${small} h-auto whitespace-normal text-left`} disabled={saving} onClick={() => void add({ kind: "new" }, question.nameOnly)}>
                  {OPEN_HOUSE_WORDS.answerNew(question.sheetName)}
                </Button>
              </div>
            </div>
          ) : null}
          {refusal ? (
            <p role="alert" className="mt-3 text-sm text-error">
              {refusal}
            </p>
          ) : null}
          <div role="status" className="mt-3 text-sm">
            {added ? <AddedLine added={added} /> : null}
            {added?.heldTicked ? <p className="mt-1">{OPEN_HOUSE_HELD_TICKED}</p> : null}
          </div>
          {/* As Showings says it: what is typed in the boxes is not saved until the visitor is added. */}
          {typed ? <p className="mt-2 text-sm">{OPEN_HOUSE_WORDS.notSaved}</p> : null}
        </form>
      ) : (
        <p className="mt-6 text-sm text-muted-foreground">{OPEN_HOUSE_WORDS.viewerCannotAdd}</p>
      )}

      <div className={card}>
        <h3 className="font-display text-lg">Who came</h3>
        {groups.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{!canEdit ? OPEN_HOUSE_WORDS.emptyViewer : onlinePage ? ONLINE_WORDS.empty : OPEN_HOUSE_WORDS.empty}</p>
        ) : (
          <>
          {/* Said once for the whole list, not under every visitor who agreed. */}
          {textingOffShown ? <p className="mt-2 text-sm text-muted-foreground">{onlinePage ? ONLINE_WORDS.textingOff : TEXTING_OFF_LINE}</p> : null}
          {groups.map((group) => (
            <div key={group.date} className="mt-5">
              <h4 className="text-sm font-medium">{visitorCountLine(group.date, group.visitors.length)}</h4>
              <ul className="mt-2 divide-y divide-border border-y border-border">
                {group.visitors.map((visitor) => (
                  <li key={visitor._id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3">
                    {visitor.online?.askWho && visitor.contactId ? (
                      // Nothing of the contact's is shown as this visitor's until the agent says they are the same person.
                      <div className="min-w-0">
                        <span className="font-medium">{shownName(visitor)}</span>
                        <OnlineDetails online={visitor.online} />
                        <WhoIsThis visit={{ ...visitor, contactId: visitor.contactId, sheetName: shownName(visitor) }} canEdit={canEdit} buttonClass={small} />
                      </div>
                    ) : (
                    <div className="min-w-0">
                      {visitor.contactId ? (
                        <Link href={`/dashboard/contacts/${visitor.contactId}`} className="font-medium text-primary hover:underline">
                          {visitor.name}
                        </Link>
                      ) : (
                        <span className="font-medium text-muted-foreground">{visitor.name}</span>
                      )}
                      {visitor.sheetName ? (
                        <p className="text-sm text-muted-foreground">
                          {visitor.online ? `Signed in as ${visitor.sheetName}.` : OPEN_HOUSE_WORDS.signedAs(visitor.sheetName)}
                        </p>
                      ) : null}
                      {visitor.email || visitor.phone ? (
                        <p className="break-words text-sm text-muted-foreground">
                          {[visitor.email, visitor.phone ? displayPhone(visitor.phone) : null].filter(Boolean).join(" · ")}
                        </p>
                      ) : null}
                      {visitor.contactId ? (
                        <SheetDifferences
                          contactId={visitor.contactId}
                          name={visitor.name}
                          email={visitor.sheetEmail}
                          phone={visitor.sheetPhone}
                          canEdit={canEdit}
                          online={Boolean(visitor.online)}
                        />
                      ) : null}
                      {visitor.online ? <OnlineDetails online={visitor.online} /> : null}
                      {(() => {
                        const line = visitorTextingLine(visitor.texting, list.textingSetUp, Boolean(visitor.phone));
                        const said = line && onlinePage && visitor.texting === "notAgreed" ? ONLINE_WORDS.notAgreed : line;
                        return said ? <p className="text-sm text-muted-foreground">{said}</p> : null;
                      })()}
                    </div>
                    )}
                    {canEdit ? (
                      <Button
                        type="button"
                        variant="ghost"
                        className={small}
                        aria-label={`Take ${shownName(visitor)} off the list`}
                        onClick={() => setRemoving(visitor)}
                      >
                        Remove
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          </>
        )}
      </div>

      <AlertDialog open={removing !== null} onOpenChange={(open) => (!open && !busy ? setRemoving(null) : undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Take {removing ? shownName(removing) : ""} off this list?</AlertDialogTitle>
            <AlertDialogDescription>
              {removing?.online?.askWho ? "They are not in your contacts under this name, so what they typed goes with it." : "The contact stays in your contacts."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep them</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={busy} onClick={() => void confirmRemove()}>
              Take off the list
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** What happened to the visitor just added, in plain words. */
function AddedLine({ added }: { added: Added }) {
  const contact = (
    <Link href={`/dashboard/contacts/${added.contactId}`} className="font-medium text-primary hover:underline">
      {added.name}
    </Link>
  );
  if (added.outcome === "already") {
    return (
      <p>
        {contact} is already on the list for {visitDateLabel(added.visitedOn)}.
      </p>
    );
  }
  if (added.outcome === "new") {
    return <p>Added {contact} to your contacts.</p>;
  }
  return (
    <>
      <p>
        Already in your contacts: {contact}. {"They are now on this open house's list; their contact page is not changed."}
      </p>
      <SheetDifferences contactId={added.contactId} name={added.name} email={added.sheetEmail} phone={added.sheetPhone} className="mt-1" />
    </>
  );
}

/**
 * The sheet's email or phone that differs from the contact's, with the way to put it right: said when the visitor
 * is added, and under them in Who came for as long as it still differs. The program never writes it to the contact.
 */
function SheetDifferences({
  contactId,
  name,
  email,
  phone,
  canEdit = true,
  online = false,
  className = "text-sm text-muted-foreground",
}: {
  contactId: Id<"contacts">;
  name: string;
  email: string | null;
  phone: string | null;
  /** Someone who cannot change the contact is not told to. */
  canEdit?: boolean;
  /** They typed it themselves, on the sign-in page: there is no sheet. */
  online?: boolean;
  className?: string;
}) {
  const says = online ? "They typed" : "The sheet has";
  // Where the agent goes to put it right (in this tab: a half-typed row is kept by the draft).
  const open = canEdit ? (
    <>
      {" "}
      <Link href={`/dashboard/contacts/${contactId}`} className="font-medium text-primary hover:underline">
        Open {name}
      </Link>{" "}
      to update the contact if it is new.
    </>
  ) : null;
  return (
    <>
      {email ? (
        <p className={className}>
          {says} a different email: {email}.{open}
        </p>
      ) : null}
      {phone ? (
        <p className={className}>
          {says} a different phone: {displayPhone(phone)}.{open}
        </p>
      ) : null}
    </>
  );
}

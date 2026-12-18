import { Check, Phone, Mail, Users } from "lucide-react";
import { STAGE_LABELS, PROPERTY_STAGES } from "../../../convex/lib/propertyStages";

/**
 * Pictures of the product for the public pages, made of the same paper, ink and gold as the screens, never screenshots
 * that go stale. Every name, number and address in them is plainly pretend ("Pat Morgan", "Coral Way"). Each one is
 * for the eye only: hidden from screen readers, with no links or buttons in it.
 */

const PAPER = "rounded-xl bg-card text-foreground ring-1 ring-foreground/[0.07]";
const SMALL_CAPS = "text-[0.625rem] font-semibold uppercase leading-4 tracking-[0.2em] text-gold-deep";

function Tick({ done }: { done: boolean }) {
  return (
    <span
      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
        done ? "border-primary bg-primary text-primary-foreground" : "border-input bg-paper"
      }`}
    >
      {done ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : null}
    </span>
  );
}

/** A contact with a second person in the household, as the Contacts page shows one. */
export function ContactPicture({ className = "" }: { className?: string }) {
  return (
    <div data-illustration aria-hidden="true" className={`${PAPER} w-[19rem] p-5 shadow-xl ${className}`}>
      <div className="flex items-center gap-3.5">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gold-wash font-display text-base text-gold-deep ring-1 ring-gold/30">
          JE
        </span>
        <div className="min-w-0">
          <p className="font-display text-lg leading-6">Jordan Ellis</p>
          <p className="text-xs text-muted-foreground">Household · 2 people</p>
        </div>
      </div>
      <div className="mt-4 space-y-2 border-t border-border pt-4 text-xs">
        <p className="flex items-center gap-2.5">
          <Users className="h-3.5 w-3.5 text-gold-deep" strokeWidth={1.5} />
          Sam Ellis
        </p>
        <p className="flex items-center gap-2.5">
          <Phone className="h-3.5 w-3.5 text-gold-deep" strokeWidth={1.5} />
          (239) 555-0148
        </p>
        <p className="flex items-center gap-2.5">
          <Mail className="h-3.5 w-3.5 text-gold-deep" strokeWidth={1.5} />
          jordan.ellis@example.com
        </p>
      </div>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {["Past client", "Open house"].map((tag) => (
          <span key={tag} className="inline-flex h-5 items-center rounded-[14px] bg-muted px-2 text-[0.6875rem] font-medium text-muted-foreground">
            {tag}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Today's short list: who to get back to, and the open house visitors. */
export function TodayPicture({ className = "" }: { className?: string }) {
  return (
    <div data-illustration aria-hidden="true" className={`${PAPER} w-[17rem] p-5 shadow-xl ${className}`}>
      <p className={SMALL_CAPS}>Today</p>
      <p className="mt-1 font-display text-lg leading-6">Tuesday</p>
      <ul className="mt-4 space-y-3 border-t border-border pt-4 text-xs leading-5">
        <li className="flex gap-2.5">
          <Tick done={false} />
          <span>Get back to Lee Hart, who showed 14 Coral Way</span>
        </li>
        <li className="flex gap-2.5">
          <Tick done />
          <span className="text-muted-foreground line-through decoration-muted-foreground/50">Send the seller update</span>
        </li>
        <li className="flex gap-2.5">
          <Tick done={false} />
          <span>Three visitors from Sunday&rsquo;s open house</span>
        </li>
      </ul>
    </div>
  );
}

/** A one-page flyer in miniature. The photo is drawn: engraved linework on forest, never a picture of a real house. */
export function FlyerPicture({ className = "" }: { className?: string }) {
  return (
    <div data-illustration aria-hidden="true" className={`${PAPER} w-[15.5rem] overflow-hidden shadow-xl ${className}`}>
      <div className="surface-forest relative isolate h-36 overflow-hidden">
        <div className="engraved" />
        <span className="absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-gold-bright/50" />
        <span className="absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-gold-bright/35" />
      </div>
      <div className="p-4">
        <p className={SMALL_CAPS}>For sale</p>
        <p className="mt-1.5 font-display text-xl leading-6">14 Coral Way</p>
        <p className="mt-1 text-[0.6875rem] text-muted-foreground">3 bed · 2 bath · 1,850 sq ft</p>
        <div className="mt-3 grid grid-cols-3 gap-1.5">
          {[0, 1, 2].map((at) => (
            <span key={at} className="h-8 rounded-[3px] bg-linen ring-1 ring-sand" />
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-[0.6875rem]">
          <span className="font-medium">Pat Morgan</span>
          <span className="text-muted-foreground">(239) 555-0110</span>
        </div>
      </div>
    </div>
  );
}

/** A listing's stage row and the short checklist for the stage it is in. */
export function StagePicture({ className = "" }: { className?: string }) {
  const steps: [string, boolean][] = [
    ["Link the seller", true],
    ["Set the asking price", true],
    ["Review comparable sales with the seller", false],
    ["Listing agreement signed", false],
  ];
  return (
    <div data-illustration aria-hidden="true" className={`${PAPER} w-full max-w-[30rem] p-6 shadow-lg ${className}`}>
      <p className="font-display text-xl leading-7">14 Coral Way</p>
      <ol className="mt-5 grid grid-cols-3 gap-x-1.5 gap-y-3 sm:grid-cols-6">
        {PROPERTY_STAGES.map((stage, index) => (
          <li
            key={stage}
            className={`border-t-2 pt-2 text-[0.5625rem] font-semibold uppercase leading-3 tracking-[0.08em] ${
              index === 0 ? "border-gold text-foreground" : "border-sand text-muted-foreground"
            }`}
          >
            {index + 1}. {STAGE_LABELS[stage]}
          </li>
        ))}
      </ol>
      <div className="mt-6 flex items-baseline justify-between">
        <p className="font-display text-lg">{STAGE_LABELS.prospect}</p>
        <p className="text-xs tabular-nums text-muted-foreground">2 of 4 done</p>
      </div>
      <ul className="mt-3 divide-y divide-border border-y border-border">
        {steps.map(([label, done]) => (
          <li key={label} className="flex items-center gap-3 py-3 text-sm">
            <Tick done={done} />
            <span className={done ? "text-muted-foreground" : ""}>{label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The contact list: each person with how you met and your own tag. */
export function ContactsListPicture({ className = "" }: { className?: string }) {
  const people: [string, string, string][] = [
    ["Jordan Ellis", "Met at an open house", "Past client"],
    ["Ana Ruiz", "Referred by Jordan Ellis", "Buyer"],
    ["Chris Doyle", "From your own list", "Seller"],
    ["Dana Brooks", "Met at an open house", "Buyer"],
  ];
  return (
    <div data-illustration aria-hidden="true" className={`${PAPER} w-full max-w-[25rem] shadow-lg ${className}`}>
      <div className="flex items-baseline justify-between border-b border-border px-5 py-4">
        <p className="font-display text-lg">Contacts</p>
        <p className="text-[0.6875rem] text-muted-foreground">Last in touch</p>
      </div>
      <ul className="divide-y divide-border">
        {people.map(([name, met, tag], at) => (
          <li key={name} className={`flex items-center gap-3 px-5 py-3.5 ${at === 0 ? "bg-gold-wash/50" : ""}`}>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-linen font-display text-xs text-gold-deep ring-1 ring-sand">
              {name
                .split(" ")
                .map((part) => part[0])
                .join("")}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{name}</span>
              <span className="block text-[0.6875rem] text-muted-foreground">{met}</span>
            </span>
            <span className="inline-flex h-5 items-center rounded-[14px] bg-muted px-2 text-[0.6875rem] font-medium text-muted-foreground">{tag}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The four flyer layouts, from one big photo to a whole gallery, as small sheets. Photos are drawn, never real. */
export function FlyerLayoutsPicture({ className = "" }: { className?: string }) {
  const photo = "surface-forest relative isolate block overflow-hidden rounded-[2px]";
  const sheet = `${PAPER} flex h-[11.5rem] w-[8.75rem] flex-col gap-1.5 p-2.5 shadow-lg`;
  const lines = (
    <span className="mt-auto space-y-1">
      <span className="block font-display text-[0.6875rem] leading-3">14 Coral Way</span>
      <span className="block h-1 w-3/4 rounded-full bg-sand" />
      <span className="block h-1 w-1/2 rounded-full bg-sand" />
    </span>
  );
  return (
    <div data-illustration aria-hidden="true" className={`grid w-fit grid-cols-2 gap-5 ${className}`}>
      <div className={`${sheet} -rotate-[2deg]`}>
        <span className={`${photo} h-[6.5rem]`}>
          <span className="engraved" />
        </span>
        {lines}
      </div>
      <div className={`${sheet} mt-8 rotate-[1.5deg]`}>
        <span className={`${photo} h-16`}>
          <span className="engraved" />
        </span>
        <span className="grid grid-cols-2 gap-1">
          <span className="h-7 rounded-[2px] bg-linen ring-1 ring-sand" />
          <span className="h-7 rounded-[2px] bg-linen ring-1 ring-sand" />
        </span>
        {lines}
      </div>
      <div className={`${sheet} -mt-4 rotate-[1deg]`}>
        <span className="grid grid-cols-2 gap-1">
          {[0, 1, 2, 3].map((at) => (
            <span key={at} className={`h-11 rounded-[2px] ${at === 0 ? "surface-forest" : "bg-linen ring-1 ring-sand"}`} />
          ))}
        </span>
        {lines}
      </div>
      <div className={`${sheet} mt-4 -rotate-[1.5deg]`}>
        <span className="flex gap-1.5">
          <span className={`${photo} h-24 w-1/2`}>
            <span className="engraved" />
          </span>
          <span className="flex w-1/2 flex-col gap-1 pt-1">
            <span className="block h-1 rounded-full bg-sand" />
            <span className="block h-1 w-3/4 rounded-full bg-sand" />
            <span className="block h-1 w-1/2 rounded-full bg-sand" />
          </span>
        </span>
        {lines}
      </div>
    </div>
  );
}

/** Tasks with a due date and a priority, some linked to a contact. */
export function TasksPicture({ className = "" }: { className?: string }) {
  const tasks: [string, string, string, boolean][] = [
    ["Send comparable sales to Jordan Ellis", "Thu", "High", false],
    ["Order the yard sign for 14 Coral Way", "Fri", "Medium", false],
    ["Book the photographer", "Mon", "Low", true],
  ];
  return (
    <div data-illustration aria-hidden="true" className={`${PAPER} w-full max-w-[27rem] p-5 shadow-lg ${className}`}>
      <div className="flex items-baseline justify-between">
        <p className="font-display text-lg">Tasks</p>
        <p className="text-[0.6875rem] text-muted-foreground">Due first</p>
      </div>
      <ul className="mt-3 divide-y divide-border border-y border-border">
        {tasks.map(([title, due, priority, done]) => (
          <li key={title} className="flex items-center gap-3 py-3 text-sm">
            <Tick done={done} />
            <span className={`min-w-0 flex-1 ${done ? "text-muted-foreground line-through decoration-muted-foreground/50" : ""}`}>{title}</span>
            <span className="text-[0.6875rem] tabular-nums text-muted-foreground">{due}</span>
            <span
              className={`inline-flex h-5 w-16 items-center justify-center rounded-[14px] text-[0.6875rem] font-medium ${
                priority === "High" ? "bg-warning-container text-warning" : "bg-muted text-muted-foreground"
              }`}
            >
              {priority}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The printed open house sign-in sheet, with a few visitors written in. */
export function SignInSheetPicture({ className = "" }: { className?: string }) {
  const rows: [string, string][] = [
    ["Lee Hart", "(239) 555-0172"],
    ["Ana Ruiz", "(239) 555-0193"],
    ["Dana Brooks", "(239) 555-0135"],
    ["", ""],
    ["", ""],
  ];
  return (
    <div data-illustration aria-hidden="true" className={`${PAPER} w-full max-w-[24rem] p-7 shadow-lg ${className}`}>
      <p className={`${SMALL_CAPS} text-center`}>Open house</p>
      <p className="mt-2 text-center font-display text-2xl leading-8">14 Coral Way</p>
      <p className="mt-1 text-center text-xs text-muted-foreground">Sunday, 1 to 4</p>
      <span className="mx-auto mt-4 block h-px w-12 bg-gold" />
      <div className="mt-5 grid grid-cols-[1fr_auto] gap-x-6 border-b border-foreground/20 pb-1.5 text-[0.625rem] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        <span>Name</span>
        <span>Phone</span>
      </div>
      {rows.map(([name, phone], at) => (
        <div key={at} className="grid h-9 grid-cols-[1fr_auto] items-end gap-x-6 border-b border-border pb-1 font-display text-base text-forest">
          <span>{name}</span>
          <span className="text-sm">{phone}</span>
        </div>
      ))}
    </div>
  );
}

/** Photos in the order a buyer walks through, and the drafted description waiting for the agent's approval. */
export function DescriptionPicture({ className = "" }: { className?: string }) {
  const rooms = ["Front", "Kitchen", "Living", "Garden"];
  return (
    <div data-illustration aria-hidden="true" className={`${PAPER} w-full max-w-[28rem] p-6 shadow-lg ${className}`}>
      <div className="grid grid-cols-4 gap-2">
        {rooms.map((room, at) => (
          <span key={room} className="block">
            <span className="surface-forest relative isolate block h-16 overflow-hidden rounded-[3px]">
              <span className="engraved" />
              <span className="absolute left-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-paper text-[0.5625rem] font-semibold text-forest">
                {at + 1}
              </span>
            </span>
            <span className="mt-1.5 block text-[0.625rem] text-muted-foreground">{room}</span>
          </span>
        ))}
      </div>
      <div className="mt-5 border-t border-border pt-4">
        <div className="flex items-center justify-between">
          <p className="font-display text-lg">Description</p>
          <span className="inline-flex h-5 items-center gap-1 rounded-[14px] bg-success-container px-2 text-[0.6875rem] font-medium text-success">
            <Check className="h-3 w-3" strokeWidth={2.5} />
            Approved by you
          </span>
        </div>
        <p className="mt-2 text-xs leading-5 text-muted-foreground">
          A bright three-bedroom home on a quiet street, with an open kitchen that looks onto a shaded garden.
        </p>
        <div className="mt-3 space-y-1.5">
          <span className="block h-1 w-full rounded-full bg-sand" />
          <span className="block h-1 w-4/5 rounded-full bg-sand" />
        </div>
      </div>
    </div>
  );
}

/** Three offers in columns, by their terms. No amounts: a picture must not look like a price. */
export function OffersPicture({ className = "" }: { className?: string }) {
  const terms = ["Closing", "Financing", "Inspection", "Seller nets"];
  const offers: [string, string[]][] = [
    ["Offer A", ["30 days", "Cash", "7 days", "From your net sheet"]],
    ["Offer B", ["45 days", "Loan", "10 days", "From your net sheet"]],
    ["Offer C", ["21 days", "Loan", "None", "From your net sheet"]],
  ];
  return (
    <div data-illustration aria-hidden="true" className={`${PAPER} w-full max-w-[32rem] overflow-hidden shadow-lg ${className}`}>
      <div className="flex items-baseline justify-between border-b border-border px-5 py-4">
        <p className="font-display text-lg">14 Coral Way</p>
        <p className="text-[0.6875rem] text-muted-foreground">Offers, in your order</p>
      </div>
      <div className="grid grid-cols-[5.5rem_repeat(3,minmax(0,1fr))] text-xs">
        <span />
        {offers.map(([name]) => (
          <span key={name} className="border-l border-border px-3 py-2.5 font-display text-sm">
            {name}
          </span>
        ))}
        {terms.map((term, row) => (
          <div key={term} className="contents">
            <span className="border-t border-border px-3 py-2.5 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{term}</span>
            {offers.map(([name, values]) => (
              <span key={name} className={`border-l border-t border-border px-3 py-2.5 ${row === 3 ? "text-[0.625rem] text-muted-foreground" : ""}`}>
                {values[row]}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

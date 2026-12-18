import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { EngravedMonogram } from "@/components/shared/engraved";
import {
  ContactsListPicture,
  DescriptionPicture,
  FlyerLayoutsPicture,
  OffersPicture,
  SignInSheetPicture,
  StagePicture,
  TasksPicture,
} from "@/components/marketing/product-pictures";

/**
 * Only what an agent can use today, in the words of the screens themselves. Nothing here may name a screen that is
 * hidden, a price, a trial, or anything another service has to be connected for (test/unit/features-page.test.tsx).
 */
const FEATURES = [
  {
    title: "Contacts",
    description: "The people you know, and what you need to remember about them.",
    details: [
      "Names, phones, emails and mailing addresses, with a second person in the same household",
      "Your own tags, and how you met",
      "Bring your list in from a CSV or Excel (.xlsx) file, and choose what happens to people you already have",
      "Notes on each person, and a list you can sort by when you were last in touch",
    ],
  },
  {
    title: "Each listing, one stage at a time",
    description: "Win the listing, Prep, Marketing, Live, Under contract, Closed. Each stage has its own short list of steps.",
    details: [
      "A checklist for the stage the house is in, so you see what is next",
      "Only the tools that stage needs, not all of them at once",
      "Bring in your own listing from a web page you saved, instead of typing it again",
    ],
  },
  {
    title: "Photos and the description",
    description: "An assistant looks at your photos and drafts the listing description. You have the last word.",
    details: [
      "It starts only when you press the button",
      "It is told to use only the facts you entered and what it can see in the photos",
      "Nothing it writes is used until you have read it, changed what you like and approved it",
      "Put the photos in the order a buyer would walk through the house",
    ],
  },
  {
    title: "Flyers",
    description: "A one-page flyer for the house, made from the description you approved.",
    details: [
      "Four layouts, from one big photo to a whole gallery",
      "Your logo, photo, colors and contact details",
      "Change the words for the flyer without changing the listing",
      "Have a flyer you already like? Copy its layout",
      "Download it as a PDF, ready to print",
    ],
  },
  {
    title: "Social and picture posts",
    description: "Words and pictures for your own pages. You copy them and post them yourself.",
    details: [
      "Posts for a new listing, an open house, a price change, under contract and sold",
      "One written for Facebook, one for Instagram, and a short one",
      "Pictures with your colors, fonts and logo, square or tall, to download",
    ],
  },
  {
    title: "Seller net sheet",
    description: "What the seller walks away with, from the figures you type in.",
    details: [
      "Start from the usual lines and fill in the ones you know, as an amount or a percent of the price",
      "Nothing is looked up or guessed: every figure is yours",
      "Download it as a PDF for the seller",
    ],
  },
  {
    title: "Offers, side by side",
    description: "Every offer on the house on one page, so the seller can compare the terms.",
    details: [
      "Type in each offer as it comes in, and put them in the order you want",
      "See what the seller would net from each one, using your net sheet",
      "Nothing is ranked or recommended: the choice stays with the seller",
      "Download the comparison as a PDF",
    ],
  },
  {
    title: "Showings and the seller update",
    description: "Keep a record of each showing, and tell the seller how it is going.",
    details: [
      "Log who showed the house, when, and what they said",
      "Keep notes that are only for you, which never go on the update",
      "Copy the update as text or download it as a PDF",
    ],
  },
  {
    title: "Open house sign-in sheet",
    description: "A printed sheet for the table by the door, and an easy way to keep who came.",
    details: [
      "Print a sign-in sheet with the address and the date on it",
      "Type the visitors in afterwards: new ones become contacts",
      "See on a contact's page which open houses they came to",
    ],
  },
  {
    title: "Tasks and Today",
    description: "What to do next, without keeping it all in your head.",
    details: [
      "Tasks with a due date and a priority, linked to a contact if you like",
      "Today shows the showing agents to get back to and your recent open house visitors",
    ],
  },
];

/** A picture for the parts that have one; the rest are set as text, so the page does not repeat one layout ten times. */
const PICTURES: Record<string, ReactNode> = {
  Contacts: <ContactsListPicture className="settle mx-auto" />,
  "Each listing, one stage at a time": <StagePicture className="settle mx-auto" />,
  "Photos and the description": <DescriptionPicture className="settle mx-auto" />,
  Flyers: <FlyerLayoutsPicture className="settle mx-auto" />,
  "Offers, side by side": <OffersPicture className="settle mx-auto" />,
  "Open house sign-in sheet": <SignInSheetPicture className="settle mx-auto -rotate-[1deg]" />,
  "Tasks and Today": <TasksPicture className="settle mx-auto" />,
};

function DetailList({ details, columns = false }: { details: readonly string[]; columns?: boolean }) {
  return (
    <ul className={columns ? "grid gap-x-10 gap-y-5 sm:grid-cols-2" : "space-y-4 border-t border-border pt-8"}>
      {details.map((detail) => (
        <li key={detail} className={`flex items-start gap-3.5 text-sm leading-6 text-foreground ${columns ? "border-t border-border pt-4" : ""}`}>
          <Check className="mt-1 h-4 w-4 shrink-0 text-gold-deep" strokeWidth={1.5} aria-hidden="true" />
          {detail}
        </li>
      ))}
    </ul>
  );
}

function Numbered({ at }: { at: number }) {
  return (
    <div aria-hidden="true">
      <p data-number className="eyebrow">
        No. {String(at + 1).padStart(2, "0")}
      </p>
      <span className="gold-rule mt-4" />
    </div>
  );
}

export default function FeaturesPage() {
  let pictured = 0;
  return (
    <div>
      <section className="surface-forest relative isolate overflow-hidden">
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          <div className="engraved" />
          <EngravedMonogram className="watermark -right-[6%] top-1/2 hidden h-[130%] w-auto -translate-y-1/2 lg:block" />
        </div>
        <div className="mx-auto grid max-w-7xl items-end gap-16 px-6 pb-24 pt-20 sm:px-10 sm:pb-28 sm:pt-28 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:pb-36 lg:pt-36">
          <div>
            <p className="eyebrow !text-gold-bright">What you can do</p>
            <span className="gold-rule rule-draw mt-5" aria-hidden="true" />
            <h1 className="mt-9 text-[clamp(3.25rem,8vw,6.5rem)] leading-[0.95] tracking-[-0.02em] text-cream">Features</h1>
            <p className="mt-9 max-w-md text-base leading-7 text-cream/80 sm:text-lg sm:leading-8">
              The everyday work of selling a home, from winning the listing to the closing, with your contacts beside it.
            </p>
          </div>
          {/* A table of contents for the eye; the headings below are the real ones. */}
          <ol aria-hidden="true" className="hidden grid-cols-2 gap-x-10 lg:grid">
            {FEATURES.map((feature, at) => (
              <li key={feature.title} className="flex items-baseline gap-4 border-t border-gold-bright/20 py-3 text-sm leading-5 text-cream/75">
                <span className="w-6 shrink-0 text-[0.6875rem] tabular-nums tracking-[0.14em] text-gold-bright">{String(at + 1).padStart(2, "0")}</span>
                {feature.title}
              </li>
            ))}
          </ol>
        </div>
        <div className="gold-hairline hairline-shimmer absolute inset-x-0 bottom-0" aria-hidden="true" />
      </section>

      {FEATURES.map((feature, at) => {
        const picture = PICTURES[feature.title];
        const tone = at % 2 === 1 ? "bg-card" : "bg-background";
        if (!picture) {
          return (
            <section key={feature.title} className={`border-t border-border px-6 py-16 sm:px-10 sm:py-24 ${tone}`}>
              <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-24">
                <div>
                  <Numbered at={at} />
                  <h2 className="mt-8 font-display text-[clamp(2rem,3.6vw,2.875rem)] font-normal leading-[1.08] text-foreground">{feature.title}</h2>
                  <p className="mt-5 max-w-md text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">{feature.description}</p>
                </div>
                <div className="lg:pt-[4.25rem]">
                  <DetailList details={feature.details} columns />
                </div>
              </div>
            </section>
          );
        }
        const flip = pictured++ % 2 === 1;
        return (
          <section key={feature.title} className={`border-t border-border px-6 py-24 sm:px-10 sm:py-32 lg:py-36 ${tone}`}>
            <div className="mx-auto grid max-w-6xl items-center gap-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-24">
              <div className={flip ? "lg:order-2" : ""}>
                <Numbered at={at} />
                <h2 className="mt-8 font-display text-[clamp(2.25rem,4.4vw,3.5rem)] font-normal leading-[1.04] tracking-[-0.015em] text-foreground">
                  {feature.title}
                </h2>
                <p className="mt-6 max-w-md text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">{feature.description}</p>
                <div className="mt-10">
                  <DetailList details={feature.details} />
                </div>
              </div>
              <div className={flip ? "lg:order-1" : ""}>{picture}</div>
            </div>
          </section>
        );
      })}

      <section className="surface-forest relative isolate overflow-hidden">
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          <div className="engraved" />
        </div>
        <div className="gold-hairline absolute inset-x-0 top-0" aria-hidden="true" />
        <div className="mx-auto flex max-w-4xl flex-col items-center px-6 py-24 text-center sm:px-10 sm:py-32">
          <span className="gold-rule" aria-hidden="true" />
          <h2 className="mt-8 font-display text-[clamp(2.25rem,4.4vw,3.5rem)] font-normal leading-[1.06] tracking-[-0.015em] text-cream">
            See it with your own listing.
          </h2>
          <Link
            href="/dashboard"
            className="group mt-11 inline-flex h-12 items-center justify-center gap-2 rounded-md bg-paper px-7 text-base font-medium text-forest shadow-soft transition-colors hover:bg-cream focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold-bright"
          >
            Open your workspace
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" strokeWidth={1.5} aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  );
}

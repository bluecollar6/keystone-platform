import Link from "next/link";
import { ArrowRight } from "lucide-react";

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

export default function FeaturesPage() {
  return (
    <div>
      <section className="mx-auto flex max-w-3xl flex-col items-center px-6 pb-16 pt-20 text-center sm:px-8 sm:pb-20 sm:pt-28">
        <p className="eyebrow">What you can do</p>
        <span className="gold-rule mt-4" aria-hidden="true" />
        <h1 className="mt-7 text-display-xl text-foreground">Features</h1>
        <p className="mt-6 text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
          The everyday work of selling a home, from winning the listing to the closing, with your contacts beside it.
        </p>
      </section>

      {FEATURES.map((feature, at) => (
        <section key={feature.title} className={`border-t px-6 py-14 sm:px-8 sm:py-20 ${at % 2 === 1 ? "bg-card" : "bg-background"}`}>
          <div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-2 lg:gap-20">
            <div>
              <span className="gold-rule" aria-hidden="true" />
              <h2 className="mt-6 text-display-md text-foreground">{feature.title}</h2>
              <p className="mt-4 text-base leading-7 text-muted-foreground">{feature.description}</p>
            </div>
            <ul className="space-y-3 lg:pt-10">
              {feature.details.map((detail) => (
                <li key={detail} className="flex items-start gap-3 text-sm leading-6 text-foreground">
                  <span className="text-gold-deep" aria-hidden="true">
                    &#10003;
                  </span>
                  {detail}
                </li>
              ))}
            </ul>
          </div>
        </section>
      ))}

      <section className="surface-forest px-6 py-20 sm:px-8 lg:py-24">
        <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
          <h2 className="text-display-lg text-cream">See it with your own listing.</h2>
          <Link
            href="/dashboard"
            className="mt-8 inline-flex h-12 items-center justify-center gap-2 rounded-md bg-paper px-7 text-base font-medium text-forest shadow-soft transition-colors hover:bg-cream"
          >
            Open your workspace
            <ArrowRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  );
}

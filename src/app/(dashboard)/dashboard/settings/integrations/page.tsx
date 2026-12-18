"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { useEditAccess } from "@/hooks/use-edit-access";
import { featureOn } from "@/lib/feature-readiness";

/** Only what an agent can rely on today, on any computer. */
const WORKS = [
  {
    name: "Contacts from another program",
    words: "Save your contacts there as a CSV or Excel (.xlsx) file, then bring the file in. You choose what happens to people you already have.",
    href: "/dashboard/contacts/import",
    link: "Import contacts",
  },
  {
    name: "Your own listing, from its web page",
    words:
      "Paste your listing’s link on the Add property form. For your own listing on Zillow, that brings in the details and every photo. Or save the listing page in your browser and choose that file.",
    href: "/dashboard/properties?new=true",
    link: "Add a property",
  },
];

const linkClass = "font-medium text-primary underline decoration-gold/60 underline-offset-4";

/** Where a post is copied from: Planned posts once it is on, else Content. */
const copyFrom = (): ReactNode => featureOn("social") ? (
  <>
    Nothing is posted for you. Until then, copy your post from{" "}
    <Link href="/dashboard/social" className={linkClass}>
      Planned posts
    </Link>{" "}
    and paste it there.
  </>
) : (
  "Nothing is posted for you. Until then, copy your post from Content and paste it there."
);

/** Nothing in the program does these: what that means for the agent, and what to do instead. No button, no date. */
const NOT_YET: { name: string; words: ReactNode | (() => ReactNode) }[] = [
  { name: "Gmail and Outlook email", words: "Emails you send or get there do not show on your contacts. Until then, add a note to the contact." },
  { name: "Google and Outlook calendars", words: "Dates here do not appear in your calendar. Until then, add them there yourself." },
  { name: "Facebook, Instagram and LinkedIn", words: copyFrom },
  { name: "Your MLS", words: "Listings do not come in from the MLS. Until then, add each property yourself." },
  { name: "County property records", words: "Owner and tax details are not looked up. Until then, look the home up on the county\u2019s own website." },
];

const list = "mt-4 divide-y divide-border overflow-hidden rounded-xl bg-card shadow-soft ring-1 ring-foreground/[0.07]";
const row = "flex flex-col gap-3 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6";
const words = "mt-1 max-w-xl text-sm leading-6 text-muted-foreground";

export default function IntegrationsPage() {
  const access = useEditAccess();
  return (
    <div className="max-w-3xl">
      <h1 className="text-display-lg">Connections</h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">What works with other programs today, and what does not yet.</p>

      <section aria-labelledby="works" className="mt-8">
        <h2 id="works" className="text-lg">Works</h2>
        {access === false ? <p className={words}>Only people who can edit can bring these in.</p> : null}
        <ul className={list}>
          {WORKS.map((one) => (
            <li key={one.name} className={row}>
              <div className="min-w-0">
                <h3 className="text-sm font-medium">{one.name}</h3>
                <p className={words}>{one.words}</p>
              </div>
              {access ? (
                <Link href={one.href} className="inline-flex min-h-10 shrink-0 items-center text-sm font-medium text-primary underline decoration-gold/60 underline-offset-4">
                  {one.link}
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="not-yet" className="mt-10">
        <h2 id="not-yet" className="text-lg">Not available yet</h2>
        <ul className={list}>
          {NOT_YET.map((one) => (
            <li key={one.name} className={row}>
              <div className="min-w-0">
                <h3 className="text-sm font-medium">{one.name}</h3>
                <p className={words}>{typeof one.words === "function" ? one.words() : one.words}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

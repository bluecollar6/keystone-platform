"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import { checkAd } from "../../../convex/lib/adCheck";
import { BIO_MAX, HOMES_MAX, HOME_PHOTOS_MAX, QUOTES_MAX, WEBSITE_STAGES, bioProblem, cleanQuotes, quoteProblem, type Quote } from "../../../convex/lib/website";
import { AgentPage } from "@/components/website/agent-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useLeaveWarning } from "@/hooks/use-leave-warning";
import { serverMessage } from "@/lib/server-message";

export type Website = FunctionReturnType<typeof api.websiteSettings.preview>;
type Choice = Website["homes"][number];
type Words = { bio: string; quotes: Quote[] };

const PERSONALIZE = "/dashboard/personalize";
const linkStyle = "font-medium text-primary underline underline-offset-2";
const cardStyle = "space-y-4 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-6";
/** For when the server's own reason is not passed on (in production it is hidden). */
const HOME_REFUSED = `That was not saved. The home may not be Live or Under contract any more, or the page may already have ${HOMES_MAX} homes. The list here is up to date now.`;
const BROKERAGE_REFUSED = "That was not saved. The brokerage's name in Personalize may have just been changed. Look at the name here again, then press it once more.";
const photosWord = (count: number) => (count === 1 ? "1 photo" : `${count} photos`);
const sameWords = (a: Words, b: Words) => JSON.stringify(a) === JSON.stringify(b);

/** What of the owner's details is not on the page because Personalize has none. The brokerage is said on its own. */
function missingDetails({ agent }: Website["page"]): string[] {
  return [
    agent.name ? "" : "name",
    agent.photoUrl ? "" : "photo",
    agent.phone ? "" : "phone number",
    agent.email ? "" : "email",
    agent.license ? "" : "license number",
  ].filter(Boolean);
}

/** Words in `text` that fair housing guidance warns about, each with why. The agent decides: nothing is stopped. */
function FairHousing({ text }: { text: string }) {
  const flags = checkAd({ texts: [text], facts: {}, brokerageName: "not checked here" }).filter((flag) => flag.kind === "fair_housing");
  return flags.map((flag) => (
    <p key={flag.found} role="status" className="text-xs leading-5">
      <span className="font-medium">Look at &ldquo;{flag.found}&rdquo;.</span> {flag.why}
    </p>
  ));
}

function HomeRow({ home, readOnly, busy, full, run }: { home: Choice; readOnly: boolean; busy: boolean; full: boolean; run: (work: () => Promise<unknown>, refused?: string) => Promise<void> }) {
  const show = useMutation(api.websiteSettings.showHome);
  const confirm = useMutation(api.websiteSettings.confirmPhotos);
  const photos = home.photosConfirmed + home.photosWaiting;
  const blocked = full && !home.shown;
  const off = readOnly || busy;
  const link = (text: string) => (
    <Link href={`/dashboard/properties/${home._id}`} className={linkStyle}>
      {text}
    </Link>
  );
  return (
    <li className="space-y-1 border-t border-border py-3 first:border-t-0 first:pt-0">
      <label className="flex min-h-10 items-center gap-3 text-sm">
        <input
          type="checkbox"
          className="h-4 w-4 shrink-0 accent-primary"
          checked={home.shown}
          disabled={off || blocked}
          aria-describedby={blocked ? "website-homes-full" : readOnly ? "website-read-only" : undefined}
          onChange={(event) => {
            const wanted = event.target.checked;
            void run(() => show({ propertyId: home._id, show: wanted }), HOME_REFUSED);
          }}
        />
        <span className="min-w-0 break-words">
          {[home.address, home.city].filter(Boolean).join(", ")}
          <span className="text-muted-foreground"> · {home.stage in WEBSITE_STAGES ? WEBSITE_STAGES[home.stage as keyof typeof WEBSITE_STAGES] : ""}</span>
        </span>
      </label>
      {home.shown ? (
        <div className="space-y-1 pl-7 text-xs text-muted-foreground">
          {photos === 0 ? (
            <p>It has no photos yet. {link("Add them on its page")}</p>
          ) : (
            <>
              <label className="flex min-h-10 items-center gap-3 text-sm text-foreground">
                <input
                  type="checkbox"
                  className="h-4 w-4 shrink-0 accent-primary"
                  checked={home.photosWaiting === 0}
                  disabled={off}
                  aria-describedby={readOnly ? "website-read-only" : undefined}
                  onChange={(event) => {
                    const mine = event.target.checked;
                    void run(() => confirm({ propertyId: home._id, ...(mine ? { upTo: home.newestPhotoAt } : {}) }), HOME_REFUSED);
                  }}
                />
                <span>I have the right to use {photos === 1 ? "its photo" : `its ${photos} photos`} on my website</span>
              </label>
              {home.photosWaiting === 0 ? null : home.photosConfirmed === 0 ? (
                <p>Its photos are not on the page until you tick this.</p>
              ) : (
                <p>{photosWord(home.photosWaiting)} added since you ticked this. Tick it again to show {home.photosWaiting === 1 ? "it" : "them"} too.</p>
              )}
              {home.photosConfirmed > HOME_PHOTOS_MAX ? <p>The first {HOME_PHOTOS_MAX} are shown.</p> : null}
            </>
          )}
          {home.hasDescription ? null : <p>It has no description you approved yet. {link("Write or approve one")}</p>}
        </div>
      ) : null}
    </li>
  );
}

/** Settings → Website: what goes on the page, beside the page as visitors would see it. */
export function WebsiteEditor({ website }: { website: Website }) {
  const { page, homes, canChange } = website;
  const save = useMutation(api.websiteSettings.saveWords);
  const confirmBrokerage = useMutation(api.websiteSettings.confirmBrokerage);
  const toConfirm = website.brokerageToConfirm;
  const server: Words = { bio: page.bio ?? "", quotes: page.quotes };
  const [draft, setDraft] = useState<Words | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const words = draft ?? server;
  const tidy: Words = { bio: words.bio.trim(), quotes: cleanQuotes(words.quotes) };
  const changed = !sameWords(tidy, server);
  const leaveWarning = useLeaveWarning(changed && !busy, "What you changed in the words on your website is lost if you leave now.");

  const change = (next: Partial<Words>) => setDraft({ ...words, ...next });
  const setQuote = (at: number, next: Partial<Quote>) => change({ quotes: words.quotes.map((quote, i) => (i === at ? { ...quote, ...next } : quote)) });
  const tooLong = bioProblem(words.bio);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (tooLong || words.quotes.some(quoteProblem)) {
      setTried(true);
      setError("Some things need a change first. They are marked above.");
      return;
    }
    setBusy(true);
    try {
      await save(tidy);
      setDraft(null);
      setTried(false);
      toast.success("Saved. It is in the preview.");
    } catch (cause) {
      setError(serverMessage(cause, "The words could not be saved. Try again."));
    } finally {
      setBusy(false);
    }
  }

  /** A tick, saved at once. `refused`: what to say when the server gives no reason of its own. */
  async function run(work: () => Promise<unknown>, refused = "That could not be saved. Try again.") {
    setBusy(true);
    try {
      await work();
    } catch (cause) {
      toast.error(serverMessage(cause, refused));
    } finally {
      setBusy(false);
    }
  }

  const shown = homes.filter((home) => home.shown).length;
  const full = shown >= HOMES_MAX;
  const missing = missingDetails(page);
  const toPersonalize = website.isOwner ? (
    <Link href={PERSONALIZE} className={linkStyle}>
      Change it in Personalize
    </Link>
  ) : (
    "Only the workspace's owner can change it, in their Personalize page."
  );

  return (
    <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <div className="space-y-6">
        <a href="#website-preview" className={`inline-flex min-h-10 items-center text-sm xl:hidden ${linkStyle}`}>
          See the page
        </a>
        {canChange ? null : (
          <p id="website-read-only" className="rounded-lg border border-border bg-muted p-4 text-sm">
            Only the owner or an admin can change the website. You can see it here.
          </p>
        )}
        <section aria-labelledby="website-about-heading" className={cardStyle}>
          <h2 id="website-about-heading" className="text-lg">
            {website.isOwner ? "Your details" : "The owner's details"}
          </h2>
          <p className="text-sm text-muted-foreground">
            The name, title, photo, logo, phone, email, license and color are the ones saved in Personalize. {toPersonalize}
          </p>
          {page.agent.brokerage ? null : (
            <div className="space-y-3 rounded-lg border border-gold/40 bg-gold-wash p-3 text-sm">
              <p>
                <span className="font-medium">The brokerage&apos;s name is missing.</span>{" "}
                {toConfirm ? `Personalize has “${toConfirm}” there, the name of this workspace, which may not be the brokerage's licensed name. ` : ""}
                Florida asks for it on every advertisement, right beside how to reach you.
              </p>
              {toConfirm ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-auto min-h-10 whitespace-normal text-left"
                  disabled={!canChange || busy}
                  aria-describedby={canChange ? undefined : "website-read-only"}
                  onClick={() => void run(() => confirmBrokerage({ name: toConfirm }), BROKERAGE_REFUSED)}
                >
                  Yes, that is my brokerage&apos;s licensed name
                </Button>
              ) : null}
            </div>
          )}
          {missing.length > 0 ? <p className="text-sm">Not on the page, because it is not saved there: {missing.join(", ")}.</p> : null}
        </section>

        <section aria-labelledby="website-homes-heading" className={cardStyle}>
          <h2 id="website-homes-heading" className="text-lg">
            Homes to show
          </h2>
          <p className="text-sm text-muted-foreground">
            Tick the homes you want on the page. A tick is saved right away. A home leaves the page by itself when it is no longer Live or Under contract; if it comes back, tick it again.{" "}
            {website.showsPrices ? "The price is shown, as set in Personalize." : "The price is left out, as set in Personalize."}
          </p>
          {homes.length === 0 ? (
            <p className="text-sm">
              No home is Live or Under contract yet.{" "}
              <Link href="/dashboard/properties" className={linkStyle}>
                Go to your properties
              </Link>
            </p>
          ) : (
            <ul>
              {homes.map((home) => (
                <HomeRow key={home._id} home={home} readOnly={!canChange} busy={busy} full={full} run={run} />
              ))}
            </ul>
          )}
          {full && homes.length > shown ? (
            <p id="website-homes-full" className="text-sm font-medium">
              The page shows up to {HOMES_MAX} homes. Untick one to choose another.
            </p>
          ) : null}
          {website.moreHomes ? <p className="text-xs text-muted-foreground">Only the newest homes are listed here.</p> : null}
        </section>

        <form noValidate onSubmit={(event) => void submit(event)} className={cardStyle}>
          <h2 className="text-lg">Words on the page</h2>
          <div className="space-y-1.5">
            <Label htmlFor="website-bio">A few words about {website.isOwner ? "you" : "the owner"}</Label>
            <Textarea
              id="website-bio"
              rows={6}
              value={words.bio}
              disabled={!canChange}
              onChange={(event) => change({ bio: event.target.value })}
              aria-invalid={tooLong ? true : undefined}
              aria-describedby={`website-bio-example${tooLong ? " website-bio-problem" : ""}${canChange ? "" : " website-read-only"}`}
            />
            <p id="website-bio-example" className="text-xs leading-5 text-muted-foreground">
              For example: I have sold homes in Fort Myers for 12 years. I answer my own phone. Up to {BIO_MAX.toLocaleString("en-US")} characters.
            </p>
            {tooLong ? (
              <p id="website-bio-problem" className="text-xs font-medium text-error">
                {tooLong}
              </p>
            ) : null}
            <FairHousing text={words.bio} />
          </div>
          <fieldset className="space-y-3" aria-describedby="website-quotes-note">
            <legend className="text-sm font-medium">What clients said</legend>
            <p id="website-quotes-note" className="text-xs leading-5 text-muted-foreground">
              Only use words a client really gave you, as they gave them. For example, the name: Dana R., Cape Coral. Their words: She told us the truth about every house.
            </p>
            {words.quotes.map((quote, at) => {
              const problem = tried ? quoteProblem(quote) : null;
              const about = problem ? `website-quote-problem-${at}` : canChange ? undefined : "website-read-only";
              return (
                <div key={at} role="group" aria-label={`Quote ${at + 1}`} className="space-y-2 border-t border-border pt-3">
                  <Label htmlFor={`website-quote-name-${at}`}>Who said it</Label>
                  <Input id={`website-quote-name-${at}`} value={quote.name} disabled={!canChange} aria-describedby={about} onChange={(event) => setQuote(at, { name: event.target.value })} />
                  <Label htmlFor={`website-quote-text-${at}`}>Their words</Label>
                  <Textarea id={`website-quote-text-${at}`} rows={3} value={quote.text} disabled={!canChange} aria-describedby={about} onChange={(event) => setQuote(at, { text: event.target.value })} />
                  <FairHousing text={quote.text} />
                  {problem ? (
                    <p id={`website-quote-problem-${at}`} className="text-xs font-medium text-error">
                      {problem}
                    </p>
                  ) : null}
                  {canChange ? (
                    <Button type="button" variant="outline" size="sm" onClick={() => change({ quotes: words.quotes.filter((_, i) => i !== at) })}>
                      Remove quote {at + 1}
                    </Button>
                  ) : null}
                </div>
              );
            })}
            {!canChange ? null : words.quotes.length >= QUOTES_MAX ? (
              <p className="text-xs text-muted-foreground">That is {QUOTES_MAX} quotes, the most the page holds.</p>
            ) : (
              <Button type="button" variant="outline" size="sm" onClick={() => change({ quotes: [...words.quotes, { name: "", text: "" }] })}>
                Add a quote
              </Button>
            )}
          </fieldset>
          {error ? (
            <p role="alert" className="rounded-lg border border-error/30 bg-error-container p-3 text-sm text-on-error-container">
              {error}
            </p>
          ) : null}
          {canChange ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={busy || !changed} aria-describedby="website-words-state">
                {busy ? "Saving…" : "Save the words"}
              </Button>
              <span id="website-words-state" role="status" className="text-sm text-muted-foreground">
                {changed ? "Not saved yet. The preview already shows it." : "Nothing to save."}
              </span>
            </div>
          ) : null}
        </form>
      </div>

      <section id="website-preview" aria-labelledby="website-preview-heading" className="min-w-0 scroll-mt-24 space-y-3 xl:sticky xl:top-24">
        <h2 id="website-preview-heading" className="text-lg">
          The page as visitors would see it
        </h2>
        {/* Focusable, so the arrow keys scroll it. */}
        <div role="group" tabIndex={0} aria-label="Preview of the page" className="overflow-y-auto rounded-xl ring-1 ring-foreground/15 xl:max-h-[calc(100vh-10rem)]">
          <AgentPage
            page={{ ...page, bio: tidy.bio || null, quotes: tidy.quotes }}
            noBrokerage={<span className="rounded-md bg-card px-2 py-0.5 text-xs font-medium text-foreground">Brokerage name missing</span>}
          />
        </div>
      </section>
      {leaveWarning}
    </div>
  );
}

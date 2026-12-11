"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import { isStandInAddress } from "../../../convex/lib/platformDomain";
import { visitDateLabel } from "../../../convex/lib/openHouseVisits";
import { Button } from "@/components/ui/button";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { getBaseUrl } from "@/lib/utils";
import type { FlyerAgent } from "@/lib/flyer-content";
import type { OpenHouseProperty } from "@/components/dashboard/property-open-house";

/** The words of the sign-in page's card and of the screen around it, once the openHouseSignIn switch is on. */
export const ONLINE_WORDS = {
  intro: "Let visitors sign in on their own phone or on your tablet, or print the paper sheet and type in afterwards who signed it. Either way they are listed below.",
  empty: "Nobody yet. Visitors who sign in online appear here by themselves; paper sign-ins appear once you type them in.",
  textingOff:
    "Nobody on this list can be texted yet: texting is not switched on. Someone new to your contacts can agree to texts on the online sign-in page; a tick on paper does not count.",
  notAgreed: "Cannot be texted: they have not agreed. Only someone new to your contacts can agree, on the online sign-in page.",
  about: "Visitors scan the sign at the door and type in their own details. The page takes sign-ins from the day before the open house until the morning after it.",
  pickDate: "Pick the open house date above first. Each open house has its own page.",
  passed: "That open house day has passed, so its page takes no more sign-ins. For the next open house, pick its date above.",
  archived: "This property is archived, so it has no sign-in page.",
  closed: "This property is closed, so it has no sign-in page.",
  make: "Make the sign-in page",
  viewerNone: "No sign-in page has been made for this open house yet. An agent or owner can make it.",
  ready: (date: string) => `The page for ${visitDateLabel(date)} is ready.`,
  noAddress: "Your website address is not set up yet, so a sign or a copied address would lead nowhere. These buttons turn on once it is.",
  tablet:
    "On a tablet: open a private window there, so visitors cannot reach your account, and go to the tablet address. It shows an empty form again after each visitor, and empties a half-filled one that nobody has touched for a minute and a half.",
  look: "“See the page” opens the real page. Anyone who signs in there is added to your visitors and your contacts, so use it to look only.",
  copyRefused: "Your browser did not allow copying. Select the address and copy it by hand.",
  signFailed: "The sign could not be made. Try again.",
  makeFailed: "The sign-in page could not be made. Try again.",
} as const;

export type SignInProperty = OpenHouseProperty & { stage?: string; archivedAt?: number };

/** The online sign-in page of the open house on `date`: making it, giving its address, and printing its sign. */
export function OpenHousePageCard({
  property,
  agent,
  date,
  today,
  canEdit,
  className,
  buttonClass,
}: {
  property: SignInProperty;
  agent?: FlyerAgent | null;
  /** The date picked for the sheet; empty while none is, or while it is not a day a sheet can have. */
  date: string;
  today: string;
  canEdit: boolean;
  className: string;
  buttonClass: string;
}) {
  const refusal =
    property.archivedAt !== undefined
      ? ONLINE_WORDS.archived
      : property.stage === "closed"
        ? ONLINE_WORDS.closed
        : !date
          ? ONLINE_WORDS.pickDate
          : date < today
            ? ONLINE_WORDS.passed
            : null;
  return (
    <div className={className}>
      <h3 className="font-display text-lg">Sign-in page for this open house</h3>
      <p className="mt-2 text-sm text-muted-foreground">{ONLINE_WORDS.about}</p>
      {refusal ? (
        <p className="mt-3 text-sm">{refusal}</p>
      ) : (
        // Another date is another page: nothing said about one is left standing beside the other.
        <PageOfDay key={date} property={property} agent={agent} date={date} canEdit={canEdit} buttonClass={buttonClass} />
      )}
    </div>
  );
}

function PageOfDay({
  property,
  agent,
  date,
  canEdit,
  buttonClass,
}: {
  property: SignInProperty;
  agent?: FlyerAgent | null;
  date: string;
  canEdit: boolean;
  buttonClass: string;
}) {
  const code = useAuthedQuery(api.openHouseSignIn.codeFor, { propertyId: property._id, openHouseOn: date }) as string | null | undefined;
  const org = useAuthedQuery(api.organizations.getCurrent) as
    | { subdomain: string; customDomain?: string; customDomainVerified?: boolean }
    | undefined;
  const makeCode = useMutation(api.openHouseSignIn.makeCode);
  const [busy, setBusy] = useState<"make" | "sign" | null>(null);
  const [problem, setProblem] = useState("");

  async function run(what: "make" | "sign", work: () => Promise<unknown>, failed: string) {
    setBusy(what);
    setProblem("");
    try {
      await work();
    } catch (error) {
      // The server's own words for a refusal (the property was archived meanwhile), else the general line.
      const said = error instanceof Error ? error.message.match(/Uncaught Error: ([^\n]+)/)?.[1]?.trim() : undefined;
      setProblem(said || failed);
    } finally {
      setBusy(null);
    }
  }

  if (code === undefined || org === undefined) {
    return (
      <p role="status" className="mt-3 text-sm text-muted-foreground">
        Loading the sign-in page…
      </p>
    );
  }
  const alert = problem ? (
    <p role="alert" className="mt-3 text-sm text-error">
      {problem}
    </p>
  ) : null;
  if (code === null) {
    if (!canEdit) return <p className="mt-3 text-sm">{ONLINE_WORDS.viewerNone}</p>;
    return (
      <>
        {/* Outlined, as every button in this card: the screen's one filled button is Add visitor (DESIGN.md). */}
        <Button
          type="button"
          variant="outline"
          className={`mt-4 ${buttonClass}`}
          disabled={busy !== null}
          onClick={() => void run("make", () => makeCode({ propertyId: property._id, openHouseOn: date }), ONLINE_WORDS.makeFailed)}
        >
          {busy === "make" ? "Making the page…" : ONLINE_WORDS.make}
        </Button>
        {alert}
      </>
    );
  }

  const base = getBaseUrl(org);
  const usable = !isStandInAddress(base);
  const url = `${base}/open-house/${code}`;
  const tabletUrl = `${url}?tablet=1`;

  function copy(text: string) {
    setProblem("");
    // Written in the press itself, with nothing awaited first: Safari refuses a clipboard write after a wait.
    let writing: Promise<void>;
    try {
      writing = navigator.clipboard.writeText(text);
    } catch (error) {
      writing = Promise.reject(error);
    }
    writing.then(
      () => toast.success("Copied."),
      () => setProblem(ONLINE_WORDS.copyRefused),
    );
  }
  const off = usable ? {} : { disabled: true, "aria-describedby": "open-house-no-address" };

  return (
    <>
      <p className="mt-3 text-sm font-medium">{ONLINE_WORDS.ready(date)}</p>
      {usable ? (
        <dl className="mt-3 space-y-2 text-sm">
          <div>
            <dt className="text-muted-foreground">Address for visitors</dt>
            <dd className="select-all break-all">{url}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Address for your tablet</dt>
            <dd className="select-all break-all">{tabletUrl}</dd>
          </div>
        </dl>
      ) : null}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          className={buttonClass}
          disabled={busy !== null}
          {...off}
          onClick={() =>
            void run(
              "sign",
              async () => {
                const { downloadOpenHouseSignPdf } = await import("@/components/dashboard/property-open-house-sign-pdf");
                await downloadOpenHouseSignPdf({ address: property.address, city: property.city, state: property.state, zip: property.zip, date, url, agent });
              },
              ONLINE_WORDS.signFailed,
            )
          }
        >
          {busy === "sign" ? "Making the sign…" : "Download the sign"}
        </Button>
        <Button type="button" variant="outline" className={buttonClass} {...off} onClick={() => copy(url)}>
          Copy the address
        </Button>
        <Button type="button" variant="outline" className={buttonClass} {...off} onClick={() => copy(tabletUrl)}>
          Copy the tablet address
        </Button>
        {/* On this site's own address, so it opens before the agent's website address is set up. */}
        <a href={`/open-house/${code}`} target="_blank" rel="noreferrer" aria-describedby="open-house-look" className={`inline-flex items-center text-sm font-medium text-primary hover:underline ${buttonClass}`}>
          See the page
        </a>
      </div>
      <p id="open-house-look" className="mt-3 text-sm text-muted-foreground">
        {ONLINE_WORDS.look}
      </p>
      {usable ? (
        <p className="mt-3 text-sm text-muted-foreground">{ONLINE_WORDS.tablet}</p>
      ) : (
        <p id="open-house-no-address" className="mt-3 text-sm text-muted-foreground">
          {ONLINE_WORDS.noAddress}
        </p>
      )}
      {alert}
    </>
  );
}

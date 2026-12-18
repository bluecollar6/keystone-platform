"use client";

import { useState, type FormEvent } from "react";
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
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useRun } from "@/hooks/use-run";
import { featureOn } from "@/lib/feature-readiness";
import { serverMessage } from "@/lib/server-message";
import { api } from "../../../../../../convex/_generated/api";

type Settings = FunctionReturnType<typeof api.domains.getDomainSettings>;
type DnsRecord = Settings["emailDnsRecords"][number];

const CARD = "space-y-4 rounded-xl bg-card p-6 shadow-soft ring-1 ring-foreground/[0.07] sm:p-7";
const WORDS = "max-w-xl text-sm leading-6 text-muted-foreground";
const NOT_READY = "Not ready yet. After you add a record it can take a few minutes, and sometimes up to two days. Check again later.";

/** People paste what the browser shows: only the address itself is kept. */
const addressOnly = (typed: string) => typed.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/?#].*$/, "");

/** One part of a record, shown whole, with its own Copy button. */
function Part({ label, value, of }: { label: string; value: string; of: string }) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied.`);
    } catch {
      toast.error("It could not be copied. Select it and copy it yourself.");
    }
  }
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="mt-0.5 break-all font-mono text-xs leading-5">{value}</dd>
      </div>
      <Button type="button" variant="outline" size="sm" aria-label={`Copy the ${label.toLowerCase()} of ${of}`} onClick={() => void copy()}>
        Copy
      </Button>
    </div>
  );
}

function Records({ records }: { records: DnsRecord[] }) {
  return (
    <ul className="space-y-3">
      {records.map((record, at) => {
        const of = records.length === 1 ? "the record" : `record ${at + 1}`;
        return (
          <li key={`${record.type} ${record.name} ${record.value}`} className="rounded-lg border bg-paper p-4">
            <p className="text-sm font-medium">{record.type} record</p>
            <dl className="mt-3 space-y-3">
              <Part label="Name" value={record.name} of={of} />
              <Part label="Value" value={record.value} of={of} />
              {/* A mail record's priority: the domain host asks for it. */}
              {record.priority !== undefined ? <Part label="Priority" value={String(record.priority)} of={of} /> : null}
            </dl>
          </li>
        );
      })}
    </ul>
  );
}

export default function DomainSettingsPage() {
  const settings = useAuthedQuery(api.domains.getDomainSettings) as Settings | undefined;
  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h1 className="text-display-lg">Domain</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Your own web address, for your website and for the emails sent from here.
        </p>
      </div>
      {settings === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading your web address…
        </p>
      ) : settings.canEdit ? (
        <Address settings={settings} />
      ) : (
        <p className={WORDS}>Only the workspace&rsquo;s owner or an admin can see or change this.</p>
      )}
    </div>
  );
}

function Address({ settings }: { settings: Settings }) {
  const connect = useAction(api.domainActions.configureWebsite);
  const check = useAction(api.domainActions.verifyWebsite);
  const setUpEmail = useAction(api.domainActions.configureEmail);
  const checkEmail = useAction(api.domainActions.verifyEmail);
  const remove = useMutation(api.domains.removeCustomDomain);
  const { busy, run } = useRun();
  // Which button is at work, so only that one says so.
  const [doing, setDoing] = useState<"check" | "email" | null>(null);
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState("");
  const [notReady, setNotReady] = useState<"website" | "email" | null>(null);
  const [asking, setAsking] = useState(false);
  // What the question is about, kept from when it was asked: once removed, the address is gone before the question closes.
  const [asked, setAsked] = useState({ address: "", stops: "" });

  const websiteOn = featureOn("agentWebsite");
  // Both are needed: an address is only worth connecting when there is a website for it to open.
  const open = websiteOn && settings.canConnect;
  const address = settings.customDomain;
  // What was said or typed was about the address shown then: it goes when that one does, also when another tab removed it.
  const [shown, setShown] = useState(address);
  if (shown !== address) {
    setShown(address);
    if (shown) {
      setProblem("");
      setNotReady(null);
      setTyped("");
    }
  }
  // Links, QR codes and the sender of emails use an address from the moment it is proven, also when a new one could not
  // be connected today. So what is in use, and what stops when it goes, is never judged by `open` or `canSendFrom`.
  const inUse = settings.customDomainVerified;
  const emailInUse = settings.resendDomainVerified;
  const cannotYet = `You cannot connect your own web address yet.${websiteOn ? "" : " Your website is not on the internet yet."}`;

  function submit(event: FormEvent) {
    event.preventDefault();
    const domain = addressOnly(typed);
    if (!domain) return setProblem("Type your web address first.");
    setProblem("");
    void run(async () => {
      try {
        await connect({ domain });
        setTyped("");
      } catch (cause) {
        setProblem(serverMessage(cause, "That address could not be connected. Try again."));
      }
    }, "");
  }

  async function press(which: "check" | "email", work: () => Promise<unknown>, fallback: string) {
    setProblem("");
    setNotReady(null);
    setDoing(which);
    await run(work, fallback);
    setDoing(null);
  }
  const checkAddress = (domain: string) =>
    press("check", async () => {
      // Saved, but the step after it did not finish: finished now, then checked.
      if (!settings.websiteStarted) await connect({ domain });
      if (!(await check({})).verified) setNotReady("website");
    }, "The address could not be checked. Try again in a few minutes.");
  const pressEmail = () =>
    settings.emailStarted
      ? press("email", async () => {
          if (!(await checkEmail({})).verified) setNotReady("email");
        }, "The email records could not be checked. Try again in a few minutes.")
      : press("email", () => setUpEmail({}), "Email from your address could not be set up. Try again in a few minutes.");

  const stops = [
    inUse ? `${websiteOn ? "It stops opening your website. " : ""}Links and QR codes made with it stop working.` : "",
    emailInUse ? "Emails stop going out from it." : "",
  ].filter(Boolean).join(" ");
  function ask(about: string) {
    setAsked({ address: about, stops });
    setAsking(true);
  }
  async function removeIt() {
    setNotReady(null);
    await run(() => remove({}), "The address was not removed. Try again.");
    setAsking(false);
  }

  return (
    <>
      <section aria-labelledby="address" className={CARD}>
        <h2 id="address" className="text-lg">
          Your web address
        </h2>
        {!address ? (
          open ? (
            <form onSubmit={submit} noValidate className="max-w-md space-y-4">
              <div>
                <Label htmlFor="web-address" className="mb-1.5">
                  The address you own
                </Label>
                <Input
                  id="web-address"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={typed}
                  onChange={(event) => setTyped(event.target.value)}
                  aria-invalid={problem ? true : undefined}
                  aria-describedby={problem ? "web-address-help web-address-problem" : "web-address-help"}
                />
                <p id="web-address-help" className="mt-1.5 text-sm leading-6 text-muted-foreground">
                  For example: www.yourname.com. You buy an address from a domain company first. Keep the www: many companies cannot
                  connect an address without it.
                </p>
                {problem ? (
                  <p id="web-address-problem" role="alert" className="mt-1.5 text-sm text-error">
                    {problem}
                  </p>
                ) : null}
              </div>
              <Button type="submit" disabled={busy}>
                {busy ? "Connecting…" : "Connect this address"}
              </Button>
            </form>
          ) : (
            <p className={WORDS}>{cannotYet} There is nothing for you to do here for now.</p>
          )
        ) : (
          <>
            <div>
              <p className="break-all font-medium">{address}</p>
              <p className={`mt-1 ${WORDS}`}>
                {inUse
                  ? `Connected when it was last checked. ${websiteOn ? "It opens your website." : "Your links and QR codes use it. Your website is not on the internet yet."}`
                  : open
                    ? "Not connected yet. Two steps are left."
                    : `Saved, but not in use. ${cannotYet}`}
              </p>
            </div>
            {open && !inUse ? (
              <ol className="list-decimal space-y-5 pl-5 text-sm leading-6">
                <li>
                  <p className="mb-3">Sign in to the company you bought the address from, find its DNS settings, and add this record.</p>
                  <Records records={[{ type: "CNAME", name: address, value: settings.cnameTarget ?? "" }]} />
                </li>
                <li>
                  <p className="mb-3">Come back here and check it.</p>
                  <Button type="button" disabled={busy} onClick={() => void checkAddress(address)}>
                    {doing === "check" ? "Checking…" : "Check the address"}
                  </Button>
                  {/* The address was saved and the step after it failed: the form that would have said so is gone by now. */}
                  {problem ? (
                    <p role="alert" className="mt-2 text-sm text-error">
                      {problem}
                    </p>
                  ) : null}
                  <p role="status" className="mt-2 text-sm text-muted-foreground">
                    {notReady === "website" ? NOT_READY : ""}
                  </p>
                </li>
              </ol>
            ) : null}
            <Button type="button" variant="outline" disabled={busy} onClick={() => ask(address)}>
              Remove this address
            </Button>
          </>
        )}
      </section>

      {address && (inUse || settings.emailStarted) ? (
        <section aria-labelledby="email" className={CARD}>
          <h2 id="email" className="text-lg">
            Email from your address
          </h2>
          {emailInUse ? (
            <p className={WORDS}>
              The records were right when they were last checked. Emails sent from here go out from{" "}
              <span className="break-all font-medium text-foreground">noreply@{address}</span>.
            </p>
          ) : !settings.canSendFrom ? (
            <p className={WORDS}>Emails cannot be sent from your own address yet. There is nothing for you to do here for now.</p>
          ) : (
            <>
              <p className={WORDS}>
                {settings.emailStarted
                  ? "Add these records where you added the first one, then check them. Until they are right, emails do not go out from your address."
                  : `Emails sent from here can go out from noreply@${address}. You add a few more records at your domain company first.`}
              </p>
              {settings.emailStarted ? <Records records={settings.emailDnsRecords} /> : null}
              <Button type="button" disabled={busy} variant={open && !inUse ? "outline" : "default"} onClick={() => void pressEmail()}>
                {doing === "email" ? (settings.emailStarted ? "Checking…" : "Getting the records…") : settings.emailStarted ? "Check the email records" : "Show me the records"}
              </Button>
              <p role="status" className="text-sm text-muted-foreground">
                {notReady === "email" ? NOT_READY : ""}
              </p>
            </>
          )}
        </section>
      ) : null}

      <AlertDialog open={asking} onOpenChange={(next) => (next || busy ? undefined : setAsking(false))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="min-w-0 max-w-full break-words">Remove {asked.address}?</AlertDialogTitle>
            <AlertDialogDescription>
              {asked.stops || "It is not in use, so nothing stops working."}{" "}
              {open ? "You can connect it again later, with new records." : "You cannot connect it again here for now."} Any records you added at
              your domain company stay there until you delete them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="outline" disabled={busy}>
              Keep it
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                void removeIt();
              }}
            >
              {busy ? "Removing…" : "Remove it"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

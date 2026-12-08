"use client";

import { use, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { BotChallenge } from "@/components/shared/bot-challenge";

/**
 * The page the footer link in every marketing email opens. Opening it changes
 * nothing; only the Unsubscribe button stops emails, and only the button on
 * the page in the confirmation email starts them again.
 */
export default function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const page = useQuery(api.unsubscribe.lookup, { token });
  const stop = useMutation(api.unsubscribe.stop);
  const [stopping, setStopping] = useState(false);
  const [problem, setProblem] = useState("");

  const handleStop = async () => {
    setStopping(true);
    setProblem("");
    try {
      await stop({ token });
    } catch {
      setProblem("That did not go through. Please press Unsubscribe again.");
    } finally {
      setStopping(false);
    }
  };

  if (page === undefined) return <p role="status" className="text-sm text-muted-foreground">Loading…</p>;

  const unsubscribeButton = (
    <>
      <Button className="mt-5" onClick={() => void handleStop()} disabled={stopping}>
        {stopping ? "Unsubscribing…" : "Unsubscribe"}
      </Button>
      {problem ? <p role="alert" className="mt-3 text-sm text-error">{problem}</p> : null}
    </>
  );

  switch (page.state) {
    case "invalid":
      return <Message title="This link did not work">Open it again from the unsubscribe link at the bottom of the email.</Message>;
    case "moved":
      return (
        <Message title="Nothing was changed">
          This link is for an address that is no longer on file. Nothing was changed.
          {page.contactEmail ? <> If you still get emails from {page.orgName}, write to <WriteTo email={page.contactEmail} />.</> : null}
        </Message>
      );
    case "subscribed":
      return (
        <>
          <Message title={`Unsubscribe from ${page.orgName}`}>
            Stop newsletters and other marketing emails from {page.orgName} to {page.address}?
          </Message>
          {unsubscribeButton}
          <p className="mt-3 text-xs leading-5 text-muted-foreground">This lasts until you ask to get them again.</p>
        </>
      );
    case "spam":
      return (
        <Message title="You are unsubscribed">
          {page.fromThisAddress
            ? `You reported one of these emails as spam, so ${page.orgName} cannot email this address.`
            : `An email address on your record with ${page.orgName} was reported as spam, so ${page.orgName} cannot email you.`}
        </Message>
      );
    case "agent":
      return page.linkOnTop ? (
        <Message title="You are unsubscribed">
          {page.orgName} had also stopped these emails, so they cannot be switched back on from here. If you want them again,
          contact {page.orgName}
          {page.contactEmail ? <> at <WriteTo email={page.contactEmail} /></> : null}: they can send you an email with a
          button to confirm.
        </Message>
      ) : (
        <>
          <Message title="These emails are already stopped">
            {page.orgName} has already stopped these emails. If you unsubscribe here as well, they can only start again
            when you confirm from your email.
          </Message>
          {unsubscribeButton}
        </>
      );
    case "unsubscribed":
      return (
        <>
          <Message title="You are unsubscribed">
            {page.orgName} will not send marketing emails to {page.address}.
          </Message>
          {page.canAskAgain ? (
            page.againWorks && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ? (
              <EmailMeAgain token={token} orgName={page.orgName} />
            ) : (
              // Not set up on this server: a calm line, not a warning under the success message or a dead button.
              <section className="mt-8 border-t border-border pt-6">
                <h2 className="text-lg text-primary">Changed your mind?</h2>
                <p className="mt-2 text-sm text-on-surface-variant">
                  Getting these emails again by link is not available right now. To get them again, contact {page.orgName}.
                </p>
              </section>
            )
          ) : null}
        </>
      );
  }
}

function WriteTo({ email }: { email: string }) {
  return (
    <a className="font-medium text-primary underline" href={`mailto:${email}`}>
      {email}
    </a>
  );
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <h1 className="text-2xl text-primary">{title}</h1>
      <p className="mt-3 text-sm leading-6 text-on-surface-variant">{children}</p>
    </>
  );
}

/** Changed their mind: one email with a link to a page whose button switches emails back on. */
function EmailMeAgain({ token, orgName }: { token: string; orgName: string }) {
  const requestAgain = useAction(api.unsubscribeActions.requestAgain);
  const [challenge, setChallenge] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [website, setWebsite] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSending(true);
    try {
      setResult(await requestAgain({ token, challenge, website: website || undefined }));
    } catch {
      setResult({ ok: false, message: "That did not go through. Please try again." });
    } finally {
      setSending(false);
      setChallenge("");
      setAttempt((value) => value + 1);
    }
  };

  return (
    <form className="mt-8 border-t border-border pt-6" onSubmit={(event) => void handleSubmit(event)}>
      <h2 className="text-lg text-primary">Changed your mind?</h2>
      <p className="mt-2 text-sm text-on-surface-variant">
        We will email you a link. Press the button on its page to get {orgName}&apos;s emails again.
      </p>
      {/* People never see or fill this; automated form fillers do. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="again-website">Leave this empty</label>
        <input id="again-website" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} />
      </div>
      <div className="mt-4">
        <BotChallenge action="email-again" onToken={setChallenge} resetKey={attempt} />
      </div>
      <Button type="submit" variant="outline" className="mt-4" disabled={sending || !challenge}>
        {sending ? "Sending…" : "Email me again"}
      </Button>
      {result ? (
        <p role="status" className={`mt-3 text-sm ${result.ok ? "text-on-surface-variant" : "text-error"}`}>
          {result.message}
        </p>
      ) : null}
    </form>
  );
}

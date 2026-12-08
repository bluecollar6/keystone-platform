"use client";

import { use, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";

/**
 * The page the confirmation email links to. Opening it changes nothing (mail
 * scanners open every link); the person's press of "Email me again" is the consent.
 */
export default function EmailAgainPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const page = useQuery(api.unsubscribe.lookupAgain, { token });
  const confirmAgain = useMutation(api.unsubscribe.confirmAgain);
  const [pressing, setPressing] = useState(false);
  const [done, setDone] = useState<"restarted" | "invalid" | "expired" | "moved" | "used" | null>(null);
  const [problem, setProblem] = useState("");

  const handleConfirm = async () => {
    setPressing(true);
    setProblem("");
    try {
      setDone(await confirmAgain({ token }));
    } catch {
      setProblem("That did not go through. Please press Email me again once more.");
    } finally {
      setPressing(false);
    }
  };

  if (done === "restarted" && page && "orgName" in page) {
    return <Message title="You will get emails again">{page.orgName} can send you marketing emails again.</Message>;
  }
  if (page === undefined) return <p role="status" className="text-sm text-muted-foreground">Loading…</p>;

  switch (page.state) {
    case "invalid":
      return <Message title="This link is not complete">Open it again from the email. Nothing was changed.</Message>;
    case "expired":
      return (
        <Message title="This link has expired">
          Nothing was changed. Use the unsubscribe link at the bottom of any email from {page.orgName} to ask again.
        </Message>
      );
    case "moved":
      return <Message title="Nothing was changed">This link is for an address that is no longer on file. Nothing was changed.</Message>;
    case "used":
      return (
        <Message title="Nothing was changed">
          This link has already been used, or your emails from {page.orgName} were changed since it was sent.
        </Message>
      );
    case "ready":
      return (
        <>
          <Message title={`Get emails from ${page.orgName} again?`}>
            Press the button to get marketing emails from {page.orgName} at {page.address} again.
          </Message>
          <Button className="mt-5" onClick={() => void handleConfirm()} disabled={pressing}>
            {pressing ? "Saving…" : "Email me again"}
          </Button>
          {problem ? <p role="alert" className="mt-3 text-sm text-error">{problem}</p> : null}
        </>
      );
  }
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <h1 className="text-2xl text-primary">{title}</h1>
      <p className="mt-3 text-sm leading-6 text-on-surface-variant">{children}</p>
    </>
  );
}

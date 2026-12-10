"use client";

import { useEffect, useRef, useState } from "react";
import { useOrganizationList } from "@clerk/nextjs";
import { Button } from "@/components/ui/button";
import { openPage } from "@/lib/open-page";

const LISTS = { userMemberships: { infinite: true, pageSize: 50 }, userInvitations: { infinite: true, pageSize: 50 } } as const;
/** How long the sign-in service is waited for before the person is given a way on. */
const ANSWER_MS = 10_000;

/**
 * Shown to someone signed in with no workspace open, before they are ever offered a new one: the workspace they
 * belong to opens by itself, one they are invited to can be joined, and with several they pick. `onNew` runs when
 * there is nothing to open or join, or they would rather start their own; `onOpening` just before one is opened.
 */
export function WorkspaceChoice({ onNew, onOpening }: { onNew: () => void; onOpening: () => void }) {
  const { isLoaded, setActive, userMemberships, userInvitations } = useOrganizationList(LISTS);
  /** The one being joined or opened. */
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const [waitedOut, setWaitedOut] = useState(false);
  const started = useRef(false);
  const joined = useRef(new Set<string>());

  const failed = Boolean(isLoaded && (userMemberships.isError || userInvitations.isError));
  const ready = Boolean(isLoaded && !failed && !userMemberships.isLoading && !userInvitations.isLoading);
  const mine = ready ? (userMemberships.data ?? []) : [];
  const invited = ready ? (userInvitations.data ?? []) : [];
  const nothing = ready && mine.length === 0 && invited.length === 0;
  const only = ready && mine.length === 1 && invited.length === 0 ? mine[0].organization.id : null;

  // The sign-in service may never answer. An answer that still comes later is used as usual.
  const waiting = !ready && !failed;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setWaitedOut(true), ANSWER_MS);
    return () => clearTimeout(timer);
  }, [waiting]);

  async function go(id: string, accept?: () => Promise<unknown>) {
    onOpening();
    try {
      // Joined already, when only the opening failed: an invitation is accepted once.
      if (accept && !joined.current.has(id)) {
        await accept();
        joined.current.add(id);
      }
      await setActive?.({ organization: id });
    } catch {
      setProblem("The workspace could not be opened. Please try again.");
      setBusy(null);
    }
  }
  function open(id: string, accept?: () => Promise<unknown>) {
    setBusy(id);
    setProblem("");
    void go(id, accept);
  }
  // Decided once, when the lists arrive: nothing to choose between is not a question.
  useEffect(() => {
    if (started.current || !(nothing || only)) return;
    started.current = true;
    if (nothing) onNew();
    else if (only) void Promise.resolve(only).then((id) => go(id));
  });

  if (failed || (waiting && waitedOut)) {
    // With no answer at all, asking again would only wait behind the same question: the page is loaded afresh.
    const again = () => (failed ? void Promise.all([userMemberships.revalidate?.(), userInvitations.revalidate?.()]) : openPage(window.location.pathname));
    return (
      <div className="mx-auto max-w-lg space-y-4 p-6">
        <p role="alert">We could not check whether you already have a workspace, or have been invited to one.</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={again}>Try again</Button>
          <Button variant="outline" onClick={onNew}>Start a new workspace</Button>
        </div>
      </div>
    );
  }
  if (!ready || nothing || (only && !problem)) return <p role="status" className="p-6">Loading your workspace…</p>;
  return (
    <div className="mx-auto max-w-lg space-y-5 p-6">
      <h1 className="text-2xl">{invited.length > 0 ? "You have been invited" : "Choose a workspace"}</h1>
      <ul className="space-y-3">
        {invited.map((one) => (
          <li key={one.id}>
            <Button className="h-auto min-h-10 w-full whitespace-normal py-2" disabled={busy !== null} onClick={() => open(one.publicOrganizationData.id, () => one.accept())}>
              {busy === one.publicOrganizationData.id ? "Joining…" : `Join ${one.publicOrganizationData.name}`}
            </Button>
          </li>
        ))}
        {mine.map((one) => (
          <li key={one.id}>
            <Button variant="outline" className="h-auto min-h-10 w-full whitespace-normal py-2" disabled={busy !== null} onClick={() => open(one.organization.id)}>
              {busy === one.organization.id ? "Opening…" : `Open ${one.organization.name}`}
            </Button>
          </li>
        ))}
      </ul>
      {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
      <Button variant="ghost" disabled={busy !== null} onClick={onNew}>Start a new workspace instead</Button>
    </div>
  );
}

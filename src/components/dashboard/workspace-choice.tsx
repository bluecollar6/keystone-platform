"use client";

import { useEffect, useRef, useState } from "react";
import { useClerk, useUser } from "@clerk/nextjs";
import { Button } from "@/components/ui/button";
import { WaitingState } from "@/components/shared/waiting-state";
import { reloadPage } from "@/lib/open-page";

/** How long the sign-in service is waited for before the person is given a way on. */
const ANSWER_MS = 10_000;

type SignedInUser = NonNullable<ReturnType<typeof useUser>["user"]>;
type Membership = Awaited<ReturnType<SignedInUser["getOrganizationMemberships"]>>["data"][number];
type Invitation = Awaited<ReturnType<SignedInUser["getOrganizationInvitations"]>>["data"][number];
/** What the sign-in service said. Null: it has not answered. */
type Answer<T> = T[] | "failed" | null;

/**
 * The workspaces a person belongs to and is invited to, asked for directly. Not through Clerk's own list hook: while
 * the browser is offline that says "not loading, no error, nothing there", the same as for someone who has none, and
 * an owner would be sent to make a second workspace. Asked directly, it answers with a list, or fails, or neither.
 *
 * Both requests do fail offline and on an error in clerk-js 6 (read in 6.50.2, which loads at run time and so can
 * change under us). An older one answered "none" there, so an empty list of workspaces is checked against the one
 * that came with the sign-in itself: an entry there means they have one.
 */
function useMyWorkspaces() {
  const clerk = useClerk();
  const userId = useUser().user?.id;
  const [attempt, setAttempt] = useState(0);
  // Each with whose it is: what was said about one person is never used for the next.
  const [mine, setMine] = useState<{ of?: string; answer: Answer<Membership> }>({ answer: null });
  const [invited, setInvited] = useState<{ of?: string; answer: Answer<Invitation> }>({ answer: null });

  useEffect(() => {
    const user = clerk.user;
    if (!userId || !user) return;
    let current = true;
    const take = <T,>(asked: Promise<{ data: T[] }>, keep: (kept: { of: string; answer: Answer<T> }) => void, known: () => T[] = () => []) =>
      void asked.then(
        (said) => {
          if (!current) return;
          const list = Array.isArray(said?.data) ? said.data : null;
          keep({ of: userId, answer: list === null ? "failed" : list.length > 0 ? list : known() });
        },
        () => current && keep({ of: userId, answer: "failed" }),
      );
    take(user.getOrganizationMemberships({ pageSize: 50 }), setMine, () => clerk.user?.organizationMemberships ?? []);
    take(user.getOrganizationInvitations({ pageSize: 50, status: "pending" }), setInvited);
    return () => {
      current = false;
    };
  }, [clerk, userId, attempt]);

  const askAgain = () => {
    setMine({ answer: null });
    setInvited({ answer: null });
    setAttempt((one) => one + 1);
  };
  return {
    mine: mine.of === userId ? mine.answer : null,
    invited: invited.of === userId ? invited.answer : null,
    askAgain,
    open: (id: string) => clerk.setActive({ organization: id }),
  };
}

const rows = <T,>(answer: Answer<T>): T[] => (Array.isArray(answer) ? answer : []);
const none = <T,>(answer: Answer<T>) => Array.isArray(answer) && answer.length === 0;

/**
 * Shown to someone signed in with no workspace open, before they are ever offered a new one: the workspace they
 * belong to opens by itself, one they are invited to can be joined, and with several they pick. `onNew` runs when
 * there is nothing to open or join, or they would rather start their own; `onOpening` just before one is opened.
 */
export function WorkspaceChoice({ onNew, onOpening }: { onNew: () => void; onOpening: () => void }) {
  const { mine, invited, askAgain, open: openWorkspace } = useMyWorkspaces();
  /** The one being joined or opened. */
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const [waitedOut, setWaitedOut] = useState(false);
  const started = useRef(false);
  const joined = useRef(new Set<string>());

  // The invitations alone failing says nothing until their workspaces have answered: those are still waited for.
  const failed = mine === "failed" || (invited === "failed" && mine !== null);
  const ready = Array.isArray(mine) && Array.isArray(invited);
  const nothing = none(mine) && none(invited);
  const [first] = rows(mine);
  const only = rows(mine).length === 1 && none(invited) ? first.organization.id : null;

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
      await openWorkspace(id);
    } catch {
      setProblem("The workspace could not be opened. Please try again.");
      setBusy(null);
    }
  }
  function open(id: string, accept?: () => Promise<unknown>) {
    // Their own press decides: an answer that comes after it opens nothing else.
    started.current = true;
    setBusy(id);
    setProblem("");
    void go(id, accept);
  }
  // Decided once, when both answers are in: nothing to choose between is not a question.
  useEffect(() => {
    if (started.current || !(nothing || only)) return;
    started.current = true;
    if (nothing) onNew();
    else if (only) void Promise.resolve(only).then((id) => go(id));
  });

  const stuck = failed || (waiting && waitedOut);
  // After a failure it is asked again. With no answer at all that would only wait behind the same question, so the
  // page is loaded afresh, at the address it has.
  const again = () => {
    if (!failed) return reloadPage();
    // As if just arrived: what they pressed before, and what came of it, no longer decides.
    started.current = false;
    setProblem("");
    setWaitedOut(false);
    askAgain();
  };
  if (stuck && rows(mine).length === 0) {
    // Only someone known to have none is offered a new one: an owner who is still being waited for must not make a second.
    const hasNone = none(mine);
    return (
      <div className="mx-auto max-w-lg space-y-4 p-6">
        <p role="alert">
          {hasNone
            ? "We could not check whether you have been invited to a workspace."
            : "We could not check whether you already have a workspace, or have been invited to one. If you already have a workspace, press Try again."}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={again}>Try again</Button>
          {hasNone ? <Button variant="outline" onClick={onNew}>Start a new workspace</Button> : null}
        </div>
      </div>
    );
  }
  if (!(ready || stuck) || nothing || (only && !problem)) return <WaitingState>Loading your workspace…</WaitingState>;
  return (
    <div className="mx-auto max-w-lg space-y-5 p-6">
      <h1 className="text-2xl">{rows(invited).length > 0 ? "You have been invited" : "Choose a workspace"}</h1>
      <ul className="space-y-3">
        {rows(invited).map((one) => (
          <li key={one.id}>
            <Button className="h-auto min-h-10 w-full whitespace-normal py-2" disabled={busy !== null} onClick={() => open(one.publicOrganizationData.id, () => one.accept())}>
              {busy === one.publicOrganizationData.id ? "Joining…" : `Join ${one.publicOrganizationData.name}`}
            </Button>
          </li>
        ))}
        {rows(mine).map((one) => (
          <li key={one.id}>
            <Button variant="outline" className="h-auto min-h-10 w-full whitespace-normal py-2" disabled={busy !== null} onClick={() => open(one.organization.id)}>
              {busy === one.organization.id ? "Opening…" : `Open ${one.organization.name}`}
            </Button>
          </li>
        ))}
      </ul>
      {stuck ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p id="invited-unknown" role="status" className="text-sm text-muted-foreground">We could not check whether you have been invited to another one.</p>
          <Button variant="outline" size="sm" aria-describedby="invited-unknown" disabled={busy !== null} onClick={again}>Try again</Button>
        </div>
      ) : null}
      {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
      <Button variant="ghost" disabled={busy !== null} onClick={onNew}>Start a new workspace instead</Button>
    </div>
  );
}

"use client";

import { useRef, useState } from "react";
import { useOrganizationList, useUser } from "@clerk/nextjs";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { forgetContactLists } from "@/lib/contact-list-memory";
import { openPage } from "@/lib/open-page";
import { forgetPersonalizeDrafts, readPersonalizeDraft } from "@/lib/personalize-drafts";
import { api } from "../../../convex/_generated/api";
import { OWNS_THE_MOST } from "../../../convex/lib/team";

const LISTS = { userMemberships: { infinite: true, pageSize: 50 } } as const;

/**
 * Settings, Team: the way to the other workspaces a person belongs to, and, in someone else's, to start their own.
 * Signing in opens a person's one workspace without asking, so this is the only place to do either. A workspace opens
 * with a full page load: nothing of the one being left stays on the screen or in memory.
 */
export function OtherWorkspaces({ here, owns }: { here: { id: string; name: string } | null; owns: boolean }) {
  const { user } = useUser();
  const { isLoaded, setActive, createOrganization, userMemberships } = useOrganizationList(LISTS);
  const mayOwnMore = useAuthedQuery(api.organizations.canStartWorkspace, owns ? "skip" : {}) as boolean | undefined;
  const unfinishedIds = useAuthedQuery(api.organizations.unfinishedWorkspaces, {}) as string[] | undefined;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [asking, setAsking] = useState(false);
  /** The new one, once made: trying again opens it and never makes a second. */
  const made = useRef<string | null>(null);

  if (!isLoaded || !here) return null;
  const others = (userMemberships.data ?? []).filter((one) => one.organization.id !== here.id);
  // Their own, made but never set up: finished first, before another is offered.
  const unfinished = others.filter((one) => unfinishedIds?.includes(one.organization.id));
  // Nothing is offered until the server has said whether they may own another, and whether one is waiting.
  const canStart =
    !owns && user?.createOrganizationEnabled !== false && mayOwnMore !== undefined && unfinishedIds !== undefined && unfinished.length === 0;
  if (others.length === 0 && !canStart && !userMemberships.isError) return null;
  // Kept for the person, not the workspace: it would turn up as unsaved changes to their style in the other one.
  const unsaved = Boolean(user && readPersonalizeDraft(user.id));

  async function open(id: string, page: string) {
    await setActive?.({ organization: id });
    forgetContactLists();
    forgetPersonalizeDrafts();
    openPage(page);
  }
  async function go(id: string, page: string) {
    setBusy(true);
    setProblem("");
    try {
      await open(id, page);
    } catch {
      setProblem("The workspace could not be opened. Please try again.");
      setBusy(false);
    }
  }
  async function start() {
    setBusy(true);
    setProblem("");
    const name = user?.fullName?.trim();
    try {
      // Named as sign-up names one.
      made.current ??= (await createOrganization?.({ name: name ? `${name}'s Real Estate` : "My Real Estate" }))?.id ?? null;
      if (!made.current) throw new Error("Not made");
      await open(made.current, "/dashboard/onboarding");
    } catch {
      setProblem(made.current ? "Your workspace was made but could not be opened. Please try again." : "Your workspace could not be started. Please try again.");
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="other-workspaces" className="space-y-4">
      <h4 id="other-workspaces" className="font-display text-lg">{others.length > 0 || !canStart ? "Your other workspaces" : "A workspace of your own"}</h4>
      {unsaved ? (
        <p className="text-sm leading-6 text-muted-foreground">
          You have changes in Personalize that are not saved. Save them first: opening another workspace clears them.
        </p>
      ) : null}
      {userMemberships.isError ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm">Your other workspaces could not be loaded.</p>
          <Button size="sm" variant="outline" onClick={() => void userMemberships.revalidate?.()}>Try again</Button>
        </div>
      ) : null}
      {unfinished.length > 0 ? (
        <p className="text-sm leading-6 text-muted-foreground">
          You started a workspace of your own and have not finished setting it up. You carry on where you stopped.
        </p>
      ) : null}
      {others.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {others.map((one) => {
            const { id, name } = one.organization;
            const toFinish = unfinished.includes(one);
            return (
              <li key={id}>
                <Button
                  variant="outline"
                  className="h-auto min-h-10 whitespace-normal py-2"
                  disabled={busy}
                  onClick={() => void go(id, toFinish ? "/dashboard/onboarding" : "/dashboard")}
                >
                  {toFinish ? `Finish setting up ${name}` : `Open ${name}`}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {canStart && !mayOwnMore ? <p className="text-sm leading-6 text-muted-foreground">{OWNS_THE_MOST}</p> : null}
      {canStart && mayOwnMore ? (
        <div className="space-y-2">
          <p className="text-sm leading-6 text-muted-foreground">
            This workspace belongs to someone else. You can start one of your own, with its own contacts, houses and team.
          </p>
          <Button variant="outline" disabled={busy} onClick={() => setAsking(true)}>Start a new workspace</Button>
        </div>
      ) : null}
      {problem && !asking ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}

      <AlertDialog open={asking} onOpenChange={(next) => (next || busy ? undefined : setAsking(false))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Start a workspace of your own?</AlertDialogTitle>
            <AlertDialogDescription>
              It starts empty, with its own 14-day free trial, and nothing from {here.name} is copied into it. You stay in {here.name} and can go back to it from Settings, Team.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
          <AlertDialogFooter>
            <AlertDialogCancel variant="outline" disabled={busy}>Cancel</AlertDialogCancel>
            <Button disabled={busy} onClick={() => void start()}>{busy ? "Starting…" : "Start my workspace"}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

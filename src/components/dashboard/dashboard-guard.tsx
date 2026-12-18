"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useConvexAuth, useQuery } from "convex/react";
import { useAuth } from "@clerk/nextjs";
import { ProblemCard, WaitingState } from "@/components/shared/waiting-state";
import { forgetContactLists } from "@/lib/contact-list-memory";
import { forgetNetSheetDrafts } from "@/lib/net-sheet-drafts";
import { forgetOfferDrafts } from "@/lib/offer-drafts";
import { forgetShowingDrafts } from "@/lib/showing-drafts";
import { forgetOpenHouseDrafts } from "@/lib/open-house-drafts";
import { forgetPersonalizeDrafts } from "@/lib/personalize-drafts";
import { forgetCampaignDrafts } from "@/lib/campaign-drafts";
import { WorkspaceChoice } from "@/components/dashboard/workspace-choice";
import { api } from "../../../convex/_generated/api";

const ONBOARDING_PATH = "/dashboard/onboarding";
/** How long a workspace just opened is waited for before onboarding is offered to set it up. */
const SETTLE_MS = 10_000;

/**
 * Gate the dashboard tree on a fully-bootstrapped tenant. Holds
 * rendering until the org query resolves, then redirects to
 * /dashboard/onboarding when the Convex org row is missing so
 * `bootstrapFromIdentity` can run before any tenant query fires.
 * Once a row exists, the workspace's owner is sent to the welcome
 * question until they have answered it; everyone else goes straight in.
 */
export function DashboardGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { isAuthenticated, isLoading } = useConvexAuth();
  // Signing out, on any dashboard page, forgets the Contacts list's remembered searches and any unsaved net sheet
  // figures, offer terms, showing details, Personalize changes or campaign not made yet kept in this tab.
  const { isSignedIn, userId, orgId } = useAuth();
  useEffect(() => {
    if (isSignedIn === false) {
      forgetContactLists();
      forgetNetSheetDrafts();
      forgetOfferDrafts();
      forgetShowingDrafts();
      forgetOpenHouseDrafts();
      forgetPersonalizeDrafts();
      forgetCampaignDrafts();
    }
  }, [isSignedIn]);
  const org = useQuery(
    api.organizations.getCurrentOrNull,
    isAuthenticated ? {} : "skip"
  );

  const onboardingActive = pathname === ONBOARDING_PATH;
  const orgResolved = org !== undefined;
  const needsOnboarding = isAuthenticated && orgResolved && org === null;
  // No workspace open: one they belong to or are invited to comes before making a new one. Settled once per person,
  // so making a new one in onboarding is not interrupted.
  const [startsNew, setStartsNew] = useState<string | null>(null);
  const choosing = needsOnboarding && Boolean(userId) && !orgId && startsNew !== userId;
  // Onboarding sets up the owner's own workspace: someone who joined another's goes straight in.
  const notTheirs = onboardingActive && Boolean(org?.ownerId && userId && org.ownerId !== userId);
  // The owner has not answered the welcome question (only answering sets the date): every page sends them to it.
  const owesWelcome = Boolean(org && userId && org.ownerId === userId && org.onboardingCompletedAt === undefined);

  // Just opened one: the server still answers "no workspace" until it has the new sign-in, which takes a moment.
  // Waited for, but not for ever, since a workspace it has never heard of is set up by onboarding.
  const [opening, setOpening] = useState(false);
  const settling = needsOnboarding && !choosing && opening;
  useEffect(() => {
    if (!settling) return;
    const timer = setTimeout(() => setOpening(false), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [settling]);

  useEffect(() => {
    if (needsOnboarding && !choosing && !settling && !onboardingActive) {
      router.replace(ONBOARDING_PATH);
    } else if (owesWelcome && !onboardingActive) {
      router.replace(ONBOARDING_PATH);
    } else if (notTheirs) {
      router.replace("/dashboard");
    }
  }, [needsOnboarding, choosing, settling, onboardingActive, notTheirs, owesWelcome, router]);

  if (choosing && !isLoading) {
    const startNew = () => {
      setOpening(false);
      setStartsNew(userId ?? null);
    };
    return <WorkspaceChoice key={userId} onNew={startNew} onOpening={() => setOpening(true)} />;
  }
  const blocked =
    notTheirs ||
    settling ||
    isLoading ||
    (isAuthenticated && !orgResolved && !onboardingActive) ||
    (needsOnboarding && !onboardingActive) ||
    (owesWelcome && !onboardingActive);
  if (blocked) return <WaitingState>Loading your workspace…</WaitingState>;
  if (!isAuthenticated) return <ProblemCard>Your workspace session could not be verified. Sign out and sign in again; if this continues, check the Clerk integration on the backend.</ProblemCard>;

  return children;
}

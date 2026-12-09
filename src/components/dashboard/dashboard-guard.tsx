"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useConvexAuth, useQuery } from "convex/react";
import { useAuth } from "@clerk/nextjs";
import { forgetContactLists } from "@/lib/contact-list-memory";
import { forgetNetSheetDrafts } from "@/lib/net-sheet-drafts";
import { forgetOfferDrafts } from "@/lib/offer-drafts";
import { forgetShowingDrafts } from "@/lib/showing-drafts";
import { forgetOpenHouseDrafts } from "@/lib/open-house-drafts";
import { forgetPersonalizeDrafts } from "@/lib/personalize-drafts";
import { api } from "../../../convex/_generated/api";

const ONBOARDING_PATH = "/dashboard/onboarding";

/**
 * Gate the dashboard tree on a fully-bootstrapped tenant. Holds
 * rendering until the org query resolves, then redirects to
 * /dashboard/onboarding when the Convex org row is missing so
 * `bootstrapFromIdentity` can run before any tenant query fires.
 * Onboarding completion is not enforced here — once a row exists,
 * the user has dashboard access.
 */
export function DashboardGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { isAuthenticated, isLoading } = useConvexAuth();
  // Signing out, on any dashboard page, forgets the Contacts list's remembered searches and any unsaved net sheet
  // figures, offer terms, showing details or Personalize changes kept in this tab.
  const { isSignedIn } = useAuth();
  useEffect(() => {
    if (isSignedIn === false) {
      forgetContactLists();
      forgetNetSheetDrafts();
      forgetOfferDrafts();
      forgetShowingDrafts();
      forgetOpenHouseDrafts();
      forgetPersonalizeDrafts();
    }
  }, [isSignedIn]);
  const org = useQuery(
    api.organizations.getCurrentOrNull,
    isAuthenticated ? {} : "skip"
  );

  const onboardingActive = pathname === ONBOARDING_PATH;
  const orgResolved = org !== undefined;
  const needsOnboarding = isAuthenticated && orgResolved && org === null;

  useEffect(() => {
    if (needsOnboarding && !onboardingActive) {
      router.replace(ONBOARDING_PATH);
    }
  }, [needsOnboarding, onboardingActive, router]);

  const blocked =
    isLoading ||
    (isAuthenticated && !orgResolved && !onboardingActive) ||
    (needsOnboarding && !onboardingActive);
  if (blocked) return <p role="status" className="p-6">Loading your workspace…</p>;
  if (!isAuthenticated) return <div role="alert" className="p-6">Your workspace session could not be verified. Sign out and sign in again; if this continues, check the Clerk integration on the backend.</div>;

  return children;
}

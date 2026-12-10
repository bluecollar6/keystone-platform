import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DashboardGuard } from "@/components/dashboard/dashboard-guard";
import { DEFAULT_CONTACT_LIST, forgetContactLists, recallContactList, rememberContactList } from "@/lib/contact-list-memory";

const auth = vi.hoisted(() => ({ isSignedIn: true as boolean | undefined }));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ isSignedIn: auth.isSignedIn }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }), usePathname: () => "/dashboard/tasks" }));
vi.mock("convex/react", () => ({
  useConvexAuth: () => ({ isAuthenticated: auth.isSignedIn === true, isLoading: false }),
  useQuery: () => ({ _id: "org" }),
}));
afterEach(() => {
  cleanup();
  forgetContactLists();
  window.sessionStorage.clear();
});

const STORE = "realplatform.contactList.v1";

it("signing out on any dashboard page (here Tasks) forgets the Contacts list's remembered searches in this tab", () => {
  rememberContactList("owner", "k1", { ...DEFAULT_CONTACT_LIST, search: "Wren" });
  expect(window.sessionStorage.getItem(STORE)).toContain("Wren");

  // Signed in, and while Clerk is still loading: nothing is forgotten.
  auth.isSignedIn = true;
  const { rerender } = render(<DashboardGuard><p>Tasks</p></DashboardGuard>);
  auth.isSignedIn = undefined;
  rerender(<DashboardGuard><p>Tasks</p></DashboardGuard>);
  expect(window.sessionStorage.getItem(STORE)).toContain("Wren");

  // Signed out: gone from storage and from memory.
  auth.isSignedIn = false;
  rerender(<DashboardGuard><p>Tasks</p></DashboardGuard>);
  expect(window.sessionStorage.getItem(STORE)).toBeNull();
  expect(recallContactList("owner", "k1")).toBeNull();
});

it("signing out also forgets every unsaved net sheet kept in this tab, and nothing else", () => {
  const draft = JSON.stringify({ priceText: "430,000", rows: [], loaded: null });
  window.sessionStorage.setItem("realplatform.netSheetDraft.v1:owner:p1", draft);
  window.sessionStorage.setItem("realplatform.netSheetDraft.v1:owner:p2", draft);
  window.sessionStorage.setItem("something.else", "kept");
  auth.isSignedIn = true;
  const { rerender } = render(<DashboardGuard><p>Tasks</p></DashboardGuard>);
  expect(window.sessionStorage.getItem("realplatform.netSheetDraft.v1:owner:p1")).toBe(draft);
  auth.isSignedIn = false;
  rerender(<DashboardGuard><p>Tasks</p></DashboardGuard>);
  expect(window.sessionStorage.getItem("realplatform.netSheetDraft.v1:owner:p1")).toBeNull();
  expect(window.sessionStorage.getItem("realplatform.netSheetDraft.v1:owner:p2")).toBeNull();
  expect(window.sessionStorage.getItem("something.else")).toBe("kept");
});

it("signing out also forgets every unsaved offer kept in this tab", () => {
  window.sessionStorage.setItem("realplatform.offerDraft.v1:owner:p1:new", "{}");
  window.sessionStorage.setItem("realplatform.offerDraft.v1:owner:p1:o2", "{}");
  auth.isSignedIn = true;
  const { rerender } = render(<DashboardGuard><p>Tasks</p></DashboardGuard>);
  expect(window.sessionStorage.getItem("realplatform.offerDraft.v1:owner:p1:new")).toBe("{}");
  auth.isSignedIn = false;
  rerender(<DashboardGuard><p>Tasks</p></DashboardGuard>);
  expect(window.sessionStorage.getItem("realplatform.offerDraft.v1:owner:p1:new")).toBeNull();
  expect(window.sessionStorage.getItem("realplatform.offerDraft.v1:owner:p1:o2")).toBeNull();
});

it("signing out also forgets every unsaved showing and the seller update choices kept in this tab", () => {
  window.sessionStorage.setItem("realplatform.showingDraft.v1:owner:p1:new", "{}");
  window.sessionStorage.setItem("realplatform.sellerUpdate.v1:owner:p1", "{}");
  window.sessionStorage.setItem("realplatform.showingDraft.v1:owner:p1:s2", "{}");
  auth.isSignedIn = true;
  const { rerender } = render(<DashboardGuard><p>Tasks</p></DashboardGuard>);
  expect(window.sessionStorage.getItem("realplatform.showingDraft.v1:owner:p1:new")).toBe("{}");
  auth.isSignedIn = false;
  rerender(<DashboardGuard><p>Tasks</p></DashboardGuard>);
  expect(window.sessionStorage.getItem("realplatform.showingDraft.v1:owner:p1:new")).toBeNull();
  expect(window.sessionStorage.getItem("realplatform.showingDraft.v1:owner:p1:s2")).toBeNull();
  expect(window.sessionStorage.getItem("realplatform.sellerUpdate.v1:owner:p1")).toBeNull();
});

it("signing out also forgets the open house visitor half typed in this tab", () => {
  window.sessionStorage.setItem("realplatform.openHouseDraft.v1:owner:p1", "{}");
  auth.isSignedIn = true;
  const { rerender } = render(<DashboardGuard><p>Tasks</p></DashboardGuard>);
  expect(window.sessionStorage.getItem("realplatform.openHouseDraft.v1:owner:p1")).toBe("{}");
  auth.isSignedIn = false;
  rerender(<DashboardGuard><p>Tasks</p></DashboardGuard>);
  expect(window.sessionStorage.getItem("realplatform.openHouseDraft.v1:owner:p1")).toBeNull();
});

it("signing out also forgets the campaign not made yet kept in this tab", () => {
  window.sessionStorage.setItem("realplatform.campaignDraft.v1:owner", "{}");
  auth.isSignedIn = true;
  const { rerender } = render(<DashboardGuard><p>Tasks</p></DashboardGuard>);
  expect(window.sessionStorage.getItem("realplatform.campaignDraft.v1:owner")).toBe("{}");
  auth.isSignedIn = false;
  rerender(<DashboardGuard><p>Tasks</p></DashboardGuard>);
  expect(window.sessionStorage.getItem("realplatform.campaignDraft.v1:owner")).toBeNull();
});

it("E-g: signing out also forgets Personalize's unsaved changes kept in this tab, for anyone", () => {
  window.sessionStorage.setItem("realplatform.personalizeDraft.v1:owner", "{}");
  window.sessionStorage.setItem("realplatform.personalizeDraft.v1:someone", "{}");
  auth.isSignedIn = true;
  const { rerender } = render(<DashboardGuard><p>Tasks</p></DashboardGuard>);
  expect(window.sessionStorage.getItem("realplatform.personalizeDraft.v1:owner")).toBe("{}");
  auth.isSignedIn = false;
  rerender(<DashboardGuard><p>Tasks</p></DashboardGuard>);
  expect(window.sessionStorage.getItem("realplatform.personalizeDraft.v1:owner")).toBeNull();
  expect(window.sessionStorage.getItem("realplatform.personalizeDraft.v1:someone")).toBeNull();
});

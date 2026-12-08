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

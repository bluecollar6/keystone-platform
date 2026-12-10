import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import OnboardingPage from "@/app/(dashboard)/dashboard/onboarding/page";

// The full setup (development features on), resumed at the "Import Contacts" step.
vi.mock("@/lib/feature-readiness", () => ({ developmentFeaturesEnabled: true, isFeatureRouteAvailable: () => true, oldPageShown: () => true }));
vi.mock("@clerk/nextjs", () => ({
  useUser: () => ({ isLoaded: true, isSignedIn: true, user: null }),
  useOrganization: () => ({ organization: { name: "Pat's Real Estate" }, isLoaded: true }),
  useOrganizationList: () => ({ isLoaded: true }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("convex/react", () => ({
  useConvexAuth: () => ({ isAuthenticated: true }),
  useQuery: () => ({ _id: "org", onboardingStep: "import", subdomain: "pat" }),
  useMutation: () => vi.fn(),
}));
vi.mock("@/components/dashboard/plan-selection", () => ({ PlanSelection: () => null }));
vi.mock("@/components/dashboard/texting-setup", () => ({ TextingSetup: () => null }));
afterEach(cleanup);

it("the Import Contacts step opens the working import instead of an upload box that does nothing", () => {
  render(<OnboardingPage />);
  expect(screen.getByRole("heading", { name: "Import Your Contacts" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Open the contact import/ })).toHaveAttribute("href", "/dashboard/contacts/import");
  expect(screen.queryByText("Drag and drop a CSV file, or click to browse")).not.toBeInTheDocument();
  // The rest of the step is as it was: Skip and Continue still move on.
  expect(screen.getByRole("button", { name: "Skip" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Continue" })).toBeInTheDocument();
});

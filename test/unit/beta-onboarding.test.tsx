import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import OnboardingPage from "@/app/(dashboard)/dashboard/onboarding/page";
vi.mock("@clerk/nextjs", () => ({
  useUser: () => ({isLoaded:true,isSignedIn:true}),
  useOrganization: () => ({organization:null,isLoaded:true}),
  useOrganizationList: () => ({isLoaded:true}),
}));
vi.mock("next/navigation", () => ({useRouter: () => ({push:vi.fn()})}));
vi.mock("convex/react", () => ({useConvexAuth:()=>({isAuthenticated:true}), useQuery:()=>null, useMutation:()=>vi.fn()}));
afterEach(cleanup);
it("keeps initial setup available without forcing unfinished provider steps or allowing a redirect loop", () => {
  render(<OnboardingPage/>);
  // One question, one button: nothing to postpone, so no way to skip into a redirect loop.
  expect(screen.getByLabelText("Your name")).toBeInTheDocument();
  // A2: no grey text in the box; the example is a line under it.
  expect(screen.getByLabelText("Your name")).not.toHaveAttribute("placeholder");
  expect(document.getElementById(screen.getByLabelText("Your name").getAttribute("aria-describedby") ?? "")?.textContent).toBe("For example: Jane Smith");
  expect(screen.getByRole("button", {name:"Open my workspace"})).toBeInTheDocument();
  expect(screen.queryByRole("button", {name:/later/i})).not.toBeInTheDocument();
  expect(screen.queryByText("License number (optional)")).not.toBeInTheDocument();
  expect(screen.queryByText("Select Plan")).not.toBeInTheDocument();
  expect(screen.queryByText("Connect MLS")).not.toBeInTheDocument();
});

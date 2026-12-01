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
  expect(screen.getByRole("button", {name:"Finish Setup"})).toBeInTheDocument();
  expect(screen.getByRole("button", {name:"Complete Later"})).toBeDisabled();
  expect(screen.queryByText("Select Plan")).not.toBeInTheDocument();
  expect(screen.queryByText("Connect MLS")).not.toBeInTheDocument();
});

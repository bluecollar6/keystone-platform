import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useConvexAuth, useQuery } from "convex/react";
import { ConvexClientProvider } from "@/components/providers/convex-client-provider";
import { api } from "../../convex/_generated/api";

vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ isLoaded: true, isSignedIn: false, getToken: async () => null }) }));
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

function DashboardConsumer() {
  const auth = useConvexAuth();
  useQuery(api.contacts.list, "skip");
  return <p>{auth.isAuthenticated ? "Authenticated" : "Signed out"}</p>;
}

it("mounts real Convex auth and query hooks inside the real Clerk bridge", () => {
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://provider-test.convex.cloud");
  render(<ConvexClientProvider><DashboardConsumer /></ConvexClientProvider>);
  expect(screen.getByText("Signed out")).toBeInTheDocument();
});

it("does not mount dashboard consumers when the backend is unconfigured", () => {
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "");
  render(<ConvexClientProvider><DashboardConsumer /></ConvexClientProvider>);
  expect(screen.getByRole("alert")).toHaveTextContent("Workspace setup is incomplete");
  expect(screen.queryByText("Signed out")).toBeNull();
});

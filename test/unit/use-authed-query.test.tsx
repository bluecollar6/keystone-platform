import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useAuthedQuery } from "@/hooks/use-authed-query";

const mocks = vi.hoisted(() => ({ authenticated: true, query: vi.fn() }));
vi.mock("convex/react", () => ({ useConvexAuth: () => ({ isAuthenticated: mocks.authenticated }), useQuery: (...args: unknown[]) => mocks.query(...args) }));
afterEach(() => { cleanup(); vi.clearAllMocks(); mocks.authenticated = true; });

it("keeps inactive tabs unsubscribed even for authenticated users", () => {
  const { rerender } = renderHook(({ args }) => useAuthedQuery("activity", args), { initialProps: { args: "skip" as Record<string, unknown> | "skip" } });
  expect(mocks.query).toHaveBeenLastCalledWith("activity", "skip");
  rerender({ args: { contactId: "contact-a" } });
  expect(mocks.query).toHaveBeenLastCalledWith("activity", { contactId: "contact-a" });
  mocks.authenticated = false;
  rerender({ args: { contactId: "contact-a" } });
  expect(mocks.query).toHaveBeenLastCalledWith("activity", "skip");
});

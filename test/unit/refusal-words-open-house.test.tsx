import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { OpenHouseSection } from "@/components/dashboard/property-open-house";
import { ONLINE_WORDS, type SignInProperty } from "@/components/dashboard/property-open-house-page";
import type { Id } from "../../convex/_generated/dataModel";
import { REFUSAL_SHAPES, ROLE_WORDS } from "../fixtures/refusal-shapes";

/**
 * Open house: the list (property-open-house), the sign-in page's card (property-open-house-page) and the answer for
 * a visitor who signed in under a contact's details (property-open-house-online). A refusal's own words reach the
 * agent however the backend sends them.
 */
const state = vi.hoisted(() => ({ error: null as Error | null, list: undefined as unknown }));

vi.mock("@/lib/feature-readiness", () => ({ featureOn: (key: string) => key === "openHouseSignIn" }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "agent-1" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useMutation: () => async () => {
    if (state.error) throw state.error;
    return null;
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) =>
    ({
      "openHouseVisits:list": state.list,
      "openHouseSignIn:codeFor": null,
      "organizations:getCurrent": { subdomain: "gulf", customDomain: "gulfhomes.test", customDomainVerified: true },
    })[getFunctionName(ref)],
}));

const NO_VISITORS = { visitors: [], full: false, textingSetUp: false };
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 15, 10, 0) });
  state.list = NO_VISITORS;
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
  state.error = null;
  window.localStorage.clear();
  window.sessionStorage.clear();
});

const house: SignInProperty = { _id: "p1" as Id<"properties">, address: "7 Egret Court", city: "Cape Coral", state: "FL", zip: "33904", stage: "live" };
const agent = { name: "Sam Agent", phone: "239-555-0100", email: "sam@example.com" };
const open = () => {
  window.localStorage.setItem("realplatform.openHouseSheetDate.v1:agent-1:p1", "2026-12-19");
  return render(<OpenHouseSection property={house} agent={agent} canEdit />);
};
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const luis = {
  _id: "v1", visitedOn: "2026-12-12", contactId: "c-ana", name: "Ana Ruiz", sheetName: "Luis Ruiz", email: "ana@example.com", phone: "239-555-0101",
  sheetEmail: null, sheetPhone: "239-555-0177", texting: "notAgreed",
  online: { timeline: null, preApproved: false, emailTicked: false, smsTicked: false, askWho: true },
};
const said = (shown: string, fallback: string) => (shown === "words" ? ROLE_WORDS : fallback);

describe("open house: a refusal says the server's words", () => {
  it.each(REFUSAL_SHAPES)("making the sign-in page, $shape", async ({ error, shown }) => {
    state.error = error(ROLE_WORDS);
    open();
    await press("Make the sign-in page");
    expect(screen.getByRole("alert")).toHaveTextContent(said(shown, ONLINE_WORDS.makeFailed));
  });

  it.each(REFUSAL_SHAPES)("answering who signed in, $shape", async ({ error, shown }) => {
    state.list = { ...NO_VISITORS, visitors: [luis] };
    state.error = error(ROLE_WORDS);
    open();
    await press("Yes, they are Ana Ruiz");
    expect(within(screen.getByRole("listitem")).getByRole("alert")).toHaveTextContent(said(shown, "Your answer could not be saved. Try again."));
  });

  it.each(REFUSAL_SHAPES)("taking a visitor off the list, $shape", async ({ error, shown }) => {
    state.list = { ...NO_VISITORS, visitors: [luis] };
    open();
    await press("Take Luis Ruiz off the list");
    state.error = error(ROLE_WORDS);
    await press("Take off the list");
    expect(toast.error).toHaveBeenCalledWith(said(shown, "The visitor could not be taken off the list. Try again."));
  });
});

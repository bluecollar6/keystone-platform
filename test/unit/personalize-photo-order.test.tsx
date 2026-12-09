import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { PersonalizeForm } from "@/components/dashboard/personalize-form";

const state = vi.hoisted(() => ({
  saved: undefined as unknown,
  calls: [] as { name: string; args: unknown }[],
  results: {} as Record<string, unknown>,
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "user_sam", primaryEmailAddress: { emailAddress: "sam@example.com" } } }) }));
vi.mock("convex/react", () => {
  const call = (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    const name = getFunctionName(ref);
    state.calls.push({ name, args });
    return state.results[name] ?? null;
  };
  return { useMutation: call, useAction: call };
});
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) =>
    getFunctionName(ref) === "personalize:get" ? state.saved : undefined,
}));
// The browser's picture handling is not available in tests; stand in for it.
vi.mock("@/lib/design-image", () => ({
  loadBitmap: async () => null,
  prepareLogo: async () => new Blob(["logo"], { type: "image/png" }),
  prepareHeadshot: async () => new Blob(["face"], { type: "image/jpeg" }),
  preparePastPost: async () => ({ picture: { arrayBuffer: async () => new ArrayBuffer(4) }, colors: new Map() }),
  pictureForPdf: async () => null,
  cropPicture: async () => new Blob(["cut"], { type: "image/png" }),
}));
vi.mock("@/lib/pdf-picture", () => ({ pdfPageToPicture: async () => null }));

function saved(overrides: Record<string, unknown> = {}) {
  return {
    name: "Sam Agent", phone: "239-555-0100", email: "sam@example.com", brokerageName: "Sample Realty",
    licenseNumber: "", website: "", accentColor: "#17403a", secondColor: null, fontStyle: "clean", postLayout: "band",
    logoUrl: null, headshotUrl: null, lookSummary: "",
    look: { configured: true, estimateUsd: 0.15, minPosts: 3, maxPosts: 10 },
    flyerShowPrice: true, flyerSmallPrint: "", writingStyle: null, descriptionLength: "medium", closingLine: "",
    avoidWords: [], hashtags: "", saved: true,
    ...overrides,
  };
}

const called = (name: string) => state.calls.filter((call) => call.name === name).map((call) => call.args);

beforeEach(() => {
  let made = 0;
  URL.createObjectURL = vi.fn(() => `blob:test-${made++}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  // Personalize keeps unsaved changes in the tab: none may carry into the next test.
  window.sessionStorage.clear();
  state.saved = undefined;
  state.calls = [];
  state.results = {};
});

const STANDARD = ["Front of the home", "Entry and hallways", "Living and family rooms", "Kitchen", "Dining",
  "Primary bedroom and bath", "Other bedrooms and baths", "Office, laundry, garage and other rooms",
  "Back of the home, pool and water", "Aerial views, community and floor plans"];
const rows = () =>
  within(screen.getByRole("list", { name: "Usual photo order" }))
    .getAllByRole("listitem")
    .map((item) => item.textContent?.replace(/^\d+/, ""));

describe("the usual photo order on Personalize's Contact line", () => {
  it("shows the standard order, moves a group with the arrows keeping the cursor on them, and puts the standard order back", () => {
    state.saved = saved();
    render(<PersonalizeForm />);
    const block = within(screen.getByRole("group", { name: "Usual photo order" }));
    expect(rows()).toEqual(STANDARD);
    expect(block.getByText("This is the standard order: the way a buyer walks through a house.")).toBeInTheDocument();
    expect(block.getByRole("button", { name: "Move Front of the home up" })).toBeDisabled();
    expect(block.getByRole("button", { name: "Move Aerial views, community and floor plans down" })).toBeDisabled();

    const up = block.getByRole("button", { name: "Move Kitchen up" });
    fireEvent.click(up);
    expect(rows().slice(2, 4)).toEqual(["Kitchen", "Living and family rooms"]);
    expect(document.activeElement).toBe(up);
    fireEvent.click(up);
    fireEvent.click(up);
    // At the top the up arrow is greyed, so the cursor moves to the same row's down arrow.
    expect(rows()[0]).toBe("Kitchen");
    expect(document.activeElement).toBe(block.getByRole("button", { name: "Move Kitchen down" }));

    fireEvent.click(block.getByRole("button", { name: "Use the standard order" }));
    expect(rows()).toEqual(STANDARD);
    expect(block.queryByRole("button", { name: "Use the standard order" })).toBeNull();
  });

  it("starts from the saved order, and the one Save sends it with everything else", async () => {
    const saved_ = ["outside", "front", "entry", "living", "kitchen", "dining", "primary", "bedrooms", "extras", "air"];
    state.saved = saved({ photoOrder: saved_ });
    render(<PersonalizeForm />);
    expect(rows()[0]).toBe("Back of the home, pool and water");
    fireEvent.click(screen.getByRole("button", { name: "Move Front of the home up" }));
    fireEvent.change(screen.getByLabelText("Brokerage"), { target: { value: "Changed Realty" } });
    fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
    await waitFor(() => expect(called("personalize:save")).toHaveLength(1));
    expect(called("personalize:save")[0]).toMatchObject({
      brokerageName: "Changed Realty",
      photoOrder: ["front", "outside", "entry", "living", "kitchen", "dining", "primary", "bedrooms", "extras", "air"],
    });
  });

  it("opens Contact line at the block when sent from a property's Photos", () => {
    state.saved = saved();
    render(<PersonalizeForm show="photo-order" />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Your contact line");
    expect(document.activeElement).toBe(screen.getByRole("group", { name: "Usual photo order" }));
  });

  it("says where the button appears, so nobody hunts for it before reading", () => {
    state.saved = saved();
    render(<PersonalizeForm />);
    expect(
      within(screen.getByRole("group", { name: "Usual photo order" })).getByText(
        /“Put in walkthrough order” appears on a property's photos once they have been read, and follows this list from the top\./,
      ),
    ).toBeInTheDocument();
  });
});

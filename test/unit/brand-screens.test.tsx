import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { PersonalizeForm } from "@/components/dashboard/personalize-form";

const state = vi.hoisted(() => ({
  saved: undefined as unknown,
  calls: [] as { name: string; args: unknown }[],
  results: {} as Record<string, unknown>,
  logo: null as unknown,
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));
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
  preparePastPost: async () => null,
  pictureForPdf: async () => null,
  cropPicture: async () => null,
}));
vi.mock("@/lib/pdf-picture", () => ({ pdfPageToPicture: async () => null }));
// The colours "measured" from the logo; the measuring itself is tested in logo-colors.test.ts.
vi.mock("@/lib/logo-colors", () => ({ measureLogoColours: async () => state.logo }));

function saved(overrides: Record<string, unknown> = {}) {
  return {
    name: "Sam Agent", phone: "239-555-0100", email: "sam@example.com", brokerageName: "Sample Realty",
    licenseNumber: "", website: "", title: "", officePhone: "", officeAddress: "",
    accentColor: "#17403a", secondColor: null, fontStyle: "clean", postLayout: "band",
    logoUrl: null, headshotUrl: null, lookSummary: "",
    look: { configured: true, estimateUsd: 0.15, minPosts: 3, maxPosts: 10 },
    flyerShowPrice: true, flyerSmallPrint: "", writingStyle: null, descriptionLength: "medium", closingLine: "",
    avoidWords: [], hashtags: "", saved: true,
    ...overrides,
  };
}

const FOUND = {
  ok: true,
  site: "janesmith.com",
  details: { phone: "(239) 555-0142", email: "jane@janesmith.com", brokerageName: "Gulf Coast Realty", website: "janesmith.com" },
  colors: ["#1f3a5f", "#c9a24b"],
  logo: { data: new ArrayBuffer(8), contentType: "image/png", from: "page" },
};

const called = (name: string) => state.calls.filter((call) => call.name === name).map((call) => call.args);
const SAVES = ["personalize:fillFromWebsite", "personalize:fillDetails", "personalize:applyColors", "personalize:setDesignImage", "personalize:generateDesignUploadUrl"];

/** A website read that answers only when the test says, so the agent can do things while it is running. */
function slowRead() {
  let answer: (value: unknown) => void = () => undefined;
  state.results["brandWebsiteActions:read"] = new Promise((resolve) => (answer = resolve));
  return (value: unknown) => answer(value);
}
const uploads = () => vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ storageId: "file1" }) })));

async function lookAt(address?: string) {
  if (address !== undefined) fireEvent.change(screen.getByLabelText("Your website address"), { target: { value: address } });
  fireEvent.click(screen.getByRole("button", { name: "Read my website" }));
}

beforeEach(() => {
  let made = 0;
  URL.createObjectURL = vi.fn(() => `blob:test-${made++}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  state.saved = undefined;
  state.calls = [];
  state.results = {};
  state.logo = null;
});

describe("bring in your brand from your website", () => {
  it("offers only what Personalize is missing, and a yes fills it in and keeps it on the next Save", async () => {
    state.saved = saved();
    state.results = {
      "brandWebsiteActions:read": FOUND,
      "personalize:fillFromWebsite": { saved: ["website", "logo", "colours"], kept: [] },
      "personalize:generateDesignUploadUrl": "https://upload.test/1",
    };
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ storageId: "file1" }) })));
    render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    expect(called("brandWebsiteActions:read")).toEqual([{ address: "janesmith.com" }]);

    const popup = within(await screen.findByRole("alertdialog", { name: "Use what is on your website to fill in Personalize?" }));
    // Phone, email and brokerage are already filled in, so they are not offered, and the pop-up says why.
    expect(popup.queryByRole("checkbox", { name: /Phone/ })).toBeNull();
    expect(popup.queryByRole("checkbox", { name: /Email/ })).toBeNull();
    expect(popup.queryByRole("checkbox", { name: /Brokerage/ })).toBeNull();
    expect(popup.getByText(/you already have these, so yours stay: brokerage, phone and email/)).toBeTruthy();
    expect(popup.getByRole("checkbox", { name: /Website:\s*janesmith\.com/ })).toBeChecked();
    expect(popup.getByRole("checkbox", { name: /Your logo/ })).toBeChecked();
    expect(popup.getByRole("checkbox", { name: /Your colours/ })).toBeChecked();
    expect(popup.getByText("Main #1f3a5f, second #c9a24b")).toBeTruthy();
    // Nothing is saved before the yes.
    for (const name of SAVES) expect(called(name)).toEqual([]);

    fireEvent.click(popup.getByRole("button", { name: "Yes, fill them in" }));
    await waitFor(() => expect(called("personalize:fillFromWebsite")).toEqual([{
      details: { website: "janesmith.com" },
      logoStorageId: "file1",
      colors: { accentColor: "#1f3a5f", secondColor: "#c9a24b", replaceStarting: false },
    }]));
    expect(toast.success).toHaveBeenCalledWith("3 things were added to Personalize.");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

    // The form now holds them, so pressing Save keeps them rather than wiping them.
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(called("personalize:save")[0]).toMatchObject({
      website: "janesmith.com", accentColor: "#1f3a5f", secondColor: "#c9a24b", phone: "239-555-0100",
    }));
  });

  it("changes nothing when the agent says no", async () => {
    state.saved = saved({ phone: "", brokerageName: "" });
    state.results = { "brandWebsiteActions:read": FOUND };
    render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    const popup = within(await screen.findByRole("alertdialog"));
    expect(popup.getByRole("checkbox", { name: /Phone:\s*\(239\) 555-0142/ })).toBeTruthy();
    expect(popup.getByRole("checkbox", { name: /Brokerage:\s*Gulf Coast Realty/ })).toBeTruthy();
    fireEvent.click(popup.getByRole("button", { name: "No thanks" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByText("Nothing was changed.")).toBeTruthy();
    for (const name of SAVES) expect(called(name)).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Contact line" }));
    expect((screen.getByLabelText("Phone") as HTMLInputElement).value).toBe("");
  });

  it("starts the share picture unticked, and names what was not found", async () => {
    state.saved = saved({ email: "" });
    state.results = {
      "brandWebsiteActions:read": { ...FOUND, details: { email: "jane@janesmith.com" }, colors: [], logo: { ...FOUND.logo, from: "share" } },
    };
    render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    const popup = within(await screen.findByRole("alertdialog"));
    expect(popup.getByRole("checkbox", { name: /Your logo/ })).not.toBeChecked();
    expect(popup.getByText(/It may not be your logo/)).toBeTruthy();
    expect(popup.getByText("Not found on your website: colours, brokerage name and phone.")).toBeTruthy();
  });

  it("says so plainly when the website has nothing to bring in, with no pop-up", async () => {
    state.saved = saved({ website: "janesmith.com" });
    state.results = { "brandWebsiteActions:read": { ok: true, site: "janesmith.com", details: { website: "janesmith.com" }, colors: [], logo: null } };
    render(<PersonalizeForm show="design" />);
    // The address Personalize already knows is filled in, so one press is enough.
    expect((screen.getByLabelText("Your website address") as HTMLInputElement).value).toBe("janesmith.com");
    await lookAt();
    expect(await screen.findByText(/No logo, colours, phone, email or brokerage name could be found on janesmith\.com/)).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("shows the server's refusal in plain words", async () => {
    state.saved = saved();
    state.results = { "brandWebsiteActions:read": { ok: false, message: "Leave out the number after the colon in the address." } };
    render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com:8080");
    expect((await screen.findByRole("alert")).textContent).toBe("Leave out the number after the colon in the address.");
  });

  it("can be reached from the contact line", async () => {
    state.saved = saved();
    render(<PersonalizeForm />);
    fireEvent.click(screen.getByRole("button", { name: "Have a website? Fill these in from it" }));
    expect(screen.getByRole("heading", { name: "Design: one look for everything" })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Your website address")));
  });
});

describe("nothing the agent fills in is replaced", () => {
  it("does not offer a phone the agent typed while the website was being read", async () => {
    state.saved = saved({ phone: "" });
    const answer = slowRead();
    render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    await screen.findByText("This usually takes a few seconds.");
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0199" } });
    answer(FOUND);
    const popup = within(await screen.findByRole("alertdialog"));
    expect(popup.queryByRole("checkbox", { name: /Phone/ })).toBeNull();
    expect(popup.getByText(/so yours stay: .*phone/)).toBeTruthy();
  });

  it("does not offer colours the agent picked while the website was being read", async () => {
    state.saved = saved();
    const answer = slowRead();
    render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    await screen.findByText("This usually takes a few seconds.");
    fireEvent.click(screen.getByRole("radio", { name: /Burgundy/ }));
    answer(FOUND);
    const popup = within(await screen.findByRole("alertdialog"));
    expect(popup.queryByRole("checkbox", { name: /Your colours/ })).toBeNull();
    expect(popup.getByText(/so yours stay: .*colours/)).toBeTruthy();
  });

  it("does not offer or upload a logo when one was added while the website was being read", async () => {
    state.saved = saved();
    const answer = slowRead();
    const view = render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    await screen.findByText("This usually takes a few seconds.");
    state.saved = saved({ logoUrl: "https://files.test/new-logo.png" });
    view.rerender(<PersonalizeForm show="design" />);
    answer(FOUND);
    const popup = within(await screen.findByRole("alertdialog"));
    expect(popup.queryByRole("checkbox", { name: /Your logo/ })).toBeNull();
  });

  it("checks again on a yes: a logo or colour added since the pop-up opened is kept, and what the server kept is named", async () => {
    state.saved = saved();
    state.results = {
      "brandWebsiteActions:read": FOUND,
      // Another tab saved a website meanwhile, so the server keeps that one.
      "personalize:fillFromWebsite": { saved: [], kept: ["website"] },
    };
    uploads();
    const view = render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    const popup = within(await screen.findByRole("alertdialog"));
    expect(popup.getByRole("checkbox", { name: /Your logo/ })).toBeChecked();
    state.saved = saved({ logoUrl: "https://files.test/other-tab.png" });
    view.rerender(<PersonalizeForm show="design" />);
    fireEvent.click(popup.getByRole("button", { name: "Yes, fill them in" }));
    await waitFor(() => expect(called("personalize:fillFromWebsite")).toHaveLength(1));
    // The logo is not uploaded at all; the details and colours go to the server, which fills only what is still empty.
    expect(called("personalize:generateDesignUploadUrl")).toEqual([]);
    expect(called("personalize:fillFromWebsite")[0]).not.toHaveProperty("logoStorageId");
    expect(await screen.findByText("Nothing was changed. Already filled in, so left as you have it: logo and website.")).toBeTruthy();
  });

  it("offers website colours unticked, and says why, when the starting green was saved", async () => {
    state.saved = saved({ colorsSaved: true });
    state.results = { "brandWebsiteActions:read": FOUND, "personalize:fillFromWebsite": { saved: ["colours"], kept: [] } };
    render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    const popup = within(await screen.findByRole("alertdialog"));
    const colours = popup.getByRole("checkbox", { name: /Your colours/ });
    expect(colours).not.toBeChecked();
    expect(popup.getByText(/Personalize has the starting deep green saved; tick this only to use your website's colours instead/)).toBeTruthy();
    fireEvent.click(colours);
    for (const name of ["Website", "Your logo"]) fireEvent.click(popup.getByRole("checkbox", { name: new RegExp(name) }));
    fireEvent.click(popup.getByRole("button", { name: "Yes, fill them in" }));
    await waitFor(() => expect(called("personalize:fillFromWebsite")).toEqual([{
      details: {}, colors: { accentColor: "#1f3a5f", secondColor: "#c9a24b", replaceStarting: true },
    }]));
  });
});

describe("use my logo's colours", () => {
  it("offers the two colours measured from a colourful logo, and saves them only on a yes", async () => {
    state.saved = saved({ logoUrl: "https://files.test/logo.png" });
    state.logo = { main: "#7a1f2b", second: "#c9a24b" };
    render(<PersonalizeForm show="design" />);
    const offer = within(await screen.findByRole("region", { name: "The colours in your logo" }));
    expect(offer.getByText("#7a1f2b")).toBeTruthy();
    expect(offer.getByText("#c9a24b")).toBeTruthy();
    expect(called("personalize:applyColors")).toEqual([]);
    fireEvent.click(offer.getByRole("button", { name: "Use my logo's colours" }));
    await waitFor(() => expect(called("personalize:applyColors")).toEqual([{ accentColor: "#7a1f2b", secondColor: "#c9a24b" }]));
    await waitFor(() => expect((screen.getByLabelText("Your own main colour") as HTMLInputElement).value).toBe("#7a1f2b"));
    expect(screen.getByText("Your colours match your logo.")).toBeTruthy();
  });

  it("keeps the agent's colours when they say so", async () => {
    state.saved = saved({ logoUrl: "https://files.test/logo.png" });
    state.logo = { main: "#7a1f2b", second: null };
    render(<PersonalizeForm show="design" />);
    const offer = within(await screen.findByRole("region", { name: "The colours in your logo" }));
    expect(offer.getByText("Same as the main colour")).toBeTruthy();
    fireEvent.click(offer.getByRole("button", { name: "Keep my colours" }));
    expect(screen.queryByRole("region", { name: "The colours in your logo" })).toBeNull();
    expect(called("personalize:applyColors")).toEqual([]);
  });

  it("says plainly when a black logo has no colour to take", async () => {
    state.saved = saved({ logoUrl: "https://files.test/logo.png" });
    state.logo = null;
    render(<PersonalizeForm show="design" />);
    expect(await screen.findByText(/Your logo has no colour to take: it is black, white or grey/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Use my logo's colours" })).toBeNull();
  });

  it("offers nothing before there is a logo", () => {
    state.saved = saved();
    render(<PersonalizeForm show="design" />);
    expect(screen.queryByText(/colours in your logo/i)).toBeNull();
  });
});

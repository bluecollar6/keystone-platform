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
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
// Signed in with an email: while that address sits unsaved in an empty Email box, the website's email is still offered.
const clerk = vi.hoisted(() => ({ email: "sam@signin.test" as string | null }));
vi.mock("@clerk/nextjs", () => ({
  useUser: () => ({ user: { id: "user_sam", primaryEmailAddress: clerk.email ? { emailAddress: clerk.email } : null } }),
}));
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
  pageCut: null,
  unchecked: [],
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
  // Personalize keeps unsaved changes in the tab: none may carry into the next test.
  window.sessionStorage.clear();
  state.saved = undefined;
  state.calls = [];
  state.results = {};
  state.logo = null;
  clerk.email = "sam@signin.test";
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
    // Words an agent reads, with each code kept only as its swatch's name.
    expect(popup.getByText("Main colour")).toBeTruthy();
    expect(popup.getByText("Second colour")).toBeTruthy();
    expect(popup.queryByText(/#1f3a5f|#c9a24b/)).toBeNull();
    expect(popup.getByRole("img", { name: "#1f3a5f" })).toHaveAttribute("title", "#1f3a5f");
    expect(popup.getByRole("img", { name: "#c9a24b" })).toBeTruthy();
    // Nothing is saved before the yes.
    for (const name of SAVES) expect(called(name)).toEqual([]);

    fireEvent.click(popup.getByRole("button", { name: "Yes, fill them in" }));
    await waitFor(() => expect(called("personalize:fillFromWebsite")).toEqual([{
      details: { website: "janesmith.com" },
      logoStorageId: "file1",
      colors: { accentColor: "#1f3a5f", secondColor: "#c9a24b" },
    }]));
    expect(toast.success).toHaveBeenCalledWith("3 things were added to Personalize.");
    // The note by the button names what came in (on a phone the logo box is off the top of the screen).
    expect(await screen.findByText(/Brought in from janesmith\.com: your website, your logo and your colours\. You can see them in Personalize now\./)).toBeTruthy();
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
    // The agent already has a phone and a brokerage name, so those are not called missing.
    expect(popup.getByText("Not found on your website: colours.")).toBeTruthy();
  });

  it("E-h: the sign-in address waiting unsaved in the Email box does not stop the website's email being offered, and the website's wins", async () => {
    state.saved = saved({ email: "" });
    state.results = {
      "brandWebsiteActions:read": { ...FOUND, details: { email: "jane@janesmith.com" }, colors: [], logo: null },
      "personalize:fillFromWebsite": { saved: ["email"], kept: [] },
    };
    render(<PersonalizeForm show="design" />);
    const sayIt = "From your sign-in. Press Save to use it on everything made for you.";
    expect(screen.getByLabelText("Email")).toHaveValue("sam@signin.test");
    expect(screen.getByText(sayIt)).toBeTruthy();
    await lookAt("janesmith.com");
    const popup = within(await screen.findByRole("alertdialog"));
    expect(popup.getByRole("checkbox", { name: /Email:\s*jane@janesmith\.com/ })).toBeChecked();
    fireEvent.click(popup.getByRole("button", { name: /^Yes, fill/ }));
    await waitFor(() => expect(called("personalize:fillFromWebsite")).toEqual([{ details: { email: "jane@janesmith.com" } }]));
    await waitFor(() => expect(screen.getByLabelText("Email")).toHaveValue("jane@janesmith.com"));
    expect(screen.queryByText(sayIt)).toBeNull();
  });

  it("E-h: an email the agent typed is theirs, so the website's is not offered", async () => {
    state.saved = saved({ email: "" });
    state.results = { "brandWebsiteActions:read": { ...FOUND, details: { email: "jane@janesmith.com" }, colors: [], logo: null } };
    render(<PersonalizeForm show="design" />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "sam@typed.test" } });
    await lookAt("janesmith.com");
    await waitFor(() => expect(called("brandWebsiteActions:read")).toHaveLength(1));
    expect(await screen.findByText(/you already have/)).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: /Email/ })).toBeNull();
  });

  it("A2: the website box has no grey text; its example is a line under it", () => {
    state.saved = saved();
    render(<PersonalizeForm show="design" />);
    const box = screen.getByLabelText("Your website address");
    expect(box).not.toHaveAttribute("placeholder");
    expect(document.getElementById(box.getAttribute("aria-describedby") ?? "")?.textContent).toBe("For example: janesmith.com");
  });

  it("says so plainly when the website has nothing to bring in, with no pop-up", async () => {
    state.saved = saved({ website: "janesmith.com", phone: "", email: "", brokerageName: "" });
    state.results = { "brandWebsiteActions:read": { ok: true, site: "janesmith.com", details: { website: "janesmith.com" }, colors: [], logo: null, pageCut: null, unchecked: [] } };
    render(<PersonalizeForm show="design" />);
    // The address Personalize already knows is filled in, so one press is enough.
    expect((screen.getByLabelText("Your website address") as HTMLInputElement).value).toBe("janesmith.com");
    await lookAt();
    expect(await screen.findByText(/No logo, colours, phone, email or brokerage name could be found on janesmith\.com/)).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("does not call things missing when the page itself took too long to read to the end", async () => {
    state.saved = saved({ email: "" });
    state.results = { "brandWebsiteActions:read": { ...FOUND, details: { email: "jane@janesmith.com" }, colors: [], logo: null, pageCut: "slow" } };
    render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    const popup = within(await screen.findByRole("alertdialog"));
    expect(popup.getByText("Your website took too long to read to the end, so these could not be checked: logo and colours.")).toBeTruthy();
    expect(popup.queryByText(/Not found on/)).toBeNull();
    cleanup();

    state.results = { "brandWebsiteActions:read": { ...FOUND, details: {}, colors: [], logo: null, pageCut: "slow" } };
    render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    expect(await screen.findByText(/janesmith\.com took too long to read, so nothing could be brought in\. Try again in a minute/)).toBeTruthy();
  });

  it("calls a page too large to read to the end what it is, without asking to try again", async () => {
    state.saved = saved({ email: "" });
    state.results = { "brandWebsiteActions:read": { ...FOUND, details: { email: "jane@janesmith.com" }, colors: [], logo: null, pageCut: "large" } };
    render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    const popup = within(await screen.findByRole("alertdialog"));
    expect(popup.getByText("Your website is too large to read to the end, so these could not be checked: logo and colours.")).toBeTruthy();
    expect(popup.queryByText(/Not found on|try again/i)).toBeNull();
    cleanup();

    state.results = { "brandWebsiteActions:read": { ...FOUND, details: {}, colors: [], logo: null, pageCut: "large" } };
    render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    const note = await screen.findByText(/janesmith\.com is too large to read to the end, so nothing could be brought in/);
    expect(note.textContent).not.toMatch(/try again/i);
  });

  it("when only the logo and colours ran out of time, says so, and still calls absent details not found", async () => {
    state.saved = saved({ email: "", phone: "", brokerageName: "" });
    state.results = { "brandWebsiteActions:read": { ...FOUND, details: { email: "jane@janesmith.com" }, colors: [], logo: null, unchecked: ["logo", "colours"] } };
    render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    const popup = within(await screen.findByRole("alertdialog"));
    expect(popup.getByText("Not found on your website: brokerage name and phone.")).toBeTruthy();
    expect(popup.getByText("Your website took too long to send its pictures and styles, so these could not be checked: logo and colours.")).toBeTruthy();
    cleanup();

    // Only the logo ran out of time; the colours were simply not there.
    state.results = { "brandWebsiteActions:read": { ...FOUND, details: { email: "jane@janesmith.com" }, colors: [], logo: null, unchecked: ["logo"] } };
    render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    const second = within(await screen.findByRole("alertdialog"));
    expect(second.getByText("Not found on your website: colours, brokerage name and phone.")).toBeTruthy();
    expect(second.getByText(/so these could not be checked: logo\.$/)).toBeTruthy();
  });

  it("says 'it' for one thing brought in", async () => {
    state.saved = saved();
    state.results = {
      "brandWebsiteActions:read": { ...FOUND, details: {}, colors: [] },
      "personalize:fillFromWebsite": { saved: ["logo"], kept: [] },
      "personalize:generateDesignUploadUrl": "https://upload.test/1",
    };
    uploads();
    render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    const popup = within(await screen.findByRole("alertdialog"));
    fireEvent.click(popup.getByRole("button", { name: "Yes, fill them in" }));
    expect(await screen.findByText(/^Brought in from janesmith\.com: your logo\. You can see it in Personalize now\./)).toBeTruthy();
  });

  it("names everything the website shows that the agent already has, colours included", async () => {
    state.saved = saved({ logoUrl: "https://files.test/logo.png", accentColor: "#1f3a5f", secondColor: "#c9a24b" });
    state.results = { "brandWebsiteActions:read": { ...FOUND, details: {} } };
    render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    expect(await screen.findByText("Nothing new to bring in from janesmith.com. It shows your logo and colours, which you already have here.")).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("never calls a detail the agent already has missing, only what neither side has", async () => {
    // The website shows a logo but no details; the agent has a phone, email and brokerage name.
    state.saved = saved();
    state.results = { "brandWebsiteActions:read": { ...FOUND, details: {}, colors: ["#1f3a5f"] } };
    render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    const popup = within(await screen.findByRole("alertdialog"));
    expect(popup.getByRole("checkbox", { name: /Your logo/ })).toBeTruthy();
    expect(popup.getByText("No second colour")).toBeTruthy();
    expect(popup.queryByText(/Not found/)).toBeNull();
    fireEvent.click(popup.getByRole("button", { name: "No thanks" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    cleanup();

    // Nothing at all on the website: only the logo and colours, which the agent lacks too, are named.
    state.results = { "brandWebsiteActions:read": { ...FOUND, details: {}, colors: [], logo: null } };
    render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    const note = await screen.findByText(/^Not found on janesmith\.com: logo and colours\./);
    expect(note.textContent).toBe("Not found on janesmith.com: logo and colours. Add them by hand here in Personalize.");
    cleanup();

    // The agent has everything the website could have given: nothing is called missing.
    state.saved = saved({ logoUrl: "https://files.test/logo.png", colorsChosen: true });
    render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    expect(await screen.findByText("Nothing new to bring in from janesmith.com.")).toBeTruthy();
  });

  it("keeps the pop-up's words as they were while it closes", async () => {
    state.saved = saved();
    state.results = { "brandWebsiteActions:read": FOUND };
    render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    const dialog = await screen.findByRole("alertdialog");
    const said = new Set<string>();
    // Every description the page held while closing, including in the parts being taken away.
    const look = (node: Node | null) => {
      const el = node instanceof Element ? node : node?.parentElement;
      if (!el) return;
      for (const d of [el, ...Array.from(el.querySelectorAll("[data-slot=alert-dialog-description]"))]) {
        if (d.getAttribute("data-slot") === "alert-dialog-description") said.add(d.textContent ?? "");
      }
    };
    look(document.body);
    const watch = new MutationObserver((records) => {
      for (const record of records) {
        look(record.target);
        record.removedNodes.forEach(look);
      }
    });
    watch.observe(document.body, { subtree: true, childList: true, characterData: true });
    fireEvent.click(within(dialog).getByRole("button", { name: "No thanks" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    watch.disconnect();
    expect([...said].length).toBeGreaterThan(0);
    expect([...said].every((text) => text.startsWith("janesmith.com shows these"))).toBe(true);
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

  it("still offers colours, ticked, after a Save that only wrote the starting green", async () => {
    // Saving a phone number stored the starting green, but the agent never chose it.
    state.saved = saved({ colorsChosen: false });
    state.results = { "brandWebsiteActions:read": FOUND, "personalize:fillFromWebsite": { saved: ["colours"], kept: [] } };
    render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    const popup = within(await screen.findByRole("alertdialog"));
    expect(popup.getByRole("checkbox", { name: /Your colours/ })).toBeChecked();
    expect(popup.queryByText(/starting deep green/)).toBeNull();
  });

  it("does not offer colours the agent chose, even Deep green: picked on screen, or saved before", async () => {
    state.saved = saved();
    state.results = { "brandWebsiteActions:read": FOUND };
    render(<PersonalizeForm show="design" />);
    fireEvent.click(screen.getByRole("radio", { name: /Deep green/ }));
    await lookAt("janesmith.com");
    let popup = within(await screen.findByRole("alertdialog"));
    expect(popup.queryByRole("checkbox", { name: /Your colours/ })).toBeNull();
    expect(popup.getByText(/so yours stay: .*colours/)).toBeTruthy();
    // And the next Save keeps the mark that they chose.
    fireEvent.click(popup.getByRole("button", { name: "No thanks" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(called("personalize:save")[0]).toMatchObject({ accentColor: "#17403a", colorsChosen: true }));
    cleanup();

    state.saved = saved({ colorsChosen: true });
    render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    popup = within(await screen.findByRole("alertdialog"));
    expect(popup.queryByRole("checkbox", { name: /Your colours/ })).toBeNull();
  });

  it("does not mark colours as chosen when only a phone is saved", async () => {
    state.saved = saved();
    render(<PersonalizeForm />);
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0199" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(called("personalize:save")).toHaveLength(1));
    expect(called("personalize:save")[0]).not.toHaveProperty("colorsChosen");
  });

  it("clears what it said about an address once the address is changed, and says why the button waits", async () => {
    state.saved = saved();
    state.results = { "brandWebsiteActions:read": { ok: false, message: "No website was found at janesmth.com. Check the spelling." } };
    render(<PersonalizeForm show="design" />);
    expect(screen.getByText("Type your website address first.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Read my website" })).toBeDisabled();
    await lookAt("janesmth.com");
    expect(await screen.findByText(/No website was found/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Your website address"), { target: { value: "janesmith.com" } });
    expect(screen.queryByText(/No website was found/)).toBeNull();
    expect(screen.queryByText("Type your website address first.")).toBeNull();
  });

  it("says nothing about the logo's colours when the website brought the logo and colours in together", async () => {
    state.saved = saved();
    state.logo = null;
    state.results = {
      "brandWebsiteActions:read": FOUND,
      "personalize:fillFromWebsite": { saved: ["website", "logo", "colours"], kept: [] },
      "personalize:generateDesignUploadUrl": "https://upload.test/1",
    };
    uploads();
    const view = render(<PersonalizeForm show="design" />);
    await lookAt("janesmith.com");
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Yes, fill them in" }));
    await screen.findByText(/Brought in from janesmith\.com/);
    // The saved logo arrives.
    state.saved = saved({ logoUrl: "https://files.test/from-site.png" });
    view.rerender(<PersonalizeForm show="design" />);
    await new Promise((done) => setTimeout(done, 0));
    expect(screen.queryByText(/black, white or grey/)).toBeNull();
    expect(screen.queryByRole("region", { name: "The colours in your logo" })).toBeNull();
    expect(toast.message).not.toHaveBeenCalled();
    // A logo the agent uploads later is spoken about again, quietly.
    state.saved = saved({ logoUrl: "https://files.test/their-own.png" });
    view.rerender(<PersonalizeForm show="design" />);
    expect(await screen.findByText("Your logo is black, white or grey, so there are no logo colours to suggest.")).toBeTruthy();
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
    expect(called("personalize:applyColors")).toEqual([]);
    fireEvent.click(offer.getByRole("button", { name: "Keep my colours" }));
    // Kept on purpose: saved as the agent's choice (the colours on screen), and the card goes.
    await waitFor(() => expect(called("personalize:applyColors")).toEqual([{ accentColor: "#17403a", secondColor: null }]));
    await waitFor(() => expect(screen.queryByRole("region", { name: "The colours in your logo" })).toBeNull());
    // A website read now leaves the colours alone.
    state.results = { "brandWebsiteActions:read": FOUND };
    await lookAt("janesmith.com");
    const popup = within(await screen.findByRole("alertdialog"));
    expect(popup.queryByRole("checkbox", { name: /Your colours/ })).toBeNull();
    expect(popup.getByText(/so yours stay: .*colours/)).toBeTruthy();
  });

  it("says plainly when a black logo has no colour to take", async () => {
    state.saved = saved({ logoUrl: "https://files.test/logo.png" });
    state.logo = null;
    render(<PersonalizeForm show="design" />);
    const line = await screen.findByText("Your logo is black, white or grey, so there are no logo colours to suggest.");
    // A quiet line, not an announcement, and it does not claim anything about the colours.
    expect(line.getAttribute("role")).toBeNull();
    expect(screen.queryByRole("button", { name: "Use my logo's colours" })).toBeNull();
  });

  it("says nothing about a black logo once the colours are the agent's own", async () => {
    state.saved = saved({ logoUrl: "https://files.test/logo.png", colorsChosen: true });
    state.logo = null;
    render(<PersonalizeForm show="design" />);
    await waitFor(() => expect(screen.queryByText("Measuring the colours in your logo…")).toBeNull());
    expect(screen.queryByText(/black, white or grey/)).toBeNull();
  });

  it("offers nothing before there is a logo", () => {
    state.saved = saved();
    render(<PersonalizeForm show="design" />);
    expect(screen.queryByText(/colours in your logo/i)).toBeNull();
  });
});

describe("A9: parts that save by themselves are not unsaved changes", () => {
  // Whether the page counts something as unsaved: the line by Save says so (E-g: a reload keeps changes, so never asks).
  const unloadAsks = () => screen.queryAllByText(/^Not saved yet:/).length > 0;

  it.each([false, true])("Use my logo's colours (typed something else first: %s)", async (typedFirst) => {
    state.saved = saved({ logoUrl: "https://files.test/logo.png" });
    state.logo = { main: "#7a1f2b", second: "#c9a24b" };
    render(<PersonalizeForm show="design" />);
    if (typedFirst) fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0111" } });
    const offer = within(await screen.findByRole("region", { name: "The colours in your logo" }));
    fireEvent.click(offer.getByRole("button", { name: "Use my logo's colours" }));
    await waitFor(() => expect((screen.getByLabelText("Your own main colour") as HTMLInputElement).value).toBe("#7a1f2b"));
    expect(called("personalize:applyColors")).toHaveLength(1);
    expect(unloadAsks()).toBe(typedFirst);
  });

  it.each([false, true])("Bring in your brand from your website (typed something else first: %s)", async (typedFirst) => {
    state.saved = saved();
    state.results = {
      "brandWebsiteActions:read": FOUND,
      "personalize:fillFromWebsite": { saved: ["website", "logo", "colours"], kept: [] },
    };
    uploads();
    render(<PersonalizeForm show="design" />);
    if (typedFirst) fireEvent.change(screen.getByLabelText("Title (optional)"), { target: { value: "Broker Associate" } });
    await lookAt("janesmith.com");
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Yes, fill them in" }));
    await screen.findByText(/Brought in from janesmith\.com/);
    expect((screen.getByLabelText("Website") as HTMLInputElement).value).toBe("janesmith.com");
    expect(unloadAsks()).toBe(typedFirst);
  });
});

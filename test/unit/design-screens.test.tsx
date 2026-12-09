import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { PersonalizeForm } from "@/components/dashboard/personalize-form";
import { PicturePostSection } from "@/components/dashboard/property-picture-posts";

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

const files = (count: number) => Array.from({ length: count }, (_, index) => new File(["x"], `post-${index}.png`, { type: "image/png" }));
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

describe("the Design section of Personalize", () => {
  it("shows one part at a time behind a row of buttons, and one Save keeps all of them", async () => {
    state.saved = saved();
    render(<PersonalizeForm />);
    const row = within(screen.getByRole("group", { name: "Parts of Personalize" }));
    expect(row.getAllByRole("button").map((button) => button.textContent)).toEqual(["Contact line", "Design", "Writing style"]);
    const headings = () => screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings()).toEqual(["Your contact line"]);
    fireEvent.change(screen.getByLabelText("Brokerage"), { target: { value: "Changed Realty" } });
    fireEvent.click(row.getByRole("button", { name: "Design" }));
    expect(headings()).toEqual(["Design: one look for everything"]);
    fireEvent.click(row.getByRole("button", { name: "Writing style" }));
    expect(headings()).toEqual(["How the assistant writes for you"]);
    expect(row.getByRole("button", { name: "Writing style" })).toHaveAttribute("aria-pressed", "true");
    // What was typed on a part no longer on screen is still saved.
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(JSON.stringify(state.calls)).toContain("Changed Realty"));
  });

  it("offers the logo, headshot, colours, fonts and layouts, and saves what is picked with the rest of the form", async () => {
    state.saved = saved();
    render(<PersonalizeForm show="design" />);
    expect(screen.getByRole("heading", { name: "Design: one look for everything" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add your logo" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add your headshot" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "A sample picture post in your look" })).toBeTruthy();

    fireEvent.click(screen.getByRole("radio", { name: /Elegant/ }));
    fireEvent.click(screen.getByRole("radio", { name: /Framed/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(called("personalize:save")).toHaveLength(1));
    expect(called("personalize:save")[0]).toMatchObject({
      name: "Sam Agent", accentColor: "#17403a", secondColor: null, fontStyle: "elegant", postLayout: "frame",
    });
  });

  it("saves a logo the moment it is chosen", async () => {
    state.saved = saved();
    state.results = { "personalize:generateDesignUploadUrl": "https://upload.test/1", "personalize:setDesignImage": { ok: true } };
    const upload = vi.fn(async () => ({ ok: true, json: async () => ({ storageId: "file1" }) }));
    vi.stubGlobal("fetch", upload);
    render(<PersonalizeForm show="design" />);
    fireEvent.change(screen.getByLabelText("Add your logo"), { target: { files: files(1) } });
    await waitFor(() => expect(called("personalize:setDesignImage")).toEqual([{ kind: "logo", storageId: "file1" }]));
    expect(upload).toHaveBeenCalledWith("https://upload.test/1", expect.objectContaining({ method: "POST" }));
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("Logo saved"));
    vi.unstubAllGlobals();
  });

  it("takes the agent's own flyer in Personalize too, fills the missing contact details on a yes, and keeps them on the next Save", async () => {
    state.saved = saved();
    const copy = {
      accentColor: "#5b2333", fontStyle: "elegant", summary: "Your flyer has one large photo.",
      blocks: ["photo", "address", "agent"].map((kind, index) => ({ kind, x: 0, y: index * 0.3, w: 1, h: 0.25, color: "dark", align: "left", size: kind === "photo" ? 0 : 12 })),
    };
    state.results = {
      "flyerCopyActions:read": { ok: true, costUsd: 0.07, copy, details: { name: "Derek Williamson", website: "www.pacrealsolutions.com" } },
      "personalize:fillDetails": { saved: ["website"] },
      "propertyFlyer:saveCopy": { ok: true },
    };
    render(<PersonalizeForm />);
    // The Contact part links straight to it.
    fireEvent.click(screen.getByRole("button", { name: "Have a flyer with these on it? Fill them in from the flyer" }));
    const panel = within(screen.getByRole("region", { name: "Copy the layout of a flyer you already use" }));
    fireEvent.change(panel.getByLabelText("A flyer you already use"), { target: { files: files(1) } });
    fireEvent.click(await panel.findByRole("button", { name: /Copy this layout/ }));
    const popup = within(await screen.findByRole("alertdialog", { name: "Use the details on this flyer to fill in Personalize?" }));
    // The name is already typed in, so only the website is offered.
    expect(popup.queryByRole("checkbox", { name: /Name/ })).toBeNull();
    fireEvent.click(popup.getByRole("button", { name: "Yes, fill them in" }));
    await waitFor(() => expect(called("personalize:fillDetails")).toEqual([{ website: "www.pacrealsolutions.com" }]));
    // There is no flyer page here, so the panel says where the layout can be seen.
    expect(panel.getByText(/You can see it on any property/)).toBeTruthy();
    // The form now holds the website, so pressing Save does not wipe it.
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Contact line" }));
    expect((screen.getByLabelText("Website") as HTMLInputElement).value).toBe("www.pacrealsolutions.com");
    // The extra lines an agent may print about themselves are on the form and saved with it.
    fireEvent.change(screen.getByLabelText("Title (optional)"), { target: { value: "Broker Associate" } });
    fireEvent.change(screen.getByLabelText("Office phone (optional)"), { target: { value: "(239) 555-0199" } });
    fireEvent.change(screen.getByLabelText("Office address (optional)"), { target: { value: "100 Main St, Cape Coral, FL" } });
    fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
    await waitFor(() => expect(called("personalize:save")[0]).toMatchObject({
      name: "Sam Agent", website: "www.pacrealsolutions.com", title: "Broker Associate", officePhone: "(239) 555-0199", officeAddress: "100 Main St, Cape Coral, FL",
    }));
  });

  it("says in plain words when the server refuses a picture", async () => {
    state.saved = saved({ logoUrl: "https://files.test/logo.png" });
    state.results = { "personalize:generateDesignUploadUrl": "https://upload.test/1", "personalize:setDesignImage": { ok: false, message: "Use a PNG or JPG picture." } };
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ storageId: "file1" }) })));
    render(<PersonalizeForm show="design" />);
    // With a logo already there, the box offers to replace or remove it.
    expect(screen.getByRole("button", { name: "Remove" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Replace your logo"), { target: { files: files(1) } });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Use a PNG or JPG picture."));
    vi.unstubAllGlobals();
  });

  it("only offers the priced look once there are enough posts, and changes nothing until the agent uses the suggestion", async () => {
    state.saved = saved();
    state.results = {
      "designActions:learnLook": {
        ok: true, costUsd: 0.05,
        proposal: { consistent: false, accentColor: "#1f3a5f", secondColor: "#c9a24b", fontStyle: "elegant", postLayout: "frame", summary: "Your posts use a navy band with gold lettering." },
      },
    };
    render(<PersonalizeForm show="design" />);
    const choose = screen.getByLabelText("Choose your old posts");
    fireEvent.change(choose, { target: { files: files(2) } });
    await screen.findByText("Add 1 more, so there is a pattern to see.");
    expect(screen.queryByRole("button", { name: /Look at my/ })).toBeNull();

    fireEvent.change(choose, { target: { files: files(1) } });
    fireEvent.click(await screen.findByRole("button", { name: "Look at my 3 posts for about $0.15" }));
    await screen.findByText("Your posts use a navy band with gold lettering.");
    expect(screen.getByText(/did not all share one look/)).toBeTruthy();
    expect((called("designActions:learnLook")[0] as { posts: unknown[] }).posts).toHaveLength(3);
    // A suggestion only: nothing saved, nothing selected yet.
    expect(called("personalize:applyLook")).toHaveLength(0);
    expect((screen.getByRole("radio", { name: /Elegant/ }) as HTMLInputElement).checked).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Use this look" }));
    await waitFor(() => expect(called("personalize:applyLook")).toHaveLength(1));
    expect(called("personalize:applyLook")[0]).toEqual({
      accentColor: "#1f3a5f", secondColor: "#c9a24b", fontStyle: "elegant", postLayout: "frame",
      summary: "Your posts use a navy band with gold lettering.",
    });
    await waitFor(() => expect((screen.getByRole("radio", { name: /Elegant/ }) as HTMLInputElement).checked).toBe(true));
    expect((screen.getByRole("radio", { name: /Framed/ }) as HTMLInputElement).checked).toBe(true);
  });

  it("explains itself, with no priced button, when the assistant is not connected", () => {
    state.saved = saved({ look: { configured: false, estimateUsd: 0.15, minPosts: 3, maxPosts: 10 } });
    render(<PersonalizeForm show="design" />);
    expect(screen.getByText(/cannot be used until the assistant is connected/)).toBeTruthy();
    expect(screen.queryByLabelText("Choose your old posts")).toBeNull();
  });
});

describe("picture posts on a property", () => {
  const data = (stage: string) =>
    ({
      property: { _id: "p1", address: "12 Palm Way", city: "Cape Coral", state: "FL", stage, listPrice: 400000, beds: 3, baths: 2 },
      photos: [],
      agent: { name: "Sam Agent", phone: "239-555-0100", brokerageName: "Sample Realty", accentColor: "#17403a", secondColor: "#17403a", fontStyle: "clean", postLayout: "band", logoUrl: null, headshotUrl: null, flyerShowPrice: true },
    }) as unknown as Parameters<typeof PicturePostSection>[0]["data"];

  it("offers one occasion in Marketing, and says what would make the picture better", () => {
    render(<PicturePostSection data={data("marketing")} stage="marketing" />);
    expect(screen.getByRole("heading", { name: "Picture posts" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Just listed picture for 12 Palm Way" })).toBeTruthy();
    expect(screen.queryByLabelText("What is the picture about?")).toBeNull();
    expect(screen.getByText(/It will look better with a photo/)).toBeTruthy();
    expect(screen.getByRole("radio", { name: /Tall/ })).toBeTruthy();
  });

  it("asks for the open house day and time before a picture can be downloaded", () => {
    render(<PicturePostSection data={data("live")} stage="live" />);
    expect((screen.getByLabelText("What is the picture about?") as HTMLSelectElement).value).toBe("open_house");
    expect(screen.getByText("Type the open house day and time above to finish the picture.")).toBeTruthy();
    expect((screen.getByRole("button", { name: /Download the square picture/ }) as HTMLButtonElement).disabled).toBe(true);
    // E-c: no grey text in the box; the example is a line under it.
    expect(screen.getByLabelText("Day and time")).not.toHaveAttribute("placeholder");
    expect(document.getElementById(screen.getByLabelText("Day and time").getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "For example: Saturday 14 June, 1 to 4 pm",
    );
    fireEvent.change(screen.getByLabelText("Day and time"), { target: { value: "Saturday 1 to 4 pm" } });
    expect(screen.queryByText(/above to finish the picture/)).toBeNull();
    expect(screen.getByRole("img", { name: "Open house picture for 12 Palm Way" })).toBeTruthy();

    fireEvent.change(screen.getByLabelText("What is the picture about?"), { target: { value: "price_change" } });
    // The day and time does not carry over as the new price: E-e, the property's price does, which the agent can change.
    expect((screen.getByLabelText("The new price") as HTMLInputElement).value).toBe("Now $400,000");
    expect(screen.queryByText(/above to finish the picture/)).toBeNull();
    fireEvent.change(screen.getByLabelText("The new price"), { target: { value: "" } });
    expect(screen.getByText("Type the new price above to finish the picture.")).toBeTruthy();
    // Back to the open house: an empty line, as before.
    fireEvent.change(screen.getByLabelText("What is the picture about?"), { target: { value: "open_house" } });
    expect((screen.getByLabelText("Day and time") as HTMLInputElement).value).toBe("");
  });

  it("E-e: switching to another occasion empties the line, even one with a saved note; only Price change starts filled", () => {
    const typed = data("live");
    (typed.property as Record<string, unknown>).socialPosts = { occasion: "open_house", note: "Saturday 1 to 4 pm" };
    render(<PicturePostSection data={typed} stage="live" />);
    expect((screen.getByLabelText("Day and time") as HTMLInputElement).value).toBe("Saturday 1 to 4 pm");
    fireEvent.change(screen.getByLabelText("What is the picture about?"), { target: { value: "price_change" } });
    expect((screen.getByLabelText("The new price") as HTMLInputElement).value).toBe("Now $400,000");
    fireEvent.change(screen.getByLabelText("What is the picture about?"), { target: { value: "open_house" } });
    expect((screen.getByLabelText("Day and time") as HTMLInputElement).value).toBe("");
  });

  it("E-e: starts on the occasion chosen in Social posts; a price change starts with the property's price, or the new price already typed", () => {
    render(<PicturePostSection data={data("live")} stage="live" startOn="price_change" />);
    expect((screen.getByLabelText("What is the picture about?") as HTMLSelectElement).value).toBe("price_change");
    expect((screen.getByLabelText("The new price") as HTMLInputElement).value).toBe("Now $400,000");
    cleanup();

    const typed = data("live");
    (typed.property as Record<string, unknown>).socialPosts = { occasion: "price_change", note: "Now only $389,000" };
    render(<PicturePostSection data={typed} stage="live" startOn="price_change" />);
    expect((screen.getByLabelText("The new price") as HTMLInputElement).value).toBe("Now only $389,000");
    cleanup();

    // No price on the property: nothing is made up.
    const none = data("live");
    delete (none.property as Record<string, unknown>).listPrice;
    render(<PicturePostSection data={none} stage="live" startOn="price_change" />);
    expect((screen.getByLabelText("The new price") as HTMLInputElement).value).toBe("");
    cleanup();

    // An occasion this stage does not have is ignored.
    render(<PicturePostSection data={data("live")} stage="live" startOn="sold" />);
    expect((screen.getByLabelText("What is the picture about?") as HTMLSelectElement).value).toBe("open_house");
  });
});

describe("A9: parts that save by themselves are not unsaved changes", () => {
  // Whether the page counts something as unsaved: the line by Save says so (E-g: a reload keeps changes, so never asks).
  const unloadAsks = () => screen.queryAllByText(/^Not saved yet:/).length > 0;

  it.each([false, true])("Use this look (typed something else first: %s)", async (typedFirst) => {
    state.saved = saved();
    state.results = {
      "designActions:learnLook": {
        ok: true, costUsd: 0.05,
        proposal: { consistent: true, accentColor: "#1f3a5f", secondColor: "#c9a24b", fontStyle: "elegant", postLayout: "frame", summary: "Navy and gold." },
      },
    };
    render(<PersonalizeForm show="design" />);
    if (typedFirst) fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0111" } });
    fireEvent.change(screen.getByLabelText("Choose your old posts"), { target: { files: files(3) } });
    fireEvent.click(await screen.findByRole("button", { name: "Look at my 3 posts for about $0.15" }));
    fireEvent.click(await screen.findByRole("button", { name: "Use this look" }));
    await waitFor(() => expect((screen.getByRole("radio", { name: /Elegant/ }) as HTMLInputElement).checked).toBe(true));
    expect(called("personalize:applyLook")).toHaveLength(1);
    expect(unloadAsks()).toBe(typedFirst);
  });

  it.each([false, true])("Fill them in from a flyer (typed something else first: %s)", async (typedFirst) => {
    state.saved = saved();
    const copy = {
      accentColor: "#5b2333", fontStyle: "elegant", summary: "One large photo.",
      blocks: ["photo", "address", "agent"].map((kind, index) => ({ kind, x: 0, y: index * 0.3, w: 1, h: 0.25, color: "dark", align: "left", size: kind === "photo" ? 0 : 12 })),
    };
    state.results = {
      "flyerCopyActions:read": { ok: true, costUsd: 0.07, copy, details: { website: "www.pacrealsolutions.com" } },
      "personalize:fillDetails": { saved: ["website"] },
      "propertyFlyer:saveCopy": { ok: true },
    };
    render(<PersonalizeForm />);
    if (typedFirst) fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0111" } });
    fireEvent.click(screen.getByRole("button", { name: "Have a flyer with these on it? Fill them in from the flyer" }));
    const panel = within(screen.getByRole("region", { name: "Copy the layout of a flyer you already use" }));
    fireEvent.change(panel.getByLabelText("A flyer you already use"), { target: { files: files(1) } });
    fireEvent.click(await panel.findByRole("button", { name: /Copy this layout/ }));
    const popup = within(await screen.findByRole("alertdialog", { name: "Use the details on this flyer to fill in Personalize?" }));
    fireEvent.click(popup.getByRole("button", { name: "Yes, fill them in" }));
    await waitFor(() => expect((screen.getByLabelText("Website") as HTMLInputElement).value).toBe("www.pacrealsolutions.com"));
    expect(unloadAsks()).toBe(typedFirst);
  });
});

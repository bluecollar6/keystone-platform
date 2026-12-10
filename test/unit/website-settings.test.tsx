import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import WebsiteSettingsPage from "@/app/(dashboard)/dashboard/settings/website/page";
import { AgentPage } from "@/components/website/agent-page";
import type { Website } from "@/components/dashboard/website-editor";
import { HOMES_MAX } from "../../convex/lib/website";

const state = vi.hoisted(() => ({
  website: undefined as unknown,
  calls: [] as Array<{ name: string; args: Record<string, unknown> }>,
  failure: "",
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => async (args: Record<string, unknown>) => {
    state.calls.push({ name: getFunctionName(ref), args });
    if (state.failure) throw new Error(state.failure);
    return null;
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({ useAuthedQuery: () => state.website }));

const HOUSE = {
  address: "12 Palm Ave", city: "Cape Coral", state: "FL", zip: "33904", standing: "For sale", price: 450000, beds: 1, baths: 2.5, sqft: 1850,
  headline: "Bright corner home", description: "Approved words.", photoUrls: ["https://files.test/1", "https://files.test/2"],
};
const CHOICE = { _id: "home1", address: "12 Palm Ave", city: "Cape Coral", stage: "live", hasDescription: true, shown: true, photosConfirmed: 2, photosWaiting: 0, newestPhotoAt: 20 };
const base = {
  page: {
    agent: { name: "Sam Agent", title: "Broker Associate", phone: "(555) 0100", email: "sam@prints.test", license: "SL123", brokerage: "Gulf Homes LLC", photoUrl: "https://files.test/me", logoUrl: null, accentColor: "#123456" },
    bio: "Twelve years here.", quotes: [{ name: "Dana", text: "Honest." }], homes: [HOUSE],
  },
  isOwner: true, canChange: true, brokerageToConfirm: null, showsPrices: true, homes: [CHOICE], moreHomes: false,
} as unknown as Website;
const open = (change: Partial<Website> = {}, page: Partial<Website["page"]> = {}) => {
  state.website = { ...base, ...change, page: { ...base.page, ...page } };
  return render(<WebsiteSettingsPage />);
};
const preview = () => within(screen.getByRole("region", { name: "The page as visitors would see it" }));
const press = async (name: string | RegExp) => act(async () => fireEvent.click(screen.getByRole("button", { name })));

beforeEach(() => {
  Object.assign(state, { website: undefined, calls: [], failure: "" });
  vi.clearAllMocks();
});
afterEach(cleanup);

describe("Settings → Website", () => {
  it("says it is not on the internet, and shows the page as visitors would see it, with nothing to press in it", () => {
    open();
    expect(screen.getByText("Only people in your workspace can see this. It is not on the internet yet.")).toBeInTheDocument();
    const page = preview();
    for (const words of ["Sam Agent", "Gulf Homes LLC", "(555) 0100", "sam@prints.test", "License SL123", "Twelve years here.", "12 Palm Ave", "Cape Coral, FL 33904", "$450,000", "1 bed · 2.5 baths · 1,850 sq ft", "Approved words.", "Dana"]) {
      expect(page.getByText(words)).toBeInTheDocument();
    }
    expect(page.getAllByRole("img", { name: /12 Palm Ave, photo/ })).toHaveLength(2);
    expect(page.getByText("2 photos. Slide sideways to see them.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the page" })).toHaveAttribute("href", "#website-preview");
    expect(page.queryByRole("link")).not.toBeInTheDocument();
    expect(page.queryByText("Brokerage name missing")).not.toBeInTheDocument();
  });

  it("no box shows grey example text", () => {
    const { container } = open();
    expect(container.querySelectorAll("[placeholder]")).toHaveLength(0);
    expect(screen.getByLabelText("A few words about you")).toHaveAccessibleDescription(/^For example:/);
  });

  it("a missing brokerage is said on the page and beside it; the workspace's name can be said to be the licensed one", async () => {
    const agent = { ...base.page.agent, brokerage: null, phone: null, photoUrl: null };
    open({}, { agent });
    expect(preview().getByText("Brokerage name missing")).toBeInTheDocument();
    expect(screen.getByText("The brokerage's name is missing.")).toBeInTheDocument();
    expect(screen.getByText(/because it is not saved there: photo, phone number\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Change it in Personalize" })).toHaveAttribute("href", "/dashboard/personalize");
    expect(screen.queryByRole("button", { name: /licensed name/ })).not.toBeInTheDocument();
    cleanup();
    open({ brokerageToConfirm: "Gulf Homes" }, { agent });
    expect(screen.getByText(/Personalize has “Gulf Homes” there, the name of this workspace/)).toBeInTheDocument();
    await press("Yes, that is my brokerage's licensed name");
    expect(state.calls).toEqual([{ name: "websiteSettings:confirmBrokerage", args: { name: "Gulf Homes" } }]);
    state.failure = "[CONVEX M(websiteSettings:confirmBrokerage)] [Request ID: 1] Server Error";
    await press("Yes, that is my brokerage's licensed name");
    expect(toast.error).toHaveBeenLastCalledWith(expect.stringMatching(/may have just been changed\. Look at the name here again/));
    cleanup();
    open({ brokerageToConfirm: "Gulf Homes", canChange: false }, { agent });
    expect(screen.getByRole("button", { name: /licensed name/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /licensed name/ })).toHaveAccessibleDescription(/Only the owner or an admin/);
  });

  it("someone else's website: it is the owner's details, which only they can change", () => {
    open({ isOwner: false });
    expect(screen.getByRole("heading", { name: "The owner's details" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Change it in Personalize" })).not.toBeInTheDocument();
  });

  it("someone who may not change it sees it, with everything off and why", () => {
    open({ canChange: false });
    expect(screen.getByText(/^Only the owner or an admin can change the website/)).toBeInTheDocument();
    for (const box of screen.getAllByRole("checkbox")) expect(box).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /12 Palm Ave/ })).toHaveAccessibleDescription(/Only the owner or an admin/);
    expect(screen.getByRole("checkbox", { name: /I have the right/ })).toHaveAccessibleDescription(/Only the owner or an admin/);
    for (const box of screen.getAllByRole("textbox")) {
      expect(box).toBeDisabled();
      expect(box).toHaveAccessibleDescription(/Only the owner or an admin/);
    }
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(preview().getByText("Sam Agent")).toBeInTheDocument();
  });
});

describe("homes to show", () => {
  it("a tick is saved at once, and a refusal is shown", async () => {
    open({ homes: [{ ...CHOICE, shown: false }] as unknown as Website["homes"] });
    expect(screen.queryByText(/I have the right to use/)).not.toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole("checkbox", { name: /12 Palm Ave, Cape Coral\s*· For sale/ })));
    expect(state.calls).toEqual([{ name: "websiteSettings:showHome", args: { propertyId: "home1", show: true } }]);
    state.failure = "Only a home that is Live or Under contract can be on your website.";
    await act(async () => fireEvent.click(screen.getByRole("checkbox", { name: /12 Palm Ave/ })));
    expect(toast.error).toHaveBeenCalledWith(state.failure);
    // In production the server's reason is hidden: what is said instead is still true.
    state.failure = "[CONVEX M(websiteSettings:showHome)] [Request ID: 1] Server Error";
    await act(async () => fireEvent.click(screen.getByRole("checkbox", { name: /12 Palm Ave/ })));
    expect(toast.error).toHaveBeenLastCalledWith(expect.stringMatching(/^That was not saved\. The home may not be Live or Under contract any more/));
  });

  it("asks for the right to the photos, again for new ones, and takes it back", async () => {
    const one = (change: object) => open({ homes: [{ ...CHOICE, ...change }] as unknown as Website["homes"] });
    const tick = () => screen.getByRole("checkbox", { name: "I have the right to use its 2 photos on my website" });
    one({ photosConfirmed: 0, photosWaiting: 2 });
    expect(tick()).not.toBeChecked();
    expect(screen.getByText("Its photos are not on the page until you tick this.")).toBeInTheDocument();
    await act(async () => fireEvent.click(tick()));
    expect(state.calls.at(-1)).toEqual({ name: "websiteSettings:confirmPhotos", args: { propertyId: "home1", upTo: 20 } });
    cleanup();
    one({ photosConfirmed: 1, photosWaiting: 1 });
    expect(tick()).not.toBeChecked();
    expect(screen.getByText("1 photo added since you ticked this. Tick it again to show it too.")).toBeInTheDocument();
    cleanup();
    one({});
    expect(tick()).toBeChecked();
    await act(async () => fireEvent.click(tick()));
    expect(state.calls.at(-1)).toEqual({ name: "websiteSettings:confirmPhotos", args: { propertyId: "home1" } });
    cleanup();
    one({ photosConfirmed: 0, hasDescription: false });
    expect(screen.getByRole("link", { name: "Add them on its page" })).toHaveAttribute("href", "/dashboard/properties/home1");
    expect(screen.getByRole("link", { name: "Write or approve one" })).toBeInTheDocument();
  });

  it("when the page is full the others are off and say why; with no home to show it says when there will be", () => {
    const many = Array.from({ length: HOMES_MAX }, (_, i) => ({ ...CHOICE, _id: `h${i}`, address: `${i} Full St` }));
    open({ homes: [...many, { ...CHOICE, _id: "next", address: "99 Next St", shown: false }] as unknown as Website["homes"] });
    const next = screen.getByRole("checkbox", { name: /99 Next St/ });
    expect(next).toBeDisabled();
    expect(next).toHaveAccessibleDescription(`The page shows up to ${HOMES_MAX} homes. Untick one to choose another.`);
    expect(screen.getByRole("checkbox", { name: /^0 Full St/ })).toBeEnabled();
    cleanup();
    open({ homes: [] });
    expect(screen.getByText(/No home is Live or Under contract yet/)).toBeInTheDocument();
  });

  it("says whether prices are shown", () => {
    open({ showsPrices: false }, { homes: [{ ...HOUSE, price: null }] });
    expect(screen.getByText(/The price is left out, as set in Personalize/)).toBeInTheDocument();
    expect(preview().queryByText(/\$/)).not.toBeInTheDocument();
  });
});

describe("words on the page", () => {
  it("shows what is typed in the preview before it is saved, saves it tidied, and an emptied box as empty", async () => {
    open();
    expect(screen.getByRole("button", { name: "Save the words" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("A few words about you"), { target: { value: " New words " } });
    expect(preview().getByText("New words")).toBeInTheDocument();
    expect(screen.getByText("Not saved yet. The preview already shows it.")).toBeInTheDocument();
    await press("Add a quote");
    await press("Save the words");
    expect(state.calls).toEqual([{ name: "websiteSettings:saveWords", args: { bio: "New words", quotes: [{ name: "Dana", text: "Honest." }] } }]);
    fireEvent.change(screen.getByLabelText("A few words about you"), { target: { value: "" } });
    await press("Remove quote 1");
    await press("Save the words");
    expect(state.calls.at(-1)?.args).toEqual({ bio: "", quotes: [] });
  });

  it("a half-filled quote is marked and not saved; what was typed stays when the save fails", async () => {
    open();
    await press("Add a quote");
    fireEvent.change(screen.getAllByLabelText("Their words")[1], { target: { value: "Great" } });
    await press("Save the words");
    expect(state.calls).toEqual([]);
    expect(screen.getAllByLabelText("Their words")[1]).toHaveAccessibleDescription("Add who said it.");
    fireEvent.change(screen.getAllByLabelText("Who said it")[1], { target: { value: "Lee" } });
    state.failure = "[CONVEX M(x)] Server Error";
    await press("Save the words");
    expect(screen.getByRole("alert")).toHaveTextContent("The words could not be saved. Try again.");
    expect(screen.getAllByLabelText("Who said it")[1]).toHaveValue("Lee");
  });

  it("points at words fair housing law warns about, without stopping the save", async () => {
    open();
    fireEvent.change(screen.getByLabelText("A few words about you"), { target: { value: "I know every safe neighborhood." } });
    expect(screen.getByText("Look at “safe neighborhood”.")).toBeInTheDocument();
    // A client's words are an advertisement too once they are on the page.
    fireEvent.change(screen.getByLabelText("Their words"), { target: { value: "She found us a home perfect for families." } });
    expect(screen.getByText("Look at “perfect for families”.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save the words" })).toBeEnabled();
  });
});

describe("the page itself", () => {
  it("leaves out whatever is not there, and only on the real page can the phone and email be pressed", () => {
    const nothing = { name: null, title: null, phone: null, email: null, license: null, brokerage: null, photoUrl: null, logoUrl: null, accentColor: "#123456" };
    const { container } = render(<AgentPage page={{ agent: nothing, bio: null, quotes: [], homes: [] }} />);
    expect(container).toHaveTextContent("");
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    cleanup();
    render(<AgentPage page={base.page} live />);
    expect(screen.getByRole("link", { name: "(555) 0100" })).toHaveAttribute("href", "tel:5550100");
    expect(screen.getByRole("link", { name: "sam@prints.test" })).toHaveAttribute("href", "mailto:sam@prints.test");
  });
});

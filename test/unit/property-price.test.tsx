import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { PriceChange, PriceHistory, type PriceFlyer } from "@/components/dashboard/property-price";
import type { Id } from "../../convex/_generated/dataModel";
import { sellerPriceMessage } from "../../convex/lib/priceChange";

const state = vi.hoisted(() => ({
  history: undefined as unknown,
  remake: undefined as unknown,
  fact: undefined as unknown,
  details: undefined as unknown,
  asked: [] as { name: string; args: unknown }[],
  calls: [] as { name: string; args: unknown }[],
  fail: null as string | null,
  hold: null as Promise<void> | null,
}));

// The seller's PDF: what it is asked to print, and whether the screen still matched when it was ready.
const pdf = vi.hoisted(() => ({ download: vi.fn(), result: true as boolean }));
vi.mock("@/components/dashboard/property-price-history-pdf", () => ({
  downloadPriceHistoryPdf: async (input: unknown, stillCurrent?: () => boolean) => {
    pdf.download(input, stillCurrent);
    return pdf.result;
  },
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => {
  const call = (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    state.calls.push({ name: getFunctionName(ref), args });
    if (state.hold) await state.hold;
    if (state.fail) throw new Error(`[CONVEX M(x)] Server Error\nUncaught Error: ${state.fail}\n    at handler`);
    return null;
  };
  return { useMutation: call, useAction: call, useConvexAuth: () => ({ isAuthenticated: true }) };
});
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args?: unknown) => {
    const name = getFunctionName(ref);
    state.asked.push({ name, args });
    if (args === "skip") return undefined;
    if (name === "propertyPrices:history") return state.history;
    if (name === "propertyPrices:remake") return state.remake;
    if (name === "propertyPrices:showingsFact") return state.fact;
    if (name === "properties:get") return state.details;
    return undefined;
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.history = undefined;
  state.remake = undefined;
  state.fact = undefined;
  state.details = undefined;
  state.asked = [];
  state.calls = [];
  state.fail = null;
  state.hold = null;
  pdf.result = true;
});

const house = { _id: "p1" as Id<"properties">, stage: "live", listPrice: 489000 };
const after = { ...house, listPrice: 475000 };
const look = { flyerShow: null, flyerShowDefault: null, flyerShowPrice: null, photoCount: 0, reelCount: 0 };
const change = (extra: Record<string, unknown> = {}) => ({
  _id: "c1",
  fromCents: 48_900_000,
  toCents: 47_500_000,
  at: new Date(2026, 11, 8, 14, 20).getTime(),
  byName: "Sam Agent",
  recordedAfterwards: false,
  doneItems: [],
  ...extra,
});
const history = (extra: Record<string, unknown> = {}) => ({ stage: "live", priceCents: 48_900_000, changes: [], untracked: false, cleared: false, ...extra });
const changed = (extra: Record<string, unknown> = {}) => history({ priceCents: 47_500_000, changes: [change()], ...extra });
const remake = (extra: Record<string, unknown> = {}) => ({ stillShows: [], otherPosts: [], look, ...extra });
const description = { kind: "description", found: ["$489,000"], parts: [{ part: "description", found: ["$489,000"] }] };
const post = { kind: "post", occasion: "open_house", platform: "facebook", found: ["$489,000"] };

const box = () => screen.getByLabelText("New asking price") as HTMLInputElement;
const open = () => fireEvent.click(screen.getByRole("button", { name: "New price" }));
const said = (input: HTMLElement) =>
  (input.getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent ?? "");
const asked = (name: string) => state.asked.filter((one) => one.name === `propertyPrices:${name}`).map((one) => one.args);

describe("new price: who sees it and where", () => {
  it("is on Live only, for people who can edit, and only once there is a price", () => {
    state.history = history();
    const { rerender } = render(<PriceChange property={house} canEdit />);
    expect(screen.getByRole("button", { name: "New price" })).toBeInTheDocument();
    rerender(<PriceChange property={{ ...house, stage: "marketing" }} canEdit />);
    expect(screen.queryByRole("button", { name: "New price" })).not.toBeInTheDocument();
    rerender(<PriceChange property={house} canEdit={false} />);
    expect(screen.queryByRole("button", { name: "New price" })).not.toBeInTheDocument();
    rerender(<PriceChange property={{ ...house, listPrice: undefined }} canEdit />);
    expect(screen.queryByRole("button", { name: "New price" })).not.toBeInTheDocument();
    expect(screen.getByText("New price: add the price in Property info first. A first price is not a change.")).toBeInTheDocument();
  });

  it("S3: asks for nothing when not shown; the showings fact only while the panel is open", () => {
    state.history = history();
    state.fact = { logged: 9, priceCameUp: 4 };
    const { rerender } = render(<PriceChange property={house} canEdit={false} />);
    expect(state.asked.every((one) => one.args === "skip")).toBe(true);
    state.asked = [];
    rerender(<PriceChange property={{ ...house, stage: "under_contract" }} canEdit />);
    expect(state.asked.every((one) => one.args === "skip")).toBe(true);
    state.asked = [];
    rerender(<PriceChange property={house} canEdit />);
    expect(asked("history").at(-1)).toEqual({ propertyId: "p1" });
    expect(asked("remake").at(-1)).toEqual({ propertyId: "p1" });
    expect(asked("showingsFact").at(-1)).toBe("skip");
    open();
    expect(asked("showingsFact").at(-1)).toEqual({ propertyId: "p1" });
  });

  it("the panel: the price now, the showings fact, the example under the box and no grey text in it", () => {
    state.history = history();
    state.fact = { logged: 9, priceCameUp: 4 };
    render(<PriceChange property={house} canEdit />);
    open();
    expect(screen.getByRole("heading", { name: "New price" })).toBeInTheDocument();
    expect(screen.getByText("The price now is $489,000.")).toBeInTheDocument();
    expect(screen.getByText("Price came up in 4 of the 9 showings logged.")).toBeInTheDocument();
    expect(document.activeElement).toBe(box());
    expect(said(box())).toEqual(["Whole dollars, for example 475000 or $475,000."]);
    expect(document.querySelectorAll("[placeholder]")).toHaveLength(0);
    expect(screen.getAllByRole("button", { name: "Change the price" })).toHaveLength(1);
  });

  it("no showings logged: no showings line", () => {
    state.history = history();
    state.fact = { logged: 0, priceCameUp: 0 };
    render(<PriceChange property={house} canEdit />);
    open();
    expect(screen.queryByText(/showings? logged/)).not.toBeInTheDocument();
  });
});

describe("new price: typing it", () => {
  it("says what is wrong when the box is left, and nothing for an empty box", () => {
    state.history = history();
    render(<PriceChange property={house} canEdit />);
    open();
    fireEvent.blur(box());
    expect(box()).not.toHaveAttribute("aria-invalid");
    fireEvent.change(box(), { target: { value: "475k" } });
    fireEvent.blur(box());
    expect(box()).toHaveAttribute("aria-invalid", "true");
    expect(said(box())[1]).toBe("Type the whole number, for example 475000, not 475k.");
    fireEvent.change(box(), { target: { value: "$489,000" } });
    expect(box()).not.toHaveAttribute("aria-invalid");
    fireEvent.blur(box());
    expect(said(box())[1]).toBe("That is already the price.");
  });

  it("M2: 475.000 is refused when the box is left and on save; nothing is sent", () => {
    state.history = history();
    render(<PriceChange property={house} canEdit />);
    open();
    fireEvent.change(box(), { target: { value: "475.000" } });
    fireEvent.blur(box());
    expect(said(box())[1]).toBe("Use a comma or nothing between thousands: 475,000 or 475000.");
    fireEvent.click(screen.getByRole("button", { name: "Change the price" }));
    expect(state.calls).toEqual([]);
  });

  it("a refused price is not sent: the problem shows and the box gets the focus", () => {
    state.history = history();
    render(<PriceChange property={house} canEdit />);
    open();
    fireEvent.change(box(), { target: { value: "475000.50" } });
    // Pressed with the mouse or a key, the focus is on the button.
    screen.getByRole("button", { name: "Change the price" }).focus();
    fireEvent.click(screen.getByRole("button", { name: "Change the price" }));
    expect(screen.getByText("Type whole dollars only, without cents.")).toBeInTheDocument();
    expect(document.activeElement).toBe(box());
    expect(state.calls).toEqual([]);
  });

  it("Cancel closes it, forgets what was typed and gives the focus back to New price", async () => {
    state.history = history();
    render(<PriceChange property={house} canEdit />);
    open();
    fireEvent.change(box(), { target: { value: "475000" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "New price" })));
    open();
    expect(box().value).toBe("");
  });
});

describe("new price: a big change is asked about first", () => {
  it("M2: more than a quarter either way: the question in place of the buttons, nothing saved until yes", async () => {
    state.history = history();
    render(<PriceChange property={house} canEdit />);
    open();
    fireEvent.change(box(), { target: { value: "475" } });
    fireEvent.click(screen.getByRole("button", { name: "Change the price" }));
    const question = screen.getByText("That is 99.9% less than the price now ($489,000). Change it to $475?");
    await waitFor(() => expect(document.activeElement).toBe(question));
    expect(screen.queryByRole("button", { name: "Change the price" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
    expect(state.calls).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(document.activeElement).toBe(box());
    expect(screen.queryByText(/Change it to \$475\?/)).not.toBeInTheDocument();
    expect(state.calls).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Change the price" }));
    // Typing takes the question away.
    fireEvent.change(box(), { target: { value: "4750000" } });
    expect(screen.queryByText(/Change it to/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Change the price" }));
    expect(screen.getByText("That is 871.4% more than the price now ($489,000). Change it to $4,750,000?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Yes, change it" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "propertyPrices:change", args: { propertyId: "p1", newCents: 475_000_000, basedOn: 489000 } }]));
  });

  it("W4: any raise is asked about first, with its own words and 'Yes, raise it'; a big raise keeps the big question", async () => {
    state.history = history({ priceCents: 46_500_000 });
    const now = { ...house, listPrice: 465000 };
    render(<PriceChange property={now} canEdit />);
    open();
    fireEvent.change(box(), { target: { value: "475000" } });
    fireEvent.click(screen.getByRole("button", { name: "Change the price" }));
    expect(screen.getByText("That is higher than the price now ($465,000). Raise it to $475,000?")).toBeInTheDocument();
    expect(state.calls).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(state.calls).toEqual([]);
    fireEvent.change(box(), { target: { value: "700000" } });
    fireEvent.click(screen.getByRole("button", { name: "Change the price" }));
    expect(screen.getByText("That is 50.5% more than the price now ($465,000). Change it to $700,000?")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Yes, raise it" })).not.toBeInTheDocument();
    fireEvent.change(box(), { target: { value: "475000" } });
    fireEvent.click(screen.getByRole("button", { name: "Change the price" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, raise it" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "propertyPrices:change", args: { propertyId: "p1", newCents: 47_500_000, basedOn: 465000 } }]));
  });

  it("a change within a quarter is saved without a question", async () => {
    state.history = history();
    render(<PriceChange property={house} canEdit />);
    open();
    fireEvent.change(box(), { target: { value: "475000" } });
    fireEvent.click(screen.getByRole("button", { name: "Change the price" }));
    expect(screen.queryByRole("button", { name: "Yes, change it" })).not.toBeInTheDocument();
    await waitFor(() => expect(state.calls).toHaveLength(1));
  });
});

describe("new price: saving it", () => {
  it("is locked while it saves, then says the new price and puts the reader on what to remake", async () => {
    state.history = history();
    let release = () => {};
    state.hold = new Promise((resolve) => (release = resolve));
    const { rerender } = render(<PriceChange property={house} canEdit />);
    open();
    fireEvent.change(box(), { target: { value: "$475,000" } });
    fireEvent.click(screen.getByRole("button", { name: "Change the price" }));
    expect(screen.getByRole("button", { name: "Changing the price…" })).toBeDisabled();
    expect(box()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(state.calls).toEqual([{ name: "propertyPrices:change", args: { propertyId: "p1", newCents: 47_500_000, basedOn: 489000 } }]);
    // The real queries have the change by the time the mutation returns.
    state.history = changed();
    state.remake = remake();
    rerender(<PriceChange property={after} canEdit />);
    await act(async () => release());
    expect(toast.success).toHaveBeenCalledWith("The price is now $475,000.");
    expect(screen.queryByLabelText("New asking price")).not.toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { name: "After a price change" })));
  });

  it("refused by the server (changed somewhere else): the words under the box, what was typed kept, the focus on the box", async () => {
    state.history = history();
    state.fail = "The price was changed somewhere else to $479,000 while you were typing. Look at it, then try again.";
    render(<PriceChange property={house} canEdit />);
    open();
    fireEvent.change(box(), { target: { value: "475000" } });
    fireEvent.click(screen.getByRole("button", { name: "Change the price" }));
    await waitFor(() => expect(said(box())[1]).toBe(state.fail));
    expect(box().value).toBe("475000");
    await waitFor(() => expect(document.activeElement).toBe(box()));
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe("new price: what still shows an earlier price", () => {
  const items = () => screen.getAllByRole("listitem").map((item) => item.textContent?.split(".")[0]);

  it("S1(c): no list until a change is on record", () => {
    state.history = history();
    state.remake = null;
    render(<PriceChange property={house} canEdit />);
    expect(screen.queryByRole("heading", { name: "After a price change" })).not.toBeInTheDocument();
  });

  it("lists the saved words that say an earlier price and the reminders that apply, each with a link to its tool", () => {
    state.history = changed();
    state.remake = remake({
      stillShows: [description, post],
      otherPosts: [{ occasion: "just_listed", found: ["$489,000"] }],
      look: { ...look, flyerShowPrice: true, photoCount: 3, reelCount: 1 },
    });
    render(<PriceChange property={after} canEdit />);
    expect(items()).toEqual([
      "Your listing description says $489,000",
      "Your Open house Facebook post says $489,000",
      "Done: A flyer with the price on it, downloaded or printed before the price changed to $475,000, shows an older price",
      "Done: A picture post with the price on it, made before the price changed, shows an older price",
      "Done: A reel made with the price tag on before the price changed shows an older price",
      "Done: Posts written before the change (Just listed) say $489,000",
      "Done: Change the price to $475,000 in the MLS yourself",
    ]);
    const list = screen.getAllByRole("listitem");
    expect(within(list[0]).getByRole("link", { name: "Go to description" })).toHaveAttribute("href", "/dashboard/properties/p1?show=description");
    expect(within(list[2]).getByRole("link", { name: "Open the flyer" })).toHaveAttribute("href", "/dashboard/properties/p1?show=flyer");
    expect(within(list[5]).queryByRole("link")).not.toBeInTheDocument();
    expect(within(list[6]).queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("The price is now $475,000. These are yours to remake: nothing is changed for you.")).toBeInTheDocument();
  });

  it("S2: says the flyer prints the description only when the flyer really uses those words", () => {
    state.history = changed();
    state.remake = remake({ stillShows: [description] });
    const listing = { address: "31 Sandpiper Ln", listPrice: 475000, description: "Offered at $489,000." };
    const withFlyer = (flyer: PriceFlyer) => <PriceChange property={after} canEdit flyer={flyer} />;
    const { rerender } = render(<PriceChange property={after} canEdit />);
    const first = () => screen.getAllByRole("listitem")[0].textContent ?? "";
    expect(first()).not.toContain("The flyer prints these words too.");
    rerender(withFlyer({ property: listing, agent: null }));
    expect(first()).toContain("The flyer prints these words too.");
    // The flyer's own words print the same figure, but not the listing's words: that is the flyer's own line, not this one.
    rerender(withFlyer({ property: { ...listing, flyer: { description: "Our own flyer words, at $489,000." } }, agent: null }));
    expect(first()).not.toContain("The flyer prints these words too.");
  });

  it("the flyer reminder follows the flyer's own price switch; pictures need photos and the price on", () => {
    const reminders = () => screen.getAllByRole("listitem").map((item) => item.textContent?.split(" ").slice(1, 4).join(" "));
    state.history = changed();
    state.remake = remake({ look: { ...look, flyerShow: false, flyerShowPrice: true, photoCount: 3 } });
    const { rerender } = render(<PriceChange property={after} canEdit />);
    expect(reminders()).toEqual(["A flyer downloaded", "A picture post", "Change the price"]);
    state.remake = remake({ look: { ...look, flyerShow: true, flyerShowPrice: false, photoCount: 3 } });
    rerender(<PriceChange property={after} canEdit />);
    expect(reminders()).toEqual(["A flyer with", "Change the price"]);
    state.remake = remake({ look: { ...look, flyerShowDefault: false, flyerShowPrice: true } });
    rerender(<PriceChange property={after} canEdit />);
    expect(reminders()).toEqual(["A flyer downloaded", "Change the price"]);
  });

  it("a link opens the tool on this page when the page gives a way to", () => {
    const onOpenTool = vi.fn();
    state.history = changed();
    state.remake = remake({ stillShows: [post] });
    render(<PriceChange property={after} canEdit onOpenTool={onOpenTool} />);
    fireEvent.click(screen.getAllByRole("link", { name: "Open Social posts" })[0]);
    expect(onOpenTool).toHaveBeenCalledWith("social", false);
  });

  it("E-e: the picture post reminder's link opens Social posts on a price change, here or by its address", () => {
    const onOpenTool = vi.fn();
    state.history = changed();
    state.remake = remake({ look: { ...look, photoCount: 3 } });
    render(<PriceChange property={after} canEdit onOpenTool={onOpenTool} />);
    const item = screen.getByText(/^A picture post/).closest("li")!;
    const link = within(item).getByRole("link", { name: "Open Social posts" });
    expect(link).toHaveAttribute("href", `/dashboard/properties/${after._id}?show=social&for=price_change`);
    fireEvent.click(link);
    expect(onOpenTool).toHaveBeenCalledWith("social", true);
  });

  it("ticking a reminder saves it, locked while it saves; done ones lose their link; all done says so", async () => {
    state.history = changed();
    state.remake = remake({ look: { ...look, flyerShowPrice: true } });
    let release = () => {};
    state.hold = new Promise((resolve) => (release = resolve));
    const { rerender } = render(<PriceChange property={after} canEdit />);
    const [flyer] = screen.getAllByRole("checkbox");
    fireEvent.click(flyer);
    expect(state.calls).toEqual([{ name: "propertyPrices:setDone", args: { changeId: "c1", item: "flyer", done: true } }]);
    for (const tick of screen.getAllByRole("checkbox")) expect(tick).toBeDisabled();
    await act(async () => release());
    state.history = changed({ changes: [change({ doneItems: ["flyer", "mls"] })] });
    rerender(<PriceChange property={after} canEdit />);
    expect(screen.getAllByRole("checkbox").every((tick) => (tick as HTMLInputElement).checked)).toBe(true);
    expect(screen.queryByRole("link", { name: "Open the flyer" })).not.toBeInTheDocument();
    expect(screen.getByText("Everything on this list is done.")).toBeInTheDocument();
  });

  it("W3: the net sheet line has no tick and a link to the net sheet; all ticked is never 'done' while a found line remains", () => {
    const onOpenTool = vi.fn();
    state.history = changed({ changes: [change({ doneItems: ["flyer", "mls"] })] });
    state.remake = remake({ stillShows: [{ kind: "netSheet", found: ["$489,000"] }] });
    const { rerender } = render(<PriceChange property={after} canEdit onOpenTool={onOpenTool} />);
    const [sheet] = screen.getAllByRole("listitem");
    expect(sheet.textContent).toBe("Your seller net sheet is worked out at $489,000. The price is now $475,000. If you gave the seller a net sheet PDF, it shows the old figure too.Open the net sheet");
    expect(within(sheet).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(sheet).getByRole("link", { name: "Open the net sheet" })).toHaveAttribute("href", "/dashboard/properties/p1?show=netSheet");
    fireEvent.click(within(sheet).getByRole("link", { name: "Open the net sheet" }));
    expect(onOpenTool).toHaveBeenCalledWith("netSheet", false);
    expect(screen.queryByText("Everything on this list is done.")).not.toBeInTheDocument();
    expect(screen.getByText("The price is now $475,000. These are yours to remake: nothing is changed for you.")).toBeInTheDocument();
    // The same for a description line.
    state.remake = remake({ stillShows: [description] });
    rerender(<PriceChange property={after} canEdit onOpenTool={onOpenTool} />);
    expect(screen.queryByText("Everything on this list is done.")).not.toBeInTheDocument();
    // Once nothing is found any more, all ticked is done.
    state.remake = remake();
    rerender(<PriceChange property={after} canEdit onOpenTool={onOpenTool} />);
    expect(screen.getByText("Everything on this list is done.")).toBeInTheDocument();
  });

  const unrecordedLine = "The price was changed to $469,000 without a dated record. Add it to the history to get the full list for $469,000.";

  it("X1: a price changed in Property info since the latest change: the list says so first, with the button, and the found lines beneath", async () => {
    state.history = changed({ priceCents: 46_900_000, untracked: true, changes: [change({ doneItems: ["flyer", "mls"] })] });
    state.remake = remake({ stillShows: [description, { kind: "netSheet", found: ["$475,000"] }] });
    const { rerender } = render(<PriceChange property={{ ...house, listPrice: 469000 }} canEdit />);
    const section = screen.getByRole("heading", { name: "After a price change" }).closest("section") as HTMLElement;
    const first = within(section).getByText(unrecordedLine);
    const button = within(section).getByRole("button", { name: "Add it to the history" });
    const items = within(section).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    // First line, then its button, then the found lines.
    expect(first.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(button.compareDocumentPosition(items[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // No reminders claimed, never complete.
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByText("Everything on this list is done.")).not.toBeInTheDocument();
    expect(screen.queryByText(/These are yours to remake/)).not.toBeInTheDocument();
    // Nothing found: the section still shows, with the line and the button, and is not called done.
    state.remake = remake();
    rerender(<PriceChange property={{ ...house, listPrice: 469000 }} canEdit />);
    expect(screen.getByText(unrecordedLine)).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.queryByText("Everything on this list is done.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add it to the history" }));
    expect(state.calls).toEqual([{ name: "propertyPrices:addToHistory", args: { propertyId: "p1", basedOn: 469000 } }]);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Added to the price history."));
    // Recorded: the full list for the new price, and the reader is put on it.
    state.history = changed({ priceCents: 46_900_000, changes: [change({ _id: "c2", fromCents: 47_500_000, toCents: 46_900_000, recordedAfterwards: true }), change()] });
    rerender(<PriceChange property={{ ...house, listPrice: 469000 }} canEdit />);
    expect(screen.queryByText(unrecordedLine)).not.toBeInTheDocument();
    expect(screen.getAllByRole("checkbox").length).toBeGreaterThan(0);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "After a price change" }));
  });

  it("X1: adding refused: the reason under the button, which keeps the focus", async () => {
    state.history = changed({ priceCents: 46_900_000, untracked: true });
    state.remake = remake();
    state.fail = "The price was changed somewhere else to $459,000 while you were typing. Look at it, then try again.";
    render(<PriceChange property={{ ...house, listPrice: 469000 }} canEdit />);
    const button = screen.getByRole("button", { name: "Add it to the history" });
    fireEvent.click(button);
    await waitFor(() => expect(said(button)).toEqual([state.fail]));
    await waitFor(() => expect(document.activeElement).toBe(button));
  });
});

describe("price history", () => {
  it("lists each change newest first with when and who; one added afterwards says so; cents are shown", () => {
    state.history = history({
      priceCents: 46_900_000,
      changes: [
        change({ _id: "c2", fromCents: 47_500_000, toCents: 46_900_000, recordedAfterwards: true, byName: null, at: new Date(2026, 11, 9, 9, 5).getTime() }),
        change({ fromCents: 48_900_050 }),
      ],
    });
    render(<PriceHistory property={{ ...house, listPrice: 469000 }} canEdit />);
    const rows = within(screen.getByRole("list", { name: "Price changes, newest first" })).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      "$469,000, down from $475,000 · Recorded afterwards on December 9, 2026, 9:05 AM · a teammate",
      "$475,000, down from $489,000.50 · December 8, 2026, 2:20 PM · Sam Agent",
    ]);
  });

  it("with none: says so", () => {
    state.history = history();
    render(<PriceHistory property={house} canEdit />);
    expect(screen.getByText("No price changes recorded yet.")).toBeInTheDocument();
  });

  it("a price changed in Property info: a plain line, and for editors on Live a way to add it", async () => {
    state.history = changed({ priceCents: 46_900_000, untracked: true });
    render(<PriceHistory property={{ ...house, listPrice: 469000 }} canEdit />);
    expect(screen.getByText("The price is now $469,000. That change has no date on record.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add it to the history" }));
    expect(state.calls).toEqual([{ name: "propertyPrices:addToHistory", args: { propertyId: "p1", basedOn: 469000 } }]);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Added to the price history."));
  });

  it("nit: a price removed in Property info after a change says so", () => {
    state.history = changed({ priceCents: null, cleared: true });
    render(<PriceHistory property={{ ...house, listPrice: undefined }} canEdit />);
    expect(screen.getByText("The price was removed in Property info.")).toBeInTheDocument();
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Download the price history (PDF)"]);
  });

  it("E-m: with at least one change, a plain button downloads the seller's copy: prices and when, never who", async () => {
    state.history = history({
      priceCents: 46_900_000,
      changes: [change({ _id: "c2", fromCents: 47_500_000, toCents: 46_900_000, recordedAfterwards: true, byName: "Sam Agent" })],
    });
    const agent = { name: "Sam Agent", phone: "239-555-0100" } as never;
    render(<PriceHistory property={{ ...house, listPrice: 469000 }} canEdit={false} address="12 Palm Ave, Naples, FL 34102" agent={agent} />);
    // Also for those who only look.
    const button = screen.getByRole("button", { name: "Download the price history (PDF)" });
    expect(button).not.toHaveClass("bg-primary");
    fireEvent.click(button);
    await waitFor(() => expect(pdf.download).toHaveBeenCalledTimes(1));
    const [sent, stillCurrent] = pdf.download.mock.calls[0] as [Record<string, unknown>, () => boolean];
    expect(sent).toMatchObject({ address: "12 Palm Ave, Naples, FL 34102", priceCents: 46_900_000, agent });
    expect(sent.changes).toEqual([{ fromCents: 47_500_000, toCents: 46_900_000, at: expect.any(Number), recordedAfterwards: true }]);
    expect(JSON.stringify(sent.changes)).not.toContain("Sam Agent");
    expect(stillCurrent()).toBe(true);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("E-m: no download with no changes; a cleared price prints no price now; a file made from an older history is refused", async () => {
    state.history = history();
    const { rerender } = render(<PriceHistory property={house} canEdit />);
    expect(screen.queryByRole("button", { name: "Download the price history (PDF)" })).not.toBeInTheDocument();
    state.history = changed({ priceCents: null, cleared: true });
    rerender(<PriceHistory property={{ ...house, listPrice: undefined }} canEdit />);
    pdf.result = false;
    fireEvent.click(screen.getByRole("button", { name: "Download the price history (PDF)" }));
    await waitFor(() => expect(pdf.download).toHaveBeenCalledTimes(1));
    expect((pdf.download.mock.calls[0][0] as { priceCents: unknown }).priceCents).toBeNull();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("The price history changed while the PDF was being made. Press Download again."));
  });

  it("adding refused: the reason under the button, which keeps the focus", async () => {
    state.history = changed({ priceCents: 46_900_000, untracked: true });
    state.fail = "The price was changed somewhere else to $459,000 while you were typing. Look at it, then try again.";
    render(<PriceHistory property={{ ...house, listPrice: 469000 }} canEdit />);
    const button = screen.getByRole("button", { name: "Add it to the history" });
    fireEvent.click(button);
    await waitFor(() => expect(said(button)).toEqual([state.fail]));
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  it("W5: off Live, the history always says changes are recorded once Live, never 'No price changes recorded yet.' alone", () => {
    state.history = history({ stage: "marketing", priceCents: 46_000_000 });
    const { rerender } = render(<PriceHistory property={{ ...house, stage: "marketing", listPrice: 460000 }} canEdit />);
    expect(screen.getByText("Price changes are recorded with a date while the property is Live.")).toBeInTheDocument();
    expect(screen.queryByText("No price changes recorded yet.")).not.toBeInTheDocument();
    // A viewer too.
    rerender(<PriceHistory property={{ ...house, stage: "marketing", listPrice: 460000 }} canEdit={false} />);
    expect(screen.getByText("Price changes are recorded with a date while the property is Live.")).toBeInTheDocument();
    // With changes from when it was Live: the rows and the line.
    state.history = changed({ stage: "under_contract" });
    rerender(<PriceHistory property={{ ...after, stage: "under_contract" }} canEdit />);
    expect(screen.getByText("$475,000, down from $489,000")).toBeInTheDocument();
    expect(screen.getByText("Price changes are recorded with a date while the property is Live.")).toBeInTheDocument();
  });

  it("not on Live, an editor is told why there is no button; a viewer sees the history and the reason they cannot change it", () => {
    state.history = changed({ stage: "under_contract", priceCents: 46_900_000, untracked: true });
    const { rerender } = render(<PriceHistory property={{ ...house, stage: "under_contract", listPrice: 469000 }} canEdit />);
    expect(screen.queryByRole("button", { name: "Add it to the history" })).not.toBeInTheDocument();
    expect(screen.getByText("Price changes are recorded with a date while the property is Live.")).toBeInTheDocument();
    state.history = changed({ priceCents: 46_900_000, untracked: true });
    rerender(<PriceHistory property={{ ...house, listPrice: 469000 }} canEdit={false} />);
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Download the price history (PDF)"]);
    expect(screen.getByText("$475,000, down from $489,000")).toBeInTheDocument();
    expect(screen.getByText("Only people who can edit this property change the price.")).toBeInTheDocument();
  });
});

describe("B37: a message to the seller saying the new price, to copy", () => {
  const agent = { name: "Sam Lee", brokerageName: "Gulf Realty", phone: "2395550142" };
  const details = (extra: Record<string, unknown> = {}) => ({ property: { address: "48 Heron Lane" }, seller: { _id: "c9", name: "Maria Perez" }, agent, ...extra });
  const text = () => screen.getByRole("region", { name: "The message to the seller" }).textContent;
  const clipboard = (writeText: () => Promise<void>) => {
    const spy = vi.fn(writeText);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: spy } });
    return spy;
  };

  it("sits first under After a price change, says the change with its date, and Copy copies exactly what is shown", async () => {
    state.history = changed();
    state.remake = remake();
    state.details = details();
    const copied = clipboard(async () => {});
    render(<PriceChange property={after} canEdit />);
    const section = screen.getByRole("heading", { name: "After a price change" }).closest("section") as HTMLElement;
    expect(within(section).getByRole("heading", { name: "Tell the seller" })).toBeInTheDocument();
    expect(text()).toBe(
      "Hi Maria Perez, the asking price for 48 Heron Lane is now $475,000, down from $489,000, as of December 8, 2026.\n\nSam Lee · Gulf Realty\n(239) 555-0142",
    );
    expect(screen.getByText("A message to copy into your own email or text. Nothing is sent for you.")).toBeInTheDocument();
    expect(screen.queryByText(/No seller is linked/)).toBeNull();
    expect(screen.queryByRole("link", { name: /in Personalize/ })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy the message" }));
    });
    expect(copied).toHaveBeenCalledWith(text());
    expect(toast.success).toHaveBeenCalledWith("Copied. Paste it into your own email or message to the seller.");
    expect(state.calls).toEqual([]);
  });

  it("no seller, or agent details missing: the message still reads right, and the reason and where to add them are under it", () => {
    state.history = changed();
    state.remake = remake();
    state.details = details({ seller: null, agent: { name: "Sam Lee" } });
    const { rerender } = render(<PriceChange property={after} canEdit />);
    expect(text()).toBe("Hi, the asking price for 48 Heron Lane is now $475,000, down from $489,000, as of December 8, 2026.\n\nSam Lee");
    expect(screen.getByText("No seller is linked to this property. Choose one under Seller in Property info, and the message greets them by name.")).toBeInTheDocument();
    expect(screen.getByText(/^Your brokerage and phone number are missing from the end of it\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add them in Personalize" })).toHaveAttribute("href", "/dashboard/personalize");
    state.details = details({ agent: null });
    rerender(<PriceChange property={after} canEdit />);
    expect(text()).toBe("Hi Maria Perez, the asking price for 48 Heron Lane is now $475,000, down from $489,000, as of December 8, 2026.");
    expect(screen.getByText(/^Your name, brokerage and phone number are missing/)).toBeInTheDocument();
  });

  it("follows the newest change; a raise says up; one recorded afterwards gives no date", () => {
    state.remake = remake();
    state.details = details({ agent: { ...agent, phone: "" } });
    state.history = changed({ changes: [change({ fromCents: 46_000_000 }), change({ _id: "c0" })] });
    const { rerender } = render(<PriceChange property={after} canEdit />);
    expect(text()).toContain("is now $475,000, up from $460,000, as of December 8, 2026.");
    expect(screen.getByText(/^Your phone number is missing from the end of it\./)).toBeInTheDocument();
    state.history = changed({ changes: [change({ recordedAfterwards: true })] });
    rerender(<PriceChange property={after} canEdit />);
    expect(text()).toContain("is now $475,000, down from $489,000.\n");
  });

  it("is not there with no change on record, when the price now is not the recorded one, while loading, or for a viewer", () => {
    const gone = () => expect(screen.queryByRole("heading", { name: "Tell the seller" })).toBeNull();
    state.remake = remake();
    state.details = details();
    state.history = history({ priceCents: 47_500_000 });
    const { rerender } = render(<PriceChange property={after} canEdit />);
    gone();
    state.history = changed({ priceCents: 46_900_000, untracked: true });
    rerender(<PriceChange property={{ ...house, listPrice: 469000 }} canEdit />);
    gone();
    state.history = changed();
    state.details = undefined;
    rerender(<PriceChange property={after} canEdit />);
    gone();
    state.details = details();
    rerender(<PriceChange property={after} canEdit={false} />);
    gone();
    rerender(<PriceChange property={after} canEdit />);
    expect(screen.getByRole("heading", { name: "Tell the seller" })).toBeInTheDocument();
  });

  it("a browser that refuses copying: the same message in a box, selected, with how to copy it", async () => {
    state.history = changed();
    state.remake = remake();
    state.details = details();
    clipboard(async () => {
      throw new Error("NotAllowedError");
    });
    render(<PriceChange property={after} canEdit />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy the message" }));
    });
    const field = screen.getByLabelText("The message to copy") as HTMLTextAreaElement;
    expect(field.value).toBe(text());
    expect(field).toHaveFocus();
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, field.value.length]);
    expect(field).not.toHaveAttribute("placeholder");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("a linked seller whose contact was removed: the line says so, and the message greets nobody", () => {
    state.history = changed();
    state.remake = remake();
    state.details = details({ property: { address: "48 Heron Lane", sellerContactId: "c9" }, seller: null });
    render(<PriceChange property={after} canEdit />);
    expect(text()).toMatch(/^Hi, the asking price/);
    expect(screen.getByText("The seller linked to this property was removed. Choose one under Seller in Property info.")).toBeInTheDocument();
    expect(screen.queryByText(/No seller is linked/)).toBeNull();
  });

  it("greets the seller by the name as saved, never a guessed first name", () => {
    const opening = (sellerName: string | null) =>
      sellerPriceMessage({ sellerName, address: "48 Heron Lane", change: change(), agentLines: [] }).split(" the asking price")[0];
    expect(opening("  Maria   Perez ")).toBe("Hi Maria Perez,");
    expect(opening("Maria and Tom Perez")).toBe("Hi Maria and Tom Perez,");
    expect(opening("Sunrise Homes")).toBe("Hi Sunrise Homes,");
    expect(opening("Captain Tom Perez")).toBe("Hi Captain Tom Perez,");
    expect(opening("   ")).toBe("Hi,");
    expect(opening(null)).toBe("Hi,");
  });
});

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { PropertyWorkspace } from "@/components/dashboard/property-workspace";
import { OffersSection } from "@/components/dashboard/property-offers";
import { offersPrintText } from "@/components/dashboard/property-offers-pdf";
import type * as OffersPdf from "@/components/dashboard/property-offers-pdf";
import { PLATFORM_NAME } from "@/lib/constants";
import { stageProgress, stepsFor } from "../../convex/lib/propertyStages";
import { NO_CONTINGENCIES, OFFERS_NOT_ADVICE, OFFERS_NOT_ADVICE_VIEWER, OFFER_WITHDRAWN, offerRows, type OfferTerms } from "../../convex/lib/offers";
import type { Id } from "../../convex/_generated/dataModel";

const state = vi.hoisted(() => ({
  workspace: undefined as unknown,
  offers: [] as unknown,
  sheet: null as unknown,
  role: "owner",
  calls: [] as { name: string; args: unknown }[],
  fail: null as string | null,
  hold: null as Promise<void> | null,
  loading: false,
  pdf: vi.fn(async (_input: unknown) => {}),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "someone-else" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(() => "saved-toast"), error: vi.fn(), dismiss: vi.fn() } }));
vi.mock("convex/react", () => {
  const call = (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    state.calls.push({ name: getFunctionName(ref), args });
    if (state.hold) await state.hold;
    if (state.fail) throw new Error(`[CONVEX M(x)] Server Error\nUncaught Error: ${state.fail}\n    at handler`);
    return "new-offer-id";
  };
  return {
    useMutation: call,
    useAction: call,
    useConvexAuth: () => ({ isAuthenticated: true }),
    usePaginatedQuery: () => ({ results: [], status: "Exhausted", loadMore: () => {} }),
  };
});
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args?: unknown) => {
    const name = getFunctionName(ref);
    if (args === "skip") return undefined;
    // Arriving: edit rights and the offers come a moment after the page.
    if (state.loading && ["users:getCurrent", "organizations:getCurrent", "propertyOffers:list"].includes(name)) return undefined;
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: state.role };
    if (name === "properties:get") return state.workspace;
    if (name === "propertyOffers:list") return state.offers;
    if (name === "propertyShowings:list") return [];
    if (name === "propertyShowings:ids") return [];
    if (name === "netSheets:get") return state.sheet;
    if (name === "contacts:pickList") return { contacts: [], more: false };
    return undefined;
  },
}));
vi.mock("@/components/dashboard/property-offers-pdf", async (importOriginal) => ({
  ...(await importOriginal<typeof OffersPdf>()),
  downloadOffersPdf: state.pdf,
}));
vi.mock("@react-pdf/renderer", () => {
  const pass = ({ children }: { children?: unknown }) => children ?? null;
  return {
    Document: pass,
    Page: pass,
    Text: pass,
    View: pass,
    StyleSheet: { create: <T,>(styles: T) => styles },
    pdf: () => ({ toBlob: async () => new Blob(["%PDF"]) }),
  };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.workspace = undefined;
  state.offers = [];
  state.sheet = null;
  state.role = "owner";
  state.calls = [];
  state.fail = null;
  state.hold = null;
  state.loading = false;
  window.sessionStorage.clear();
});

const agent = { name: "Sam Agent", phone: "239-555-0100", email: "sam@example.com", brokerageName: "Sample Realty" };
const house = { _id: "p1" as Id<"properties">, address: "12 Palm Way", city: "Cape Coral", state: "FL", zip: "33904" };
const saved = (
  id: string,
  label: string,
  priceCents: number,
  extra: Partial<OfferTerms> & { updatedAt?: number; withdrawnAt?: number; onSellerPage?: boolean } = {},
) => ({
  _id: id,
  label,
  priceCents,
  contingencies: { ...NO_CONTINGENCIES },
  updatedAt: 100,
  ...extra,
});
const formFor = (offer: { label: string }) => ({
  label: offer.label,
  price: "400,000",
  financing: "",
  financingOther: "",
  downIsPercent: false,
  down: "",
  earnest: "",
  closingDate: "",
  contingencies: { ...NO_CONTINGENCIES },
  noContingencies: false,
  otherContingencies: "",
  contingencyNotes: "",
  concessions: "",
  escalationUpTo: "",
  escalationBy: "",
  escalationNotes: "",
  notes: "",
});
const three = [saved("o1", "Offer 1", 40_000_000), saved("o2", "Offer 2", 45_000_000), saved("o3", "Offer 3", 42_500_000)];
const section = () => within(screen.getByRole("region", { name: "Offers" }));
const editor = () => within(screen.getByRole("form"));
const callsTo = (name: string) => state.calls.filter((call) => call.name === name).map((call) => call.args);
const draftKey = (id: string) => `realplatform.offerDraft.v1:someone-else:p1:${id}`;

function workspace(stage: string) {
  const property = { ...house, stage, photoCount: 0, photosReadCount: 0, completedSteps: [] as string[] };
  return {
    property,
    photos: [],
    seller: null,
    agent,
    steps: stepsFor(property as never),
    progress: stageProgress(property as never),
    assistant: { configured: false, unreadPhotos: 0, readEstimateUsd: 0, descriptionEstimateUsd: 0.05, spentUsd: 0 },
    video: { connected: false, planEstimateUsd: 3, minPhotos: 8, filmUrl: null, posterUrl: null, reels: [] },
  };
}

describe("offers: entering them", () => {
  it("starts empty, with no PDF until there is an offer", () => {
    render(<OffersSection property={house} agent={agent} canEdit />);
    expect(section().getByText("No offers yet.")).toBeInTheDocument();
    expect(section().getByRole("button", { name: "Download PDF" })).toBeDisabled();
    expect(section().getByText("Add an offer to make the PDF.")).toBeInTheDocument();
    expect(section().getByText(OFFERS_NOT_ADVICE)).toBeInTheDocument();
  });

  it("adds an offer from the boxes, in whole cents and as entered, with no placeholder in any box", async () => {
    render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getByRole("button", { name: "Add an offer" }));
    expect(editor().getByRole("heading", { name: "A new offer" })).toBeInTheDocument();
    const name = editor().getByLabelText("Offer name");
    expect(name).toHaveValue("Offer 1");
    expect(name).toHaveFocus();
    expect(name).toHaveAccessibleDescription("Like Offer 1 or the buyer's name.");
    for (const box of screen.getByRole("form").querySelectorAll("input, textarea")) expect(box.getAttribute("placeholder")).toBeNull();
    fireEvent.change(editor().getByLabelText("Offer price"), { target: { value: "$425,000" } });
    fireEvent.change(editor().getByRole("combobox", { name: "Financing" }), { target: { value: "fha" } });
    fireEvent.click(within(editor().getByRole("group", { name: "How the down payment is entered" })).getByRole("button", { name: "% of price" }));
    fireEvent.change(editor().getByLabelText("Down payment, percent of the price"), { target: { value: "3.5" } });
    fireEvent.change(editor().getByLabelText("Earnest money deposit"), { target: { value: "10,000" } });
    fireEvent.change(editor().getByLabelText("Closing date"), { target: { value: "2027-03-05" } });
    fireEvent.click(editor().getByRole("checkbox", { name: "Inspection" }));
    fireEvent.change(editor().getByLabelText("Contingency periods and notes"), { target: { value: "Inspection 10 days" } });
    expect(editor().getByText("These terms are not saved yet.")).toBeInTheDocument();
    fireEvent.click(editor().getByRole("button", { name: "Add this offer" }));
    await waitFor(() => expect(callsTo("propertyOffers:add")).toHaveLength(1));
    expect(callsTo("propertyOffers:add")[0]).toEqual({
      propertyId: "p1",
      terms: {
        label: "Offer 1",
        priceCents: 42_500_000,
        financing: "fha",
        downPaymentPercentHundredths: 350,
        earnestMoneyCents: 1_000_000,
        closingDate: "2027-03-05",
        contingencies: { inspection: true, financing: false, appraisal: false, saleOfBuyersHome: false },
        contingencyNotes: "Inspection 10 days",
      },
    });
    await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith("Offer added.");
    expect(window.sessionStorage.getItem(draftKey("new"))).toBeNull();
    // A later save refused takes away the earlier "added" message.
    fireEvent.click(section().getByRole("button", { name: "Add an offer" }));
    fireEvent.click(editor().getByRole("button", { name: "Add this offer" }));
    expect(toast.dismiss).toHaveBeenCalledWith("saved-toast");
  });

  it("says what is wrong when a box is left, and a refused save goes to the first box to fix", () => {
    render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getByRole("button", { name: "Add an offer" }));
    const price = editor().getByLabelText("Offer price");
    fireEvent.change(price, { target: { value: "-425,000" } });
    expect(editor().queryByText("Leave off the minus sign.")).not.toBeInTheDocument();
    fireEvent.blur(price);
    expect(editor().getByText("Leave off the minus sign.")).toBeInTheDocument();
    expect(price).toHaveAccessibleDescription("In dollars, like 425,000. Leave off the minus sign.");
    fireEvent.change(price, { target: { value: "425,000" } });
    expect(editor().queryByText("Leave off the minus sign.")).not.toBeInTheDocument();
    const down = editor().getByLabelText("Down payment, in dollars");
    fireEvent.change(down, { target: { value: "20%" } });
    fireEvent.blur(down);
    expect(editor().getByText("For a percent, press % of price.")).toBeInTheDocument();
    fireEvent.change(editor().getByLabelText("Offer name"), { target: { value: " " } });
    const scroll = vi.fn();
    Object.assign(HTMLElement.prototype, { scrollIntoView: scroll });
    fireEvent.click(editor().getByRole("button", { name: "Add this offer" }));
    expect(editor().getByLabelText("Offer name")).toHaveFocus();
    expect(editor().getByText("Give the offer a name.")).toBeInTheDocument();
    expect(scroll).toHaveBeenCalled();
    expect(callsTo("propertyOffers:add")).toHaveLength(0);
  });
});

describe("offers: side by side", () => {
  it("keeps the agent's order, never by price, with every cell the same and no ranking words", () => {
    state.offers = three;
    render(<OffersSection property={house} agent={agent} canEdit />);
    const table = within(section().getByRole("table", { name: "Offers side by side" }));
    expect(table.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Term", "Offer 1", "Offer 2", "Offer 3"]);
    const priceRow = table.getByRole("rowheader", { name: "Price" }).closest("tr")!;
    const cells = within(priceRow).getAllByRole("cell");
    expect(cells.map((cell) => cell.textContent)).toEqual(["$400,000.00", "$450,000.00", "$425,000.00"]);
    expect(new Set(table.getAllByRole("cell").map((cell) => cell.className)).size).toBe(2); // terms, and the change buttons
    const words = screen.getByRole("region", { name: "Offers" }).textContent!.replace(OFFERS_NOT_ADVICE, "");
    expect(words).not.toMatch(/best|highest|lowest|strongest|recommend|rank/i);
    expect(section().queryByRole("button", { name: /sort/i })).not.toBeInTheDocument();
    // A phone gets one card per offer, in the same order.
    const cards = within(section().getByRole("list", { name: "Offers, one by one" })).getAllByRole("heading");
    expect(cards.map((card) => card.textContent)).toEqual(["Offer 1", "Offer 2", "Offer 3"]);
  });

  it("moves an offer and removes one only after asking", async () => {
    state.offers = three;
    render(<OffersSection property={house} agent={agent} canEdit />);
    const table = within(section().getByRole("table", { name: "Offers side by side" }));
    // Columns move left and right; never "earlier" or "later", which read as moving a date.
    expect(table.getByRole("button", { name: "Move Offer 1 left" })).toHaveTextContent("Move left");
    expect(table.getByRole("button", { name: "Move Offer 1 left" })).toBeDisabled();
    expect(table.getByRole("button", { name: "Move Offer 3 right" })).toHaveTextContent("Move right");
    expect(table.getByRole("button", { name: "Move Offer 3 right" })).toBeDisabled();
    // The phone's cards move up and down.
    const cards = within(section().getByRole("list", { name: "Offers, one by one" }));
    expect(cards.getByRole("button", { name: "Move Offer 2 up" })).toHaveTextContent("Move up");
    expect(cards.getByRole("button", { name: "Move Offer 2 down" })).toHaveTextContent("Move down");
    expect(section().queryByRole("button", { name: /earlier|later/i })).not.toBeInTheDocument();
    fireEvent.click(table.getByRole("button", { name: "Move Offer 3 left" }));
    await waitFor(() => expect(callsTo("propertyOffers:move")).toEqual([{ id: "o3", direction: "earlier" }]));
    fireEvent.click(table.getByRole("button", { name: "Remove Offer 2" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.getByText("Remove Offer 2?")).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(callsTo("propertyOffers:remove")).toEqual([{ id: "o2" }]));
    // Each button is 44 px tall to the finger on a phone.
    for (const button of table.getAllByRole("button")) expect(button.className).toMatch(/(^| )min-h-11( |$)/);
  });

  it("a member who may only view sees the offers and can download them, nothing else", async () => {
    state.offers = three;
    render(<OffersSection property={house} agent={agent} canEdit={false} />);
    for (const name of [/^Edit/, /^Move/, /^Remove/, /^Mark/, "Add an offer"]) expect(section().queryAllByRole("button", { name })).toHaveLength(0);
    fireEvent.click(section().getByRole("button", { name: "Download PDF" }));
    await waitFor(() => expect(state.pdf).toHaveBeenCalledOnce());
    expect(state.pdf.mock.calls[0][0]).toMatchObject({ address: "12 Palm Way, Cape Coral, FL 33904", offers: three });
  });
});

describe("offers: withdrawn", () => {
  const withdrawnOn = new Date(2026, 11, 8, 15, 0).getTime();

  it("put back in: a private note on the agent's screen, for viewers too, and never on the seller's page", async () => {
    const backIn = { withdrawnAt: withdrawnOn, backAt: new Date(2026, 11, 9, 10, 0).getTime() };
    const note = "Was withdrawn on December 8, 2026; back in on December 9, 2026. Only you and your team see this.";
    state.offers = [saved("o1", "Offer 1", 40_000_000), saved("o2", "Offer 2", 45_000_000, { backIn } as never)];
    render(<OffersSection property={house} agent={agent} canEdit />);
    const table = within(section().getByRole("table", { name: "Offers side by side" }));
    expect(table.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Term", "Offer 1", `Offer 2${note}`]);
    expect(within(section().getByRole("list", { name: "Offers, one by one" })).getByText(note)).toBeInTheDocument();
    // A standing offer again: offered for withdrawing, and printed like any other.
    expect(table.getByRole("button", { name: "Mark Offer 2 withdrawn" })).toBeInTheDocument();
    fireEvent.click(section().getByRole("button", { name: "Download PDF" }));
    await waitFor(() => expect(state.pdf).toHaveBeenCalledOnce());
    const printed = offersPrintText({ address: "12 Palm Way", offers: (state.pdf.mock.calls[0][0] as { offers: OfferTerms[] }).offers, preparedOn: new Date() });
    expect(printed.pages[0].labels).toEqual(["Offer 1", "Offer 2"]);
    expect(JSON.stringify(printed)).not.toMatch(/withdrawn|back in|your team/i);
    cleanup();
    render(<OffersSection property={house} agent={agent} canEdit={false} />);
    expect(within(section().getByRole("table", { name: "Offers side by side" })).getByText(note)).toBeInTheDocument();
    // Withdrawn again: the withdrawn line, not the note.
    cleanup();
    state.offers = [saved("o2", "Offer 2", 45_000_000, { backIn, withdrawnAt: backIn.backAt + 1 } as never)];
    render(<OffersSection property={house} agent={agent} canEdit />);
    expect(section().queryByText(note)).not.toBeInTheDocument();
    expect(section().getAllByText("Withdrawn on December 9, 2026. No longer a live offer.").length).toBeGreaterThan(0);
  });

  it("a withdrawn offer stays on the screen, marked in words, and is left off the seller's page unless ticked back on", async () => {
    state.offers = [saved("o1", "Offer 1", 40_000_000), saved("o2", "Offer 2", 45_000_000, { withdrawnAt: withdrawnOn }), saved("o3", "Offer 3", 42_500_000)];
    render(<OffersSection property={house} agent={agent} canEdit />);
    const table = within(section().getByRole("table", { name: "Offers side by side" }));
    // Still in its place, with its terms; said in words (not a colour), on wide screens and phones alike.
    expect(table.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "Term",
      "Offer 1",
      "Offer 2Withdrawn on December 8, 2026. No longer a live offer.Show on the seller's page",
      "Offer 3",
    ]);
    const cards = within(section().getByRole("list", { name: "Offers, one by one" }));
    expect(cards.getByText("Withdrawn on December 8, 2026. No longer a live offer.")).toBeInTheDocument();
    // Not on the seller's page yet: no heading line to show.
    expect(table.queryByText(/^The PDF heads it/)).not.toBeInTheDocument();
    expect(table.getByRole("button", { name: "Mark Offer 2 not withdrawn" })).toHaveTextContent("Mark not withdrawn");
    expect(table.getByRole("button", { name: "Mark Offer 1 withdrawn" })).toHaveTextContent("Mark withdrawn");
    // Left off the PDF, and said so.
    expect(section().getByText("The PDF leaves out 1 withdrawn offer. To include it, tick Show on the seller's page under it.")).toBeInTheDocument();
    fireEvent.click(section().getByRole("button", { name: "Download PDF" }));
    await waitFor(() => expect(state.pdf).toHaveBeenCalledOnce());
    expect((state.pdf.mock.calls[0][0] as { offers: { label: string }[] }).offers.map((offer) => offer.label)).toEqual(["Offer 1", "Offer 3"]);
    // Ticking it back on, and marking or un-marking, save at once.
    fireEvent.click(table.getByRole("checkbox", { name: "Show Offer 2 on the seller's page" }));
    await waitFor(() => expect(callsTo("propertyOffers:showOnSellerPage")).toEqual([{ id: "o2", on: true }]));
    fireEvent.click(table.getByRole("button", { name: "Mark Offer 2 not withdrawn" }));
    await waitFor(() => expect(callsTo("propertyOffers:withdraw")).toEqual([{ id: "o2", withdrawn: false }]));
    expect(toast.success).toHaveBeenCalledWith("Offer 2 is no longer withdrawn.");
    fireEvent.click(table.getByRole("button", { name: "Mark Offer 3 withdrawn" }));
    await waitFor(() => expect(callsTo("propertyOffers:withdraw")).toEqual([{ id: "o2", withdrawn: false }, { id: "o3", withdrawn: true }]));
    expect(toast.success).toHaveBeenCalledWith("Offer 3 is marked withdrawn.");
    // Buyers' names are often plural: the offer is withdrawn, not they.
    expect(OFFER_WITHDRAWN.marked("The Okonkwos")).toBe("The offer from The Okonkwos is marked withdrawn.");
    expect(OFFER_WITHDRAWN.unmarked("The Okonkwos")).toBe("The offer from The Okonkwos is no longer withdrawn.");
    for (const control of [...table.getAllByRole("button"), ...table.getAllByRole("checkbox").map((box) => box.closest("label")!)]) {
      expect(control.className).toMatch(/(^| )min-h-11( |$)/);
    }
  });

  it("ticked back on, it goes on the seller's page headed as withdrawn on its date, and the screen says that heading", async () => {
    state.offers = [saved("o1", "Offer 1", 40_000_000), saved("o2", "Offer 2", 45_000_000, { withdrawnAt: withdrawnOn, onSellerPage: true })];
    render(<OffersSection property={house} agent={agent} canEdit />);
    const table = within(section().getByRole("table", { name: "Offers side by side" }));
    expect(table.getByRole("checkbox", { name: "Show Offer 2 on the seller's page" })).toBeChecked();
    expect(table.getByText('The PDF heads it "Offer 2 (withdrawn December 8, 2026)".')).toBeInTheDocument();
    expect(section().queryByText(/The PDF leaves out/)).not.toBeInTheDocument();
    fireEvent.click(section().getByRole("button", { name: "Download PDF" }));
    await waitFor(() => expect(state.pdf).toHaveBeenCalledOnce());
    expect((state.pdf.mock.calls[0][0] as { offers: { label: string }[] }).offers.map((offer) => offer.label)).toEqual(["Offer 1", "Offer 2 (withdrawn December 8, 2026)"]);
    expect(offersPrintText({ address: "12 Palm Way", offers: (state.pdf.mock.calls[0][0] as { offers: OfferTerms[] }).offers, preparedOn: new Date() }).pages[0].labels).toEqual([
      "Offer 1",
      "Offer 2 (withdrawn December 8, 2026)",
    ]);
  });

  it("every offer withdrawn and none ticked: nothing to print, and it says why", () => {
    state.offers = [saved("o1", "Offer 1", 40_000_000, { withdrawnAt: withdrawnOn })];
    render(<OffersSection property={house} agent={agent} canEdit />);
    expect(section().getByRole("button", { name: "Download PDF" })).toBeDisabled();
    expect(section().getByText("Every offer is withdrawn. Tick Show on the seller's page under one to print it.")).toBeInTheDocument();
  });

  it("a member who may only view sees what is withdrawn and what the PDF leaves out, and can change neither", () => {
    state.offers = [
      saved("o1", "Offer 1", 40_000_000),
      saved("o2", "Offer 2", 45_000_000, { withdrawnAt: withdrawnOn }),
      saved("o3", "Offer 3", 42_500_000, { withdrawnAt: withdrawnOn, onSellerPage: true }),
    ];
    render(<OffersSection property={house} agent={agent} canEdit={false} />);
    expect(section().queryAllByRole("checkbox")).toHaveLength(0);
    expect(section().queryAllByRole("button", { name: /^Mark/ })).toHaveLength(0);
    const table = within(section().getByRole("table", { name: "Offers side by side" }));
    expect(table.getByText("Not on the seller's page.")).toBeInTheDocument();
    expect(table.getByText('On the seller\'s page, headed "Offer 3 (withdrawn December 8, 2026)".')).toBeInTheDocument();
    expect(section().getByText("The PDF leaves out 1 withdrawn offer.")).toBeInTheDocument();
    cleanup();
    state.offers = [saved("o2", "Offer 2", 45_000_000, { withdrawnAt: withdrawnOn })];
    render(<OffersSection property={house} agent={agent} canEdit={false} />);
    expect(section().getByText("Every offer is withdrawn, so there is nothing to print.")).toBeInTheDocument();
  });

  it("the Remove dialog says when the seller net sheet uses that offer's price or concessions, and only then", async () => {
    const used = "The seller net sheet uses this offer's figures; they stay on the sheet until you change them.";
    state.offers = [saved("o1", "Offer 1", 40_000_000), saved("o2", "Offer 2", 45_000_000), saved("o3", "Offer 3", 46_000_000)];
    state.sheet = {
      salePriceCents: 40_000_000,
      lines: [],
      priceFrom: { offerId: "o1", label: "Offer 1", priceCents: 40_000_000, termsAt: 1 },
      concessionsFrom: { offerId: "o2", label: "Offer 2", cents: 600_000, termsAt: 1 },
      updatedAt: 5,
    };
    render(<OffersSection property={house} agent={agent} canEdit />);
    const table = within(section().getByRole("table", { name: "Offers side by side" }));
    for (const [label, says] of [["Offer 1", true], ["Offer 2", true], ["Offer 3", false]] as const) {
      fireEvent.click(table.getByRole("button", { name: `Remove ${label}` }));
      const dialog = within(await screen.findByRole("alertdialog"));
      if (says) expect(dialog.getByText(new RegExp(`${used.replace(/[.;']/g, ".")}$`))).toBeInTheDocument();
      else expect(dialog.queryByText(/seller net sheet/)).not.toBeInTheDocument();
      fireEvent.click(dialog.getByRole("button", { name: "Keep it" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    }
    // No net sheet: nothing said.
    cleanup();
    state.sheet = null;
    render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(within(section().getByRole("table", { name: "Offers side by side" })).getByRole("button", { name: "Remove Offer 1" }));
    expect(within(await screen.findByRole("alertdialog")).queryByText(/seller net sheet/)).not.toBeInTheDocument();
  });

  it("under the offers, a way to the seller net sheet, as the other tools link to one another; none with no offers", () => {
    state.offers = [saved("o1", "Offer 1", 40_000_000)];
    render(<OffersSection property={house} agent={agent} canEdit={false} />);
    const link = section().getByRole("link", { name: "Seller net sheet" });
    expect(link).toHaveAttribute("href", `/dashboard/properties/${house._id}?show=netSheet`);
    expect(link.closest("p")).toHaveTextContent("To see what the seller nets from an offer, open the Seller net sheet and choose the offer there.");
    cleanup();
    state.offers = [];
    render(<OffersSection property={house} agent={agent} canEdit />);
    expect(section().queryByRole("link", { name: "Seller net sheet" })).not.toBeInTheDocument();
  });

  it("removing still deletes; for a standing offer it points to marking it withdrawn instead; editing says it is withdrawn", async () => {
    state.offers = [saved("o1", "Offer 1", 40_000_000), saved("o2", "Offer 2", 45_000_000, { withdrawnAt: withdrawnOn })];
    render(<OffersSection property={house} agent={agent} canEdit />);
    const table = within(section().getByRole("table", { name: "Offers side by side" }));
    fireEvent.click(table.getByRole("button", { name: "Remove Offer 1" }));
    let dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.getByText("Its terms are deleted from this property. This cannot be undone. To keep it on file, mark it withdrawn instead.")).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Keep it" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    fireEvent.click(table.getByRole("button", { name: "Remove Offer 2" }));
    dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.getByText("Its terms are deleted from this property. This cannot be undone.")).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(callsTo("propertyOffers:remove")).toEqual([{ id: "o2" }]));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    fireEvent.click(table.getByRole("button", { name: "Edit Offer 2" }));
    expect(editor().getByText(OFFER_WITHDRAWN.editing)).toBeInTheDocument();
    // While it is open, it is not marked or un-marked from the board.
    expect(table.getByRole("button", { name: "Mark Offer 2 not withdrawn" })).toBeDisabled();
  });

  it("at the 12-offer limit, removing is the way to make room: the dialog says a withdrawn offer still counts", async () => {
    state.offers = Array.from({ length: 12 }, (_, at) => saved(`o${at + 1}`, `Offer ${at + 1}`, 40_000_000 + at * 100_000));
    render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(within(section().getByRole("table", { name: "Offers side by side" })).getByRole("button", { name: "Remove Offer 1" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.getByText("Its terms are deleted from this property. This cannot be undone. A withdrawn offer still counts toward the 12.")).toBeInTheDocument();
    expect(dialog.queryByText(/mark it withdrawn instead/)).not.toBeInTheDocument();
  });
});

describe("offers: changing one", () => {
  const withNameOrder = { contingencies: { appraisal: false, financing: false, inspection: false, saleOfBuyersHome: false }, earnestMoneyCents: 1_000_000, label: "Offer 1", priceCents: 42_500_000, updatedAt: 100, _id: "o1" };

  it("fills the boxes as a person writes them; fields in another order are not a change", async () => {
    state.offers = [withNameOrder];
    render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getAllByRole("button", { name: "Edit Offer 1" })[0]);
    expect(editor().getByLabelText("Offer price")).toHaveValue("425,000");
    expect(editor().getByLabelText("Earnest money deposit")).toHaveValue("10,000");
    expect(editor().getByRole("button", { name: "Save" })).toBeDisabled();
    expect(editor().getByRole("button", { name: "Close" })).toBeInTheDocument();
    fireEvent.change(editor().getByLabelText("Offer price"), { target: { value: "430,000" } });
    expect(editor().getByRole("button", { name: "Close without saving" })).toBeInTheDocument();
    fireEvent.click(editor().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(callsTo("propertyOffers:update")).toHaveLength(1));
    expect(callsTo("propertyOffers:update")[0]).toMatchObject({ id: "o1", basedOn: 100, terms: { priceCents: 43_000_000, earnestMoneyCents: 1_000_000 } });
  });

  it("follows a newer saved copy when nothing was changed, and says so when something was", () => {
    state.offers = [withNameOrder];
    const { rerender } = render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getAllByRole("button", { name: "Edit Offer 1" })[0]);
    state.offers = [{ ...withNameOrder, priceCents: 44_000_000, updatedAt: 200 }];
    rerender(<OffersSection property={house} agent={agent} canEdit />);
    expect(editor().getByLabelText("Offer price")).toHaveValue("440,000");
    fireEvent.change(editor().getByLabelText("Offer price"), { target: { value: "430,000" } });
    state.offers = [{ ...withNameOrder, priceCents: 45_000_000, updatedAt: 300 }];
    rerender(<OffersSection property={house} agent={agent} canEdit />);
    expect(editor().getByLabelText("Offer price")).toHaveValue("430,000");
    expect(
      editor().getByText("This offer was saved again somewhere else while you were changing it. Saving here replaces those terms with yours."),
    ).toBeInTheDocument();
    fireEvent.click(editor().getByRole("button", { name: "Show the saved terms instead" }));
    expect(editor().getByLabelText("Offer price")).toHaveValue("450,000");
  });

  it("a save refused as stale says so in plain words and keeps the terms", async () => {
    state.offers = [withNameOrder];
    render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getAllByRole("button", { name: "Edit Offer 1" })[0]);
    fireEvent.change(editor().getByLabelText("Offer price"), { target: { value: "430,000" } });
    state.fail = "This offer was just saved somewhere else. Your terms are still on the screen: check them and save again.";
    fireEvent.click(editor().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(state.fail));
    expect(editor().getByLabelText("Offer price")).toHaveValue("430,000");
  });
});

describe("offers: unsaved terms", () => {
  it("are kept in the tab and come back, reopened, with a plain line; closing without saving forgets them", () => {
    state.offers = three;
    render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getAllByRole("button", { name: "Edit Offer 2" })[0]);
    fireEvent.change(editor().getByLabelText("Notes"), { target: { value: "Pre-approval attached" } });
    expect(window.sessionStorage.getItem(draftKey("o2"))).toContain("Pre-approval attached");
    cleanup();
    render(<OffersSection property={house} agent={agent} canEdit />);
    expect(editor().getByRole("heading", { name: "Changing Offer 2" })).toBeInTheDocument();
    expect(editor().getByLabelText("Notes")).toHaveValue("Pre-approval attached");
    expect(editor().getByText("These terms are not saved yet.")).toBeInTheDocument();
    // As on the net sheet: no PDF of older terms while newer ones are unsaved.
    expect(section().getByText("Save first: the PDF shows the saved offers.")).toBeInTheDocument();
    expect(section().getByRole("button", { name: "Download PDF" })).toBeDisabled();
    fireEvent.click(editor().getByRole("button", { name: "Close without saving" }));
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(window.sessionStorage.getItem(draftKey("o2"))).toBeNull();
  });

  it("a new offer's unsaved terms come back too; a kept draft for an offer removed since is dropped", () => {
    window.sessionStorage.setItem(draftKey("gone"), JSON.stringify({ form: {}, loaded: null }));
    render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getByRole("button", { name: "Add an offer" }));
    fireEvent.change(editor().getByLabelText("Offer price"), { target: { value: "410,000" } });
    cleanup();
    render(<OffersSection property={house} agent={agent} canEdit />);
    expect(editor().getByRole("heading", { name: "A new offer" })).toBeInTheDocument();
    expect(editor().getByLabelText("Offer price")).toHaveValue("410,000");
    expect(window.sessionStorage.getItem(draftKey("gone"))).toBeNull();
  });

  it("wait for edit rights that arrive late, and the browser asks before closing while terms are unsaved", () => {
    state.offers = three;
    render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getAllByRole("button", { name: "Edit Offer 1" })[0]);
    fireEvent.change(editor().getByLabelText("Notes"), { target: { value: "Cash" } });
    const leave = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leave()).toBe(true);
    cleanup();
    const { rerender } = render(<OffersSection property={house} agent={agent} canEdit={false} />);
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(window.sessionStorage.getItem(draftKey("o1"))).not.toBeNull();
    rerender(<OffersSection property={house} agent={agent} canEdit />);
    expect(editor().getByLabelText("Notes")).toHaveValue("Cash");
  });
});

describe("offers: the seller's copy", () => {
  const five: OfferTerms[] = [1, 2, 3, 4, 5].map((n) => ({ label: `Offer ${n}`, priceCents: n * 10_000_000, contingencies: { ...NO_CONTINGENCIES } }));

  it("four offers a page in the agent's order, the headings on every page, the not-advice line, the agent's block, and nothing else", () => {
    const text = offersPrintText({
      address: "12 Palm Way",
      sellerName: "Dana Seller",
      offers: five,
      agent,
      preparedOn: new Date(2026, 11, 8, 16, 32),
    });
    expect(text.pages.map((page) => page.labels)).toEqual([["Offer 1", "Offer 2", "Offer 3", "Offer 4"], ["Offer 5"]]);
    expect(text.pages[1].rows.map((row) => row.heading)).toEqual(text.pages[0].rows.map((row) => row.heading));
    expect(text.pages[0].rows[0]).toEqual({ heading: "Price", cells: ["$100,000.00", "$200,000.00", "$300,000.00", "$400,000.00"] });
    expect(text).toMatchObject({
      preparedFor: "Prepared for Dana Seller",
      preparedOn: "Prepared December 8, 2026, 4:32:00 PM",
      notAdvice: "The terms your agent entered, side by side. This sheet does not rank the offers or recommend one; each offer has its full terms.",
    });
    expect(text.agentLines[0]).toBe("Sam Agent · Sample Realty");
    const everything = JSON.stringify({ ...text, notAdvice: "" });
    expect(everything).not.toContain(PLATFORM_NAME);
    expect(everything).not.toMatch(/best|highest|lowest|recommend|rank|net/i);
  });

  it("frees the downloaded file 10 seconds after the click", async () => {
    const real = await vi.importActual<typeof OffersPdf>("@/components/dashboard/property-offers-pdf");
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:offers"), revokeObjectURL: revoke });
    const names: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    vi.useFakeTimers();
    try {
      await real.downloadOffersPdf({ address: "7 Egret Court", offers: five, agent, preparedOn: new Date(2026, 11, 8, 13, 33, 7) });
      expect(click).toHaveBeenCalledOnce();
      expect(names).toEqual(["offers-7-egret-court-2026-12-08-133307.pdf"]);
      // Two made in the same minute differ in the name and on the page.
      expect(offersPrintText({ address: "x", offers: five, agent, preparedOn: new Date(2026, 11, 8, 13, 33, 7) }).preparedOn).toBe(
        "Prepared December 8, 2026, 1:33:07 PM",
      );
      vi.advanceTimersByTime(9_999);
      expect(revoke).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(revoke).toHaveBeenCalledWith("blob:offers");
    } finally {
      vi.useRealTimers();
      click.mockRestore();
    }
  });
});

describe("offers: after the review", () => {
  it("a new offer starts as Offer N, one more than the offers there are, past any name taken, fixed when it opens", () => {
    state.offers = [saved("o1", "The Abbotts", 1), saved("o2", "Ms Okonkwo", 2), saved("o3", "The Lindqvists", 3)];
    const first = render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getByRole("button", { name: "Add an offer" }));
    expect(editor().getByLabelText("Offer name")).toHaveValue("Offer 4");
    first.unmount();
    state.offers = [saved("o1", "Offer 1", 1), saved("o3", "offer 3", 3)];
    const { rerender } = render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getByRole("button", { name: "Add an offer" }));
    expect(editor().getByLabelText("Offer name")).toHaveValue("Offer 4");
    // Offers added or removed elsewhere meanwhile: the untouched new offer is still not a change.
    state.offers = [saved("o3", "offer 3", 3)];
    rerender(<OffersSection property={house} agent={agent} canEdit />);
    expect(editor().getByLabelText("Offer name")).toHaveValue("Offer 4");
    expect(editor().queryByText("These terms are not saved yet.")).not.toBeInTheDocument();
    expect(editor().getByRole("button", { name: "Close" })).toBeInTheDocument();
    expect(window.sessionStorage.getItem(draftKey("new"))).toBeNull();
  });

  it("the offer being changed is removed elsewhere: the terms stay, and can be added as a new offer", async () => {
    state.offers = three;
    const { rerender } = render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getAllByRole("button", { name: "Edit Offer 2" })[0]);
    fireEvent.change(editor().getByLabelText("Notes"), { target: { value: "Pre-approval attached" } });
    state.offers = [three[0], three[2]];
    rerender(<OffersSection property={house} agent={agent} canEdit />);
    expect(editor().getByText("This offer was removed somewhere else, so it cannot be saved here. Your terms are still below.")).toBeInTheDocument();
    expect(editor().getByLabelText("Notes")).toHaveValue("Pre-approval attached");
    expect(editor().getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.click(editor().getByRole("button", { name: "Add these terms as a new offer" }));
    expect(editor().getByRole("heading", { name: "A new offer" })).toBeInTheDocument();
    expect(editor().getByLabelText("Offer name")).toHaveValue("Offer 2");
    expect(editor().getByLabelText("Notes")).toHaveValue("Pre-approval attached");
    expect(window.sessionStorage.getItem(draftKey("o2"))).toBeNull();
    expect(window.sessionStorage.getItem(draftKey("new"))).toContain("Pre-approval attached");
    fireEvent.click(editor().getByRole("button", { name: "Add this offer" }));
    await waitFor(() => expect(callsTo("propertyOffers:add")).toHaveLength(1));
    expect(callsTo("propertyOffers:add")[0]).toMatchObject({ terms: { label: "Offer 2", priceCents: 45_000_000, notes: "Pre-approval attached" } });
  });

  it("removed elsewhere while open and untouched: its terms stay too, with only the one note", () => {
    state.offers = three;
    const { rerender } = render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getAllByRole("button", { name: "Edit Offer 2" })[0]);
    state.offers = [three[0], three[2]];
    rerender(<OffersSection property={house} agent={agent} canEdit />);
    expect(editor().getByLabelText("Offer price")).toHaveValue("450,000");
    expect(editor().getByLabelText("Offer name")).toHaveValue("Offer 2");
    expect(editor().getByRole("heading", { name: "Changing Offer 2" })).toBeInTheDocument();
    expect(editor().queryByText(/saved again somewhere else/)).not.toBeInTheDocument();
    expect(editor().getByRole("button", { name: "Add these terms as a new offer" })).toBeInTheDocument();
  });

  it("nothing can be typed while a save is on its way", async () => {
    state.offers = three;
    let release = () => {};
    state.hold = new Promise<void>((done) => {
      release = done;
    });
    render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getAllByRole("button", { name: "Edit Offer 1" })[0]);
    fireEvent.change(editor().getByLabelText("Notes"), { target: { value: "Cash" } });
    fireEvent.click(editor().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(editor().getByRole("button", { name: "Saving…" })).toBeDisabled());
    expect(editor().getByLabelText("Notes")).toBeDisabled();
    expect(editor().getByLabelText("Offer price")).toBeDisabled();
    release();
    await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument());
  });

  it("a date box left half filled says so when it is left, and the offer is not saved", () => {
    render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getByRole("button", { name: "Add an offer" }));
    fireEvent.change(editor().getByLabelText("Offer price"), { target: { value: "425,000" } });
    const date = editor().getByLabelText("Closing date");
    Object.defineProperty(date, "validity", { value: { badInput: true }, configurable: true });
    fireEvent.blur(date);
    expect(editor().getByText("Pick a real closing date.")).toBeInTheDocument();
    fireEvent.click(editor().getByRole("button", { name: "Add this offer" }));
    expect(date).toHaveFocus();
    expect(callsTo("propertyOffers:add")).toHaveLength(0);
  });

  it("a member who may only view reads words meant for them", () => {
    state.offers = three;
    render(<OffersSection property={house} agent={agent} canEdit={false} />);
    expect(section().getByText("The offers on this property, side by side.")).toBeInTheDocument();
    expect(section().getByText(OFFERS_NOT_ADVICE_VIEWER)).toBeInTheDocument();
    expect(section().queryByText(OFFERS_NOT_ADVICE)).not.toBeInTheDocument();
    expect(section().queryByText(/Enter each offer/)).not.toBeInTheDocument();
  });

  it("an escalation with only a step size starts with a capital", () => {
    const row = offerRows({ label: "x", priceCents: 1, contingencies: { ...NO_CONTINGENCIES }, escalationByCents: 100_000 }).find(
      (each) => each.heading === "Escalation",
    );
    expect(row?.value).toBe("In steps of $1,000.00");
  });
});

describe("offers: after the newcomer walk", () => {
  it("a small amount in the dollars box says what it reads as, and how to give a percent, without refusing it", async () => {
    render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getByRole("button", { name: "Add an offer" }));
    const down = editor().getByLabelText("Down payment, in dollars");
    fireEvent.change(down, { target: { value: "20" } });
    // No price yet: nothing to compare with.
    expect(editor().queryByText(/A down payment of/)).not.toBeInTheDocument();
    fireEvent.change(editor().getByLabelText("Offer price"), { target: { value: "455,000" } });
    expect(editor().getByText("A down payment of $20.00. For 20 percent, press % of price.")).toBeInTheDocument();
    expect(down).toHaveAccessibleDescription("As the offer states it, like 85,000. A down payment of $20.00. For 20 percent, press % of price.");
    fireEvent.change(down, { target: { value: "3.5" } });
    expect(editor().getByText("A down payment of $3.50. For 3.5 percent, press % of price.")).toBeInTheDocument();
    fireEvent.change(down, { target: { value: "$100" } });
    expect(editor().getByText("A down payment of $100.00. For 100 percent, press % of price.")).toBeInTheDocument();
    fireEvent.change(down, { target: { value: "101" } });
    expect(editor().queryByText(/A down payment of/)).not.toBeInTheDocument();
    fireEvent.change(down, { target: { value: "20" } });
    fireEvent.click(within(editor().getByRole("group", { name: "How the down payment is entered" })).getByRole("button", { name: "% of price" }));
    expect(editor().queryByText(/A down payment of/)).not.toBeInTheDocument();
    fireEvent.click(within(editor().getByRole("group", { name: "How the down payment is entered" })).getByRole("button", { name: "Amount" }));
    // At Save it asks once; kept as typed if the agent meant it.
    fireEvent.click(editor().getByRole("button", { name: "Add this offer" }));
    const ask = within(await screen.findByRole("alertdialog"));
    expect(ask.getByText("The down payment is $20.00.")).toBeInTheDocument();
    expect(ask.getByText("Is that right, or did you mean 20 percent of the price?")).toBeInTheDocument();
    expect(callsTo("propertyOffers:add")).toHaveLength(0);
    fireEvent.click(ask.getByRole("button", { name: "Keep $20.00" }));
    await waitFor(() => expect(callsTo("propertyOffers:add")).toHaveLength(1));
    expect(callsTo("propertyOffers:add")[0]).toMatchObject({ terms: { downPaymentCents: 2000 } });
  });

  it("'Make it 25%' turns the typed number into a percent of the price and saves", async () => {
    render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getByRole("button", { name: "Add an offer" }));
    fireEvent.change(editor().getByLabelText("Offer price"), { target: { value: "605,000" } });
    fireEvent.change(editor().getByLabelText("Down payment, in dollars"), { target: { value: "$25" } });
    fireEvent.click(editor().getByRole("button", { name: "Add this offer" }));
    const ask = within(await screen.findByRole("alertdialog"));
    fireEvent.click(ask.getByRole("button", { name: "Make it 25%" }));
    await waitFor(() => expect(callsTo("propertyOffers:add")).toHaveLength(1));
    const terms = (callsTo("propertyOffers:add")[0] as { terms: OfferTerms }).terms;
    expect(terms.downPaymentPercentHundredths).toBe(2500);
    expect(terms.downPaymentCents).toBeUndefined();
  });

  it("a kept answer is never asked again on that offer; a changed amount is", async () => {
    state.offers = [saved("o1", "Offer 1", 60_500_000, { downPaymentCents: 2500 })];
    render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getAllByRole("button", { name: "Edit Offer 1" })[0]);
    expect(editor().getByText("A down payment of $25.00. For 25 percent, press % of price.")).toBeInTheDocument();
    fireEvent.change(editor().getByLabelText("Notes"), { target: { value: "Cash at closing" } });
    fireEvent.click(editor().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(callsTo("propertyOffers:update")).toHaveLength(1));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    // Changed to another small amount: asked again. Escape goes back to the boxes, nothing saved.
    fireEvent.click(section().getAllByRole("button", { name: "Edit Offer 1" })[0]);
    fireEvent.change(editor().getByLabelText("Down payment, in dollars"), { target: { value: "30" } });
    fireEvent.click(editor().getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(callsTo("propertyOffers:update")).toHaveLength(1);
    expect(editor().getByLabelText("Down payment, in dollars")).toHaveValue("30");
  });

  it("a cash offer with no down payment entered says Cash offer, on screen and on the seller's page", () => {
    const cash = saved("o1", "Ms Okonkwo", 59_800_000, { financing: "cash" });
    state.offers = [cash, saved("o2", "The Abbotts", 60_500_000, { financing: "conventional" })];
    render(<OffersSection property={house} agent={agent} canEdit />);
    const table = within(section().getByRole("table", { name: "Offers side by side" }));
    const cells = within(table.getByRole("rowheader", { name: "Down payment" }).closest("tr")!).getAllByRole("cell");
    expect(cells.map((cell) => cell.textContent)).toEqual(["Cash offer", "not entered"]);
    const text = offersPrintText({ address: "x", offers: state.offers as OfferTerms[], agent, preparedOn: new Date() });
    expect(text.pages[0].rows.find((row) => row.heading === "Down payment")?.cells).toEqual(["Cash offer", "not entered"]);
    expect(text.order).toBe("In the order your agent listed them.");
    // A down payment the agent did enter is shown as entered.
    expect(offerRows({ ...cash, downPaymentCents: 100 }).find((row) => row.heading === "Down payment")?.value).toBe("$1.00");
  });

  it("No contingencies unticks and holds the others, saves as a plain yes, and refuses a contingency typed beside it", async () => {
    render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getByRole("button", { name: "Add an offer" }));
    fireEvent.change(editor().getByLabelText("Offer price"), { target: { value: "446,000" } });
    fireEvent.click(editor().getByRole("checkbox", { name: "Inspection" }));
    fireEvent.change(editor().getByLabelText("Other contingencies"), { target: { value: "HOA documents" } });
    const none = editor().getByRole("checkbox", { name: "No contingencies" });
    fireEvent.click(none);
    for (const name of ["Inspection", "Financing", "Appraisal", "Sale of the buyer's home"]) {
      expect(editor().getByRole("checkbox", { name })).not.toBeChecked();
      expect(editor().getByRole("checkbox", { name })).toBeDisabled();
    }
    fireEvent.click(editor().getByRole("button", { name: "Add this offer" }));
    expect(editor().getByText("With No contingencies ticked, empty this box or untick No contingencies.")).toBeInTheDocument();
    expect(editor().getByLabelText("Other contingencies")).toHaveFocus();
    expect(callsTo("propertyOffers:add")).toHaveLength(0);
    fireEvent.change(editor().getByLabelText("Other contingencies"), { target: { value: "" } });
    fireEvent.click(editor().getByRole("button", { name: "Add this offer" }));
    await waitFor(() => expect(callsTo("propertyOffers:add")).toHaveLength(1));
    expect(callsTo("propertyOffers:add")[0]).toMatchObject({
      terms: { noContingencies: true, contingencies: { inspection: false, financing: false, appraisal: false, saleOfBuyersHome: false } },
    });
    // Unticking gives the others back.
    fireEvent.click(section().getByRole("button", { name: "Add an offer" }));
    fireEvent.click(editor().getByRole("checkbox", { name: "No contingencies" }));
    fireEvent.click(editor().getByRole("checkbox", { name: "No contingencies" }));
    expect(editor().getByRole("checkbox", { name: "Inspection" })).toBeEnabled();
  });

  it("a kept draft holding both No contingencies and a tick saves as none", async () => {
    window.sessionStorage.setItem(
      draftKey("new"),
      JSON.stringify({ form: { ...formFor({ label: "Cash" }), noContingencies: true, contingencies: { ...NO_CONTINGENCIES, inspection: true } }, loaded: null }),
    );
    render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(editor().getByRole("button", { name: "Add this offer" }));
    await waitFor(() => expect(callsTo("propertyOffers:add")).toHaveLength(1));
    expect(callsTo("propertyOffers:add")[0]).toMatchObject({ terms: { noContingencies: true, contingencies: { ...NO_CONTINGENCIES } } });
  });

  it("the screen says None or not entered; the seller's page leaves off empty rows and says not entered in a kept one", () => {
    state.offers = [
      saved("o1", "Mr Castillo", 44_600_000, { financing: "cash", noContingencies: true }),
      saved("o2", "The Nguyens", 45_500_000, { contingencies: { ...NO_CONTINGENCIES, inspection: true } }),
    ];
    render(<OffersSection property={house} agent={agent} canEdit />);
    const table = within(section().getByRole("table", { name: "Offers side by side" }));
    const row = (heading: string) => within(table.getByRole("rowheader", { name: heading }).closest("tr")!).getAllByRole("cell").map((cell) => cell.textContent);
    expect(row("Contingencies")).toEqual(["None", "Inspection"]);
    expect(row("Financing")).toEqual(["Cash", "not entered"]);
    expect(row("Notes")).toEqual(["not entered", "not entered"]);
    expect(section().getByText("Rows with nothing entered are left off the PDF.")).toBeInTheDocument();
    const text = offersPrintText({ address: "7 Egret Court", offers: state.offers as OfferTerms[], agent, preparedOn: new Date() });
    expect(text.pages[0].rows).toEqual([
      { heading: "Price", cells: ["$446,000.00", "$455,000.00"] },
      { heading: "Financing", cells: ["Cash", "not entered"] },
      { heading: "Down payment", cells: ["Cash offer", "not entered"] },
      { heading: "Contingencies", cells: ["None", "Inspection"] },
    ]);
    // No dash a seller could read as "none" or "$0".
    expect(JSON.stringify(text)).not.toContain("—");
  });

  it("with every row filled in by some offer, nothing is said about rows left off", () => {
    state.offers = [
      saved("o1", "Offer 1", 1, {
        financing: "cash",
        downPaymentCents: 1,
        earnestMoneyCents: 1,
        closingDate: "2027-03-05",
        noContingencies: true,
        contingencyNotes: "x",
        concessionsCents: 1,
        escalationByCents: 1,
        notes: "x",
      }),
    ];
    render(<OffersSection property={house} agent={agent} canEdit />);
    expect(section().queryByText(/left off the PDF/)).not.toBeInTheDocument();
  });

  it("half-typed terms survive leaving by the menu and a reload, on the walk's own path", () => {
    state.workspace = workspace("live");
    state.offers = three;
    render(<PropertyWorkspace id={"p1" as never} />);
    fireEvent.click(screen.getByRole("button", { name: "Offers" }));
    fireEvent.click(section().getByRole("button", { name: "Add an offer" }));
    fireEvent.change(editor().getByLabelText("Offer name"), { target: { value: "The Whitfields" } });
    fireEvent.change(editor().getByLabelText("Offer price"), { target: { value: "448,000" } });
    fireEvent.change(editor().getByLabelText("Earnest money deposit"), { target: { value: "5,000" } });
    for (const way of ["a menu click away and back", "a reload"]) {
      cleanup();
      // Coming back: the page first, edit rights and the offers a moment later.
      state.loading = true;
      const { rerender } = render(<PropertyWorkspace id={"p1" as never} />);
      state.loading = false;
      rerender(<PropertyWorkspace id={"p1" as never} />);
      expect(screen.getByRole("button", { name: "Offers" }), way).toHaveAttribute("aria-pressed", "true");
      expect(editor().getByRole("heading", { name: "A new offer" })).toBeInTheDocument();
      expect(editor().getByLabelText("Offer name")).toHaveValue("The Whitfields");
      expect(editor().getByLabelText("Offer price")).toHaveValue("448,000");
      expect(editor().getByLabelText("Earnest money deposit")).toHaveValue("5,000");
      expect(screen.getByRole("link", { name: "Offers: you have terms that are not saved yet" })).toBeInTheDocument();
    }
  });
});

describe("offers: after the re-review", () => {
  it("a note that reads 'not entered' is still an entry, decided from the terms, not the words", () => {
    const rows = offerRows({ label: "x", priceCents: 1, contingencies: { ...NO_CONTINGENCIES }, notes: "not entered" });
    expect(rows.find((row) => row.heading === "Notes")).toEqual({ heading: "Notes", value: "not entered", entered: true });
    const text = offersPrintText({ address: "x", offers: [{ label: "x", priceCents: 1, contingencies: { ...NO_CONTINGENCIES }, notes: "not entered" }], agent, preparedOn: new Date() });
    expect(text.pages[0].rows.map((row) => row.heading)).toEqual(["Price", "Notes"]);
  });

  it("dropping a kept draft for an offer removed since raises no React warning about the page around it", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      state.workspace = workspace("live");
      state.offers = three;
      window.sessionStorage.setItem(draftKey("gone"), JSON.stringify({ form: formFor(three[0]), loaded: null }));
      render(<PropertyWorkspace id={"p1" as never} />);
      fireEvent.click(screen.getByRole("button", { name: "Offers" }));
      expect(window.sessionStorage.getItem(draftKey("gone"))).toBeNull();
      expect(errors.mock.calls.map((call) => String(call[0])).filter((line) => /Cannot update a component/.test(line))).toEqual([]);
    } finally {
      errors.mockRestore();
    }
  });

  it("taking the saved terms after a half-filled date leaves nothing unsaved and nothing refused", () => {
    state.offers = [saved("o1", "Offer 1", 42_500_000)];
    const { rerender } = render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getAllByRole("button", { name: "Edit Offer 1" })[0]);
    fireEvent.change(editor().getByLabelText("Notes"), { target: { value: "Cash" } });
    const date = editor().getByLabelText("Closing date");
    Object.defineProperty(date, "validity", { value: { badInput: true }, configurable: true });
    fireEvent.blur(date);
    expect(editor().getByText("Pick a real closing date.")).toBeInTheDocument();
    state.offers = [saved("o1", "Offer 1", 42_500_000, { closingDate: "2027-03-05", updatedAt: 200 })];
    rerender(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(editor().getByRole("button", { name: "Show the saved terms instead" }));
    expect(editor().getByLabelText("Closing date")).toHaveValue("2027-03-05");
    expect(editor().queryByText("Pick a real closing date.")).not.toBeInTheDocument();
    expect(editor().queryByText("These terms are not saved yet.")).not.toBeInTheDocument();
    expect(editor().getByRole("button", { name: "Close" })).toBeInTheDocument();
  });

  it("removed elsewhere when the property already holds 12: the terms stay, with no offer to add them", () => {
    const twelve = Array.from({ length: 12 }, (_, at) => saved(`o${at + 1}`, `Offer ${at + 1}`, at + 1));
    state.offers = twelve;
    const { rerender } = render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getAllByRole("button", { name: "Edit Offer 2" })[0]);
    fireEvent.change(editor().getByLabelText("Notes"), { target: { value: "Cash" } });
    // Removed, and another added elsewhere in its place.
    state.offers = [...twelve.filter((offer) => offer._id !== "o2"), saved("o13", "Offer 13", 13)];
    rerender(<OffersSection property={house} agent={agent} canEdit />);
    expect(editor().getByText("This property already holds 12 offers, so these terms cannot be added as a new one.")).toBeInTheDocument();
    expect(editor().queryByRole("button", { name: "Add these terms as a new offer" })).not.toBeInTheDocument();
    expect(editor().getByLabelText("Notes")).toHaveValue("Cash");
  });
});

describe("offers on the property page", () => {
  it("on Live, the usual tool row switches in place, and the stage card links jump to each", async () => {
    state.workspace = workspace("live");
    render(<PropertyWorkspace id={"p1" as never} />);
    const row = within(screen.getByRole("group", { name: "Tools for this stage" }));
    expect(row.getAllByRole("button").map((button) => button.textContent)).toEqual(["Showings", "Net sheet", "Offers", "Open house"]);
    expect(row.getByRole("button", { name: "Showings" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(row.getByRole("button", { name: "Net sheet" }));
    expect(screen.getByRole("heading", { name: "Seller net sheet" })).toBeInTheDocument();
    fireEvent.click(row.getByRole("button", { name: "Offers" }));
    expect(row.getByRole("button", { name: "Offers" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: "Offers" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Seller net sheet" })).not.toBeInTheDocument();
    fireEvent.click(row.getByRole("button", { name: "Net sheet" }));
    const link = screen.getByRole("link", { name: "Offers: lay them side by side for the seller" });
    expect(link).toHaveAttribute("href", "#offers");
    // The page moves to the row of tools (kept clear of the sticky top bar), so the row and heading are in sight.
    const scrolled: Element[] = [];
    Object.assign(HTMLElement.prototype, {
      scrollIntoView(this: HTMLElement) {
        scrolled.push(this);
      },
    });
    fireEvent.click(link);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Offers" })).toHaveFocus());
    expect(scrolled).toContain(screen.getByRole("group", { name: "Tools for this stage" }));
    expect(screen.getByRole("group", { name: "Tools for this stage" }).className).toMatch(/(^| )scroll-mt-24( |$)/);
    expect(screen.getByRole("heading", { name: "Offers" }).className).toMatch(/(^| )scroll-mt-24( |$)/);
    expect(screen.queryByRole("heading", { name: "Seller net sheet" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Seller net sheet: what the seller walks away with" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Seller net sheet" })).toHaveFocus());
  });

  it("elsewhere, 'Open the offers' appears only once there are offers", () => {
    state.workspace = workspace("under_contract");
    const { rerender } = render(<PropertyWorkspace id={"p1" as never} />);
    expect(screen.queryByRole("link", { name: "Open the offers" })).not.toBeInTheDocument();
    state.offers = three;
    rerender(<PropertyWorkspace id={"p1" as never} />);
    expect(screen.getByRole("link", { name: "Open the offers" })).toHaveAttribute("href", "/dashboard/properties/p1?show=offers");
    rerender(<PropertyWorkspace id={"p1" as never} show="offers" />);
    expect(screen.getByRole("heading", { name: "Offers" })).toBeInTheDocument();
  });

  it("on Live with another stage's tool open, the way to the offers stays", () => {
    state.workspace = workspace("live");
    render(<PropertyWorkspace id={"p1" as never} show="social" />);
    expect(screen.getByRole("link", { name: "Open the offers" })).toHaveAttribute("href", "/dashboard/properties/p1?show=offers");
  });

  it("arriving with unsaved offer terms in this tab opens the offers, reopens the offer and says so on the stage card", () => {
    state.workspace = workspace("live");
    state.offers = three;
    window.sessionStorage.setItem(
      draftKey("o2"),
      JSON.stringify({ form: { ...formFor(three[1]), notes: "Cash" }, loaded: three[1] }),
    );
    render(<PropertyWorkspace id={"p1" as never} />);
    expect(screen.getByRole("button", { name: "Offers" })).toHaveAttribute("aria-pressed", "true");
    expect(editor().getByLabelText("Notes")).toHaveValue("Cash");
    expect(screen.getByRole("link", { name: "Offers: you have terms that are not saved yet" })).toBeInTheDocument();
    // Closing without saving: the stage card goes back to its usual words.
    fireEvent.click(editor().getByRole("button", { name: "Close without saving" }));
    expect(screen.getByRole("link", { name: "Offers: lay them side by side for the seller" })).toBeInTheDocument();
    // Typing again: the stage card says so at once.
    fireEvent.click(screen.getAllByRole("button", { name: "Edit Offer 3" })[0]);
    fireEvent.change(editor().getByLabelText("Notes"), { target: { value: "Cash" } });
    expect(screen.getByRole("link", { name: "Offers: you have terms that are not saved yet" })).toBeInTheDocument();
  });

  it("with no unsaved terms (a kept draft for a removed offer does not count), Live opens on its first tool", () => {
    state.workspace = workspace("live");
    state.offers = three;
    window.sessionStorage.setItem(draftKey("gone"), JSON.stringify({ form: formFor(three[0]), loaded: null }));
    render(<PropertyWorkspace id={"p1" as never} />);
    expect(screen.getByRole("button", { name: "Showings" })).toHaveAttribute("aria-pressed", "true");
  });
});

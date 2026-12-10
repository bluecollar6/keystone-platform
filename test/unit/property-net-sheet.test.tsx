import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { PropertyWorkspace } from "@/components/dashboard/property-workspace";
import { PropertyDeleteButton } from "@/components/dashboard/property-delete";
import { NetSheetSection } from "@/components/dashboard/property-net-sheet";
import { netSheetPrintText, offerNamePieces, offerNetsPrintText } from "@/components/dashboard/property-net-sheet-pdf";
import type * as PdfModule from "@/components/dashboard/property-net-sheet-pdf";
import { PLATFORM_NAME } from "@/lib/constants";
import { stageProgress, stepsFor } from "../../convex/lib/propertyStages";
import {
  NET_SHEET_FROM_OFFER,
  NET_SHEET_MAX_LINES,
  NET_SHEET_NOT_ADVICE,
  concessionsFromLeftOut,
  recordConcessionsFrom,
  recordPriceFrom,
  type NetSheetLine,
  type OfferRecord,
} from "../../convex/lib/netSheet";
import type { Id } from "../../convex/_generated/dataModel";

const state = vi.hoisted(() => ({
  workspace: undefined as unknown,
  sheet: null as unknown,
  offers: undefined as unknown,
  role: "owner",
  calls: [] as { name: string; args: unknown }[],
  pdf: vi.fn(async (_input: unknown) => {}),
  pdfNets: vi.fn(async (_input: unknown) => {}),
  // A message the next mutation throws, the way Convex wraps one.
  fail: null as string | null,
  // When set, a save is applied as the server would (serveSaves), and the saved copy comes back to the screen.
  serve: null as ((args: unknown) => void) | null,
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "someone-else" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(() => "saved-toast"), error: vi.fn(), dismiss: vi.fn() } }));
vi.mock("convex/react", () => {
  const call = (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    state.calls.push({ name: getFunctionName(ref), args });
    if (state.fail) throw new Error(`[CONVEX M(x)] Server Error\nUncaught Error: ${state.fail}\n    at handler`);
    // A save the server's rules refuse is wrapped as Convex wraps it, so the server's own sentence reaches the screen.
    if (state.serve && getFunctionName(ref) === "netSheets:save") {
      try {
        state.serve(args);
      } catch (error) {
        throw new Error(`[CONVEX M(x)] Server Error\nUncaught Error: ${(error as Error).message}\n    at handler`);
      }
    }
    return null;
  };
  return {
    useMutation: call,
    useAction: call,
    useConvexAuth: () => ({ isAuthenticated: true }),
    usePaginatedQuery: () => ({ results: [], status: "Exhausted", loadMore: () => {} }),
  };
});
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: state.role };
    if (name === "properties:get") return state.workspace;
    if (name === "netSheets:get") return state.sheet;
    if (name === "propertyOffers:list") return state.offers;
    if (name === "contacts:pickList") return { contacts: [], more: false };
    return undefined;
  },
}));
vi.mock("@/components/dashboard/property-net-sheet-pdf", async (importOriginal) => ({
  ...(await importOriginal<typeof PdfModule>()),
  downloadNetSheetPdf: state.pdf,
  downloadOfferNetsPdf: state.pdfNets,
}));
// Only the real download test below reaches this: the page drawing itself is not what is tested.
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

/**
 * Saves are applied with the server's own rules (lib/netSheet recordPriceFrom / recordConcessionsFrom) against
 * state.offers, and the saved copy is what the mounted screen reads next, as a real save comes back.
 */
function serveSaves() {
  let at = 1_000;
  state.serve = (raw) => {
    const args = raw as {
      salePriceCents: number | null;
      lines: NetSheetLine[];
      priceFrom?: { offerId: string; take?: { termsAt: number }; keep?: { termsAt: number } } | null;
      concessionsFrom?: { offerId: string; take?: { termsAt: number }; keep?: true } | null | "unknown";
    };
    const before = state.sheet as Parameters<typeof recordConcessionsFrom>[2];
    const offerOf = (id: string) => ((state.offers as OfferRecord[] | undefined) ?? []).find((offer) => offer?._id === id) ?? null;
    const priceFrom = args.priceFrom ? (recordPriceFrom(args.priceFrom, args.salePriceCents, before, offerOf(args.priceFrom.offerId), at) ?? null) : null;
    const chosen = args.concessionsFrom;
    const concessionsFrom =
      chosen === undefined
        ? concessionsFromLeftOut(before, args.lines)
        : recordConcessionsFrom(chosen, args.lines, before, chosen && chosen !== "unknown" ? offerOf(chosen.offerId) : null);
    state.sheet = {
      salePriceCents: args.salePriceCents,
      lines: args.lines,
      priceFrom,
      ...(concessionsFrom !== undefined ? { concessionsFrom } : {}),
      updatedAt: at++,
    };
  };
}

afterEach(() => {
  state.serve = null;
  cleanup();
  vi.clearAllMocks();
  state.workspace = undefined;
  state.sheet = null;
  state.offers = undefined;
  state.role = "owner";
  state.calls = [];
  state.fail = null;
  window.sessionStorage.clear();
});

const agent = { name: "Sam Agent", phone: "239-555-0100", email: "sam@example.com", brokerageName: "Sample Realty", licenseNumber: "SL123" };
const house = { _id: "p1" as Id<"properties">, address: "12 Palm Way", city: "Cape Coral", state: "FL", zip: "33904", listPrice: 400000 };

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
const section = () => within(screen.getByRole("region", { name: "Seller net sheet" }));
const saved = () => state.calls.filter((call) => call.name === "netSheets:save").map((call) => call.args);

describe("using an offer's figures", () => {
  const offeredOn = new Date(2026, 11, 8, 15, 0).getTime();
  const offer = (id: string, label: string, priceCents: number, extra: Record<string, unknown> = {}) => ({
    _id: id,
    label,
    priceCents,
    contingencies: { inspection: false, financing: false, appraisal: false, saleOfBuyersHome: false },
    updatedAt: offeredOn,
    ...extra,
  });
  const offers = [
    offer("o1", "Offer 1", 40_000_000),
    offer("o2", "Offer 2", 41_500_000, { concessionsCents: 600_000, escalationUpToCents: 43_000_000 }),
    offer("o3", "Offer 3", 45_000_000, { withdrawnAt: offeredOn }),
  ];
  const took = { offerId: "o2", label: "Offer 2", priceCents: 41_500_000, concessionsCents: 600_000, termsAt: offeredOn };
  const savedSheet = (extra: Record<string, unknown> = {}) => ({
    salePriceCents: 41_500_000,
    lines: [{ key: "c", label: "Seller concessions", credit: false, amountCents: 600_000 }],
    priceFrom: took,
    updatedAt: 50,
    ...extra,
  });
  const changedOffer = (extra: Record<string, unknown> = {}) =>
    offer("o2", "Offer 2", 42_000_000, { concessionsCents: 500_000, updatedAt: offeredOn + 60_000, ...extra });
  const amounts = () => section().getAllByLabelText("Amount in dollars").map((box) => (box as HTMLInputElement).value);
  const labels = () => section().getAllByLabelText("Description").map((box) => (box as HTMLInputElement).value);
  const use = (id: string) => {
    fireEvent.change(section().getByLabelText("Use an offer's figures"), { target: { value: id } });
    fireEvent.click(section().getByRole("button", { name: "Use this offer's figures" }));
  };
  const price = () => (section().getByLabelText("Sale price") as HTMLInputElement).value;

  it("fills the sale price and the Seller concessions line from one offer, says so, and saves the figures as taken", async () => {
    state.offers = offers;
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    const choice = section().getByLabelText("Use an offer's figures") as HTMLSelectElement;
    // Withdrawn offers are not offered; the choice says each offer's name and price, nothing worked out.
    expect([...choice.options].map((option) => option.textContent)).toEqual(["Choose an offer", "Offer 1, $400,000.00", "Offer 2, $415,000.00"]);
    expect(choice).toHaveAccessibleDescription(
      "Fills in the sale price, and the Seller concessions line when the offer has concessions. Nothing is saved until you save the net sheet. Withdrawn offers are not listed.",
    );
    use("o2");
    expect(price()).toBe("415,000");
    expect(labels()).toEqual(["Seller concessions"]);
    expect(amounts()).toEqual(["6,000"]);
    expect(section().getByText("From Offer 2: sale price $415,000.00 and seller concessions $6,000.00, as the offer said on December 8, 2026.")).toBeInTheDocument();
    expect(section().getByText("The offer can escalate up to $430,000.00. This sheet uses its offer price: type the price it reaches if it escalates.")).toBeInTheDocument();
    expect(section().getByText("These figures are not saved yet.")).toBeInTheDocument();
    expect(saved()).toEqual([]);
    fireEvent.click(section().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saved()).toHaveLength(1));
    // The offer and its time then: the server records the offer's own figures, and refuses if it changed since.
    expect(saved()[0]).toMatchObject({
      salePriceCents: 41_500_000,
      priceFrom: { offerId: "o2", take: { termsAt: offeredOn } },
      concessionsFrom: { offerId: "o2", take: { termsAt: offeredOn } },
    });
  });

  it("M2: an offer with no concessions empties a line that held an earlier offer's figure, and says so", () => {
    state.offers = offers;
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    use("o2");
    use("o1");
    expect(price()).toBe("400,000");
    expect(amounts()).toEqual([""]);
    expect(
      section().getByText(
        "From Offer 1: sale price $400,000.00, as the offer said on December 8, 2026. The offer lists no seller concessions: the Seller concessions line, which held $6,000.00 from Offer 2, is now empty.",
      ),
    ).toBeInTheDocument();
  });

  describe("M2b: a price changed by hand between two offers", () => {
    const offer1With = [offer("o1", "Offer 1", 39_500_000, { concessionsCents: 600_000 }), offer("o2", "Offer 2", 41_500_000)];
    const emptiedLine =
      "From Offer 2: sale price $415,000.00, as the offer said on December 8, 2026. The offer lists no seller concessions: the Seller concessions line, which held $6,000.00 from Offer 1, is now empty.";

    it("take Offer 1, type a price, take Offer 2: Offer 1's figure goes", () => {
      state.offers = offer1With;
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      use("o1");
      fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "405,000" } });
      use("o2");
      expect(price()).toBe("415,000");
      expect(amounts()).toEqual([""]);
      expect(section().getByText(emptiedLine)).toBeInTheDocument();
    });

    it("take Offer 1, Use the list price, take Offer 2: the same", () => {
      state.offers = offer1With;
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      use("o1");
      fireEvent.click(section().getByRole("button", { name: "Use the list price, $400,000.00" }));
      // The list price is no offer's: Offer 1's figure goes at once, and that is said.
      expect(amounts()).toEqual([""]);
      expect(section().getByText("The Seller concessions line, which held $6,000.00 from Offer 1, is now empty.")).toBeInTheDocument();
      use("o2");
      expect(amounts()).toEqual([""]);
      expect(
        section().getByText("From Offer 2: sale price $415,000.00, as the offer said on December 8, 2026. The offer lists no seller concessions: that line is empty."),
      ).toBeInTheDocument();
    });

    it("take Offer 1, leave and come back, type a price, take Offer 2: still known after the reload", () => {
      state.offers = offer1With;
      const first = render(<NetSheetSection property={house} agent={agent} canEdit />);
      use("o1");
      first.unmount();
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(amounts()).toEqual(["6,000"]);
      fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "405,000" } });
      use("o2");
      expect(amounts()).toEqual([""]);
      expect(section().getByText(emptiedLine)).toBeInTheDocument();
    });

    it("take Offer 1, change the line to 5,000, type a price, take Offer 2: the agent's 5,000 stays and is said to be theirs", () => {
      state.offers = offer1With;
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      use("o1");
      fireEvent.change(section().getByLabelText("Amount in dollars"), { target: { value: "5,000" } });
      fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "405,000" } });
      use("o2");
      expect(amounts()).toEqual(["5,000"]);
      expect(
        section().getByText("From Offer 2: sale price $415,000.00, as the offer said on December 8, 2026. The offer lists no seller concessions: that line is as you typed it."),
      ).toBeInTheDocument();
    });
  });

  it("M2 the other way: a figure the agent typed is left alone and said to be theirs", () => {
    state.offers = offers;
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getByRole("button", { name: "Start with the usual lines" }));
    fireEvent.change(section().getAllByLabelText("Amount in dollars")[5], { target: { value: "2,500" } });
    use("o1");
    expect(amounts()[5]).toBe("2,500");
    expect(
      section().getByText("From Offer 1: sale price $400,000.00, as the offer said on December 8, 2026. The offer lists no seller concessions: that line is as you typed it."),
    ).toBeInTheDocument();
    // An offer with concessions goes into the usual line, as an amount.
    fireEvent.click(within(section().getByRole("group", { name: "How Seller concessions is entered" })).getByRole("button", { name: "% of price" }));
    use("o2");
    expect(labels()).toHaveLength(7);
    expect(amounts()[5]).toBe("6,000");
  });

  it("S1: a concessions line changed by hand after taking is no longer credited to the offer; a typed price clears the choice", async () => {
    state.offers = offers;
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    use("o2");
    fireEvent.change(section().getByLabelText("Amount in dollars"), { target: { value: "6,500" } });
    expect(
      section().getByText("From Offer 2: sale price $415,000.00, as the offer said on December 8, 2026; the Seller concessions line is as you typed it."),
    ).toBeInTheDocument();
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "405,000" } });
    expect(section().queryByText(/^From Offer/)).not.toBeInTheDocument();
    // Saved while typed: nobody's price.
    fireEvent.click(section().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saved()).toHaveLength(1));
    expect(saved()[0]).toMatchObject({ priceFrom: null });
  });

  it("a full sheet with no Seller concessions line says the line was not added, rather than claiming it", () => {
    state.offers = offers;
    state.sheet = {
      salePriceCents: 40_000_000,
      lines: Array.from({ length: NET_SHEET_MAX_LINES }, (_, at) => ({ key: `k${at}`, label: `Cost ${at + 1}`, credit: false, amountCents: 100 })),
      priceFrom: null,
      updatedAt: 50,
    };
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    use("o2");
    expect(labels()).toHaveLength(NET_SHEET_MAX_LINES);
    expect(
      section().getByText(
        "From Offer 2: sale price $415,000.00, as the offer said on December 8, 2026. The offer lists seller concessions of $6,000.00: the sheet is full, so that line was not added.",
      ),
    ).toBeInTheDocument();
  });

  it("when the offer changes after the sheet took it, says so, and the PDF waits until the agent chooses", async () => {
    state.offers = [changedOffer()];
    state.sheet = savedSheet();
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByText("From Offer 2, changed after this sheet took its figures: the offer now says $420,000.00 and seller concessions $5,000.00.")).toBeInTheDocument();
    expect(section().getByRole("button", { name: "Download PDF" })).toBeDisabled();
    expect(section().getByText("Choose first: the figures from Offer 2 changed since this sheet used them.")).toBeInTheDocument();
    // Keep this sheet's figures: said (naming both, as both changed), and recorded on Save with what the agent saw.
    fireEvent.click(section().getByRole("button", { name: "Keep this sheet's figures" }));
    expect(
      section().getByText(
        "This sheet keeps the figures from Offer 2 as of December 8, 2026: sale price $415,000.00 and seller concessions $6,000.00. The offer now says $420,000.00 and seller concessions $5,000.00.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(section().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saved()).toHaveLength(1));
    expect(saved()[0]).toMatchObject({ salePriceCents: 41_500_000, priceFrom: { offerId: "o2", keep: { termsAt: changedOffer().updatedAt } } });
  });

  it("or takes the offer's new figures, emptying the line when it dropped its concessions", async () => {
    state.offers = [changedOffer({ concessionsCents: undefined })];
    state.sheet = savedSheet();
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getByRole("button", { name: "Use the new figures from Offer 2" }));
    expect(price()).toBe("420,000");
    expect(amounts()).toEqual([""]);
    expect(
      section().getByText(/The offer lists no seller concessions: the Seller concessions line, which held \$6,000\.00 from Offer 2, is now empty\.$/),
    ).toBeInTheDocument();
    fireEvent.click(section().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saved()).toHaveLength(1));
    expect(saved()[0]).toMatchObject({ salePriceCents: 42_000_000, priceFrom: { offerId: "o2", take: { termsAt: offeredOn + 60_000 } }, concessionsFrom: null });
  });

  it("S2: kept, then only another term edited: still kept, and the PDF can be made", () => {
    state.offers = [changedOffer({ concessionsCents: 600_000, earnestMoneyCents: 1_000_000, updatedAt: offeredOn + 90_000 })];
    state.sheet = savedSheet({ priceFrom: { ...took, kept: { priceCents: 42_000_000, concessionsCents: 600_000, at: offeredOn + 70_000 } } });
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByText("This sheet keeps the figures from Offer 2 as of December 8, 2026: sale price $415,000.00. The offer now says $420,000.00.")).toBeInTheDocument();
    expect(section().getByRole("button", { name: "Download PDF" })).toBeEnabled();
  });

  it("M3 on screen: figures taken and the offer changed before Save: said at once, and only its new figures can be taken", () => {
    state.offers = offers;
    const { rerender } = render(<NetSheetSection property={house} agent={agent} canEdit />);
    use("o2");
    state.offers = [offers[0], changedOffer()];
    rerender(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByText("From Offer 2, changed after this sheet took its figures: the offer now says $420,000.00 and seller concessions $5,000.00.")).toBeInTheDocument();
    expect(section().queryByRole("button", { name: "Keep this sheet's figures" })).not.toBeInTheDocument();
    expect(section().getByRole("button", { name: "Use the new figures from Offer 2" })).toBeInTheDocument();
  });

  describe("withdrawn or removed", () => {
    const withdrawnWith =
      "From Offer 2, now withdrawn: this sheet still uses its price, $415,000.00, and its seller concessions, $6,000.00. Use the list price, or type another, and check the Seller concessions line.";
    const withdrawnPlain = "From Offer 2, now withdrawn: this sheet still uses its price, $415,000.00. Use the list price, or type another.";
    const removedWith = "The offer you used (Offer 2) was removed. The sale price and the seller concessions of $6,000.00 stay as saved: check both.";
    const removedPlain = "The offer you used (Offer 2) was removed. The sale price stays as saved.";
    const typedLine = () => savedSheet({ lines: [{ key: "c", label: "Seller concessions", credit: false, amountCents: 450_000 }] });
    const emptyLine = () => savedSheet({ lines: [{ key: "c", label: "Seller concessions", credit: false }] });

    it("withdrawn: names the concessions while the line still holds that offer's figure; the PDF can be made", () => {
      state.offers = [offer("o2", "Offer 2", 41_500_000, { concessionsCents: 600_000, withdrawnAt: offeredOn })];
      state.sheet = savedSheet();
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(section().getByText(withdrawnWith)).toBeInTheDocument();
      expect(section().getByRole("button", { name: "Use the list price, $400,000.00" })).toBeInTheDocument();
      expect(section().getByRole("button", { name: "Download PDF" })).toBeEnabled();
      // Changed by hand on the screen: the price only.
      fireEvent.change(section().getByLabelText("Amount in dollars"), { target: { value: "4,500" } });
      expect(section().getByText(withdrawnPlain)).toBeInTheDocument();
    });

    it("withdrawn: a line typed by hand or empty is not called the offer's", () => {
      state.offers = [offer("o2", "Offer 2", 41_500_000, { concessionsCents: 600_000, withdrawnAt: offeredOn })];
      state.sheet = typedLine();
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(section().getByText(withdrawnPlain)).toBeInTheDocument();
      cleanup();
      state.sheet = emptyLine();
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(section().getByText(withdrawnPlain)).toBeInTheDocument();
    });

    it("removed: both, while the line holds its figure; the price only otherwise; the PDF can be made", () => {
      state.offers = [];
      state.sheet = savedSheet();
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(section().getByText(removedWith)).toBeInTheDocument();
      expect(section().getByRole("button", { name: "Download PDF" })).toBeEnabled();
      cleanup();
      state.sheet = typedLine();
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(section().getByText(removedPlain)).toBeInTheDocument();
    });

    it("figures just taken, then the offer withdrawn or removed before Save: said the same way, both branches", () => {
      state.offers = offers;
      const { rerender } = render(<NetSheetSection property={house} agent={agent} canEdit />);
      use("o2");
      state.offers = [offers[0], { ...offers[1], withdrawnAt: offeredOn + 1 }];
      rerender(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(section().getByText(withdrawnWith)).toBeInTheDocument();
      state.offers = [offers[0]];
      rerender(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(
        section().getByText(
          "The offer you used (Offer 2) was removed. Choose another offer, or type the price, and check the Seller concessions line: it still holds that offer's $6,000.00.",
        ),
      ).toBeInTheDocument();
      fireEvent.change(section().getByLabelText("Amount in dollars"), { target: { value: "" } });
      expect(section().getByText("The offer you used (Offer 2) was removed. Choose another offer, or type the price.")).toBeInTheDocument();
    });
  });

  it("M1 on screen: once its offer is removed the sheet is saved again as a plain re-save", async () => {
    state.offers = [];
    state.sheet = savedSheet();
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    fireEvent.change(section().getByLabelText("Amount in dollars"), { target: { value: "5,000" } });
    fireEvent.click(section().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saved()).toHaveLength(1));
    expect(saved()[0]).toMatchObject({ priceFrom: { offerId: "o2" } });
    expect(saved()[0]).not.toHaveProperty("priceFrom.take");
    expect(saved()[0]).not.toHaveProperty("priceFrom.keep");
  });

  it("a member who may only view sees where the price came from and why the PDF waits, with nothing to press", () => {
    state.role = "assistant";
    state.offers = [changedOffer({ concessionsCents: 600_000 })];
    state.sheet = savedSheet();
    render(<NetSheetSection property={house} agent={agent} canEdit={false} />);
    expect(section().queryByLabelText("Use an offer's figures")).not.toBeInTheDocument();
    expect(section().queryByRole("button", { name: /new figures|Keep this/ })).not.toBeInTheDocument();
    expect(section().getByText("The figures from Offer 2 changed since this sheet used them. An agent or owner needs to choose which figures it uses.")).toBeInTheDocument();
    expect(section().getByRole("button", { name: "Download PDF" })).toBeDisabled();
  });

  it("an offer's figures taken and not saved come back after leaving the page, with where they came from", async () => {
    state.offers = offers;
    const first = render(<NetSheetSection property={house} agent={agent} canEdit />);
    use("o2");
    first.unmount();
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(price()).toBe("415,000");
    expect(section().getByText(/^From Offer 2: sale price \$415,000\.00 and seller concessions/)).toBeInTheDocument();
    fireEvent.click(section().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saved()).toHaveLength(1));
    expect(saved()[0]).toMatchObject({ priceFrom: { offerId: "o2", take: { termsAt: offeredOn } } });
  });

  describe("after the second walk: where the concessions came from, apart from the price", () => {
    const fromNote = "From Offer 2: $6,000.00";
    const source = { offerId: "o2", label: "Offer 2", cents: 600_000, termsAt: offeredOn };

    it("says under the line where its figure came from; typing the price keeps it; typing the line ends it; Save sends it", async () => {
      state.offers = offers;
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      use("o2");
      expect(section().getByText(fromNote)).toBeInTheDocument();
      fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "405,000" } });
      // The price is the agent's now, and said to be nobody's; the concessions are still the offer's, and say so.
      expect(section().queryByText(/^From Offer 2: sale price/)).not.toBeInTheDocument();
      expect(section().getByText(fromNote)).toBeInTheDocument();
      fireEvent.click(section().getByRole("button", { name: "Save" }));
      await waitFor(() => expect(saved()).toHaveLength(1));
      expect(saved()[0]).toMatchObject({ priceFrom: null, concessionsFrom: { offerId: "o2", take: { termsAt: offeredOn } } });
    });

    it("a figure typed over is the agent's: no note, and Save says none", async () => {
      state.offers = offers;
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      use("o2");
      fireEvent.change(section().getByLabelText("Amount in dollars"), { target: { value: "6,500" } });
      expect(section().queryByText(fromNote)).not.toBeInTheDocument();
      fireEvent.click(section().getByRole("button", { name: "Save" }));
      await waitFor(() => expect(saved()).toHaveLength(1));
      expect(saved()[0]).toMatchObject({ concessionsFrom: null });
    });

    it("a saved source is kept on Save without taking it again, and survives a reload under a typed price", async () => {
      state.offers = offers;
      state.sheet = savedSheet({ salePriceCents: 40_500_000, priceFrom: null, concessionsFrom: source });
      const first = render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(section().getByText(fromNote)).toBeInTheDocument();
      fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "405,500" } });
      first.unmount();
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(price()).toBe("405,500");
      expect(section().getByText(fromNote)).toBeInTheDocument();
      fireEvent.click(section().getByRole("button", { name: "Save" }));
      await waitFor(() => expect(saved()).toHaveLength(1));
      expect(saved()[0]).toMatchObject({ concessionsFrom: { offerId: "o2" } });
      expect(saved()[0]).not.toHaveProperty("concessionsFrom.take");
    });

    it("an offer's figure taken, a price typed, then the list price: the line is emptied and that is said, never as typed", () => {
      state.offers = offers;
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      use("o2");
      fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "405,000" } });
      fireEvent.click(section().getByRole("button", { name: "Use the list price, $400,000.00" }));
      expect(amounts()).toEqual([""]);
      expect(section().getByText("The Seller concessions line, which held $6,000.00 from Offer 2, is now empty.")).toBeInTheDocument();
      expect(section().queryByText(fromNote)).not.toBeInTheDocument();
    });

    it("the list price leaves a line the agent typed alone, and says nothing about it", () => {
      state.offers = offers;
      state.sheet = savedSheet({ salePriceCents: 40_500_000, priceFrom: null, concessionsFrom: null });
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(section().queryByText(fromNote)).not.toBeInTheDocument();
      fireEvent.click(section().getByRole("button", { name: "Use the list price, $400,000.00" }));
      expect(amounts()).toEqual(["6,000"]);
      expect(section().queryByText(/is now empty/)).not.toBeInTheDocument();
    });

    it("an old sheet whose line does not hold the offer's figure: not known, said to need checking, never called typed", async () => {
      state.offers = offers;
      state.sheet = savedSheet({ lines: [{ key: "c", label: "Seller concessions", credit: false, amountCents: 450_000 }] });
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(
        section().getByText(
          "From Offer 2: sale price $415,000.00, as the offer said on December 8, 2026. The offer lists seller concessions of $6,000.00; this sheet's Seller concessions line holds $4,500.00: check it.",
        ),
      ).toBeInTheDocument();
      expect(section().queryByText(/as you typed it/)).not.toBeInTheDocument();
      fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "415,001" } });
      fireEvent.click(section().getByRole("button", { name: "Save" }));
      await waitFor(() => expect(saved()).toHaveLength(1));
      // Saved as not known: never turned into "typed".
      expect(saved()[0]).toMatchObject({ concessionsFrom: "unknown" });
    });

    it("an old sheet whose line holds its offer's figure is credited, as it was: the note shows and taking an offer with none empties it", () => {
      state.offers = [offer("o1", "Offer 1", 39_500_000), offers[1]];
      state.sheet = savedSheet();
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(section().getByText(fromNote)).toBeInTheDocument();
      use("o1");
      expect(amounts()).toEqual([""]);
      expect(section().getByText(/which held \$6,000\.00 from Offer 2, is now empty\.$/)).toBeInTheDocument();
    });

    it("its offer withdrawn or removed under a typed price: said of the concessions only, never of the price", () => {
      state.offers = [offers[0], { ...offers[1], withdrawnAt: offeredOn }];
      state.sheet = savedSheet({ salePriceCents: 40_500_000, priceFrom: null, concessionsFrom: source });
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(section().getByText("The Seller concessions line holds $6,000.00 from Offer 2, now withdrawn: check it.")).toBeInTheDocument();
      expect(section().queryByText(/this sheet still uses its price|The sale price/)).not.toBeInTheDocument();
      cleanup();
      state.offers = [offers[0]];
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(section().getByText("The Seller concessions line holds $6,000.00 from Offer 2, an offer since removed: check it.")).toBeInTheDocument();
      expect(section().queryByText(/The offer you used/)).not.toBeInTheDocument();
    });
  });

  describe("after the second review: one model for the Seller concessions line (from an offer, typed, or not known)", () => {
    const garcias = offer("g", "The Garcias", 41_000_000, { concessionsCents: 600_000 });
    const mercers = offer("m", "The Mercers", 41_500_000);
    const conc = (cents?: number) => [{ key: "c", label: "Seller concessions", credit: false, ...(cents !== undefined ? { amountCents: cents } : {}) }];
    const fromG = { offerId: "g", label: "The Garcias", cents: 600_000, termsAt: offeredOn };
    const priceG = { offerId: "g", label: "The Garcias", priceCents: 41_000_000, concessionsCents: 600_000, termsAt: offeredOn };
    const priceM = { offerId: "m", label: "The Mercers", priceCents: 41_500_000, termsAt: offeredOn };
    const emptiedByMercers =
      "From The Mercers: sale price $415,000.00, as the offer said on December 8, 2026. The offer lists no seller concessions: the Seller concessions line, which held $6,000.00 from The Garcias, is now empty.";
    const net = () => document.querySelector("#net-sheet .text-3xl")?.textContent;
    const pdfLines = async () => {
      fireEvent.click(section().getByRole("button", { name: "Download PDF" }));
      await waitFor(() => expect(state.pdf).toHaveBeenCalled());
      return (state.pdf.mock.calls.at(-1)![0] as { fromOffer: string[] }).fromOffer;
    };

    it("M1: an old sheet's $6,000 of unknown source, then an offer with none: left, said to need checking, never 'as you typed it'", () => {
      state.offers = [garcias, mercers];
      state.sheet = { salePriceCents: 40_000_000, lines: conc(600_000), priceFrom: null, updatedAt: 50 };
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      use("m");
      expect(amounts()).toEqual(["6,000"]);
      expect(
        section().getByText(
          "From The Mercers: sale price $415,000.00, as the offer said on December 8, 2026. The offer lists no seller concessions; this sheet's Seller concessions line holds $6,000.00: check it.",
        ),
      ).toBeInTheDocument();
      expect(section().queryByText(/as you typed it/)).not.toBeInTheDocument();
    });

    it("M1: the same sheet saved by the old code with the Mercers' price: not known, and said so, never typed", () => {
      state.offers = [garcias, mercers];
      state.sheet = { salePriceCents: 41_500_000, lines: conc(600_000), priceFrom: priceM, updatedAt: 50 };
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(section().getByText(/The offer lists no seller concessions; this sheet's Seller concessions line holds \$6,000\.00: check it\.$/)).toBeInTheDocument();
    });

    it("M2: a passing change to the line (a slip, then back) never forgets the offer: the Mercers then empty it", () => {
      state.offers = [garcias, mercers];
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      use("g");
      const box = section().getByLabelText("Amount in dollars");
      fireEvent.change(box, { target: { value: "6,0000" } });
      expect(section().queryByText("From The Garcias: $6,000.00")).not.toBeInTheDocument();
      fireEvent.change(box, { target: { value: "6,000" } });
      expect(section().getByText("From The Garcias: $6,000.00")).toBeInTheDocument();
      use("m");
      expect(amounts()).toEqual([""]);
      expect(section().getByText(emptiedByMercers)).toBeInTheDocument();
      expect(net()).toBe("$415,000.00");
    });

    it("M2: % of price and back to Amount: still the offer's", () => {
      state.offers = [garcias, mercers];
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      use("g");
      const group = within(section().getByRole("group", { name: "How Seller concessions is entered" }));
      fireEvent.click(group.getByRole("button", { name: "% of price" }));
      fireEvent.click(group.getByRole("button", { name: "Amount" }));
      use("m");
      expect(amounts()).toEqual([""]);
      expect(section().getByText(emptiedByMercers)).toBeInTheDocument();
    });

    it("M2: an old sheet (no record) whose line holds the price's offer's figure: that offer's, as the headline says", () => {
      state.offers = [garcias, mercers];
      state.sheet = { salePriceCents: 41_000_000, lines: conc(600_000), priceFrom: priceG, updatedAt: 50 };
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(section().getByText("From The Garcias: sale price $410,000.00 and seller concessions $6,000.00, as the offer said on December 8, 2026.")).toBeInTheDocument();
      use("m");
      expect(amounts()).toEqual([""]);
      expect(section().getByText(emptiedByMercers)).toBeInTheDocument();
    });

    it("S8: saved as typed (null) stays typed, even when the figure equals the price's offer's", () => {
      state.offers = [garcias, mercers];
      state.sheet = { salePriceCents: 41_000_000, lines: conc(600_000), priceFrom: priceG, concessionsFrom: null, updatedAt: 50 };
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(
        section().getByText("From The Garcias: sale price $410,000.00, as the offer said on December 8, 2026; the Seller concessions line is as you typed it."),
      ).toBeInTheDocument();
      expect(section().getByRole("button", { name: "Download PDF" })).toBeEnabled();
    });

    it("M3: a price typed back to the saved offer's is nobody's: no From line for it, and Save records none", async () => {
      state.offers = [garcias, mercers];
      state.sheet = { salePriceCents: 41_500_000, lines: conc(), priceFrom: priceM, concessionsFrom: null, updatedAt: 50 };
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      use("g");
      fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "415,000" } });
      expect(section().queryByText(/^From The Mercers/)).not.toBeInTheDocument();
      expect(section().getByText("From The Garcias: $6,000.00")).toBeInTheDocument();
      fireEvent.click(section().getByRole("button", { name: "Save" }));
      await waitFor(() => expect(saved()).toHaveLength(1));
      expect(saved()[0]).toMatchObject({ priceFrom: null, concessionsFrom: { offerId: "g", take: { termsAt: offeredOn } } });
    });

    it("M3 / S7: price from one offer and concessions from another: both said, on the screen and the PDF", async () => {
      state.offers = [garcias, mercers];
      state.sheet = { salePriceCents: 41_500_000, lines: conc(600_000), priceFrom: priceM, concessionsFrom: fromG, updatedAt: 60 };
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(
        section().getByText(
          "From The Mercers: sale price $415,000.00, as the offer said on December 8, 2026. The offer lists no seller concessions; the Seller concessions line holds $6,000.00 from The Garcias.",
        ),
      ).toBeInTheDocument();
      expect(await pdfLines()).toEqual([
        "Sale price from The Mercers, as the offer stood on December 8, 2026.",
        "Seller concessions from The Garcias, as the offer stood on December 8, 2026.",
      ]);
    });

    it("S1: 'is now empty' goes once a figure is typed into the line", () => {
      state.offers = [garcias, mercers];
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      use("g");
      fireEvent.click(section().getByRole("button", { name: /Use the list price/ }));
      expect(section().getByText("The Seller concessions line, which held $6,000.00 from The Garcias, is now empty.")).toBeInTheDocument();
      fireEvent.change(section().getByLabelText("Amount in dollars"), { target: { value: "2,000" } });
      expect(section().queryByText(/is now empty/)).not.toBeInTheDocument();
      cleanup();
      window.sessionStorage.clear();
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      use("g");
      use("m");
      fireEvent.change(section().getByLabelText("Amount in dollars"), { target: { value: "2,000" } });
      expect(section().queryByText(/is now empty/)).not.toBeInTheDocument();
      expect(section().getByText(/The offer lists no seller concessions: that line is as you typed it\.$/)).toBeInTheDocument();
    });

    it("S1: the list price over a figure of unknown source leaves it, and says to check it", () => {
      state.offers = [garcias, mercers];
      state.sheet = { salePriceCents: 40_500_000, lines: conc(600_000), priceFrom: null, updatedAt: 50 };
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      fireEvent.click(section().getByRole("button", { name: /Use the list price/ }));
      expect(amounts()).toEqual(["6,000"]);
      expect(section().getByText("This sheet's Seller concessions line holds $6,000.00: check it.")).toBeInTheDocument();
    });

    it("S2: while the offers are still being read, the PDF waits and says why, for a viewer too", () => {
      state.offers = undefined;
      state.sheet = { salePriceCents: 41_000_000, lines: conc(600_000), priceFrom: priceG, concessionsFrom: fromG, updatedAt: 50 };
      render(<NetSheetSection property={house} agent={agent} canEdit={false} />);
      expect(section().getByRole("button", { name: "Download PDF" })).toBeDisabled();
      expect(section().getByText("Checking the offers this sheet's figures came from\u2026")).toBeInTheDocument();
      cleanup();
      // A sheet that names no offer is not held up.
      state.sheet = { salePriceCents: 41_000_000, lines: conc(450_000), priceFrom: null, concessionsFrom: null, updatedAt: 50 };
      render(<NetSheetSection property={house} agent={agent} canEdit={false} />);
      expect(section().getByRole("button", { name: "Download PDF" })).toBeEnabled();
    });

    it("S3: taken, price typed, the offer removed before Save: the save is not blocked and the figure is not called typed", async () => {
      state.offers = [garcias, mercers];
      const view = render(<NetSheetSection property={house} agent={agent} canEdit />);
      use("g");
      fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "405,000" } });
      state.offers = [mercers];
      view.rerender(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(section().getByText("The Seller concessions line holds $6,000.00 from The Garcias, an offer since removed: check it.")).toBeInTheDocument();
      fireEvent.click(section().getByRole("button", { name: "Save" }));
      await waitFor(() => expect(saved()).toHaveLength(1));
      expect(saved()[0]).toMatchObject({ priceFrom: null, concessionsFrom: "unknown" });
    });

    it("S4: the concessions' offer changes them under a typed price: said, the PDF waits, and the agent chooses", async () => {
      state.offers = [{ ...garcias, concessionsCents: 400_000, updatedAt: offeredOn + 60_000 }, mercers];
      state.sheet = { salePriceCents: 40_000_000, lines: conc(600_000), priceFrom: null, concessionsFrom: fromG, updatedAt: 50 };
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(
        section().getByText("The seller concessions from The Garcias changed after this sheet took them: the offer now lists $4,000.00; this sheet has $6,000.00."),
      ).toBeInTheDocument();
      expect(section().getByRole("button", { name: "Download PDF" })).toBeDisabled();
      expect(section().getByText("Choose first: the seller concessions from The Garcias changed since this sheet used them.")).toBeInTheDocument();
      fireEvent.click(section().getByRole("button", { name: "Use the seller concessions from The Garcias as they are now" }));
      expect(amounts()).toEqual(["4,000"]);
      fireEvent.click(section().getByRole("button", { name: "Save" }));
      await waitFor(() => expect(saved()).toHaveLength(1));
      expect(saved()[0]).toMatchObject({ concessionsFrom: { offerId: "g", take: { termsAt: offeredOn + 60_000 } } });
    });

    it("S4: or keeps this sheet's figure, which is then the agent's", async () => {
      state.offers = [{ ...garcias, concessionsCents: 400_000, updatedAt: offeredOn + 60_000 }, mercers];
      state.sheet = { salePriceCents: 40_000_000, lines: conc(600_000), priceFrom: null, concessionsFrom: fromG, updatedAt: 50 };
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      fireEvent.click(section().getByRole("button", { name: "Keep $6,000.00 on this sheet" }));
      expect(amounts()).toEqual(["6,000"]);
      expect(section().queryByText(/changed after this sheet took them/)).not.toBeInTheDocument();
      fireEvent.click(section().getByRole("button", { name: "Save" }));
      await waitFor(() => expect(saved()).toHaveLength(1));
      // Recorded as kept by the agent (S13): the server checks the saved record names that offer and the figure.
      expect(saved()[0]).toMatchObject({ concessionsFrom: { offerId: "g", keep: true } });
    });

    it("S4: a viewer is told, with nothing to press, and the PDF waits", () => {
      state.role = "assistant";
      state.offers = [{ ...garcias, concessionsCents: 400_000, updatedAt: offeredOn + 60_000 }];
      state.sheet = { salePriceCents: 40_000_000, lines: conc(600_000), priceFrom: null, concessionsFrom: fromG, updatedAt: 50 };
      render(<NetSheetSection property={house} agent={agent} canEdit={false} />);
      expect(section().queryByRole("button", { name: /seller concessions from|Keep \$/ })).not.toBeInTheDocument();
      expect(
        section().getByText("The seller concessions from The Garcias changed since this sheet used them. An agent or owner needs to choose which figure it uses."),
      ).toBeInTheDocument();
      expect(section().getByRole("button", { name: "Download PDF" })).toBeDisabled();
    });

    it("S5: a renamed offer is named as it is now, on the screen and the PDF; never a different offer by its old name", async () => {
      state.offers = [offer("a", "The Mercers", 41_500_000, { updatedAt: offeredOn }), offer("b", "Offer 2", 39_000_000)];
      state.sheet = { salePriceCents: 41_500_000, lines: conc(), priceFrom: { offerId: "a", label: "Offer 2", priceCents: 41_500_000, termsAt: offeredOn }, concessionsFrom: null, updatedAt: 50 };
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(section().getByText(/^From The Mercers: sale price \$415,000\.00/)).toBeInTheDocument();
      expect(section().queryByText(/^From Offer 2/)).not.toBeInTheDocument();
      expect(await pdfLines()).toEqual(["Sale price from The Mercers, as the offer stood on December 8, 2026."]);
    });

    it("nit: a viewer is told the facts, never what to do", () => {
      state.role = "assistant";
      state.offers = [{ ...garcias, withdrawnAt: offeredOn + 5 }, mercers];
      state.sheet = { salePriceCents: 41_000_000, lines: conc(600_000), priceFrom: priceG, concessionsFrom: fromG, updatedAt: 50 };
      render(<NetSheetSection property={house} agent={agent} canEdit={false} />);
      expect(
        section().getByText("From The Garcias, now withdrawn: this sheet still uses its price, $410,000.00, and its seller concessions, $6,000.00."),
      ).toBeInTheDocument();
      cleanup();
      state.offers = [garcias, mercers];
      state.sheet = { salePriceCents: 41_500_000, lines: conc(250_000), priceFrom: priceM, concessionsFrom: null, updatedAt: 50 };
      render(<NetSheetSection property={house} agent={agent} canEdit={false} />);
      expect(section().getByText(/The offer lists no seller concessions: that line was typed on this sheet\.$/)).toBeInTheDocument();
      expect(section().queryByText(/as you typed it|Use the list price, or type|check it/)).not.toBeInTheDocument();
    });

    it("nit: two lines called Seller concessions: only the first is filled from an offer, and the second says so", () => {
      state.offers = [garcias];
      state.sheet = {
        salePriceCents: 40_000_000,
        lines: [...conc(100_000), { key: "d", label: "Seller concessions", credit: false, amountCents: 200_000 }],
        priceFrom: null,
        concessionsFrom: null,
        updatedAt: 50,
      };
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      use("g");
      expect(amounts()).toEqual(["6,000", "2,000"]);
      expect(section().getAllByText("Only the first Seller concessions line is filled in from an offer; this one is left as you typed it.")).toHaveLength(1);
    });

    // The third review. Every save here goes through the server's own rules and comes back into the mounted screen.
    const sheetUi = (canEdit = true) => <NetSheetSection property={house} agent={agent} canEdit={canEdit} />;
    const button = (name: string | RegExp) => section().getByRole("button", { name });
    async function saveAndComeBack(view: ReturnType<typeof render>, viewer = false) {
      const before = saved().length;
      fireEvent.click(button("Save"));
      await waitFor(() => expect(saved()).toHaveLength(before + 1));
      view.rerender(sheetUi(!viewer));
      await waitFor(() => expect(section().queryByText("These figures are not saved yet.")).not.toBeInTheDocument());
      expect(button("Save")).toBeDisabled();
      expect(button("Download PDF")).toBeEnabled();
      return saved().at(-1) as Record<string, unknown>;
    }
    const edit = (text: string) => fireEvent.change(section().getByLabelText("Amount in dollars"), { target: { value: text } });

    it("M4: the reviewer's steps: take, type 5,000, Save, type 6,000 back, Save: saved, and the screen agrees", async () => {
      serveSaves();
      state.offers = [garcias, mercers];
      const view = render(sheetUi());
      use("g");
      expect(await saveAndComeBack(view)).toMatchObject({ concessionsFrom: { offerId: "g", take: { termsAt: offeredOn } } });
      edit("5,000");
      expect(await saveAndComeBack(view)).toMatchObject({ concessionsFrom: null });
      edit("6,000");
      expect(await saveAndComeBack(view)).toMatchObject({ concessionsFrom: null });
      expect(
        section().getByText("From The Garcias: sale price $410,000.00, as the offer said on December 8, 2026; the Seller concessions line is as you typed it."),
      ).toBeInTheDocument();
    });

    it("M4: every save path comes back clean: list price, another offer, back again, a slip in a figure, a confirmed figure", async () => {
      serveSaves();
      state.offers = [garcias, mercers];
      const view = render(sheetUi());
      use("g");
      await saveAndComeBack(view);
      fireEvent.click(button(/Use the list price/));
      expect(await saveAndComeBack(view)).toMatchObject({ priceFrom: null });
      use("m");
      expect(await saveAndComeBack(view)).toMatchObject({ priceFrom: { offerId: "m", take: { termsAt: offeredOn } } });
      use("g");
      await saveAndComeBack(view);
      // A slip and back in the figure: nothing changed, nothing to save.
      edit("6,0000");
      edit("6,000");
      expect(button("Save")).toBeDisabled();
      expect(section().getByText(/^From The Garcias: sale price \$410,000\.00 and seller concessions \$6,000\.00/)).toBeInTheDocument();
      cleanup();
      // A figure whose source is not known, confirmed.
      state.sheet = { salePriceCents: 41_000_000, lines: conc(450_000), priceFrom: priceG, updatedAt: 70 };
      const again = render(sheetUi());
      fireEvent.click(button("This figure is right"));
      expect(await saveAndComeBack(again)).toMatchObject({ concessionsFrom: null });
    });

    it("M4: the offer changed; keeping and taking its new figures each come back clean, for the price and for the concessions alone", async () => {
      serveSaves();
      state.offers = [garcias, mercers];
      const view = render(sheetUi());
      use("g");
      await saveAndComeBack(view);
      const changedG = { ...garcias, priceCents: 41_200_000, concessionsCents: 500_000, updatedAt: offeredOn + 60_000 };
      state.offers = [changedG, mercers];
      view.rerender(sheetUi());
      expect(button("Download PDF")).toBeDisabled();
      fireEvent.click(button("Keep this sheet's figures"));
      expect(await saveAndComeBack(view)).toMatchObject({ priceFrom: { offerId: "g", keep: { termsAt: offeredOn + 60_000 } } });
      cleanup();
      // The concessions alone, under a typed price: kept, then said as kept by you.
      state.offers = [garcias, mercers];
      state.sheet = { salePriceCents: 40_000_000, lines: conc(600_000), priceFrom: null, concessionsFrom: fromG, updatedAt: 80 };
      const second = render(sheetUi());
      state.offers = [{ ...garcias, concessionsCents: 500_000, updatedAt: offeredOn + 60_000 }, mercers];
      second.rerender(sheetUi());
      fireEvent.click(button("Keep $6,000.00 on this sheet"));
      expect(await saveAndComeBack(second)).toMatchObject({ concessionsFrom: { offerId: "g", keep: true }, salePriceCents: 40_000_000 });
      expect((state.sheet as { concessionsFrom: unknown }).concessionsFrom).toMatchObject({ offerId: "g", cents: 600_000, kept: true });
      expect(section().getByText("Kept by you from The Garcias: $6,000.00")).toBeInTheDocument();
      expect(section().queryByText(/as you typed it/)).not.toBeInTheDocument();
      cleanup();
      state.offers = [garcias, mercers];
      state.sheet = { salePriceCents: 40_000_000, lines: conc(600_000), priceFrom: null, concessionsFrom: fromG, updatedAt: 90 };
      const third = render(sheetUi());
      state.offers = [{ ...garcias, concessionsCents: 500_000, updatedAt: offeredOn + 60_000 }, mercers];
      third.rerender(sheetUi());
      fireEvent.click(button("Use the seller concessions from The Garcias as they are now"));
      expect(price()).toBe("400,000");
      expect(await saveAndComeBack(third)).toMatchObject({ concessionsFrom: { offerId: "g", take: { termsAt: offeredOn + 60_000 } } });
    });

    it("M4: a viewer whose teammate kept the figure is no longer held on the warning", () => {
      state.role = "assistant";
      state.offers = [{ ...garcias, concessionsCents: 500_000, updatedAt: offeredOn + 60_000 }, mercers];
      state.sheet = { salePriceCents: 40_000_000, lines: conc(600_000), priceFrom: null, concessionsFrom: fromG, updatedAt: 50 };
      const view = render(sheetUi(false));
      expect(button("Download PDF")).toBeDisabled();
      // The teammate pressed "Keep $6,000.00 on this sheet" and saved.
      state.sheet = { salePriceCents: 40_000_000, lines: conc(600_000), priceFrom: null, concessionsFrom: null, updatedAt: 60 };
      view.rerender(sheetUi(false));
      expect(section().queryByText(/changed after this sheet took them/)).not.toBeInTheDocument();
      expect(button("Download PDF")).toBeEnabled();
    });

    it("M4: a draft kept by the earlier build, with a take and no line memory, saves the take (not \"unknown\") and comes back clean", async () => {
      serveSaves();
      state.offers = [garcias, mercers];
      render(sheetUi());
      use("g");
      const key = Object.keys(window.sessionStorage).find((each) => each.startsWith("realplatform.netSheetDraft"))!;
      const old = JSON.parse(window.sessionStorage.getItem(key)!);
      delete old.concessions;
      cleanup();
      window.sessionStorage.setItem(key, JSON.stringify(old));
      const view = render(sheetUi());
      expect(await saveAndComeBack(view)).toMatchObject({ concessionsFrom: { offerId: "g", take: { termsAt: offeredOn } } });
    });

    it("S9: keeping, then the offer changes again before Save: the choice is asked again, and the keep carries what the agent saw", async () => {
      serveSaves();
      state.offers = [garcias, mercers];
      const view = render(sheetUi());
      use("g");
      await saveAndComeBack(view);
      state.offers = [{ ...garcias, priceCents: 41_200_000, updatedAt: offeredOn + 60_000 }, mercers];
      view.rerender(sheetUi());
      fireEvent.click(button("Keep this sheet's figures"));
      state.offers = [{ ...garcias, priceCents: 41_300_000, updatedAt: offeredOn + 90_000 }, mercers];
      view.rerender(sheetUi());
      expect(button("Save")).toBeDisabled();
      expect(section().getByText("Choose above first: the offer from The Garcias changed after you used its figures here.")).toBeInTheDocument();
      fireEvent.click(button("Keep this sheet's figures"));
      expect(await saveAndComeBack(view)).toMatchObject({ priceFrom: { offerId: "g", keep: { termsAt: offeredOn + 90_000 } } });
      expect((state.sheet as { priceFrom: { kept: unknown } }).priceFrom.kept).toMatchObject({ priceCents: 41_300_000 });
    });

    it("S10: a figure whose source is not known is the agent's once they change it, even back to the same figure; or once they say it is right", async () => {
      serveSaves();
      state.offers = [garcias, mercers];
      state.sheet = { salePriceCents: 41_000_000, lines: conc(450_000), priceFrom: priceG, updatedAt: 50 };
      const view = render(sheetUi());
      expect(section().getByText(/check it/)).toBeInTheDocument();
      edit("4,501");
      edit("4,500");
      expect(section().queryByText(/check it/)).not.toBeInTheDocument();
      expect(section().queryByRole("button", { name: "This figure is right" })).not.toBeInTheDocument();
      expect(await saveAndComeBack(view)).toMatchObject({ concessionsFrom: null });
      expect(section().queryByText(/check it/)).not.toBeInTheDocument();
      cleanup();
      state.sheet = { salePriceCents: 41_000_000, lines: conc(450_000), priceFrom: priceG, updatedAt: 60 };
      const again = render(sheetUi());
      fireEvent.click(button("This figure is right"));
      expect(section().queryByText(/check it/)).not.toBeInTheDocument();
      expect(await saveAndComeBack(again)).toMatchObject({ concessionsFrom: null });
      // A viewer is not offered the button.
      cleanup();
      state.sheet = { salePriceCents: 41_000_000, lines: conc(450_000), priceFrom: priceG, updatedAt: 70 };
      render(sheetUi(false));
      expect(section().queryByRole("button", { name: "This figure is right" })).not.toBeInTheDocument();
    });

    it("S11: an offer edited elsewhere before Save: the choice is shown for an unsaved take, never a refused Save, and the typed price stays", async () => {
      serveSaves();
      state.offers = [garcias, mercers];
      const view = render(sheetUi());
      use("g");
      state.offers = [{ ...garcias, priceCents: 41_200_000, updatedAt: offeredOn + 60_000 }, mercers];
      view.rerender(sheetUi());
      expect(section().getByText(/^From The Garcias, changed after this sheet took its figures/)).toBeInTheDocument();
      expect(button("Save")).toBeDisabled();
      expect(section().getByText("Choose above first: the offer from The Garcias changed after you used its figures here.")).toBeInTheDocument();
      fireEvent.click(button("Use the new figures from The Garcias"));
      expect(await saveAndComeBack(view)).toMatchObject({ priceFrom: { offerId: "g", take: { termsAt: offeredOn + 60_000 } } });
      cleanup();
      window.sessionStorage.clear();
      // Only the concessions taken (the price typed): the choice is about them, and the price is never reset.
      state.offers = [garcias, mercers];
      state.sheet = null;
      const second = render(sheetUi());
      use("g");
      fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "405,000" } });
      state.offers = [{ ...garcias, concessionsCents: 500_000, updatedAt: offeredOn + 60_000 }, mercers];
      second.rerender(sheetUi());
      expect(button("Save")).toBeDisabled();
      fireEvent.click(button("Use the seller concessions from The Garcias as they are now"));
      expect(price()).toBe("405,000");
      expect(amounts()).toEqual(["5,000"]);
      expect(await saveAndComeBack(second)).toMatchObject({ salePriceCents: 40_500_000, priceFrom: null });
      cleanup();
      // Edited elsewhere without changing these figures: the take simply follows it.
      state.offers = [garcias, mercers];
      state.sheet = null;
      window.sessionStorage.clear();
      const third = render(sheetUi());
      use("g");
      state.offers = [{ ...garcias, label: "The Garcia family", updatedAt: offeredOn + 60_000 }, mercers];
      third.rerender(sheetUi());
      expect(button("Save")).toBeEnabled();
      expect(await saveAndComeBack(third)).toMatchObject({ priceFrom: { offerId: "g", take: { termsAt: offeredOn + 60_000 } } });
    });

    it("nit: a slip in the price box and back keeps the remembered offer; a different offer's price never brings that offer in", async () => {
      serveSaves();
      state.offers = [garcias, mercers];
      const view = render(sheetUi());
      use("g");
      await saveAndComeBack(view);
      fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "410,0000" } });
      expect(section().queryByText(/^From The Garcias: sale price/)).not.toBeInTheDocument();
      fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "410,000" } });
      expect(section().getByText(/^From The Garcias: sale price \$410,000\.00/)).toBeInTheDocument();
      expect(button("Save")).toBeDisabled();
      // The Mercers' price typed in: nobody's (M3), saved as typed.
      fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "415,000" } });
      expect(section().queryByText(/^From The (Garcias|Mercers): sale price/)).not.toBeInTheDocument();
      expect(await saveAndComeBack(view)).toMatchObject({ priceFrom: null });
    });

    it("S12: Keep, then the offer goes back to the sheet's figures before Save: the keep is dropped, nothing to choose or save", async () => {
      serveSaves();
      state.offers = [garcias, mercers];
      const view = render(sheetUi());
      use("g");
      await saveAndComeBack(view);
      state.offers = [{ ...garcias, priceCents: 42_000_000, updatedAt: offeredOn + 60_000 }, mercers];
      view.rerender(sheetUi());
      fireEvent.click(button("Keep this sheet's figures"));
      expect(button("Save")).toBeEnabled();
      state.offers = [{ ...garcias, updatedAt: offeredOn + 90_000 }, mercers];
      view.rerender(sheetUi());
      expect(section().getByText(/^From The Garcias: sale price \$410,000\.00 and seller concessions \$6,000\.00/)).toBeInTheDocument();
      expect(section().queryByText(/Choose above first/)).not.toBeInTheDocument();
      expect(section().queryByText("These figures are not saved yet.")).not.toBeInTheDocument();
      expect(button("Save")).toBeDisabled();
      cleanup();
      // The concessions alone, kept and not saved, then listed again by the offer: the offer's again, as saved.
      state.offers = [garcias, mercers];
      state.sheet = { salePriceCents: 40_000_000, lines: conc(600_000), priceFrom: null, concessionsFrom: fromG, updatedAt: 80 };
      const second = render(sheetUi());
      state.offers = [{ ...garcias, concessionsCents: 400_000, updatedAt: offeredOn + 60_000 }, mercers];
      second.rerender(sheetUi());
      fireEvent.click(button("Keep $6,000.00 on this sheet"));
      state.offers = [{ ...garcias, updatedAt: offeredOn + 90_000 }, mercers];
      second.rerender(sheetUi());
      expect(section().queryByText(/kept by you/i)).not.toBeInTheDocument();
      expect(button("Save")).toBeDisabled();
    });

    it("S12: figures taken, then the offer changed and was withdrawn before Save: the reason under Save names the way out", () => {
      serveSaves();
      state.offers = [garcias, mercers];
      const view = render(sheetUi());
      use("g");
      state.offers = [{ ...garcias, priceCents: 42_000_000, updatedAt: offeredOn + 60_000, withdrawnAt: offeredOn + 70_000 }, mercers];
      view.rerender(sheetUi());
      expect(button("Save")).toBeDisabled();
      expect(section().getByText("The offer from The Garcias changed and was withdrawn after you used its figures here. Use the list price, or type another.")).toBeInTheDocument();
      expect(section().queryByText(/Choose above first/)).not.toBeInTheDocument();
      fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "405,000" } });
      edit("6,500");
      expect(button("Save")).toBeEnabled();
      cleanup();
      window.sessionStorage.clear();
      // Only the concessions taken (a typed price): the way out is the line itself.
      state.offers = [garcias, mercers];
      state.sheet = null;
      const second = render(sheetUi());
      use("g");
      fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "405,000" } });
      state.offers = [{ ...garcias, concessionsCents: 500_000, updatedAt: offeredOn + 60_000, withdrawnAt: offeredOn + 70_000 }, mercers];
      second.rerender(sheetUi());
      expect(button("Save")).toBeDisabled();
      expect(
        section().getByText(
          "The offer from The Garcias changed and was withdrawn after you used its seller concessions here. Type the Seller concessions figure yourself, or empty that line.",
        ),
      ).toBeInTheDocument();
      edit("6,500");
      expect(button("Save")).toBeEnabled();
    });

    it("S13: a kept figure stays \"kept by you from The Garcias\" through a take that leaves the line alone, a Save and a reload", async () => {
      serveSaves();
      state.offers = [garcias, mercers];
      state.sheet = { salePriceCents: 40_000_000, lines: conc(600_000), priceFrom: null, concessionsFrom: fromG, updatedAt: 80 };
      const view = render(sheetUi());
      state.offers = [{ ...garcias, concessionsCents: 400_000, updatedAt: offeredOn + 60_000 }, mercers];
      view.rerender(sheetUi());
      fireEvent.click(button("Keep $6,000.00 on this sheet"));
      await saveAndComeBack(view);
      use("m");
      expect(amounts()).toEqual(["6,000"]);
      const keptSaid =
        "From The Mercers: sale price $415,000.00, as the offer said on December 8, 2026. The offer lists no seller concessions; the Seller concessions line holds $6,000.00, kept by you from The Garcias.";
      expect(section().getByText(keptSaid)).toBeInTheDocument();
      expect(section().queryByText(/as you typed it/)).not.toBeInTheDocument();
      expect(await saveAndComeBack(view)).toMatchObject({ concessionsFrom: { offerId: "g", keep: true } });
      expect(section().getByText(keptSaid)).toBeInTheDocument();
      // A reload: read from the saved sheet alone.
      cleanup();
      window.sessionStorage.clear();
      render(sheetUi());
      expect(section().getByText(keptSaid)).toBeInTheDocument();
      expect(section().getByText("Kept by you from The Garcias: $6,000.00")).toBeInTheDocument();
      // Typed over, it is simply the agent's.
      edit("5,000");
      expect(section().queryByText(/kept by you/i)).not.toBeInTheDocument();
    });

    it("S13: the server keeps the mark only for the saved record's own offer and figure", () => {
      const lines = conc(600_000);
      const plain = { priceFrom: null, concessionsFrom: fromG, lines };
      const keptSheet = { priceFrom: null, concessionsFrom: { ...fromG, kept: true as const }, lines };
      expect(recordConcessionsFrom({ offerId: "g", keep: true }, lines, plain, garcias)).toMatchObject({ kept: true, cents: 600_000 });
      expect(recordConcessionsFrom({ offerId: "m", keep: true }, lines, plain, mercers)).toBeNull();
      expect(recordConcessionsFrom({ offerId: "g", keep: true }, conc(500_000), plain, garcias)).toBeNull();
      expect(recordConcessionsFrom({ offerId: "g" }, lines, keptSheet, garcias)).toMatchObject({ kept: true });
      expect(recordConcessionsFrom({ offerId: "g", take: { termsAt: offeredOn } }, lines, keptSheet, garcias)).not.toHaveProperty("kept");
    });

    it("S15: taken and kept in one sitting (nothing saved names the offer): said as typed from the keep on, and the same after Save", async () => {
      serveSaves();
      state.offers = [garcias, mercers];
      const view = render(sheetUi());
      use("g");
      fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "405,000" } });
      state.offers = [{ ...garcias, concessionsCents: 400_000, updatedAt: offeredOn + 60_000 }, mercers];
      view.rerender(sheetUi());
      fireEvent.click(button("Keep $6,000.00 on this sheet"));
      // Nothing the server could check says The Garcias ever listed $6,000.00: no "kept by you from".
      expect(section().queryByText(/kept by you/i)).not.toBeInTheDocument();
      expect(amounts()).toEqual(["6,000"]);
      expect(await saveAndComeBack(view)).toMatchObject({ salePriceCents: 40_500_000, priceFrom: null, concessionsFrom: null });
      expect(section().queryByText(/kept by you/i)).not.toBeInTheDocument();
      // Once a saved sheet records the offer's figure, keeping it is said as kept (S13), and stays so after Save.
      cleanup();
      state.offers = [garcias, mercers];
      state.sheet = { salePriceCents: 40_500_000, lines: conc(600_000), priceFrom: null, concessionsFrom: fromG, updatedAt: 500 };
      const second = render(sheetUi());
      state.offers = [{ ...garcias, concessionsCents: 400_000, updatedAt: offeredOn + 60_000 }, mercers];
      second.rerender(sheetUi());
      fireEvent.click(button("Keep $6,000.00 on this sheet"));
      expect(section().getByText("Kept by you from The Garcias: $6,000.00")).toBeInTheDocument();
      expect(await saveAndComeBack(second)).toMatchObject({ concessionsFrom: { offerId: "g", keep: true } });
      expect(section().getByText("Kept by you from The Garcias: $6,000.00")).toBeInTheDocument();
    });

    it("S14: price set to the list price and typed back to the offer's: after a reload it is still not the offer's, and still unsaved", () => {
      state.offers = [garcias, mercers];
      state.sheet = { salePriceCents: 41_500_000, lines: conc(), priceFrom: priceM, concessionsFrom: null, updatedAt: 50 };
      render(sheetUi());
      fireEvent.click(button(/Use the list price/));
      fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "415,000" } });
      expect(section().queryByText(/^From The Mercers/)).not.toBeInTheDocument();
      // No figure changed, only whose price it is.
      expect(section().getByText("Where these figures came from is not saved yet.")).toBeInTheDocument();
      cleanup();
      render(sheetUi());
      expect(section().queryByText(/^From The Mercers/)).not.toBeInTheDocument();
      // No figure changed, only whose price it is.
      expect(section().getByText("Where these figures came from is not saved yet.")).toBeInTheDocument();
      expect(button("Save")).toBeEnabled();
    });

    it("nit: a save the server refuses shows the server's own sentence", async () => {
      serveSaves();
      state.offers = [garcias, mercers];
      const view = render(sheetUi());
      use("g");
      await saveAndComeBack(view);
      state.offers = [{ ...garcias, priceCents: 42_000_000, updatedAt: offeredOn + 60_000 }, mercers];
      view.rerender(sheetUi());
      fireEvent.click(button("Keep this sheet's figures"));
      // Changed again on the server only, after this screen last read the offers.
      state.offers = [{ ...garcias, priceCents: 43_000_000, updatedAt: offeredOn + 90_000 }, mercers];
      fireEvent.click(button("Save"));
      await waitFor(() => expect(toast.error).toHaveBeenCalled());
      expect(JSON.stringify(vi.mocked(toast.error).mock.calls)).toContain(NET_SHEET_FROM_OFFER.keepRefused);
    });

    it("nit: a viewer's note under a second Seller concessions line is in a viewer's words", () => {
      state.role = "assistant";
      state.offers = [garcias];
      state.sheet = {
        salePriceCents: 41_000_000,
        lines: [...conc(600_000), { key: "d", label: "Seller concessions", credit: false, amountCents: 200_000 }],
        priceFrom: priceG,
        concessionsFrom: fromG,
        updatedAt: 50,
      };
      render(sheetUi(false));
      expect(section().getByText("Only the first Seller concessions line is filled in from an offer; this one was typed on this sheet.")).toBeInTheDocument();
      expect(section().queryByText(/as you typed it/)).not.toBeInTheDocument();
    });
  });

  describe("after the second walk: the PDF says which offer, and a greyed Save says why", () => {
    const pdfLine = () => (state.pdf.mock.calls.at(-1)![0] as { fromOffer?: string[] }).fromOffer;
    const download = async () => {
      const before = state.pdf.mock.calls.length;
      fireEvent.click(section().getByRole("button", { name: "Download PDF" }));
      await waitFor(() => expect(state.pdf.mock.calls.length).toBe(before + 1));
      return pdfLine();
    };

    it("names the offer while the saved price is still its own, as it stood; the asking price said as such; nothing for a typed price", async () => {
      state.offers = offers;
      state.sheet = savedSheet();
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(await download()).toEqual(["Sale price and seller concessions from Offer 2, as the offer stood on December 8, 2026."]);
      cleanup();
      // A typed price over the offer's concessions (the line still holds its figure): the concessions only.
      state.sheet = savedSheet({ salePriceCents: 40_500_000 });
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(await download()).toEqual(["Seller concessions from Offer 2, as the offer stood on December 8, 2026."]);
      cleanup();
      state.sheet = savedSheet({ salePriceCents: 40_500_000, priceFrom: null, concessionsFrom: { offerId: "o2", label: "Offer 2", cents: 600_000, termsAt: offeredOn } });
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(await download()).toEqual(["Seller concessions from Offer 2, as the offer stood on December 8, 2026."]);
      cleanup();
      state.sheet = savedSheet({ salePriceCents: 40_000_000, priceFrom: null, lines: [] });
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(await download()).toEqual(["Sale price is the asking price, $400,000.00."]);
      cleanup();
      state.sheet = savedSheet({ salePriceCents: 40_500_000, priceFrom: null, lines: [] });
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(await download()).toEqual([]);
    });

    it("kept: the date it was taken; withdrawn or removed: says so; never the escalation", async () => {
      state.offers = [changedOffer({ concessionsCents: 600_000 })];
      state.sheet = savedSheet({ priceFrom: { ...took, kept: { priceCents: 42_000_000, concessionsCents: 600_000, at: offeredOn + 70_000 } } });
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      // A kept sheet never reads as up to date; no new figures are quoted, as the offer may change again.
      expect(await download()).toEqual(["Sale price and seller concessions from Offer 2, as the offer stood on December 8, 2026. The offer has changed since then."]);
      cleanup();
      state.offers = [{ ...offers[1], withdrawnAt: offeredOn }];
      state.sheet = savedSheet();
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(await download()).toEqual(["Sale price and seller concessions from Offer 2, as the offer stood on December 8, 2026. The offer has since been withdrawn."]);
      cleanup();
      state.offers = [];
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(await download()).toEqual(["Sale price and seller concessions from Offer 2, as the offer stood on December 8, 2026. The offer has since been removed."]);
      expect(state.pdf.mock.calls.map((call) => JSON.stringify(call[0]))).not.toContainEqual(expect.stringContaining("escalat"));
    });

    it("the printed text puts the lines under the title, and leaves them out when there are none", () => {
      const input = { address: "7 Egret Court", salePriceCents: 41_500_000, lines: [], agent, preparedOn: new Date(2026, 11, 9, 9, 0) };
      const both = ["Sale price from The Mercers, as the offer stood on December 8, 2026.", "Seller concessions from The Garcias, as the offer stood on December 8, 2026."];
      expect(netSheetPrintText({ ...input, fromOffer: both }).fromOffer).toEqual(both);
      expect(netSheetPrintText(input).fromOffer).toEqual([]);
      expect(netSheetPrintText({ ...input, fromOffer: ["  "] }).fromOffer).toEqual([]);
    });

    it("a greyed Save under a gone offer's line says why, tied to the button; gone once there is something to save", () => {
      state.offers = [];
      state.sheet = savedSheet();
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      const button = section().getByRole("button", { name: "Save" });
      expect(button).toBeDisabled();
      expect(button).toHaveAccessibleDescription("Nothing to save yet: change a figure, then save.");
      fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "405,000" } });
      expect(section().getByRole("button", { name: "Save" })).toBeEnabled();
      expect(section().queryByText("Nothing to save yet: change a figure, then save.")).not.toBeInTheDocument();
    });

    it("a viewer, or a sheet with nothing gone, shows no such line", () => {
      state.offers = offers;
      state.sheet = savedSheet();
      render(<NetSheetSection property={house} agent={agent} canEdit />);
      expect(section().queryByText(/Nothing to save yet/)).not.toBeInTheDocument();
      cleanup();
      state.role = "assistant";
      state.offers = [];
      render(<NetSheetSection property={house} agent={agent} canEdit={false} />);
      expect(section().queryByText(/Nothing to save yet/)).not.toBeInTheDocument();
    });
  });
});

describe("after the newcomer's second walk", () => {
  const on = new Date(2026, 11, 9, 10, 0).getTime();
  const offer = (id: string, label: string, priceCents: number, extra: Record<string, unknown> = {}) => ({ _id: id, label, priceCents, updatedAt: on, ...extra });
  const garcias = offer("g", "The Garcias", 41_000_000, { concessionsCents: 600_000 });
  const mercers = offer("m", "The Mercers", 41_500_000);
  const fromG = { offerId: "g", label: "The Garcias", priceCents: 41_000_000, concessionsCents: 600_000, termsAt: on };
  const fromM = { offerId: "m", label: "The Mercers", priceCents: 41_500_000, termsAt: on };
  const lineG = { offerId: "g", label: "The Garcias", cents: 600_000, termsAt: on };
  const conc = (cents?: number) => ({ key: "c", label: "Seller concessions", credit: false, ...(cents !== undefined ? { amountCents: cents } : {}) });
  const commission = { key: "a", label: "Commission", credit: false, percentHundredths: 600 };
  const sheetUi = (canEdit = true) => <NetSheetSection property={house} agent={agent} canEdit={canEdit} />;
  const button = (name: string | RegExp) => section().getByRole("button", { name });
  const picker = () => section().getByLabelText("Use an offer's figures") as HTMLSelectElement;
  const pick = (id: string) => fireEvent.change(picker(), { target: { value: id } });
  const printed = async () => {
    const before = state.pdf.mock.calls.length;
    fireEvent.click(button("Download PDF"));
    await waitFor(() => expect(state.pdf.mock.calls.length).toBe(before + 1));
    return state.pdf.mock.calls.at(-1)![0] as { source: { title: string; file: string }; street: string; fromOffer: string[] };
  };
  const notUsed = "Not used yet: press Use this offer's figures.";

  it("(a) the PDF is told who it is for: the offer, the asking price, or a price; never 'you', which the seller would read as them", async () => {
    state.offers = [garcias, mercers];
    state.sheet = { salePriceCents: 41_000_000, lines: [conc(600_000)], priceFrom: fromG, concessionsFrom: lineG, updatedAt: 1 };
    render(sheetUi());
    expect(await printed()).toMatchObject({ source: { title: "For the offer from The Garcias", file: "The Garcias" }, street: "12 Palm Way" });
    cleanup();
    // Renamed since: as it is named now. A name that is already "Offer ..." is not said twice.
    state.offers = [{ ...garcias, label: "Offer 2" }];
    render(sheetUi());
    expect((await printed()).source.title).toBe("For Offer 2");
    cleanup();
    state.sheet = { salePriceCents: 40_000_000, lines: [], priceFrom: null, concessionsFrom: null, updatedAt: 1 };
    render(sheetUi());
    expect((await printed()).source).toEqual({ title: "At the asking price", file: "asking price" });
    cleanup();
    state.sheet = { salePriceCents: 40_512_345, lines: [], priceFrom: null, concessionsFrom: null, updatedAt: 1 };
    render(sheetUi());
    expect((await printed()).source.title).toBe("At a sale price of $405,123.45");
  });

  it("(a) it is in the printed heading and in the file name, with safe characters only", async () => {
    const input = { address: "48 Heron Lane, Cape Coral, FL 33904", salePriceCents: 100, lines: [], agent, preparedOn: new Date(2026, 11, 9, 13, 33, 7) };
    expect(netSheetPrintText({ ...input, source: { title: "For the offer from The Garcias", file: "The Garcias" } }).source).toBe("For the offer from The Garcias");
    expect(netSheetPrintText(input).source).toBeNull();
    const real = await vi.importActual<typeof PdfModule>("@/components/dashboard/property-net-sheet-pdf");
    const name = (source?: string) => real.pdfFileName("net-sheet", "48 Heron Lane", input.preparedOn, source);
    expect(name("The Garcias")).toBe("net-sheet-48-heron-lane-the-garcias-2026-12-09-133307.pdf");
    expect(name("asking price")).toBe("net-sheet-48-heron-lane-asking-price-2026-12-09-133307.pdf");
    expect(name("José Núñez / <b>../..")).toBe("net-sheet-48-heron-lane-jose-nunez-b-2026-12-09-133307.pdf");
    // A name with no letters a file name can hold still says it is an offer's.
    expect(name("李伟")).toBe("net-sheet-48-heron-lane-offer-2026-12-09-133307.pdf");
    expect(name("x".repeat(60))).toBe(`net-sheet-48-heron-lane-${"x".repeat(40)}-2026-12-09-133307.pdf`);
    expect(name()).toBe("net-sheet-48-heron-lane-2026-12-09-133307.pdf");
  });

  it("(b) a concessions figure kept after its offer changed is said to have changed on the PDF; not once the offer lists it again", async () => {
    state.offers = [{ ...garcias, concessionsCents: 400_000, updatedAt: on + 1 }];
    state.sheet = { salePriceCents: 40_500_000, lines: [conc(600_000)], priceFrom: null, concessionsFrom: { ...lineG, kept: true }, updatedAt: 1 };
    const view = render(sheetUi());
    expect((await printed()).fromOffer).toEqual(["Seller concessions from The Garcias, as the offer stood on December 9, 2026. The offer has changed since then."]);
    state.offers = [{ ...garcias, updatedAt: on + 2 }];
    view.rerender(sheetUi());
    expect((await printed()).fromOffer).toEqual(["Seller concessions from The Garcias, as the offer stood on December 9, 2026."]);
  });

  it("M5: until the offers are read, a sheet with a kept figure waits to print and nothing calls its offer removed, for a viewer too", async () => {
    state.sheet = { salePriceCents: 40_500_000, lines: [conc(600_000)], priceFrom: null, concessionsFrom: { ...lineG, kept: true }, updatedAt: 1 };
    state.offers = undefined;
    for (const canEdit of [true, false]) {
      const view = render(sheetUi(canEdit));
      expect(button("Download PDF")).toBeDisabled();
      expect(section().getByText("Checking the offers this sheet's figures came from…")).toBeInTheDocument();
      fireEvent.click(button("Download PDF"));
      state.offers = [garcias];
      view.rerender(sheetUi(canEdit));
      expect((await printed()).fromOffer).toEqual(["Seller concessions from The Garcias, as the offer stood on December 9, 2026."]);
      view.unmount();
      state.offers = undefined;
    }
    expect(state.pdf).toHaveBeenCalledTimes(2);
  });

  it("M5: no sentence about an offer's state, in any kind of sheet, while the offers are still being read", () => {
    const keptPrice = { ...fromG, kept: { priceCents: 42_000_000, concessionsCents: 600_000, at: 2 } };
    const sheets = [
      { salePriceCents: 41_000_000, lines: [conc(600_000)], priceFrom: fromG, concessionsFrom: lineG },
      { salePriceCents: 41_000_000, lines: [conc(600_000)], priceFrom: keptPrice, concessionsFrom: lineG },
      { salePriceCents: 41_500_000, lines: [conc(600_000)], priceFrom: fromM, concessionsFrom: lineG },
      { salePriceCents: 41_500_000, lines: [conc()], priceFrom: fromM, concessionsFrom: null },
      { salePriceCents: 40_500_000, lines: [conc(600_000)], priceFrom: null, concessionsFrom: lineG },
      { salePriceCents: 40_500_000, lines: [conc(600_000)], priceFrom: null, concessionsFrom: { ...lineG, kept: true } },
      { salePriceCents: 41_000_000, lines: [conc(600_000)], priceFrom: fromG },
    ];
    state.offers = undefined;
    for (const sheet of sheets) {
      state.sheet = { ...sheet, updatedAt: 1 };
      const view = render(sheetUi());
      expect(button("Download PDF")).toBeDisabled();
      expect(screen.getByRole("region", { name: "Seller net sheet" }).textContent).not.toMatch(/removed|withdrawn|changed|now says|now lists|lists no/i);
      view.unmount();
    }
  });

  it("S16: a stored record beside another figure is said nowhere: not on the PDF, not on the screen, kept or not", async () => {
    state.offers = [garcias, mercers];
    for (const concessionsFrom of [lineG, { ...lineG, kept: true }]) {
      for (const line of [conc(650_000), conc(), { key: "c", label: "Seller concessions", credit: false, percentHundredths: 150 }]) {
        state.sheet = { salePriceCents: 40_000_000, lines: [commission, line], priceFrom: null, concessionsFrom, updatedAt: 1 };
        const view = render(sheetUi());
        const sent = await printed();
        expect(sent.source).toEqual({ title: "At the asking price", file: "asking price" });
        expect(sent.fromOffer).toEqual(["Sale price is the asking price, $400,000.00."]);
        expect(section().queryByText(/From The Garcias|kept by you/i)).not.toBeInTheDocument();
        view.unmount();
      }
    }
    // The line holds it again: said as before.
    state.sheet = { salePriceCents: 40_000_000, lines: [conc(600_000)], priceFrom: null, concessionsFrom: lineG, updatedAt: 1 };
    render(sheetUi());
    expect((await printed()).source).toMatchObject({ also: "With seller concessions from The Garcias" });
  });

  it("a kept sheet's own offer in the picker says the sheet keeps earlier figures; taking the new ones ends it", () => {
    state.offers = [{ ...garcias, priceCents: 42_000_000, updatedAt: on + 1 }, mercers];
    state.sheet = {
      salePriceCents: 41_000_000, lines: [conc(600_000)], concessionsFrom: lineG, updatedAt: 1,
      priceFrom: { ...fromG, kept: { priceCents: 42_000_000, concessionsCents: 600_000, at: 2 } },
    };
    render(sheetUi());
    const earlier = "This sheet keeps earlier figures from this offer.";
    expect(picker().selectedOptions[0].textContent).toBe("The Garcias, $420,000.00");
    expect(picker()).toHaveAccessibleDescription(expect.stringContaining(earlier));
    pick("m");
    expect(section().queryByText(earlier)).not.toBeInTheDocument();
    expect(section().getByText(notUsed)).toBeInTheDocument();
    pick("g");
    fireEvent.click(button("Use this offer's figures"));
    expect(section().queryByText(earlier)).not.toBeInTheDocument();
  });

  it("price from one offer and concessions from another: the PDF's heading names both, on two lines; one offer, one line", async () => {
    state.offers = [garcias, mercers];
    state.sheet = { salePriceCents: 41_500_000, lines: [conc(600_000)], priceFrom: fromM, concessionsFrom: lineG, updatedAt: 1 };
    render(sheetUi());
    const { source } = await printed();
    expect(source).toEqual({ title: "For the offer from The Mercers", also: "With seller concessions from The Garcias", file: "The Mercers" });
    expect(netSheetPrintText({ address: "x", salePriceCents: 1, lines: [], preparedOn: new Date(), source })).toMatchObject({
      source: "For the offer from The Mercers",
      sourceAlso: "With seller concessions from The Garcias",
    });
    cleanup();
    state.sheet = { salePriceCents: 41_000_000, lines: [conc(600_000)], priceFrom: fromG, concessionsFrom: lineG, updatedAt: 1 };
    render(sheetUi());
    expect((await printed()).source).not.toHaveProperty("also");
    cleanup();
    // The asking price with an offer's concessions, kept ones included, is not read as no offer's.
    state.sheet = { salePriceCents: 40_000_000, lines: [conc(600_000)], priceFrom: null, concessionsFrom: { ...lineG, kept: true }, updatedAt: 1 };
    render(sheetUi());
    expect((await printed()).source).toMatchObject({ title: "At the asking price", also: "With seller concessions from The Garcias" });
  });

  it("(c) the asking price is said, from the button or typed, until the price is something else; the picker goes back to nothing", () => {
    state.offers = [garcias, mercers];
    render(sheetUi());
    const asking = "Sale price is the asking price, $400,000.00.";
    pick("m");
    fireEvent.click(button("Use this offer's figures"));
    expect(picker().value).toBe("m");
    expect(section().queryByText(asking)).not.toBeInTheDocument();
    fireEvent.click(button(/Use the list price/));
    expect(section().getByText(asking)).toBeInTheDocument();
    expect(picker().value).toBe("");
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "399,000" } });
    expect(section().queryByText(asking)).not.toBeInTheDocument();
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "400,000" } });
    expect(section().getByText(asking)).toBeInTheDocument();
  });

  it("(c) an offer at the asking price is that offer's, also while the offers are still being read", () => {
    const atList = offer("m", "The Mercers", 40_000_000);
    state.sheet = { salePriceCents: 40_000_000, lines: [], priceFrom: { ...fromM, priceCents: 40_000_000 }, concessionsFrom: null, updatedAt: 1 };
    const view = render(sheetUi());
    expect(section().queryByText(/asking price, /)).not.toBeInTheDocument();
    state.offers = [atList];
    view.rerender(sheetUi());
    expect(section().getByText(/^From The Mercers/)).toBeInTheDocument();
    expect(section().queryByText(/asking price, /)).not.toBeInTheDocument();
  });

  it("(d) the picker starts on the sheet's own offer, or on nothing; another one shown says it is not used yet", () => {
    state.offers = [garcias, mercers];
    const view = render(sheetUi());
    expect(picker().value).toBe("");
    expect(button("Use this offer's figures")).toBeDisabled();
    expect(button("Use this offer's figures")).toHaveAccessibleDescription("Choose an offer first.");
    pick("g");
    expect(section().getByText(notUsed)).toBeInTheDocument();
    fireEvent.click(button("Use this offer's figures"));
    expect(section().queryByText(notUsed)).not.toBeInTheDocument();
    pick("m");
    expect(picker()).toHaveAccessibleDescription(expect.stringContaining(notUsed));
    expect(section().getByText(/^From The Garcias: sale price/)).toBeInTheDocument();
    // After a reload the picker is on the offer the figures are from.
    view.unmount();
    state.sheet = { salePriceCents: 41_500_000, lines: [conc()], priceFrom: fromM, concessionsFrom: null, updatedAt: 1 };
    window.sessionStorage.clear();
    render(sheetUi());
    expect(picker().value).toBe("m");
    expect([...picker().options].map((option) => option.value)).toEqual(["g", "m"]);
    expect(section().queryByText(notUsed)).not.toBeInTheDocument();
  });

  it("(d) a sheet whose offer was withdrawn leaves the picker on nothing", () => {
    state.offers = [{ ...garcias, withdrawnAt: on }, mercers];
    state.sheet = { salePriceCents: 41_000_000, lines: [conc(600_000)], priceFrom: fromG, concessionsFrom: lineG, updatedAt: 1 };
    render(sheetUi());
    expect(picker().value).toBe("");
    expect(section().queryByText(notUsed)).not.toBeInTheDocument();
  });

  it("(e) what the PDF leaves off is said of what Download makes now, never of the saved sheet behind unsaved figures", () => {
    state.sheet = { salePriceCents: 42_000_000, lines: [commission, { key: "b", label: "Repairs", credit: false }], updatedAt: 1 };
    render(sheetUi());
    expect(section().getByText("1 line with no amount is left off the PDF.")).toBeInTheDocument();
    fireEvent.change(section().getByLabelText("Amount in dollars, line 2"), { target: { value: "500" } });
    expect(section().queryByText(/left off the PDF/)).not.toBeInTheDocument();
    expect(section().getByText("Save first: the PDF shows the saved sheet.")).toBeInTheDocument();
  });

  it("(f) an offer that lists no concessions: the empty line says so and is not counted as forgotten; ticked or typed, it is as before", () => {
    state.offers = [garcias, mercers];
    state.sheet = { salePriceCents: 41_500_000, lines: [commission, conc()], priceFrom: fromM, concessionsFrom: null, updatedAt: 1 };
    render(sheetUi());
    expect(section().getByText("The offer lists no seller concessions.")).toBeInTheDocument();
    expect(section().getByText("none listed")).toBeInTheDocument();
    expect(section().queryByText("not entered")).not.toBeInTheDocument();
    expect(section().queryByText(/no amount yet/)).not.toBeInTheDocument();
    expect(section().getByText("The Seller concessions line is left off the PDF: the offer lists none.")).toBeInTheDocument();
    fireEvent.click(section().getByLabelText("Show on the PDF as not yet known, line 2"));
    expect(section().queryByText("The offer lists no seller concessions.")).not.toBeInTheDocument();
    expect(section().getByText("1 line has no amount yet and is not counted.")).toBeInTheDocument();
    fireEvent.click(section().getByLabelText("Show on the PDF as not yet known, line 2"));
    // At a typed price the empty line is nobody's again.
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "405,000" } });
    expect(section().getByText("1 line has no amount yet and is not counted.")).toBeInTheDocument();
    cleanup();
    // Kept figures, and the offer lists concessions now: never said to list none.
    window.sessionStorage.clear();
    state.offers = [{ ...mercers, concessionsCents: 400_000, updatedAt: on + 1 }];
    state.sheet = { ...(state.sheet as object), priceFrom: { ...fromM, kept: { priceCents: 41_500_000, concessionsCents: 400_000, at: 2 } } };
    render(sheetUi());
    expect(section().queryByText("The offer lists no seller concessions.")).not.toBeInTheDocument();
    expect(section().getByText("not entered")).toBeInTheDocument();
  });

  it("(g) the usual lines are there after an offer filled the concessions first, and keep its figure in its usual place", () => {
    state.offers = [garcias];
    render(sheetUi());
    pick("g");
    fireEvent.click(button("Use this offer's figures"));
    fireEvent.click(button("Start with the usual lines"));
    const labels = section().getAllByLabelText("Description").map((box) => (box as HTMLInputElement).value);
    expect(labels).toHaveLength(7);
    expect(labels.filter((label) => label === "Seller concessions")).toHaveLength(1);
    expect((section().getByLabelText("Amount in dollars, line 6") as HTMLInputElement).value).toBe("6,000");
    expect(section().getByText("From The Garcias: $6,000.00")).toBeInTheDocument();
    expect(section().queryByRole("button", { name: "Start with the usual lines" })).not.toBeInTheDocument();
    // Removing one of them does not bring the button back.
    fireEvent.click(button("Remove Repairs"));
    expect(section().queryByRole("button", { name: "Start with the usual lines" })).not.toBeInTheDocument();
  });

  it("(h) with no figure changed, what is unsaved is named: the choice to keep, or the check of a figure", () => {
    state.offers = [{ ...garcias, priceCents: 42_000_000, updatedAt: on + 1 }];
    state.sheet = { salePriceCents: 41_000_000, lines: [conc(600_000)], priceFrom: fromG, concessionsFrom: lineG, updatedAt: 1 };
    render(sheetUi());
    fireEvent.click(button("Keep this sheet's figures"));
    expect(section().getByText("Your choice to keep these figures is not saved yet.")).toBeInTheDocument();
    expect(section().queryByText("These figures are not saved yet.")).not.toBeInTheDocument();
    fireEvent.change(section().getByLabelText("Amount in dollars"), { target: { value: "7,000" } });
    expect(section().getByText("These figures are not saved yet.")).toBeInTheDocument();
    cleanup();
    window.sessionStorage.clear();
    // The concessions alone, kept.
    state.offers = [{ ...garcias, concessionsCents: 400_000, updatedAt: on + 1 }];
    state.sheet = { salePriceCents: 40_500_000, lines: [conc(600_000)], priceFrom: null, concessionsFrom: lineG, updatedAt: 1 };
    render(sheetUi());
    fireEvent.click(button("Keep $6,000.00 on this sheet"));
    expect(section().getByText("Your choice to keep these figures is not saved yet.")).toBeInTheDocument();
    cleanup();
    window.sessionStorage.clear();
    // A figure of unknown source, confirmed.
    state.offers = [mercers];
    state.sheet = { salePriceCents: 41_500_000, lines: [conc(600_000)], priceFrom: fromM, updatedAt: 1 };
    render(sheetUi());
    fireEvent.click(button("This figure is right"));
    expect(section().getByText("Your check of the Seller concessions figure is not saved yet.")).toBeInTheDocument();
  });
});

describe("where the net sheet sits on the property page", () => {
  it("is the tool under the checklist on Win the listing and Under contract; on Live it is in the row after Showings", () => {
    for (const stage of ["prospect", "live", "under_contract"]) {
      state.workspace = workspace(stage);
      render(<PropertyWorkspace id={"p1" as never} />);
      const row = screen.queryByRole("group", { name: "Tools for this stage" });
      expect(row && within(row).getAllByRole("button").map((button) => button.textContent)).toEqual(
        stage === "live" ? ["Showings", "Net sheet", "Offers", "Open house"] : null,
      );
      if (row) fireEvent.click(within(row).getByRole("button", { name: "Net sheet" }));
      expect(screen.getByRole("heading", { name: "Seller net sheet" })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: /photos/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Photos" })).not.toBeInTheDocument();
      cleanup();
    }
  });

  it("is not on the stages that have their own tools, which are as they were", () => {
    state.workspace = workspace("prep");
    render(<PropertyWorkspace id={"p1" as never} />);
    expect(screen.queryByRole("heading", { name: "Seller net sheet" })).not.toBeInTheDocument();
    const row = within(screen.getByRole("group", { name: "Tools for this stage" }));
    expect(row.getAllByRole("button").map((button) => button.textContent)).toEqual(["Photos", "Description"]);
  });

  it("opens straight from a link that names it", () => {
    state.workspace = workspace("prospect");
    render(<PropertyWorkspace id={"p1" as never} show="netSheet" />);
    expect(screen.getByRole("heading", { name: "Seller net sheet" })).toBeInTheDocument();
  });
});

describe("filling in the net sheet", () => {
  it("starts from the usual lines, with no numbers, and has no placeholder text in any box", () => {
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByText("No costs or credits yet.")).toBeInTheDocument();
    fireEvent.click(section().getByRole("button", { name: "Start with the usual lines" }));
    const labels = section().getAllByLabelText("Description").map((box) => (box as HTMLInputElement).value);
    expect(labels).toEqual([
      "Commission",
      "Title insurance",
      "Documentary stamp tax on the deed",
      "Mortgage payoff",
      "Repairs",
      "Seller concessions",
      "Property tax proration",
    ]);
    expect(section().getAllByLabelText("Amount in dollars").every((box) => (box as HTMLInputElement).value === "")).toBe(true);
    expect(section().getByText("7 lines have no amount yet and are not counted.")).toBeInTheDocument();
    for (const box of screen.getByRole("region", { name: "Seller net sheet" }).querySelectorAll("input")) {
      expect(box.getAttribute("placeholder")).toBeNull();
    }
  });

  it("works out the net from the agent's figures as they type, a percent of the price included, and saves whole cents", async () => {
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByText("Enter the sale price to see the seller's net.")).toBeInTheDocument();
    fireEvent.click(section().getByRole("button", { name: "Use the list price, $400,000.00" }));
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "$412,345.67" } });
    fireEvent.click(section().getByRole("button", { name: "Add a line" }));
    fireEvent.change(section().getByLabelText("Description"), { target: { value: "Commission" } });
    // Amount or percent: said in words, and pressed.
    const how = within(section().getByRole("group", { name: "How Commission is entered" }));
    expect(how.getByRole("button", { name: "Amount" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(how.getByRole("button", { name: "% of price" }));
    expect(how.getByRole("button", { name: "% of price" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(section().getByLabelText("Percent of the sale price"), { target: { value: "6" } });
    expect(section().getByText("-$24,740.74")).toBeInTheDocument();
    fireEvent.click(section().getByRole("button", { name: "Add a line" }));
    const [, second] = section().getAllByLabelText("Description");
    fireEvent.change(second, { target: { value: "Prepaid HOA dues" } });
    fireEvent.change(section().getByLabelText("Amount in dollars"), { target: { value: "250.50" } });
    fireEvent.click(section().getAllByLabelText("Adds to what the seller receives")[1]);
    expect(section().getByText("$387,855.43")).toBeInTheDocument();
    expect(section().getByText(NET_SHEET_NOT_ADVICE)).toBeInTheDocument();

    fireEvent.click(section().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saved()).toHaveLength(1));
    expect(saved()[0]).toMatchObject({
      propertyId: "p1",
      basedOn: null,
      salePriceCents: 41_234_567,
      lines: [
        { label: "Commission", credit: false, percentHundredths: 600 },
        { label: "Prepaid HOA dues", credit: true, amountCents: 25_050 },
      ],
    });
  });

  it("says what is wrong under each box and saves nothing until it is fixed", () => {
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "412,345.678" } });
    fireEvent.click(section().getByRole("button", { name: "Add a line" }));
    fireEvent.change(section().getByLabelText("Amount in dollars"), { target: { value: "-50" } });
    fireEvent.click(section().getByRole("button", { name: "Save" }));
    expect(section().getByText("Enter an amount in dollars, like 412,345.67.")).toBeInTheDocument();
    expect(section().getByText("Leave off the minus sign: costs are taken off for you.")).toBeInTheDocument();
    expect(section().getByText("Give this line a description.")).toBeInTheDocument();
    expect(saved()).toHaveLength(0);
  });

  it("says plainly when the costs are more than the price", () => {
    state.sheet = { salePriceCents: 10_000, lines: [{ key: "a", label: "Mortgage payoff", credit: false, amountCents: 25_000 }], updatedAt: 1 };
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByText("-$150.00")).toBeInTheDocument();
    expect(section().getByText("The costs entered are $150.00 more than the sale price.")).toBeInTheDocument();
  });
});

describe("reading and printing", () => {
  const sheet = {
    salePriceCents: 42_500_000,
    lines: [
      { key: "a", label: "Commission", credit: false, percentHundredths: 600 },
      { key: "b", label: "Repairs", credit: false },
    ],
    updatedAt: 1,
  };

  it("a member who may only view sees the saved sheet and can download it, but cannot change it", async () => {
    state.sheet = sheet;
    render(<NetSheetSection property={house} sellerName="Dana Seller" agent={agent} canEdit={false} />);
    expect(section().getByLabelText("Sale price")).toBeDisabled();
    expect(section().getAllByLabelText("Description").every((box) => (box as HTMLInputElement).disabled)).toBe(true);
    for (const name of ["Save", "Add a line", "Start with the usual lines", "Remove Commission"]) {
      expect(section().queryByRole("button", { name })).not.toBeInTheDocument();
    }
    fireEvent.click(section().getByRole("button", { name: "Download PDF" }));
    await waitFor(() => expect(state.pdf).toHaveBeenCalledOnce());
    expect(state.pdf.mock.calls[0][0]).toMatchObject({
      address: "12 Palm Way, Cape Coral, FL 33904",
      sellerName: "Dana Seller",
      salePriceCents: 42_500_000,
      lines: sheet.lines,
    });
    expect(saved()).toHaveLength(0);
  });

  it("prints only the saved sheet: no PDF without a sale price, or with changes not yet saved", () => {
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByRole("button", { name: "Download PDF" })).toBeDisabled();
    expect(section().getByText("Add the sale price and save to make the PDF.")).toBeInTheDocument();
    cleanup();
    state.sheet = sheet;
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByRole("button", { name: "Download PDF" })).toBeEnabled();
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "430000" } });
    expect(section().getByRole("button", { name: "Download PDF" })).toBeDisabled();
    expect(section().getByText("Save first: the PDF shows the saved sheet.")).toBeInTheDocument();
  });

  it("the seller's copy holds the figures as entered, the not-advice line and the agent's contact block, and nothing else", () => {
    const text = netSheetPrintText({
      address: "12 Palm Way, Cape Coral, FL 33904",
      sellerName: "Dana Seller",
      salePriceCents: sheet.salePriceCents,
      lines: [...sheet.lines, { key: "c", label: "Prepaid HOA dues", credit: true, amountCents: 25_050 }],
      agent,
      preparedOn: new Date(2026, 11, 8, 16, 32),
    });
    expect(text).toMatchObject({
      title: "Seller net sheet",
      preparedFor: "Prepared for Dana Seller",
      // With the time, so two copies made the same day can be told apart.
      preparedOn: "Prepared December 8, 2026, 4:32:00 PM",
      price: { amount: "$425,000.00" },
      net: { label: "Estimated net to the seller", amount: "$399,750.50" },
      // The seller reads it: "your agent", not "you".
      notAdvice: "An estimate from the figures your agent entered; not a closing statement.",
    });
    // "Repairs" has no amount: it is not counted, so it is left off, and no count line is printed either.
    expect(text.rows).toEqual([
      { label: "Commission", detail: "6% of the price", amount: "-$25,500.00" },
      { label: "Prepaid HOA dues", detail: "credit", amount: "+$250.50" },
    ]);
    expect(text).not.toHaveProperty("blank");
    expect(JSON.stringify(text)).not.toMatch(/not entered|not counted|Repairs/);
    expect(text.agentLines[0]).toBe("Sam Agent · Sample Realty");
    expect(text.agentLines).toContain("License SL123");
    const everything = JSON.stringify(text);
    expect(everything).not.toContain(PLATFORM_NAME);
    expect(everything).not.toMatch(/recommend|should|best/i);
    // No seller on the property: no "Prepared for" line.
    expect(netSheetPrintText({ address: "x", salePriceCents: 1, lines: [], preparedOn: new Date() }).preparedFor).toBeNull();
  });
});

describe("after the review", () => {
  // The real backend hands a line's fields back in name order, not in the order they were saved.
  const backendOrder = {
    salePriceCents: 42_500_000,
    lines: [
      { amountCents: 50_000, credit: false, key: "a", label: "Repairs" },
      { credit: false, key: "b", label: "Commission", percentHundredths: 600 },
    ],
    updatedAt: 100,
  };

  it("a saved sheet whose fields come back in another order is not taken as changed, for an agent or a viewer", () => {
    for (const canEdit of [true, false]) {
      state.sheet = backendOrder;
      render(<NetSheetSection property={house} agent={agent} canEdit={canEdit} />);
      expect(section().getByRole("button", { name: "Download PDF" })).toBeEnabled();
      expect(section().queryByText("Save first: the PDF shows the saved sheet.")).not.toBeInTheDocument();
      if (canEdit) expect(section().getByRole("button", { name: "Save" })).toBeDisabled();
      cleanup();
    }
  });

  it("with no edits, a sheet saved again elsewhere replaces what is on the screen", () => {
    state.sheet = backendOrder;
    const { rerender } = render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByLabelText("Sale price")).toHaveValue("425,000");
    state.sheet = { salePriceCents: 45_000_000, lines: [{ credit: false, key: "b", label: "Commission", percentHundredths: 500 }], updatedAt: 200 };
    rerender(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByLabelText("Sale price")).toHaveValue("450,000");
    expect(section().getAllByLabelText(/^Description/)).toHaveLength(1);
    expect(section().getByLabelText("Percent of the sale price, line 1")).toHaveValue("5");
    expect(section().queryByText(/saved again somewhere else/)).not.toBeInTheDocument();
    expect(section().getByRole("button", { name: "Download PDF" })).toBeEnabled();
  });

  it("with edits, keeps them, says the sheet was saved elsewhere and that saving replaces it, and saves from the newest copy", async () => {
    state.sheet = backendOrder;
    const { rerender } = render(<NetSheetSection property={house} agent={agent} canEdit />);
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "430,000" } });
    state.sheet = { ...backendOrder, salePriceCents: 45_000_000, updatedAt: 200 };
    rerender(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByLabelText("Sale price")).toHaveValue("430,000");
    expect(
      section().getByText(
        "This net sheet was saved again somewhere else while you were changing it. Saving here replaces those figures with yours.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(section().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saved()).toHaveLength(1));
    expect(saved()[0]).toMatchObject({ salePriceCents: 43_000_000, basedOn: 200 });
    // Once the save comes back, the note goes.
    state.sheet = { ...backendOrder, salePriceCents: 43_000_000, updatedAt: 300 };
    rerender(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().queryByText(/saved again somewhere else/)).not.toBeInTheDocument();
    expect(section().getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("can drop the edits and show the newer saved figures instead", () => {
    state.sheet = backendOrder;
    const { rerender } = render(<NetSheetSection property={house} agent={agent} canEdit />);
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "430,000" } });
    state.sheet = { ...backendOrder, salePriceCents: 45_000_000, updatedAt: 200 };
    rerender(<NetSheetSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getByRole("button", { name: "Show the saved figures instead" }));
    expect(section().getByLabelText("Sale price")).toHaveValue("450,000");
    expect(section().queryByText(/saved again somewhere else/)).not.toBeInTheDocument();
  });

  it("a save the server refuses as stale says so in plain words and keeps the figures", async () => {
    state.sheet = backendOrder;
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "430,000" } });
    state.fail = "This net sheet was just saved somewhere else. Your figures are still on the screen: check them and save again.";
    fireEvent.click(section().getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "This net sheet was just saved somewhere else. Your figures are still on the screen: check them and save again.",
      ),
    );
    expect(saved()[0]).toMatchObject({ basedOn: 100 });
    expect(section().getByLabelText("Sale price")).toHaveValue("430,000");
  });

  it("below zero with a credit says what is true, and a $0 line shows $0.00", () => {
    state.sheet = {
      salePriceCents: 10_000_000,
      lines: [
        { key: "a", label: "Mortgage payoff", credit: false, amountCents: 15_000_000 },
        { key: "b", label: "Prepaid HOA dues", credit: true, amountCents: 2_000_000 },
        { key: "c", label: "Repairs", credit: false, amountCents: 0 },
      ],
      updatedAt: 1,
    };
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByText("The costs entered are $30,000.00 more than the sale price and credits together.")).toBeInTheDocument();
    expect(section().queryByText("-$0.00")).not.toBeInTheDocument();
    expect(section().getAllByText("$0.00").length).toBeGreaterThan(0);
  });

  it("names every box by its line, puts the example under it, and ties each message to its box", () => {
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getByRole("button", { name: "Add a line" }));
    fireEvent.click(section().getByRole("button", { name: "Add a line" }));
    expect(section().getByRole("textbox", { name: "Description, line 2" })).toBeInTheDocument();
    expect(section().getByRole("checkbox", { name: "Adds to what the seller receives, line 2" })).toBeInTheDocument();
    const amount = section().getByRole("textbox", { name: "Amount in dollars, line 2" });
    expect(amount).toHaveAccessibleDescription("Like 1,250.50");
    fireEvent.click(within(section().getAllByRole("group", { name: "How line 2 is entered" })[0]).getByRole("button", { name: "% of price" }));
    const percent = section().getByRole("textbox", { name: "Percent of the sale price, line 2" });
    expect(percent).toHaveAccessibleDescription("Like 6 or 0.70");
    fireEvent.change(percent, { target: { value: "2.875" } });
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "1,23" } });
    fireEvent.click(section().getByRole("button", { name: "Save" }));
    expect(percent).toHaveAccessibleDescription("Like 6 or 0.70 Enter a percent from 0 to 100 with at most two decimals, like 6 or 0.70.");
    expect(section().getByLabelText("Sale price")).toHaveAccessibleDescription(
      "The price you are estimating for, like 425,000. Enter an amount in dollars, like 412,345.67.",
    );
    expect(section().getByRole("textbox", { name: "Description, line 1" })).toHaveAccessibleDescription("Give this line a description.");
    expect(saved()).toHaveLength(0);
  });

  it("frees the downloaded file 10 seconds after the click, as the flyer does", async () => {
    const real = await vi.importActual<typeof PdfModule>("@/components/dashboard/property-net-sheet-pdf");
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:sheet"), revokeObjectURL: revoke });
    const names: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    vi.useFakeTimers();
    try {
      await real.downloadNetSheetPdf({ address: "7 Egret Court", salePriceCents: 100, lines: [], agent, preparedOn: new Date(2026, 11, 8, 13, 33, 7) });
      expect(click).toHaveBeenCalledOnce();
      // The minute it was made is in the name, so two versions never share one.
      expect(names).toEqual(["net-sheet-7-egret-court-2026-12-08-133307.pdf"]);
      vi.advanceTimersByTime(9_999);
      expect(revoke).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(revoke).toHaveBeenCalledWith("blob:sheet");
    } finally {
      vi.useRealTimers();
      click.mockRestore();
    }
  });
});

describe("a tool linked from another stage", () => {
  it("shows alone as before, with no row and no net sheet mixed in, and a plain link to the net sheet", () => {
    for (const [stage, show, heading] of [
      ["prospect", "photos", /photos/i],
      ["live", "flyer", /flyer/i],
      ["under_contract", "flyer", /flyer/i],
    ] as const) {
      state.workspace = workspace(stage);
      render(<PropertyWorkspace id={"p1" as never} show={show} />);
      expect(screen.queryByRole("group", { name: "Tools for this stage" })).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Seller net sheet" })).not.toBeInTheDocument();
      expect(screen.getAllByRole("heading", { name: heading }).length).toBeGreaterThan(0);
      expect(screen.getByRole("link", { name: "Open the seller net sheet" })).toHaveAttribute("href", "/dashboard/properties/p1?show=netSheet");
      cleanup();
    }
  });

  it("joins the row on a stage that has its own tools, as before, and the net sheet is a link away", () => {
    state.workspace = workspace("prep");
    render(<PropertyWorkspace id={"p1" as never} show="flyer" />);
    const row = within(screen.getByRole("group", { name: "Tools for this stage" }));
    expect(row.getAllByRole("button").map((button) => button.textContent)).toEqual(["Photos", "Description", "Flyer"]);
    expect(screen.getByRole("link", { name: "Open the seller net sheet" })).toHaveAttribute("href", "/dashboard/properties/p1?show=netSheet");
  });
});

describe("deleting a property", () => {
  it("says its net sheet, offers and showings go with it", async () => {
    render(<PropertyDeleteButton id={"p1" as never} address="12 Palm Way" />);
    fireEvent.click(screen.getByRole("button", { name: "Delete this property" }));
    expect(
      await screen.findByText(
        /^Its net sheet, offers, showings, open house list, price history, photos, description, social posts, flyer and promo video are deleted with it\. The open house visitors stay in your contacts\. This cannot be undone\./,
      ),
    ).toBeInTheDocument();
  });
});


describe("after the newcomer's walk", () => {
  const saved1 = {
    salePriceCents: 42_500_000,
    lines: [{ amountCents: 290_000, credit: false, key: "a", label: "Title insurance" }],
    updatedAt: 100,
  };
  const draftKey = "realplatform.netSheetDraft.v1:someone-else:p1";

  it("keeps unsaved figures in the tab and brings them back with a plain line, until they are saved", async () => {
    state.sheet = saved1;
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().queryByText("These figures are not saved yet.")).not.toBeInTheDocument();
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "430,000" } });
    expect(section().getByText("These figures are not saved yet.")).toBeInTheDocument();
    expect(JSON.parse(window.sessionStorage.getItem(draftKey)!)).toMatchObject({ priceText: "430,000", loaded: { updatedAt: 100 } });
    // A menu click, Back or a reload: the section is made again from nothing.
    cleanup();
    const { rerender } = render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByLabelText("Sale price")).toHaveValue("430,000");
    expect(section().getByText("These figures are not saved yet.")).toBeInTheDocument();
    expect(section().queryByText(/saved again somewhere else/)).not.toBeInTheDocument();
    // Saved: once the saved copy comes back and nothing differs, the kept copy goes.
    fireEvent.click(section().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saved()).toHaveLength(1));
    expect(saved()[0]).toMatchObject({ salePriceCents: 43_000_000, basedOn: 100 });
    state.sheet = { ...saved1, salePriceCents: 43_000_000, updatedAt: 200 };
    rerender(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().queryByText("These figures are not saved yet.")).not.toBeInTheDocument();
    expect(window.sessionStorage.getItem(draftKey)).toBeNull();
  });

  it("a kept draft over a sheet saved again since shows the note; taking the saved figures forgets the draft", () => {
    state.sheet = saved1;
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "430,000" } });
    cleanup();
    state.sheet = { ...saved1, salePriceCents: 45_000_000, updatedAt: 200 };
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByLabelText("Sale price")).toHaveValue("430,000");
    expect(section().getByText(/saved again somewhere else while you were changing it/)).toBeInTheDocument();
    fireEvent.click(section().getByRole("button", { name: "Show the saved figures instead" }));
    expect(section().getByLabelText("Sale price")).toHaveValue("450,000");
    expect(window.sessionStorage.getItem(draftKey)).toBeNull();
  });

  it("a kept draft is this person's and this property's only, is never trusted when unreadable, and a viewer keeps none", () => {
    state.sheet = saved1;
    window.sessionStorage.setItem("realplatform.netSheetDraft.v1:another-person:p1", JSON.stringify({ priceText: "1", rows: [], loaded: null }));
    window.sessionStorage.setItem("realplatform.netSheetDraft.v1:someone-else:p2", JSON.stringify({ priceText: "2", rows: [], loaded: null }));
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByLabelText("Sale price")).toHaveValue("425,000");
    cleanup();
    window.sessionStorage.setItem(draftKey, JSON.stringify({ priceText: "9", rows: [{ key: 5 }], loaded: null }));
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByLabelText("Sale price")).toHaveValue("425,000");
    cleanup();
    window.sessionStorage.setItem(draftKey, JSON.stringify({ priceText: "9", rows: [], loaded: null }));
    render(<NetSheetSection property={house} agent={agent} canEdit={false} />);
    expect(section().getByLabelText("Sale price")).toHaveValue("425,000");
  });

  it("asks before the tab closes or reloads only while there are unsaved figures", () => {
    state.sheet = saved1;
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    const leave = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leave()).toBe(false);
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "430,000" } });
    expect(leave()).toBe(true);
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "425,000" } });
    expect(leave()).toBe(false);
  });

  it("fills saved amounts the way a person writes them", () => {
    state.sheet = {
      salePriceCents: 41_234_567,
      lines: [
        { key: "a", label: "Title insurance", credit: false, amountCents: 290_000 },
        { key: "b", label: "Repairs", credit: false, amountCents: 125_050 },
      ],
      updatedAt: 1,
    };
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByLabelText("Sale price")).toHaveValue("412,345.67");
    expect(section().getByRole("textbox", { name: "Amount in dollars, line 1" })).toHaveValue("2,900");
    expect(section().getByRole("textbox", { name: "Amount in dollars, line 2" })).toHaveValue("1,250.50");
    expect(section().getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("says what is wrong as soon as a box is left, and never says something untrue meanwhile", () => {
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    const price = section().getByLabelText("Sale price");
    fireEvent.change(price, { target: { value: "425,00" } });
    // Not yet while typing in it the first time; the total already says what is true.
    expect(section().queryByText("Enter an amount in dollars, like 412,345.67.")).not.toBeInTheDocument();
    expect(section().getByText("Fix the sale price to see the seller's net.")).toBeInTheDocument();
    expect(section().queryByText("Enter the sale price to see the seller's net.")).not.toBeInTheDocument();
    fireEvent.blur(price);
    expect(section().getByText("Enter an amount in dollars, like 412,345.67.")).toBeInTheDocument();
    // From then on it follows the typing.
    fireEvent.change(price, { target: { value: "425,000" } });
    expect(section().queryByText("Enter an amount in dollars, like 412,345.67.")).not.toBeInTheDocument();
    fireEvent.click(section().getByRole("button", { name: "Add a line" }));
    fireEvent.change(section().getByRole("textbox", { name: "Description, line 1" }), { target: { value: "Repairs" } });
    const amount = section().getByRole("textbox", { name: "Amount in dollars, line 1" });
    fireEvent.change(amount, { target: { value: "12o0" } });
    expect(section().getByText("Cannot read this figure")).toBeInTheDocument();
    expect(section().queryByText("not entered")).not.toBeInTheDocument();
    expect(section().getByText("1 line has a figure that cannot be read and is not counted.")).toBeInTheDocument();
    expect(section().queryByText(/no amount yet/)).not.toBeInTheDocument();
  });

  it("a percent with no sale price says it needs one, not 'not entered'", () => {
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getByRole("button", { name: "Add a line" }));
    fireEvent.click(within(section().getByRole("group", { name: "How line 1 is entered" })).getByRole("button", { name: "% of price" }));
    fireEvent.change(section().getByRole("textbox", { name: "Percent of the sale price, line 1" }), { target: { value: "6" } });
    expect(section().getByText("Needs the sale price")).toBeInTheDocument();
    expect(section().queryByText("not entered")).not.toBeInTheDocument();
  });

  it("a refused save moves to the first box that needs fixing and takes away an earlier 'saved' message", async () => {
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "425,000" } });
    fireEvent.click(section().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Net sheet saved."));
    fireEvent.click(section().getByRole("button", { name: "Add a line" }));
    fireEvent.click(section().getByRole("button", { name: "Add a line" }));
    fireEvent.change(section().getByRole("textbox", { name: "Description, line 1" }), { target: { value: "Repairs" } });
    fireEvent.change(section().getByRole("textbox", { name: "Amount in dollars, line 2" }), { target: { value: "-5" } });
    const scroll = vi.fn();
    Object.assign(HTMLElement.prototype, { scrollIntoView: scroll });
    fireEvent.click(section().getByRole("button", { name: "Save" }));
    // Line 2's description is empty: the first box in the order of the page that is wrong.
    expect(section().getByRole("textbox", { name: "Description, line 2" })).toHaveFocus();
    expect(scroll).toHaveBeenCalled();
    expect(toast.dismiss).toHaveBeenCalledWith("saved-toast");
    expect(toast.error).toHaveBeenCalledWith("Some boxes need fixing. Each one says what is wrong under it.");
  });

  it("under a percent below one, says what it works out to and the likely slip", () => {
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "425,000" } });
    fireEvent.click(section().getByRole("button", { name: "Add a line" }));
    fireEvent.click(within(section().getByRole("group", { name: "How line 1 is entered" })).getByRole("button", { name: "% of price" }));
    const percent = section().getByRole("textbox", { name: "Percent of the sale price, line 1" });
    fireEvent.change(percent, { target: { value: "0.06" } });
    expect(section().getByText("0.06% of the price is $255.00. For six percent, type 6.")).toBeInTheDocument();
    expect(percent).toHaveAccessibleDescription("Like 6 or 0.70 0.06% of the price is $255.00. For six percent, type 6.");
    // Echoed as typed.
    fireEvent.change(percent, { target: { value: "0.10" } });
    expect(section().getByText("0.10% of the price is $425.00. For ten percent, type 10.")).toBeInTheDocument();
    // A real small percent (0.70% for doc stamps), one or more, or zero: nothing under the box.
    for (const value of ["0.70", "0.11", "6", "1", "0"]) {
      fireEvent.change(percent, { target: { value } });
      expect(section().queryByText(/of the price is/)).not.toBeInTheDocument();
    }
  });

  it("says by Download how many lines with no amount the PDF leaves off", () => {
    state.sheet = {
      salePriceCents: 42_500_000,
      lines: [
        { key: "a", label: "Commission", credit: false, percentHundredths: 600 },
        { key: "b", label: "Repairs", credit: false },
        { key: "c", label: "Seller concessions", credit: false },
      ],
      updatedAt: 1,
    };
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByText("2 lines with no amount are left off the PDF.")).toBeInTheDocument();
  });
});

describe("finding the net sheet", () => {
  it("on a stage that has it, a link near the top of the stage jumps to it and moves the reader there", async () => {
    state.workspace = workspace("prospect");
    render(<PropertyWorkspace id={"p1" as never} />);
    const link = screen.getByRole("link", { name: "Seller net sheet: what the seller walks away with" });
    expect(link).toHaveAttribute("href", "#net-sheet");
    // It sits in the stage card, before the checklist.
    const card = link.closest("div")!;
    expect(within(card).getByRole("heading", { name: "Win the listing" })).toBeInTheDocument();
    expect(link.compareDocumentPosition(within(card).getByRole("list")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(link);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Seller net sheet" })).toHaveFocus());
  });

  it("on every other stage, a link to the page that shows it; following it opens the net sheet there", () => {
    for (const stage of ["prep", "marketing", "closed"]) {
      state.workspace = workspace(stage);
      const { rerender } = render(<PropertyWorkspace id={"p1" as never} />);
      expect(screen.queryByRole("heading", { name: "Seller net sheet" })).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Open the seller net sheet" })).toHaveAttribute("href", "/dashboard/properties/p1?show=netSheet");
      // The address now names it: the page shows it, even after another tool was showing.
      rerender(<PropertyWorkspace id={"p1" as never} show="netSheet" />);
      expect(screen.getByRole("heading", { name: "Seller net sheet" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Seller net sheet: what the seller walks away with" })).toBeInTheDocument();
      cleanup();
    }
  });
});

describe("after the re-review", () => {
  const saved1 = {
    salePriceCents: 42_500_000,
    lines: [{ amountCents: 290_000, credit: false, key: "a", label: "Title insurance" }],
    updatedAt: 100,
  };
  const draftKey = "realplatform.netSheetDraft.v1:someone-else:p1";

  it("typing on while a save is on its way: the save coming back raises no note, and the newer typing stays kept", async () => {
    state.sheet = saved1;
    const { rerender } = render(<NetSheetSection property={house} agent={agent} canEdit />);
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "430,000" } });
    fireEvent.click(section().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saved()).toHaveLength(1));
    // Typed again before this screen's own saved copy arrives.
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "431,000" } });
    state.sheet = { ...saved1, salePriceCents: 43_000_000, updatedAt: 200 };
    rerender(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByLabelText("Sale price")).toHaveValue("431,000");
    expect(section().queryByText(/saved again somewhere else/)).not.toBeInTheDocument();
    expect(section().getByText("These figures are not saved yet.")).toBeInTheDocument();
    expect(JSON.parse(window.sessionStorage.getItem(draftKey)!)).toMatchObject({ priceText: "431,000", loaded: { updatedAt: 200 } });
    // The next save is made from the copy that came back.
    fireEvent.click(section().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saved()).toHaveLength(2));
    expect(saved()[1]).toMatchObject({ salePriceCents: 43_100_000, basedOn: 200 });
  });

  it("a kept draft waits for edit rights that arrive after the sheet, and is then restored, not deleted", () => {
    state.sheet = saved1;
    const draft = JSON.stringify({ priceText: "430,000", rows: [], loaded: saved1 });
    window.sessionStorage.setItem(draftKey, draft);
    const { rerender } = render(<NetSheetSection property={house} agent={agent} canEdit={false} />);
    expect(section().getByLabelText("Sale price")).toHaveValue("425,000");
    expect(window.sessionStorage.getItem(draftKey)).toBe(draft);
    rerender(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByLabelText("Sale price")).toHaveValue("430,000");
    expect(section().getByText("These figures are not saved yet.")).toBeInTheDocument();
    expect(window.sessionStorage.getItem(draftKey)).not.toBeNull();
  });

  it("the boxes take at most 20 characters, the description 60", () => {
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    fireEvent.click(section().getByRole("button", { name: "Add a line" }));
    expect(section().getByLabelText("Sale price")).toHaveAttribute("maxLength", "20");
    expect(section().getByRole("textbox", { name: "Amount in dollars, line 1" })).toHaveAttribute("maxLength", "20");
    expect(section().getByRole("textbox", { name: "Description, line 1" })).toHaveAttribute("maxLength", "60");
  });

  it("following the net sheet link scrolls to it; Back or Forward within the page leaves the browser's position alone", () => {
    const scroll = vi.fn();
    Object.assign(HTMLElement.prototype, { scrollIntoView: scroll });
    state.workspace = workspace("prep");
    // Arrived from the Content page with the flyer named: scrolls, as before.
    const { rerender } = render(<PropertyWorkspace id={"p1" as never} show="flyer" />);
    expect(scroll).toHaveBeenCalledTimes(1);
    // Follows "Open the seller net sheet": scrolls.
    fireEvent.click(screen.getByRole("link", { name: "Open the seller net sheet" }));
    rerender(<PropertyWorkspace id={"p1" as never} show="netSheet" />);
    expect(scroll).toHaveBeenCalledTimes(2);
    // Back to the flyer, then Forward to the net sheet: no scrolling.
    rerender(<PropertyWorkspace id={"p1" as never} show="flyer" />);
    rerender(<PropertyWorkspace id={"p1" as never} show="netSheet" />);
    expect(scroll).toHaveBeenCalledTimes(2);
  });
});

describe("after the second walk", () => {
  const addLine = (label: string) => {
    fireEvent.click(section().getByRole("button", { name: "Add a line" }));
    const boxes = section().getAllByRole("textbox", { name: /^Description, line/ });
    fireEvent.change(boxes[boxes.length - 1], { target: { value: label } });
    return boxes.length;
  };

  it("shows no net while a figure cannot be read, and says what to do instead", () => {
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "425,000" } });
    const n = addLine("Mortgage payoff");
    fireEvent.change(section().getByRole("textbox", { name: `Amount in dollars, line ${n}` }), { target: { value: "61,513.8o" } });
    expect(section().getByText("Fix the figure that cannot be read to see the seller's net.")).toBeInTheDocument();
    expect(section().queryByText("Estimated net to the seller")).not.toBeInTheDocument();
    expect(section().queryByText("$425,000.00")).not.toBeInTheDocument();
    const m = addLine("Repairs");
    fireEvent.change(section().getByRole("textbox", { name: `Amount in dollars, line ${m}` }), { target: { value: "x" } });
    expect(section().getByText("Fix the figures that cannot be read to see the seller's net.")).toBeInTheDocument();
  });

  it("a blank line can print as not yet known; the tick is there only while the line has no amount, and the total is unchanged", async () => {
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "425,000" } });
    addLine("Repairs");
    addLine("Seller concessions");
    const tick = section().getByRole("checkbox", { name: "Show on the PDF as not yet known, line 1" });
    fireEvent.click(tick);
    expect(section().getByText("not yet known")).toBeInTheDocument();
    expect(section().getByText("$425,000.00")).toBeInTheDocument();
    // Typing an amount hides the tick and the line no longer asks to print as unknown.
    const amount = section().getByRole("textbox", { name: "Amount in dollars, line 2" });
    fireEvent.change(amount, { target: { value: "500" } });
    expect(section().queryByRole("checkbox", { name: "Show on the PDF as not yet known, line 2" })).not.toBeInTheDocument();
    fireEvent.click(section().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saved()).toHaveLength(1));
    const [sent] = saved() as { lines: Record<string, unknown>[] }[];
    expect(sent.lines[0]).toMatchObject({ label: "Repairs", showUnknown: true });
    expect(sent.lines[1]).not.toHaveProperty("showUnknown");
  });

  it("by Download, counts what prints as not yet known and what is left off; the PDF prints the ticked line", () => {
    const lines = [
      { key: "a", label: "Commission", credit: false, percentHundredths: 600 },
      { key: "b", label: "Repairs", credit: false, showUnknown: true },
      { key: "c", label: "Seller concessions", credit: false },
      { key: "d", label: "Property tax proration", credit: false },
    ];
    state.sheet = { salePriceCents: 42_500_000, lines, updatedAt: 1 };
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByText("1 line prints as not yet known. 2 lines with no amount are left off the PDF.")).toBeInTheDocument();
    const text = netSheetPrintText({ address: "x", salePriceCents: 42_500_000, lines, preparedOn: new Date() });
    expect(text.rows).toEqual([
      { label: "Commission", detail: "6% of the price", amount: "-$25,500.00" },
      { label: "Repairs", detail: "", amount: "not yet known, not included" },
    ]);
    expect(text.net.amount).toBe("$399,500.00");
  });

  it("under a percent of 20 or more, says what it works out to, without guessing", () => {
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "389,900" } });
    addLine("Commission");
    fireEvent.click(within(section().getByRole("group", { name: "How Commission is entered" })).getByRole("button", { name: "% of price" }));
    const percent = section().getByRole("textbox", { name: "Percent of the sale price, line 1" });
    fireEvent.change(percent, { target: { value: "55" } });
    expect(section().getByText("55% of the price is $214,445.00.")).toBeInTheDocument();
    expect(percent).toHaveAccessibleDescription("Like 6 or 0.70 55% of the price is $214,445.00.");
    fireEvent.change(percent, { target: { value: "20" } });
    expect(section().getByText("20% of the price is $77,980.00.")).toBeInTheDocument();
    fireEvent.change(percent, { target: { value: "19.99" } });
    expect(section().queryByText(/of the price is/)).not.toBeInTheDocument();
  });

  it("says what to do about a minus sign or a percent sign in a dollar box", () => {
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    addLine("Repairs");
    const amount = section().getByRole("textbox", { name: "Amount in dollars, line 1" });
    fireEvent.blur(amount);
    for (const [typed, message] of [
      ["-500", "Leave off the minus sign: costs are taken off for you."],
      ["$-500", "Leave off the minus sign: costs are taken off for you."],
      ["6%", "For a percent, press % of price."],
    ]) {
      fireEvent.change(amount, { target: { value: typed } });
      expect(section().getByText(message)).toBeInTheDocument();
    }
    fireEvent.click(section().getByRole("checkbox", { name: "Adds to what the seller receives, line 1" }));
    fireEvent.change(amount, { target: { value: "-250" } });
    expect(section().getByText("Leave off the minus sign: credits are added for you.")).toBeInTheDocument();
  });

  it("the Amount / % of price switch is a pair of pressable buttons, 44 px tall on a phone", () => {
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    addLine("Repairs");
    const group = section().getByRole("group", { name: "How Repairs is entered" });
    for (const button of within(group).getAllByRole("button")) expect(button.className).toMatch(/(^| )min-h-11( |$)/);
    expect(within(group).getByRole("button", { name: "Amount" })).toHaveAttribute("aria-pressed", "true");
    expect(within(group).getByRole("button", { name: "% of price" })).toHaveAttribute("aria-pressed", "false");
  });

  it("says 'Save to make the PDF.' while a price is typed but unsaved", () => {
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().getByText("Add the sale price and save to make the PDF.")).toBeInTheDocument();
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "425,000" } });
    expect(section().getByText("Save to make the PDF.")).toBeInTheDocument();
    expect(section().queryByText("Add the sale price and save to make the PDF.")).not.toBeInTheDocument();
  });

  it("warns beside Save when the sheet has lines and the price box is empty, and still lets it be saved", async () => {
    state.sheet = { salePriceCents: 42_500_000, lines: [{ key: "a", label: "Repairs", credit: false, amountCents: 500 }], updatedAt: 1 };
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(section().queryByText(/The sale price is empty/)).not.toBeInTheDocument();
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "" } });
    expect(section().getByText("The sale price is empty: the PDF cannot be made without it.")).toBeInTheDocument();
    fireEvent.click(section().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saved()).toHaveLength(1));
    expect(saved()[0]).toMatchObject({ salePriceCents: null });
  });
});



describe("F-3: what the seller nets from each offer, side by side", () => {
  const at = new Date(2026, 11, 8, 15, 0).getTime();
  const offer = (id: string, label: string, priceCents: number, extra: Record<string, unknown> = {}) => ({
    _id: id,
    label,
    priceCents,
    contingencies: { inspection: false, financing: false, appraisal: false, saleOfBuyersHome: false },
    updatedAt: at,
    ...extra,
  });
  const lines = [
    { key: "a", label: "Commission", credit: false, percentHundredths: 600 },
    { key: "b", label: "Title", credit: false, amountCents: 290_000 },
    { key: "c", label: "Seller concessions", credit: false, amountCents: 450_000 },
  ];
  const sheet = { salePriceCents: 41_000_000, lines, priceFrom: null, concessionsFrom: null, updatedAt: 50 };
  const block = () => within(screen.getByRole("region", { name: "What the seller nets from each offer" }));
  const sameCosts =
    "Every column uses the same costs from the saved net sheet, so different closing dates or terms that would change the costs are not reflected here.";

  it("lays every standing offer's net side by side from the saved sheet, says the costs are the sheet's once, and has nothing to press but its PDF", () => {
    state.sheet = sheet;
    state.offers = [offer("g", "The Garcias", 40_000_000, { concessionsCents: 600_000 }), offer("m", "The Mercers", 41_500_000), offer("w", "The Wus", 45_000_000, { withdrawnAt: at })];
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(block().getAllByText(sameCosts)).toHaveLength(1);
    expect(block().getByText("Seller concessions here are each offer's own; the $4,500.00 on this sheet's Seller concessions line is not used.")).toBeInTheDocument();
    expect(block().getByText("1 withdrawn offer is left out.")).toBeInTheDocument();
    const table = block().getByRole("table", { name: "What the seller nets from each offer" });
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "Figure",
      "The Garciasas it stood on December 8, 2026",
      "The Mercersas it stood on December 8, 2026",
    ]);
    const net = within(table).getByRole("row", { name: /Estimated net to the seller/ });
    expect(within(net).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["$367,100.00", "$387,200.00"]);
    expect(within(table).queryAllByRole("button")).toHaveLength(0);
    expect(block().getAllByRole("button").map((button) => button.textContent)).toEqual(["Download PDF of the nets"]);
    // Not ranked: the agent's order, nothing marked best.
    expect(block().queryByText(/best|highest|recommend/i)).not.toBeInTheDocument();
  });

  it("past four offers the columns scroll sideways; four or fewer fill the width", () => {
    state.sheet = sheet;
    state.offers = ["1", "2", "3", "4"].map((id) => offer(id, `Offer ${id}`, 40_000_000));
    const view = render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(block().getByRole("table").getAttribute("style") ?? "").not.toContain("min-width");
    expect(block().getByRole("table").closest("[data-slot=table-container]")).toHaveClass("overflow-x-auto");
    // Nothing scrolls, so nothing extra to stop at.
    expect(block().getByRole("table").closest("[tabindex]")).toBeNull();
    view.unmount();
    state.offers = ["1", "2", "3", "4", "5"].map((id) => offer(id, `Offer ${id}`, 40_000_000));
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(block().getByRole("table").getAttribute("style")).toBe("min-width: 67rem;");
    // S19: the keyboard reaches the part that scrolls, and it has a name.
    const scroller = block().getByRole("region", { name: "What the seller nets from each offer, scrolls sideways" });
    expect(scroller).toHaveAttribute("tabindex", "0");
    expect(scroller).toHaveClass("overflow-x-auto");
    expect(scroller).toContainElement(block().getByRole("table"));
  });

  it("S17: on the PDF a name too long for its column breaks inside it; a name that fits is never split", () => {
    const long = "Abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzabcdefgh";
    expect(long).toHaveLength(60);
    const pieces = offerNamePieces(long);
    expect(pieces.join("")).toBe(long);
    expect(pieces.every((piece) => piece.length <= 12)).toBe(true);
    expect(offerNamePieces("WWWWWWWWWWWWWWWWWWWW").every((piece) => piece.length <= 12)).toBe(true);
    for (const word of ["Garcias", "Christopher", "Montgomery-Whitfield", "CONSTANTINE"]) expect(offerNamePieces(word)).toEqual([word]);
  });

  it("is not shown without a saved sheet or without a standing offer", () => {
    state.sheet = null;
    state.offers = [offer("g", "The Garcias", 40_000_000)];
    const view = render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(screen.queryByRole("region", { name: "What the seller nets from each offer" })).not.toBeInTheDocument();
    view.unmount();
    state.sheet = sheet;
    state.offers = [offer("w", "The Wus", 45_000_000, { withdrawnAt: at })];
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    expect(screen.queryByRole("region", { name: "What the seller nets from each offer" })).not.toBeInTheDocument();
  });

  it("with figures not saved yet it still shows the saved sheet's nets, says so, and its PDF waits", () => {
    state.sheet = sheet;
    state.offers = [offer("m", "The Mercers", 41_500_000)];
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    fireEvent.change(section().getAllByLabelText("Amount in dollars")[0], { target: { value: "9,999" } });
    expect(block().getByText("Save first: these nets use the saved sheet.")).toBeInTheDocument();
    expect(block().getByRole("button", { name: "Download PDF of the nets" })).toBeDisabled();
    const net = within(block().getByRole("table")).getByRole("row", { name: /Estimated net to the seller/ });
    expect(within(net).getByRole("cell").textContent).toBe("$387,200.00");
  });

  it("a viewer sees the same and can download it; the PDF says what the screen says", async () => {
    state.role = "assistant";
    state.sheet = sheet;
    state.offers = [offer("g", "The Garcias", 40_000_000, { concessionsCents: 600_000 }), offer("m", "The Mercers", 41_500_000)];
    render(<NetSheetSection property={house} agent={agent} sellerName="Pat Seller" canEdit={false} />);
    fireEvent.click(block().getByRole("button", { name: "Download PDF of the nets" }));
    await waitFor(() => expect(state.pdfNets).toHaveBeenCalled());
    const input = state.pdfNets.mock.calls.at(-1)![0] as Parameters<typeof offerNetsPrintText>[0];
    expect(input).toMatchObject({ address: "12 Palm Way, Cape Coral, FL 33904", sellerName: "Pat Seller", agent });
    const printed = offerNetsPrintText(input);
    expect(printed.notes[0]).toBe(sameCosts);
    expect(printed.groups).toHaveLength(1);
    expect(printed.groups[0].map((column) => column.cells[4])).toEqual(["$367,100.00", "$387,200.00"]);
    expect(printed.notAdvice).toBe("An estimate from the figures your agent entered; not a closing statement.");
  });

  it("the PDF puts four offers a page, the notes said once", () => {
    const column = (id: string) => ({ offerId: id, label: `Offer ${id}`, asOf: "as it stood on December 8, 2026", cells: ["", "", "", "", ""], note: null });
    const printed = offerNetsPrintText({
      address: "12 Palm Way",
      preparedOn: new Date(2026, 11, 9, 10, 0, 5),
      words: { notes: [sameCosts], columns: ["1", "2", "3", "4", "5", "6"].map(column) },
    });
    expect(printed.groups.map((group) => group.map((each) => each.offerId))).toEqual([["1", "2", "3", "4"], ["5", "6"]]);
    expect(printed.heading).toBe("What the seller nets from each offer");
    expect(printed.preparedOn).toBe("Prepared December 9, 2026, 10:00:05 AM");
  });
});

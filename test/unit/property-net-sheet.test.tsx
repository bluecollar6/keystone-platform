import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { PropertyWorkspace } from "@/components/dashboard/property-workspace";
import { PropertyDeleteButton } from "@/components/dashboard/property-delete";
import { NetSheetSection } from "@/components/dashboard/property-net-sheet";
import { netSheetPrintText } from "@/components/dashboard/property-net-sheet-pdf";
import type * as PdfModule from "@/components/dashboard/property-net-sheet-pdf";
import { PLATFORM_NAME } from "@/lib/constants";
import { stageProgress, stepsFor } from "../../convex/lib/propertyStages";
import { NET_SHEET_NOT_ADVICE } from "../../convex/lib/netSheet";
import type { Id } from "../../convex/_generated/dataModel";

const state = vi.hoisted(() => ({
  workspace: undefined as unknown,
  sheet: null as unknown,
  role: "owner",
  calls: [] as { name: string; args: unknown }[],
  pdf: vi.fn(async (_input: unknown) => {}),
  // A message the next mutation throws, the way Convex wraps one.
  fail: null as string | null,
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "someone-else" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(() => "saved-toast"), error: vi.fn(), dismiss: vi.fn() } }));
vi.mock("convex/react", () => {
  const call = (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    state.calls.push({ name: getFunctionName(ref), args });
    if (state.fail) throw new Error(`[CONVEX M(x)] Server Error\nUncaught Error: ${state.fail}\n    at handler`);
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
    if (name === "contacts:pickList") return { contacts: [], more: false };
    return undefined;
  },
}));
vi.mock("@/components/dashboard/property-net-sheet-pdf", async (importOriginal) => ({
  ...(await importOriginal<typeof PdfModule>()),
  downloadNetSheetPdf: state.pdf,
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

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.workspace = undefined;
  state.sheet = null;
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


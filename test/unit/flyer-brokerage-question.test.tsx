import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { FlyerEditor } from "@/components/dashboard/property-flyer-editor";
import { agentLinesOf, flyerContent } from "@/lib/flyer-content";
import { REFUSAL_SHAPES, ROLE_WORDS } from "../fixtures/refusal-shapes";

/**
 * Someone who never gave a brokerage name is asked for it in the flyer editor before the flyer can be downloaded
 * (Florida wants the brokerage's name on every ad). Anyone who gave one sees the editor exactly as before.
 */
const state = vi.hoisted(() => ({
  calls: [] as { name: string; args: unknown }[],
  drawn: [] as { content: Record<string, unknown> }[],
  results: {} as Record<string, unknown>,
  failure: null as Error | null,
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));
vi.mock("convex/react", () => {
  const call = (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    const name = getFunctionName(ref);
    state.calls.push({ name, args });
    if (name === "personalize:fillDetails" && state.failure) throw state.failure;
    return state.results[name] ?? null;
  };
  return { useMutation: call, useAction: call };
});
vi.mock("@/components/dashboard/property-flyer-pdf", () => ({
  renderFlyer: async (content: Record<string, unknown>) => {
    state.drawn.push({ content });
    return new Blob(["pdf"], { type: "application/pdf" });
  },
}));
vi.mock("@/lib/pdf-picture", () => ({ pdfPageToPicture: async () => "blob:page-picture" }));
vi.mock("@/lib/design-image", () => ({
  pictureForPdf: async (url: string) => `data:${url}`,
  preparePastPost: async () => ({ picture: new Blob(["jpeg"], { type: "image/jpeg" }), colors: new Map() }),
  cropPicture: async () => new Blob(["cut"], { type: "image/png" }),
  prepareHeadshot: async () => new Blob(["face"], { type: "image/jpeg" }),
}));
vi.mock("@/lib/look-palette", () => ({ sharedColors: () => ["#5b2333"] }));

const PROPERTY = {
  _id: "p1", address: "12 Palm Way", city: "Cape Coral", state: "FL", listPrice: 400000, beds: 3, baths: 2, sqft: 1800,
  headline: "Listing headline", description: "A home with a pool.", sellingPoints: ["Pool", "Lanai"],
};
const AGENT = {
  name: "Sam Agent", phone: "239-555-0100", brokerageName: "Palm Realty", accentColor: "#17403a", secondColor: "#17403a",
  fontStyle: "clean", postLayout: "band", logoUrl: "https://files.test/logo.png", headshotUrl: null, flyerShowPrice: true,
  flyerLayout: "classic", flyerShowDefaults: {},
};
function workspace(agent: Record<string, unknown> = {}) {
  return {
    property: PROPERTY,
    photos: ["a", "b", "c", "d", "e"].map((name) => ({ _id: `photo-${name}`, url: `https://files.test/${name}.jpg`, reading: undefined })),
    agent: { ...AGENT, ...agent },
  } as unknown as Parameters<typeof FlyerEditor>[0]["data"];
}

const NEVER = { brokerageGiven: false };
const called = (name: string) => state.calls.filter((call) => call.name === name).map((call) => call.args);
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const download = () => screen.getByRole("button", { name: "Download the flyer (PDF)" }) as HTMLButtonElement;
const box = () => screen.getByLabelText("Your brokerage's name, as licensed") as HTMLInputElement;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  URL.createObjectURL = vi.fn(() => "blob:flyer");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  Object.assign(state, { calls: [], drawn: [], results: {}, failure: null });
});

describe("the brokerage question in the flyer editor", () => {
  it("someone who never gave a name is asked, with no example in the box, and cannot download until it is answered", () => {
    render(<FlyerEditor data={workspace(NEVER)} canEdit />);
    expect(box().value).toBe("");
    expect(box()).not.toHaveAttribute("placeholder");
    expect(screen.getByText("Florida requires it on every flyer. It is saved in Personalize and used on all your flyers.")).toBeInTheDocument();
    expect(download().disabled).toBe(true);
    expect(screen.getByText("Answer the brokerage question above before downloading.")).toBeInTheDocument();
  });

  it("a typed name is saved in Personalize; once it is given, the question goes and the flyer can be downloaded", async () => {
    state.results["personalize:fillDetails"] = { saved: ["brokerageName"] };
    const { rerender } = render(<FlyerEditor data={workspace(NEVER)} canEdit />);
    fireEvent.change(box(), { target: { value: "Gulf Coast Brokers LLC" } });
    fireEvent.click(screen.getByRole("button", { name: "Save brokerage name" }));
    await waitFor(() => expect(called("personalize:fillDetails")).toEqual([{ brokerageName: "Gulf Coast Brokers LLC" }]));
    rerender(<FlyerEditor data={workspace({ brokerageName: "Gulf Coast Brokers LLC", brokerageGiven: true })} canEdit />);
    expect(screen.queryByLabelText("Your brokerage's name, as licensed")).toBeNull();
    expect(download().disabled).toBe(false);
  });

  it("one press says the workspace name is the brokerage's", async () => {
    state.results["personalize:fillDetails"] = { saved: ["brokerageName"] };
    render(<FlyerEditor data={workspace(NEVER)} canEdit />);
    fireEvent.click(screen.getByRole("button", { name: "It is “Palm Realty”" }));
    await waitFor(() => expect(called("personalize:fillDetails")).toEqual([{ brokerageName: "Palm Realty" }]));
  });

  it("while it is asked, the wording check does not claim the brokerage name is on the flyer; given, it says so as before", () => {
    const { rerender } = render(<FlyerEditor data={workspace(NEVER)} canEdit />);
    expect(
      screen.getByText("Nothing found. The numbers in the words match the property, and no wording about people or neighbourhoods was spotted."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Your brokerage name is on the flyer/)).toBeNull();
    rerender(<FlyerEditor data={workspace({ brokerageGiven: true })} canEdit />);
    expect(
      screen.getByText(
        "Nothing found. Your brokerage name is on the flyer, the numbers in the words match the property, and no wording about people or neighbourhoods was spotted.",
      ),
    ).toBeInTheDocument();
  });

  it("Enter in the box saves", async () => {
    state.results["personalize:fillDetails"] = { saved: ["brokerageName"] };
    render(<FlyerEditor data={workspace(NEVER)} canEdit />);
    fireEvent.change(box(), { target: { value: "Gulf Coast Brokers LLC" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    await waitFor(() => expect(called("personalize:fillDetails")).toEqual([{ brokerageName: "Gulf Coast Brokers LLC" }]));
  });

  it("Save with nothing typed says what to do and saves nothing", () => {
    render(<FlyerEditor data={workspace(NEVER)} canEdit />);
    fireEvent.click(screen.getByRole("button", { name: "Save brokerage name" }));
    expect(screen.getByText("Type your brokerage's name.")).toBeInTheDocument();
    expect(called("personalize:fillDetails")).toEqual([]);
  });

  it("a refused save says why and keeps what was typed", async () => {
    state.failure = REFUSAL_SHAPES[2].error(ROLE_WORDS);
    render(<FlyerEditor data={workspace(NEVER)} canEdit />);
    fireEvent.change(box(), { target: { value: "Gulf Coast Brokers LLC" } });
    fireEvent.click(screen.getByRole("button", { name: "Save brokerage name" }));
    expect(await screen.findByText(ROLE_WORDS)).toBeInTheDocument();
    expect(box().value).toBe("Gulf Coast Brokers LLC");
    expect(download().disabled).toBe(true);
  });

  it("for anyone who gave a name, the editor and the flyer are exactly as before", async () => {
    const before = render(<FlyerEditor data={workspace()} canEdit />);
    await wait(700);
    const html = before.container.innerHTML;
    const drawn = state.drawn.at(-1)?.content;
    cleanup();
    state.drawn = [];
    const after = render(<FlyerEditor data={workspace({ brokerageGiven: true })} canEdit />);
    await wait(700);
    expect(after.container.innerHTML).toBe(html);
    expect(state.drawn.at(-1)?.content).toEqual(drawn);
    expect(drawn).toBeTruthy();
    const given = { ...AGENT, brokerageGiven: true } as never;
    expect(flyerContent(PROPERTY as never, given, null)).toEqual(flyerContent(PROPERTY as never, AGENT as never, null));
    expect(agentLinesOf(given)).toEqual(agentLinesOf(AGENT as never));
  });

  it("someone who may only look at the workspace is asked too, and can answer for themself", async () => {
    state.results["personalize:fillDetails"] = { saved: ["brokerageName"] };
    render(<FlyerEditor data={workspace(NEVER)} canEdit={false} />);
    expect(box().disabled).toBe(false);
    fireEvent.change(box(), { target: { value: "Gulf Coast Brokers LLC" } });
    fireEvent.click(screen.getByRole("button", { name: "Save brokerage name" }));
    await waitFor(() => expect(called("personalize:fillDetails")).toEqual([{ brokerageName: "Gulf Coast Brokers LLC" }]));
  });
});

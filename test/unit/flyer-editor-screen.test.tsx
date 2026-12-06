import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { FlyerEditor } from "@/components/dashboard/property-flyer-editor";

const state = vi.hoisted(() => ({
  calls: [] as { name: string; args: unknown }[],
  drawn: [] as { content: Record<string, unknown>; pictures: { photos: string[] } }[],
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    state.calls.push({ name: getFunctionName(ref), args });
    return null;
  },
}));
// The PDF library and the browser's picture handling are stood in for.
vi.mock("@/components/dashboard/property-flyer-pdf", () => ({
  renderFlyer: async (content: Record<string, unknown>, pictures: { photos: string[] }) => {
    state.drawn.push({ content, pictures });
    return new Blob(["pdf"], { type: "application/pdf" });
  },
}));
vi.mock("@/lib/design-image", () => ({ pictureForPdf: async (url: string) => `data:${url}` }));

function workspace(property: Record<string, unknown> = {}, agent: Record<string, unknown> = {}) {
  return {
    property: {
      _id: "p1", address: "12 Palm Way", city: "Cape Coral", state: "FL", listPrice: 400000, beds: 3, baths: 2, sqft: 1800,
      headline: "Listing headline", description: "A home with a pool.", sellingPoints: ["Pool", "Lanai"], ...property,
    },
    photos: ["a", "b", "c", "d", "e"].map((name) => ({ _id: `photo-${name}`, url: `https://files.test/${name}.jpg`, reading: undefined })),
    agent: {
      name: "Sam Agent", phone: "239-555-0100", brokerageName: "Sample Realty", accentColor: "#17403a", secondColor: "#17403a",
      fontStyle: "clean", postLayout: "band", logoUrl: "https://files.test/logo.png", headshotUrl: null, flyerShowPrice: true,
      flyerLayout: "classic", flyerShowDefaults: {}, ...agent,
    },
  } as unknown as Parameters<typeof FlyerEditor>[0]["data"];
}

const called = (name: string) => state.calls.filter((call) => call.name === name).map((call) => call.args);
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const download = () => screen.getByRole("button", { name: "Download the flyer (PDF)" }) as HTMLButtonElement;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  let made = 0;
  URL.createObjectURL = vi.fn(() => `blob:flyer-${made++}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  state.calls = [];
  state.drawn = [];
});

describe("the flyer editor", () => {
  it("shows the real page, starting from the listing's words and the first photos", async () => {
    render(<FlyerEditor data={workspace()} canEdit />);
    expect((screen.getByLabelText("Headline") as HTMLInputElement).value).toBe("Listing headline");
    expect((screen.getByLabelText("Description") as HTMLTextAreaElement).value).toBe("A home with a pool.");
    expect(screen.getByText(/Nothing found/)).toBeTruthy();
    await wait(700);
    await waitFor(() => expect(screen.getByTitle("Flyer for 12 Palm Way")).toBeTruthy());
    expect(state.drawn.at(-1)?.content).toMatchObject({ layout: "classic", headline: "Listing headline" });
    expect(state.drawn.at(-1)?.pictures.photos).toHaveLength(4);
    // Nothing is saved until the agent changes something.
    expect(called("propertyFlyer:save")).toHaveLength(0);
    expect(download().disabled).toBe(false);
  });

  it("saves a change of layout, words and photos to this property a moment later, and redraws the page", async () => {
    render(<FlyerEditor data={workspace()} canEdit />);
    fireEvent.click(screen.getByRole("radio", { name: /Big photo/ }));
    fireEvent.change(screen.getByLabelText("Headline"), { target: { value: "My headline" } });
    fireEvent.click(screen.getByRole("button", { name: /Photo 3: put it on the flyer/ }));
    fireEvent.click(screen.getByLabelText("The asking price"));
    await wait(1000);
    await waitFor(() => expect(called("propertyFlyer:save")).toHaveLength(1));
    expect(called("propertyFlyer:save")[0]).toMatchObject({
      id: "p1",
      flyer: { layout: "showcase", headline: "My headline", photoIds: ["photo-c"], show: { price: false } },
    });
    await screen.findByText("Changes saved");
    await waitFor(() => expect(state.drawn.at(-1)?.content).toMatchObject({ layout: "showcase", headline: "My headline", price: null }));
    expect(state.drawn.at(-1)?.pictures.photos).toEqual(["data:https://files.test/c.jpg"]);
    // The listing's words can be put back in one press.
    fireEvent.click(screen.getByRole("button", { name: "Put back the listing's words" }));
    expect((screen.getByLabelText("Headline") as HTMLInputElement).value).toBe("Listing headline");
  });

  it("lets the agent swap photos and choose the large one", async () => {
    render(<FlyerEditor data={workspace()} canEdit />);
    // Classic holds four, and the first four are on it already.
    fireEvent.click(screen.getByRole("button", { name: /Photo 5: put it on the flyer/ }));
    const { toast } = await import("sonner");
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("holds 4 photos"));
    fireEvent.click(screen.getByRole("button", { name: /Photo 2: number 2 on the flyer. Take it off/ }));
    fireEvent.click(screen.getByRole("button", { name: /Photo 5: put it on the flyer/ }));
    fireEvent.click(screen.getAllByRole("button", { name: "Make it large" }).at(-1)!);
    await wait(1000);
    await waitFor(() => expect(called("propertyFlyer:save")).toHaveLength(1));
    expect(called("propertyFlyer:save")[0]).toMatchObject({ flyer: { photoIds: ["photo-e", "photo-a", "photo-c", "photo-d"] } });
  });

  it("opens with the flyer as the agent left it", () => {
    render(<FlyerEditor data={workspace({ flyer: { layout: "story", description: "Kept words.", openHouseLine: "Saturday 1 to 4 pm", updatedAt: 1 } })} canEdit />);
    expect((screen.getByRole("radio", { name: /More words/ }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText("Description") as HTMLTextAreaElement).value).toBe("Kept words.");
    expect((screen.getByLabelText(/Open house day and time/) as HTMLInputElement).value).toBe("Saturday 1 to 4 pm");
    expect(screen.getByRole("button", { name: "Start again from the listing" })).toBeTruthy();
  });

  it("holds the download until the agent has read what the wording check found, then records their decision", async () => {
    render(<FlyerEditor data={workspace()} canEdit />);
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Perfect for families, with 5 bedrooms." } });
    expect(screen.getByText(/Fair housing: “Perfect for families”/)).toBeTruthy();
    expect(screen.getByText(/the property's record says 3/)).toBeTruthy();
    expect(download().disabled).toBe(true);
    expect(screen.getByText(/Read the wording check above and tick the box/)).toBeTruthy();

    fireEvent.click(screen.getByLabelText(/I have read these and the flyer is right as it is/));
    expect(download().disabled).toBe(false);
    await wait(700);
    await act(async () => { fireEvent.click(download()); });
    await waitFor(() => expect(called("propertyFlyer:acceptCheck")).toHaveLength(1));
    expect(called("propertyFlyer:acceptCheck")[0]).toEqual({
      id: "p1", flags: ["Fair housing: Perfect for families", "Check this fact: 5 bedrooms"],
    });
    // Changing the words again takes the tick away.
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Ideal for retirees." } });
    expect(download().disabled).toBe(true);
  });

  it("will not make a flyer with no brokerage name, and says where to add it", () => {
    render(<FlyerEditor data={workspace({}, { brokerageName: "" })} canEdit />);
    expect(download().disabled).toBe(true);
    expect(screen.getByRole("link", { name: "Add your brokerage name" })).toBeTruthy();
    expect(screen.getByText("Add your brokerage name before this flyer can be downloaded.")).toBeTruthy();
    expect(screen.queryByLabelText(/I have read/)).toBeNull();
  });

  it("warns when the words are too long for the layout, and when a web address is not one", () => {
    render(<FlyerEditor data={workspace({ description: "Long words about the home. ".repeat(20) })} canEdit />);
    expect(screen.getByText(/Room for about/)).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /Photo gallery/ }));
    expect(screen.getByText(/characters too long for this layout/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Web address for a QR code/), { target: { value: "not a link" } });
    expect(screen.getByRole("alert").textContent).toContain("does not look like a web address");
    expect(download().disabled).toBe(true);
  });

  it("makes this layout the agent's usual one, and starts again from the listing", async () => {
    render(<FlyerEditor data={workspace({ flyer: { layout: "gallery", show: { headshot: false }, updatedAt: 1 } })} canEdit />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Use this layout and these ticks for every new flyer" })); });
    expect(called("propertyFlyer:setUsual")).toEqual([{ layout: "gallery", show: { price: true, points: true, headshot: false, logo: true } }]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Start again from the listing" })); });
    expect(called("propertyFlyer:save")).toEqual([{ id: "p1", flyer: null }]);
    expect((screen.getByRole("radio", { name: /Classic/ }) as HTMLInputElement).checked).toBe(true);
  });

  it("lets someone who can only view see and download the flyer, but not change it", async () => {
    render(<FlyerEditor data={workspace()} canEdit={false} />);
    expect((screen.getByLabelText("Headline") as HTMLInputElement).closest("fieldset[disabled]")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Use this layout and these ticks for every new flyer" })).toBeNull();
    expect(download().disabled).toBe(false);
    await wait(2000);
    expect(called("propertyFlyer:save")).toHaveLength(0);
  });
});

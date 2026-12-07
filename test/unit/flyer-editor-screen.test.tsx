import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
vi.mock("@/lib/pdf-picture", () => ({ pdfPageToPicture: async () => "blob:page-picture" }));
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
const openWords = () => fireEvent.click(screen.getByRole("button", { name: "Edit the words" }));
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
    // The words stay out of the way until asked for.
    expect(screen.queryByLabelText("Headline")).toBeNull();
    expect(screen.getByText("From your listing.")).toBeTruthy();
    openWords();
    expect((screen.getByLabelText("Headline") as HTMLInputElement).value).toBe("Listing headline");
    expect((screen.getByLabelText("Description") as HTMLTextAreaElement).value).toBe("A home with a pool.");
    expect(screen.getByText(/Nothing found/)).toBeTruthy();
    await wait(700);
    // The page is shown as a picture, not in the browser's PDF viewer with its toolbar.
    await waitFor(() => expect(screen.getByRole("img", { name: "Flyer for 12 Palm Way" })).toHaveAttribute("src", "blob:page-picture"));
    expect(document.querySelector("iframe")).toBeNull();
    expect(state.drawn.at(-1)?.content).toMatchObject({ layout: "classic", headline: "Listing headline" });
    expect(state.drawn.at(-1)?.pictures.photos).toHaveLength(4);
    // Nothing is saved until the agent changes something.
    expect(called("propertyFlyer:save")).toHaveLength(0);
    expect(download().disabled).toBe(false);
  });

  it("saves a change of design, colour, sizes, label and words to this property a moment later, and redraws the page", async () => {
    render(<FlyerEditor data={workspace()} canEdit />);
    fireEvent.click(screen.getByRole("radio", { name: /Big photo/ }));
    fireEvent.change(screen.getByLabelText("Colour"), { target: { value: "#7a1f2b" } });
    fireEvent.click(within(screen.getByRole("group", { name: "Text size" })).getByRole("button", { name: "Large" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Photo size" })).getByRole("button", { name: "Small" }));
    fireEvent.change(screen.getByLabelText("Label on the photo"), { target: { value: "open_house" } });
    fireEvent.click(screen.getByLabelText("Show the asking price"));
    openWords();
    fireEvent.change(screen.getByLabelText("Headline"), { target: { value: "My headline" } });
    await wait(1000);
    await waitFor(() => expect(called("propertyFlyer:save")).toHaveLength(1));
    expect(called("propertyFlyer:save")[0]).toMatchObject({
      id: "p1",
      flyer: { layout: "showcase", color: "#7a1f2b", textSize: "large", photoSize: "small", ribbon: "open_house", headline: "My headline", show: { price: false } },
    });
    await screen.findByText("Changes saved");
    await waitFor(() =>
      expect(state.drawn.at(-1)?.content).toMatchObject({
        layout: "showcase", accentColor: "#7a1f2b", textScale: 1.14, photoScale: 0.84, ribbon: "OPEN HOUSE", headline: "My headline", price: null,
      }),
    );
    expect(state.drawn.at(-1)?.pictures.photos).toEqual(["data:https://files.test/a.jpg"]);
    // The agent's own colour and the listing's words each come back in one press.
    fireEvent.click(screen.getByRole("button", { name: "Back to my colour" }));
    expect((screen.getByLabelText("Colour") as HTMLInputElement).value).toBe("#17403a");
    fireEvent.click(screen.getByRole("button", { name: "Put back the listing's words" }));
    expect((screen.getByLabelText("Headline") as HTMLInputElement).value).toBe("Listing headline");
    fireEvent.click(screen.getByRole("button", { name: "Close the words" }));
    expect(screen.queryByLabelText("Headline")).toBeNull();
  });

  it("lets the agent choose the main photo, and the rest follow in the property's order", async () => {
    render(<FlyerEditor data={workspace()} canEdit />);
    // Only the main photo shows until the agent asks to change it.
    expect(screen.getByRole("img", { name: "The main photo on the flyer" })).toHaveAttribute("src", "https://files.test/a.jpg");
    expect(screen.queryByRole("button", { name: /Photo 3/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Choose a different picture" }));
    expect(screen.getByRole("button", { name: "Photo 1: the main photo" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Photo 3: make it the main photo" }));
    // Choosing closes the pictures again and shows the new main photo.
    expect(screen.queryByRole("button", { name: /Photo 1/ })).toBeNull();
    expect(screen.getByRole("img", { name: "The main photo on the flyer" })).toHaveAttribute("src", "https://files.test/c.jpg");
    await wait(1000);
    await waitFor(() => expect(called("propertyFlyer:save")).toHaveLength(1));
    expect(called("propertyFlyer:save")[0]).toMatchObject({ flyer: { photoIds: ["photo-c"] } });
    await waitFor(() =>
      expect(state.drawn.at(-1)?.pictures.photos).toEqual(["c", "a", "b", "d"].map((name) => `data:https://files.test/${name}.jpg`)),
    );
  });

  it("opens with the flyer as the agent left it", () => {
    render(<FlyerEditor data={workspace({ flyer: { layout: "story", description: "Kept words.", openHouseLine: "Saturday 1 to 4 pm", updatedAt: 1 } })} canEdit />);
    expect((screen.getByRole("radio", { name: /More words/ }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText("Changed for this flyer.")).toBeTruthy();
    openWords();
    expect((screen.getByLabelText("Description") as HTMLTextAreaElement).value).toBe("Kept words.");
    expect((screen.getByLabelText("Open house day and time") as HTMLInputElement).value).toBe("Saturday 1 to 4 pm");
    expect(screen.getByRole("button", { name: "Start again from the listing" })).toBeTruthy();
  });

  it("holds the download until the agent has read what the wording check found, then records their decision", async () => {
    render(<FlyerEditor data={workspace()} canEdit />);
    openWords();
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
    openWords();
    expect(screen.getByText(/Room for about/)).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /Photo gallery/ }));
    expect(screen.getByText(/characters too long for this design/)).toBeTruthy();
    // Larger words and a taller photo leave room for less; with the words closed, one short note says they were shortened.
    fireEvent.click(screen.getByRole("radio", { name: /Photo story/ }));
    expect(screen.getByText(/Room for about/)).toBeTruthy();
    fireEvent.click(within(screen.getByRole("group", { name: "Text size" })).getByRole("button", { name: "Large" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Photo size" })).getByRole("button", { name: "Large" }));
    expect(screen.getByText(/characters too long for this design/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close the words" }));
    expect(screen.getByText(/Shortened to fit/)).toBeTruthy();
    openWords();
    fireEvent.change(screen.getByLabelText(/Web address for a QR code/), { target: { value: "not a link" } });
    expect(screen.getByRole("alert").textContent).toContain("does not look like a web address");
    expect(download().disabled).toBe(true);
  });

  it("makes this layout the agent's usual one, and starts again from the listing", async () => {
    render(<FlyerEditor data={workspace({ flyer: { layout: "gallery", show: { headshot: false }, textSize: "large", updatedAt: 1 } })} canEdit />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Use this design for every new flyer" })); });
    expect(called("propertyFlyer:setUsual")).toEqual([
      { layout: "gallery", show: { price: true, points: true, headshot: false, logo: true }, textSize: "large", photoSize: "medium" },
    ]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Start again from the listing" })); });
    expect(called("propertyFlyer:save")).toEqual([{ id: "p1", flyer: null }]);
    expect((screen.getByRole("radio", { name: /Photo story/ }) as HTMLInputElement).checked).toBe(true);
  });

  it("lets someone who can only view see and download the flyer, but not change it", async () => {
    render(<FlyerEditor data={workspace()} canEdit={false} />);
    expect((screen.getByLabelText("Colour") as HTMLInputElement).closest("fieldset[disabled]")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Use this design for every new flyer" })).toBeNull();
    expect(download().disabled).toBe(false);
    await wait(2000);
    expect(called("propertyFlyer:save")).toHaveLength(0);
  });
});

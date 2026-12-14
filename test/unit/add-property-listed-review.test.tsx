import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { PropertyAddForm } from "@/components/dashboard/property-add-form";

/**
 * Item 16 review: an answer the form chose itself never carries to another house; the reminder uses the box's own
 * words; the answer cannot change while the house is being added; and the paths the first tests left out.
 */

const state = vi.hoisted(() => ({
  calls: [] as { name: string; args: unknown }[],
  results: {} as Record<string, unknown>,
  upload: null as null | (() => Promise<{ added: number; problems: string[] }>),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));
vi.mock("convex/react", () => {
  const call = (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    const name = getFunctionName(ref);
    state.calls.push({ name, args });
    return state.results[name] ?? null;
  };
  return { useMutation: call, useAction: call };
});
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "personalize:newPropertyDefaults") return null;
    if (name === "properties:assistantStatus") return { configured: true, importEstimateUsd: 0.03 };
    if (name === "properties:list") return [];
    return undefined;
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  state.calls = [];
  state.results = {};
});

const WAITS = "Choose whether this house is already listed first.";
const ZILLOW = "https://www.zillow.com/homedetails/3609-Valle-Santa-Cir-Cape-Coral-FL-33909/43424592_zpid/";
const created = () => state.calls.find((call) => call.name === "properties:create")?.args as Record<string, unknown> | undefined;
const addButton = () => screen.getByRole("button", { name: "Add property" });
const add = () => fireEvent.submit(screen.getByRole("form", { name: "Add a property" }));
const yes = () => screen.getByLabelText("Yes, it is on the market") as HTMLInputElement;
const no = () => screen.getByLabelText("No, not yet") as HTMLInputElement;

async function ownLink() {
  state.results["listingLinkActions:read"] = { ok: true, wholeGallery: true, facts: { address: "3609 Valle Santa Cir", listPrice: "389900" }, photoUrls: [] };
  fireEvent.change(screen.getByLabelText("Listing text"), { target: { value: ZILLOW } });
  fireEvent.click(screen.getByLabelText("This is my own listing and I have the right to use its photos."));
  fireEvent.click(screen.getByRole("button", { name: "Bring in the details and photos" }));
  await waitFor(() => expect(screen.getByLabelText("Asking price ($)")).toHaveValue("389900"));
}
async function paidReading(fields: Record<string, unknown>, text = "77 Other Rd, a house I am pitching for next month") {
  state.results["propertyAssistantActions:extractListing"] = { ok: true, costUsd: 0.02, fields };
  fireEvent.change(screen.getByLabelText("Listing text"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Fill in the form for about $0.03" }));
  await waitFor(() => expect(screen.getByLabelText("Street address")).toHaveValue(String(fields.address)));
}

it("a Yes the form chose for their own listing does not carry to another house brought in after it", async () => {
  state.results["properties:create"] = "new-id";
  render(<PropertyAddForm onCancel={() => {}} />);
  await ownLink();
  expect(yes()).toBeChecked();
  await paidReading({ address: "77 Other Rd" });
  expect(yes()).not.toBeChecked();
  expect(no()).not.toBeChecked();
  expect(addButton()).toBeDisabled();
  fireEvent.click(no());
  add();
  await waitFor(() => expect(created()).toBeDefined());
  expect(created()).toEqual({ address: "77 Other Rd" });
});

it("an answer the person chose is kept when another listing is brought in", async () => {
  render(<PropertyAddForm onCancel={() => {}} />);
  await paidReading({ address: "12 Palm Way", listPrice: 425000 });
  fireEvent.click(yes());
  await paidReading({ address: "77 Other Rd", listPrice: 300000 });
  expect(yes()).toBeChecked();
});

it("a No the person chose is kept when their own link is brought in later", async () => {
  render(<PropertyAddForm onCancel={() => {}} />);
  await paidReading({ address: "12 Palm Way", listPrice: 425000 });
  fireEvent.click(no());
  await ownLink();
  expect(no()).toBeChecked();
  expect(yes()).not.toBeChecked();
});

it("their own link, then Add: the house is sent at Live", async () => {
  state.results["properties:create"] = "new-id";
  render(<PropertyAddForm onCancel={() => {}} />);
  await ownLink();
  add();
  await waitFor(() => expect(created()).toBeDefined());
  expect(created()).toMatchObject({ address: "3609 Valle Santa Cir", listPrice: 389900, stage: "live" });
});

it("a saved listing page that fills the form asks too, with nothing chosen", async () => {
  render(<PropertyAddForm onCancel={() => {}} />);
  // As Zillow saves it (the same shape as listing-import-helpers.test.ts): the home as JSON inside a string.
  const home = { zpid: 1, price: 425000, streetAddress: "12 Palm Way", city: "Cape Coral", state: "FL", zipcode: "33904", originalPhotos: [] };
  const data = { props: { pageProps: { componentProps: { gdpClientCache: JSON.stringify({ query: { property: home, filler: "x".repeat(200) } }) } } } };
  const page = `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></body></html>`;
  const file = new File([page], "listing.html", { type: "text/html" });
  fireEvent.change(screen.getByLabelText("Or the saved listing page, a PDF or screenshots"), { target: { files: [file] } });
  await waitFor(() => expect(screen.getByLabelText("Street address")).toHaveValue("12 Palm Way"));
  expect(screen.getByRole("group", { name: "Is this house already listed?" })).toBeInTheDocument();
  expect(yes()).not.toBeChecked();
  expect(no()).not.toBeChecked();
  expect(addButton()).toBeDisabled();
});

it("the reminder names the box as it is labelled: the asking price", async () => {
  render(<PropertyAddForm onCancel={() => {}} />);
  await paidReading({ address: "12 Palm Way" });
  fireEvent.click(yes());
  expect(screen.getByText("This house has no asking price or photos yet. Add them here before you save, or on its page.")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Asking price ($)"), { target: { value: "425000" } });
  expect(screen.getByText("This house has no photos yet. Add them here before you save, or on its page.")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Asking price ($)"), { target: { value: "" } });
  fireEvent.change(screen.getByLabelText("Listing photos (optional)"), {
    target: { files: [new File([new Uint8Array(10)], "a.jpg", { type: "image/jpeg" })] },
  });
  expect(screen.getByText("This house has no asking price yet. Add it here before you save, or on its page.")).toBeInTheDocument();
});

it("each answer is big enough to tap on a phone", async () => {
  render(<PropertyAddForm onCancel={() => {}} />);
  await paidReading({ address: "12 Palm Way", listPrice: 425000 });
  for (const radio of [yes(), no()]) expect(radio.closest("label")!.className).toContain("min-h-10");
});

it("the answer cannot change while the house is being added", async () => {
  let finish: (id: string) => void = () => {};
  state.results["properties:create"] = new Promise<string>((resolve) => (finish = resolve));
  render(<PropertyAddForm onCancel={() => {}} />);
  await paidReading({ address: "12 Palm Way", listPrice: 425000 });
  fireEvent.click(yes());
  add();
  await waitFor(() => expect(created()).toBeDefined());
  expect(yes()).toBeDisabled();
  expect(no()).toBeDisabled();
  finish("new-id");
});

it("typed by hand: Add as it always was, no reason line, and exactly the typed arguments", async () => {
  state.results["properties:create"] = "new-id";
  render(<PropertyAddForm onCancel={() => {}} />);
  expect(addButton()).toBeEnabled();
  expect(addButton().getAttribute("aria-describedby")).toBeNull();
  expect(screen.queryByText(WAITS)).not.toBeInTheDocument();
  expect(screen.queryAllByRole("radio")).toHaveLength(0);
  fireEvent.change(screen.getByLabelText("Street address"), { target: { value: "12 Palm Way" } });
  fireEvent.change(screen.getByLabelText("Asking price ($)"), { target: { value: "$425,000" } });
  add();
  await waitFor(() => expect(created()).toBeDefined());
  expect(created()).toEqual({ address: "12 Palm Way", listPrice: 425000 });
});

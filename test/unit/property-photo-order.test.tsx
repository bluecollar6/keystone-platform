import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { WalkthroughOrder } from "@/components/dashboard/property-photo-order";

const state = vi.hoisted(() => ({
  order: undefined as unknown,
  calls: [] as { name: string; args: unknown }[],
  results: {} as Record<string, unknown>,
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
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
    getFunctionName(ref) === "personalize:photoOrder" ? state.order : undefined,
}));

const STANDARD = ["front", "entry", "living", "kitchen", "dining", "primary", "bedrooms", "extras", "outside", "air"];
const photo = (id: string, roomType?: string, isExterior = false) => ({
  _id: id, position: 0, url: `https://files.test/${id}.jpg`,
  reading: roomType ? { roomType, isExterior } : undefined,
});
const workspace = (photos: ReturnType<typeof photo>[], video?: unknown) =>
  ({ property: { _id: "p1", video }, photos }) as never;
const show = (photos: ReturnType<typeof photo>[], video?: unknown) =>
  render(<WalkthroughOrder data={workspace(photos, video)} disabled={false} />);
const called = (name: string) => state.calls.filter((call) => call.name === name).map((call) => call.args);
const button = () => screen.getByRole("button", { name: "Put in walkthrough order" });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.order = undefined;
  state.calls = [];
  state.results = {};
});

describe("Put in walkthrough order, on a property's Photos", () => {
  it("says reading comes first when no photo is read, with no button and no call", () => {
    state.order = { order: STANDARD, own: false };
    show([photo("a"), photo("b")]);
    expect(
      screen.getByText(
        /^Walkthrough order comes after the photos are read: then one free click puts them in the order a buyer walks through the house\.\s*$/,
        { ignore: "a" },
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/It will follow your usual order/)).toBeNull();
    expect(screen.getByRole("link", { name: "Set your own usual order" })).toHaveAttribute("href", "/dashboard/personalize?show=photo-order");
    expect(screen.getByText("Until then you can move photos yourself: drag one, or use the arrows under it.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(state.calls).toEqual([]);
  });

  it("names the agent's own order before reading, and links to change it", () => {
    state.order = { order: ["outside", ...STANDARD.filter((group) => group !== "outside")], own: true };
    show([photo("a"), photo("b")]);
    expect(
      screen.getByText(/It will follow your usual order from Personalize, starting with the back of the home, pool and water\./),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Change your usual order" })).toHaveAttribute("href", "/dashboard/personalize?show=photo-order");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("orders at once when the cover stays, says what happened, and puts the previous order back", async () => {
    state.order = { order: STANDARD, own: false };
    const before = ["front", "pool", "kitchen", "unread"];
    state.results["propertyPhotoOrder:putInWalkthroughOrder"] = { ok: true, changed: true, before, coverChanged: false, cover: "front", unread: 1 };
    state.results["propertyPhotoOrder:putBack"] = { ok: true };
    show([photo("front", "front exterior", true), photo("pool", "pool", true), photo("kitchen", "kitchen"), photo("unread")]);
    expect(screen.getByText(/Front of the home first, then room by room/)).toBeInTheDocument();
    expect(screen.getByText(/1 photo is not read yet, so it goes last, where it is now\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Set your own usual order" })).toHaveAttribute("href", "/dashboard/personalize?show=photo-order");

    fireEvent.click(button());
    expect(screen.queryByRole("alertdialog")).toBeNull();
    const notice = await screen.findByRole("status");
    // The cover stays, so the server is told to keep it.
    expect(called("propertyPhotoOrder:putInWalkthroughOrder")).toEqual([{ propertyId: "p1", keepCover: true }]);
    expect(notice).toHaveTextContent("Your photos are in walkthrough order. The cover is the same. The 1 not read yet is at the end.");
    expect(notice).toHaveTextContent("Is one in the wrong place? Move it, or correct its room under “What the assistant saw”.");

    fireEvent.click(within(notice).getByRole("button", { name: "Put back the previous order" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("The previous order is back."));
    expect(called("propertyPhotoOrder:putBack")).toEqual([{ propertyId: "p1", orderedIds: before }]);
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    // The cursor goes back to the button.
    await waitFor(() => expect(document.activeElement).toBe(button()));
  });

  it("says how many unread photos go last, in the right words for several", () => {
    state.order = { order: STANDARD, own: false };
    show([photo("a", "kitchen"), photo("b"), photo("c")]);
    expect(screen.getByText(/2 photos are not read yet, so they go last, in the order they are in now\./)).toBeInTheDocument();
  });

  it("asks with both covers when the cover would change, and does what the agent picks", async () => {
    state.order = { order: STANDARD, own: false };
    state.results["propertyPhotoOrder:putInWalkthroughOrder"] = { ok: true, changed: true, before: [], coverChanged: true, cover: "front", unread: 2 };
    const photos = [photo("pool", "pool and lanai", true), photo("front", "front exterior", true)];
    show(photos);

    fireEvent.click(button());
    let dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.getByText("This changes the cover")).toBeInTheDocument();
    expect(dialog.getByText(/In walkthrough order it is the front exterior\./)).toBeInTheDocument();
    expect(dialog.getByRole("img", { name: "Cover now · Pool and lanai" })).toHaveAttribute("src", "https://files.test/pool.jpg");
    expect(dialog.getByRole("img", { name: "Cover after · Front exterior" })).toHaveAttribute("src", "https://files.test/front.jpg");
    fireEvent.click(dialog.getByRole("button", { name: "Leave the photos as they are" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(state.calls).toEqual([]);

    fireEvent.click(button());
    dialog = within(await screen.findByRole("alertdialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Change the cover too" }));
    await waitFor(() => expect(called("propertyPhotoOrder:putInWalkthroughOrder")).toEqual([{ propertyId: "p1", keepCover: false }]));
    expect(await screen.findByRole("status")).toHaveTextContent("The cover is now the front exterior. The 2 not read yet are at the end.");

    fireEvent.click(button());
    dialog = within(await screen.findByRole("alertdialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Keep my cover first" }));
    await waitFor(() => expect(called("propertyPhotoOrder:putInWalkthroughOrder")[1]).toEqual({ propertyId: "p1", keepCover: true }));
  });

  it("keeps the agent's cover without asking again, and says when the rest are already in order", async () => {
    state.order = { order: STANDARD, own: false };
    state.results["propertyPhotoOrder:putInWalkthroughOrder"] = { ok: true, changed: false, before: [], coverChanged: false, cover: "pool", unread: 0 };
    show([photo("pool", "pool", true), photo("front", "front exterior", true)]);
    fireEvent.click(button());
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Keep my cover first" }));
    expect(await screen.findByRole("status")).toHaveTextContent("With your cover first, the rest are already in walkthrough order.");
    expect(called("propertyPhotoOrder:putInWalkthroughOrder")).toEqual([{ propertyId: "p1", keepCover: true }]);
    fireEvent.click(button());
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("With your cover first, the rest are already in walkthrough order.");
    expect(called("propertyPhotoOrder:putInWalkthroughOrder")).toHaveLength(1);
  });

  it("says so when the photos are already in order, without a call", () => {
    state.order = { order: STANDARD, own: false };
    show([photo("front", "front exterior", true), photo("kitchen", "kitchen"), photo("pool", "pool", true)]);
    fireEvent.click(button());
    expect(screen.getByRole("status")).toHaveTextContent("Your photos are already in walkthrough order. Nothing was changed.");
    expect(state.calls).toEqual([]);
  });

  it("shows why instead of the button while a promo video's photos are being sent", () => {
    state.order = { order: STANDARD, own: false };
    show([photo("a", "kitchen"), photo("b", "front exterior", true)], { state: "sending", photosSent: 1, photosTotal: 2 });
    expect(
      screen.getByText(
        "These photos are being sent to the video maker in the order they are in, so walkthrough order has to wait until they have all gone. Please do not move or remove photos until then.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("follows and names the agent's own order, and shows a refusal from the server", async () => {
    state.order = { order: ["outside", ...STANDARD.filter((group) => group !== "outside")], own: true };
    state.results["propertyPhotoOrder:putInWalkthroughOrder"] = { ok: false, message: "No luck. Nothing was changed." };
    show([photo("front", "front exterior", true), photo("pool", "pool", true)]);
    expect(screen.getByText(/In your usual order from Personalize, starting with the back of the home, pool and water\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Change your usual order" })).toBeInTheDocument();
    fireEvent.click(button());
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Change the cover too" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No luck. Nothing was changed."));
  });

  it("waits for the usual order before the button can be pressed, and when told to", () => {
    show([photo("front", "front exterior", true), photo("pool", "pool", true)]);
    expect(button()).toBeDisabled();
    cleanup();
    state.order = { order: STANDARD, own: false };
    render(<WalkthroughOrder data={workspace([photo("a", "kitchen"), photo("b", "pool", true)])} disabled />);
    expect(button()).toBeDisabled();
  });
});

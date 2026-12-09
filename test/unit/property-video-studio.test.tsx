import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { VideoStudio } from "@/components/dashboard/property-video-studio";
import type { Id } from "../../convex/_generated/dataModel";

const state = vi.hoisted(() => ({
  calls: [] as { name: string; args: unknown }[],
  results: {} as Record<string, unknown>,
  stable: new Map<string, (args: unknown) => Promise<unknown>>(),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  // The real hook hands back the same function on every render; so does this.
  useAction: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (!state.stable.has(name)) {
      state.stable.set(name, async (args: unknown) => {
        state.calls.push({ name, args });
        return state.results[name] ?? null;
      });
    }
    return state.stable.get(name);
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.calls = [];
  state.results = {};
});

const A = "propertyVideoStudioActions:";
const scene = (photo: string, more: Record<string, unknown> = {}) => ({
  photo, position: 1, photoUrl: `https://files.example/${photo}`, kind: "scene", move: "push in", prompt: `prompt for ${photo}`,
  why: "Because.", endNext: false, filmedBy: "kling", canWorldLabs: true,
  settings: { move: "in", reach: "normal", side: "auto", hold: [] }, againUsd: 0.69, waiting: false, takes: [], ...more,
});
const PLAN = {
  ok: true, busy: false, houseRules: "", hasFilm: true, fullFilm: { name: "house.mp4", mb: 143 },
  estimateUsd: 0, upToUsd: 0, nothingToMake: true,
  scenes: [
    scene("listing-01.jpg", { takes: [
      { file: "01.t1.mp4", chosen: true, score: 5, summary: "Clean.", problem: null },
      { file: "01.t2.mp4", chosen: false, score: 2, summary: "", problem: "The door bends." },
    ] }),
    scene("listing-02.jpg", { endNext: true }),
    scene("listing-03.jpg", { kind: "landing", prompt: "" }),
    scene("listing-04.jpg", { kind: "left" }),
  ],
};
const show = (working = false) =>
  render(<VideoStudio propertyId={"p1" as Id<"properties">} address="12 Palm Way" working={working} planEstimateUsd={3} />);
const titles = () => screen.getAllByRole("listitem").map((item) => item.getAttribute("aria-label")).filter(Boolean);
const named = (name: string) => state.calls.filter((call) => call.name === A + name).map((call) => call.args);

describe("the film editor on a property", () => {
  // The plan is the first thing the editor opens on, whichever tab a test goes to next.
  beforeEach(() => {
    state.results[A + "view"] = PLAN;
  });

  it("shows the plan in film order and saves a reordered, trimmed plan for free", async () => {
    state.results[A + "view"] = PLAN;
    state.results[A + "savePlan"] = { ok: true };
    show();
    expect(await screen.findByRole("listitem", { name: "Scene 1" })).toBeInTheDocument();
    // Every photo keeps its place number, the one the AI editor uses too.
    expect(titles()).toEqual(["Scene 1", "Scene 2", "Scene 3, the camera lands here", "Scene 4, left out"]);
    const save = screen.getByRole("button", { name: "Save the plan (free)" });
    expect(save).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Move Scene 2 earlier" }));
    // The photo that glides into the next one is first now, so the old first photo is where the camera lands.
    expect(titles()).toEqual(["Scene 1", "Scene 2, the camera lands here", "Scene 3", "Scene 4, left out"]);
    // E-c: no grey text in the boxes; each example is a line under its box.
    const said = (box: HTMLElement) => document.getElementById(box.getAttribute("aria-describedby") ?? "")?.textContent?.replace(/\s+/g, " ").trim();
    expect(screen.getByLabelText("What the camera does in Scene 3")).not.toHaveAttribute("placeholder");
    expect(said(screen.getByLabelText("What the camera does in Scene 3"))).toBe("For example: slow push in toward the window, smooth and steady");
    expect(screen.getByLabelText("Rules for this house")).not.toHaveAttribute("placeholder");
    expect(said(screen.getByLabelText("Rules for this house"))).toBe(
      "For example: Open on the pool, not the front. One clip of the kitchen is enough. Never link into the garage.",
    );
    fireEvent.change(screen.getByLabelText("What the camera does in Scene 3"), { target: { value: "pull back slowly" } });
    // Leaving out the photo the camera lands on breaks the link into it.
    fireEvent.click(within(screen.getByRole("listitem", { name: "Scene 2, the camera lands here" })).getByRole("checkbox", { name: "Leave this photo out" }));
    expect(titles()).toEqual(["Scene 1", "Scene 2, left out", "Scene 3", "Scene 4, left out"]);
    fireEvent.click(save);
    await waitFor(() => expect(named("savePlan")).toEqual([{
      propertyId: "p1",
      shots: [
        { photo: "listing-02.jpg", cut: false, endNext: false, prompt: "prompt for listing-02.jpg" },
        { photo: "listing-01.jpg", cut: true, endNext: false, prompt: "prompt for listing-01.jpg" },
        { photo: "listing-03.jpg", cut: false, endNext: false, prompt: "pull back slowly" },
        { photo: "listing-04.jpg", cut: true, endNext: false, prompt: "prompt for listing-04.jpg" },
      ],
    }]));
  });

  it("makes a scene again at the price on the button, swaps a take for free, and fetches files", async () => {
    state.results[A + "view"] = PLAN;
    state.results[A + "remakeScenes"] = { ok: true };
    state.results[A + "chooseTake"] = { ok: true };
    state.results[A + "fileLink"] = { ok: true, url: "https://files.example/copy" };
    const opened = vi.spyOn(window, "open").mockImplementation(() => null);
    show();
    const first = within(await screen.findByRole("listitem", { name: "Scene 1" }));
    fireEvent.click(first.getByRole("button", { name: "Make this scene again for about $0.69" }));
    await waitFor(() => expect(named("remakeScenes")).toEqual([{ propertyId: "p1", photos: ["listing-01.jpg"], shownUsd: 0.69 }]));

    // Several scenes are lined up and started with one button that shows the total.
    expect(within(screen.getByRole("listitem", { name: "Scene 3, the camera lands here" })).queryByRole("checkbox", { name: /Line up/ })).toBeNull();
    for (const name of ["Scene 1", "Scene 2"]) {
      fireEvent.click(within(screen.getByRole("listitem", { name })).getByRole("checkbox", { name: "Line up to make again ($0.69)" }));
    }
    expect(screen.getByText("Lined up to make again: Scene 1, Scene 2.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Make these 2 scenes again for about $1.38" }));
    await waitFor(() => expect(named("remakeScenes")[1]).toEqual({ propertyId: "p1", photos: ["listing-01.jpg", "listing-02.jpg"], shownUsd: 1.38 }));

    expect(first.getByText(/Take 1 · in the film · checked 5 out of 5/)).toBeInTheDocument();
    expect(first.getByText("The door bends.")).toBeInTheDocument();
    fireEvent.click(first.getByRole("button", { name: "Use this take (free)" }));
    await waitFor(() => expect(named("chooseTake")).toEqual([{ propertyId: "p1", photo: "listing-01.jpg", file: "01.t2.mp4" }]));
    fireEvent.click(first.getAllByRole("button", { name: "Watch" })[1]);
    await waitFor(() => expect(opened).toHaveBeenCalledWith("https://files.example/copy", "_blank", "noopener"));
    expect(named("fileLink")).toEqual([{ propertyId: "p1", kind: "take", name: "01.t2.mp4" }]);

    fireEvent.click(screen.getByRole("button", { name: "Get the full-quality film (143 MB)" }));
    await waitFor(() => expect(named("fileLink")[1]).toEqual({ propertyId: "p1", kind: "full", name: "house.mp4" }));
    opened.mockRestore();
  });

  it("saves how a scene is filmed, the house rules, and plans again with the price shown", async () => {
    state.results[A + "view"] = PLAN;
    for (const name of ["editScene", "saveRules", "planAgain"]) state.results[A + name] = { ok: true };
    show();
    const first = within(await screen.findByRole("listitem", { name: "Scene 1" }));
    fireEvent.change(first.getByLabelText("Filmed by"), { target: { value: "worldlabs" } });
    fireEvent.change(first.getByLabelText("The camera"), { target: { value: "back" } });
    fireEvent.change(first.getByLabelText("How far it goes"), { target: { value: "far" } });
    fireEvent.click(first.getByRole("checkbox", { name: "Keep the mirror exactly as in the photo" }));
    fireEvent.click(first.getByRole("button", { name: "Save how it is filmed (free)" }));
    await waitFor(() => expect(named("editScene")).toEqual([{
      propertyId: "p1", photo: "listing-01.jpg", engine: "worldlabs", move: "back", reach: "far", side: "auto", hold: ["mirror"],
    }]));

    fireEvent.change(screen.getByLabelText("Rules for this house"), { target: { value: "Open on the pool." } });
    // Rules are saved before a new plan is paid for.
    expect(screen.getByRole("button", { name: "Plan again for about $3.00" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Save the rules (free)" }));
    await waitFor(() => expect(named("saveRules")).toEqual([{ propertyId: "p1", house: "Open on the pool." }]));
  });

  it("locks every change while the video maker is working", async () => {
    state.results[A + "view"] = PLAN;
    show(true);
    const first = within(await screen.findByRole("listitem", { name: "Scene 1" }));
    expect(first.getByRole("button", { name: "Make this scene again for about $0.69" })).toBeDisabled();
    expect(first.getByLabelText("What the camera does in Scene 1")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Plan again for about $3.00" })).toBeDisabled();
  });

  it("talks to the editor: a message, and Yes on a card that shows its price", async () => {
    const chat = {
      ok: true, busy: false, doing: "", suggest: "Is anything missing from the film?",
      items: [
        { kind: "you", id: "", text: "Open on the pool", cost: "", state: "", result: "" },
        { kind: "editor", id: "", text: "Done. The pool is first now.", cost: "", state: "", result: "" },
        { kind: "card", id: "c1", text: "Make scene 3 again", cost: "About $0.69", state: "waiting", result: "" },
      ],
    };
    for (const name of ["chat", "chatSend", "chatAnswer"]) state.results[A + name] = chat;
    show();
    fireEvent.click(screen.getByRole("tab", { name: "Talk to the AI editor" }));
    expect(await screen.findByText("This is an AI assistant, not a person.")).toBeInTheDocument();
    const log = within(await screen.findByRole("log"));
    expect(log.getByText("Done. The pool is first now.")).toBeInTheDocument();
    expect(log.getByText("About $0.69")).toBeInTheDocument();
    // E-c: the editor's suggestion, or an example, is a line under the box, not grey text in it.
    expect(screen.getByLabelText("Message to the AI editor")).not.toHaveAttribute("placeholder");
    expect(document.getElementById(screen.getByLabelText("Message to the AI editor").getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "Suggested: Is anything missing from the film?",
    );
    fireEvent.change(screen.getByLabelText("Message to the AI editor"), { target: { value: "Shorter kitchen" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(named("chatSend")).toEqual([{ propertyId: "p1", text: "Shorter kitchen" }]));
    fireEvent.click(log.getByRole("button", { name: "Yes, do it" }));
    await waitFor(() => expect(named("chatAnswer")).toEqual([{ propertyId: "p1", id: "c1", yes: true }]));
  });

  it("shows the listing kit with copy buttons, or says there is none yet", async () => {
    state.results[A + "kit"] = {
      ok: true, making: false, posts: [{ kind: "just listed", text: "Lake view.\n\n#JustListed" }],
      email: { subject: "Just listed", text: "Hello," }, flyer: "x-kit-flyer.pdf",
    };
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const view = show();
    fireEvent.click(screen.getByRole("tab", { name: "Listing kit" }));
    expect(await screen.findByText(/Lake view\./)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Copy" })[1]);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("Just listed\n\nHello,"));
    expect(screen.getByRole("button", { name: "Open the kit's flyer (PDF)" })).toBeInTheDocument();
    view.unmount();

    state.results[A + "kit"] = { ok: true, making: false, posts: [], email: null, flyer: null };
    show();
    fireEvent.click(screen.getByRole("tab", { name: "Listing kit" }));
    expect(await screen.findByText(/There is none for this film yet/)).toBeInTheDocument();
  });
});

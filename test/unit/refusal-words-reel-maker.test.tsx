import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReelMaker } from "@/components/dashboard/property-reel-maker";
import { REFUSAL_SHAPES, ROLE_WORDS } from "../fixtures/refusal-shapes";

/**
 * Reel maker: a refusal's own words reach the agent however the backend sends them; a failure in the browser keeps the
 * sentence it always had. Only the free look at the shots is tried here: nothing is made, nothing is spent.
 */
const state = vi.hoisted(() => ({ error: null as Error | null }));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useAction: () => async () => {
    throw state.error;
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.error = null;
});

const FALLBACK = "The video maker could not be reached. Try again in a moment.";
const data = {
  property: { _id: "p1", listPrice: 400000 },
  video: { connected: true, filmUrl: "https://video.test/film.mp4", reels: [] },
  agent: {},
} as never;
const open = () => render(<ReelMaker data={data} canEdit purpose="inform" occasion="just_listed" note="" showPrice />);

describe("reel maker: a refused look at the shots says the server's words", () => {
  it.each(REFUSAL_SHAPES)("$shape", async ({ error, shown }) => {
    state.error = error(ROLE_WORDS);
    open();
    expect((await screen.findByRole("alert")).textContent).toBe(shown === "words" ? ROLE_WORDS : FALLBACK);
  });

  it("a failure in the browser (no answer from the server) keeps the sentence it always had", async () => {
    state.error = new TypeError("Failed to fetch");
    open();
    expect((await screen.findByRole("alert")).textContent).toBe(FALLBACK);
  });
});

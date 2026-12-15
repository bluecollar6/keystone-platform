import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { SocialSection } from "@/components/dashboard/property-social-posts";
import { REFUSAL_SHAPES, ROLE_WORDS } from "../fixtures/refusal-shapes";

/**
 * Social posts: a refusal's own words reach the agent however the backend sends them; a failure in the browser keeps
 * the sentence it always had. Only the free save of the agent's own words is tried here: nothing is written, nothing spent.
 */
const state = vi.hoisted(() => ({ error: null as Error | null }));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => {
  const call = () => async () => {
    throw state.error;
  };
  return { useMutation: call, useAction: call };
});
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) =>
    getFunctionName(ref) === "propertySocial:forProperty"
      ? {
          choices: { tone: "plain", length: "medium", showPrice: true, emoji: false },
          reviseEstimateUsd: 0.01,
          posts: [{ occasion: "just_listed", platform: "facebook", text: "Just listed: 12 Palm Way.", note: null, purpose: "inform", canUndo: false, updatedAt: 1 }],
        }
      : undefined,
}));
// The picture and reel makers below the posts are not what is checked here.
vi.mock("@/components/dashboard/property-reel-maker", () => ({ ReelMaker: () => null }));
vi.mock("@/components/dashboard/property-picture-posts", () => ({ PicturePostSection: () => null }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.error = null;
});

const FALLBACK = "That did not work. Try again.";
const data = {
  property: { _id: "p1", address: "12 Palm Way" },
  assistant: { configured: true },
  video: { connected: true, filmUrl: null, reels: [] },
  agent: {},
} as never;

async function saveChangedWords() {
  render(<SocialSection data={data} canEdit stage="marketing" />);
  fireEvent.click(screen.getByRole("button", { name: "Read or change it" }));
  fireEvent.change(screen.getByLabelText("Facebook post"), { target: { value: "Just listed: 12 Palm Way, with a dock." } });
  fireEvent.click(screen.getByRole("button", { name: "Save my changes" }));
  await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
}

describe("social posts: a refused save of the agent's own words says the server's words", () => {
  it.each(REFUSAL_SHAPES)("$shape", async ({ error, shown }) => {
    state.error = error(ROLE_WORDS);
    await saveChangedWords();
    expect(toast.error).toHaveBeenCalledWith(shown === "words" ? ROLE_WORDS : FALLBACK);
  });

  it("a failure in the browser (no answer from the server) keeps the sentence it always had", async () => {
    state.error = new TypeError("Failed to fetch");
    await saveChangedWords();
    expect(toast.error).toHaveBeenCalledWith(FALLBACK);
  });
});

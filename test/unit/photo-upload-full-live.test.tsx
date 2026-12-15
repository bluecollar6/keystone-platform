import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { MAX_PHOTOS_PER_PROPERTY } from "../../convex/lib/propertyStages";
import { REFUSAL_SHAPES } from "../fixtures/refusal-shapes";

/**
 * The house filled in another tab before this upload asked for an address (generatePhotoUploadUrl). However the backend
 * sends that refusal, the upload says the property is full, not to try again.
 */
const state = vi.hoisted(() => ({ refusal: null as Error | null, attached: 0 }));

vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) =>
    getFunctionName(ref) === "properties:addPhotos"
      ? async (args: { storageIds: string[] }) => {
          state.attached += args.storageIds.length;
          return { added: args.storageIds.length, rejected: [] };
        }
      : async () => {
          if (state.refusal) throw state.refusal;
          return "https://upload.test/u";
        },
}));
vi.mock("@/lib/image-resize", () => ({ makeSmallCopy: async () => null }));

beforeEach(() => {
  vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => ({ storageId: "st-1" }) }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  state.refusal = null;
  state.attached = 0;
});

const photos = (count: number) => Array.from({ length: count }, (_, i) => new File([new Uint8Array(10)], `p${i + 1}.jpg`, { type: "image/jpeg" }));

async function upload() {
  const { usePhotoUpload } = await import("@/hooks/use-photo-upload");
  const { result } = renderHook(() => usePhotoUpload());
  let answer!: Awaited<ReturnType<typeof result.current>>;
  await act(async () => {
    answer = await result.current("p1" as never, photos(3), 3, () => {});
  });
  return answer;
}

const FULL = `Only ${MAX_PHOTOS_PER_PROPERTY} photos fit on one property`;

describe("a house that filled before the upload", () => {
  it.each(REFUSAL_SHAPES)("$shape", async ({ error, shown }) => {
    state.refusal = error(`A property holds up to ${MAX_PHOTOS_PER_PROPERTY} photos`);
    expect(await upload()).toEqual({ added: 0, problems: [shown === "words" ? FULL : "The upload stopped. Try again."] });
    expect(state.attached).toBe(0);
  });

  it("another refusal still says the upload stopped", async () => {
    state.refusal = REFUSAL_SHAPES[2].error("Property not found");
    expect(await upload()).toEqual({ added: 0, problems: ["The upload stopped. Try again."] });
  });
});

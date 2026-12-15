import { readFileSync } from "node:fs";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { MAX_PHOTOS_PER_PROPERTY, MAX_PHOTO_BYTES } from "../../convex/lib/propertyStages";

/**
 * Photos are attached five at a time as they upload (A11), so a tab closed part-way keeps what went in. For an upload
 * that is not interrupted, nothing the agent sees may differ from the single attach at the end that came before: the
 * same result, the same order on the property, so the same messages.
 */

/** A stand-in for the backend: storage, and addPhotos as convex/properties.ts does it (room, claims, positions). */
function backend(start = 0) {
  const stored = new Map<string, { type: string; size: number }>();
  const photos: { storageId: string; smallStorageId?: string; position: number }[] = Array.from({ length: start }, (_, i) => ({
    storageId: `old-${i}`,
    position: i,
  }));
  let next = 0;
  let inFlight = 0;
  let mostAtOnce = 0;
  const attachCalls: string[][] = [];
  return {
    photos,
    attachCalls,
    mostAtOnce: () => mostAtOnce,
    failUploadOf: new Set<string>(),
    /** Files the property will refuse once attached: stored as something other than a picture. */
    notAPicture: new Set<string>(),
    stopAtAttach: null as number | null,
    async fetch(_url: string, init: RequestInit) {
      const body = init.body as File | Blob;
      if (body instanceof File && this.failUploadOf.has(body.name)) return { ok: false, json: async () => ({}) };
      const id = `st-${next++}`;
      const type = body instanceof File && this.notAPicture.has(body.name) ? "text/plain" : (init.headers as Record<string, string>)["Content-Type"];
      stored.set(id, { type, size: body.size });
      return { ok: true, json: async () => ({ storageId: id }) };
    },
    async generatePhotoUploadUrl() {
      if (photos.length >= MAX_PHOTOS_PER_PROPERTY) throw new Error(`A property holds up to ${MAX_PHOTOS_PER_PROPERTY} photos`);
      return "https://upload.test/u";
    },
    async addPhotos(args: { storageIds: string[]; smallStorageIds?: (string | null)[] }) {
      inFlight++;
      mostAtOnce = Math.max(mostAtOnce, inFlight);
      try {
        await Promise.resolve();
        if (this.stopAtAttach !== null && attachCalls.length === this.stopAtAttach) throw new Error("connection lost");
        attachCalls.push([...args.storageIds]);
        const rejected: string[] = [];
        let added = 0;
        let position = photos.length ? Math.max(...photos.map((photo) => photo.position)) + 1 : 0;
        for (const [index, storageId] of [...new Set(args.storageIds)].entries()) {
          const file = stored.get(storageId);
          if (photos.some((photo) => photo.storageId === storageId)) {
            rejected.push("A file was already attached to a property");
            continue;
          }
          let reason: string | null = null;
          if (!file) reason = "A file did not finish uploading";
          else if (!file.type.startsWith("image/")) reason = "Only image files can be added";
          else if (photos.length >= MAX_PHOTOS_PER_PROPERTY) reason = `Only ${MAX_PHOTOS_PER_PROPERTY} photos fit on one property`;
          if (reason) {
            rejected.push(reason);
            continue;
          }
          photos.push({ storageId, smallStorageId: args.smallStorageIds?.[index] ?? undefined, position: position++ });
          added++;
        }
        return { added, rejected };
      } finally {
        inFlight--;
      }
    },
  };
}

let server = backend();
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    return (args: never) =>
      name === "properties:addPhotos" ? server.addPhotos(args) : server.generatePhotoUploadUrl();
  },
}));
// A reduced copy for every other photo, so the copies must stay paired with their own photo across batches.
vi.mock("@/lib/image-resize", () => ({
  makeSmallCopy: async (file: File) => (/[02468]\.jpg$/.test(file.name) ? new Blob(["s"], { type: "image/jpeg" }) : null),
}));
beforeEach(() => {
  server = backend();
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => server.fetch(url, init));
});
afterEach(() => vi.unstubAllGlobals());

const photo = (name: string, type = "image/jpeg") => new File([new Uint8Array(10)], name, { type });
const photos = (count: number) => Array.from({ length: count }, (_, i) => photo(`p${i + 1}.jpg`));

/** The single attach at the end, exactly as src/hooks/use-photo-upload.ts did it before batches. */
async function singleAttach(propertyId: string, files: File[], room: number, onProgress: (message: string) => void) {
  const { makeSmallCopy } = await import("@/lib/image-resize");
  const problems: string[] = [];
  const usable = files.filter((file) => {
    if (!file.type.startsWith("image/")) problems.push(`${file.name} is not an image.`);
    else if (file.size > MAX_PHOTO_BYTES) problems.push(`${file.name} is larger than 25 MB.`);
    else return true;
    return false;
  });
  if (usable.length > room) {
    problems.push(`Only ${room} more ${room === 1 ? "photo fits" : "photos fit"} on this property.`);
    usable.length = Math.max(room, 0);
  }
  const storageIds: string[] = [];
  const smallStorageIds: (string | null)[] = [];
  const store = async (body: Blob, type: string): Promise<string | null> => {
    const url = await server.generatePhotoUploadUrl();
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": type }, body });
    if (!response.ok) return null;
    return ((await response.json()) as { storageId: string }).storageId;
  };
  let added = 0;
  try {
    for (const [index, file] of usable.entries()) {
      onProgress(`Uploading ${index + 1} of ${usable.length}…`);
      const storageId = await store(file, file.type);
      if (!storageId) {
        problems.push(`${file.name} did not upload.`);
        continue;
      }
      const small = await makeSmallCopy(file);
      storageIds.push(storageId);
      smallStorageIds.push(small ? await store(small, "image/jpeg").catch(() => null) : null);
    }
    if (storageIds.length > 0) {
      const result = await server.addPhotos({ storageIds, smallStorageIds });
      problems.push(...result.rejected);
      added = result.added;
    }
  } catch {
    problems.push("The upload stopped. Try again.");
  }
  void propertyId;
  return { added, problems: [...new Set(problems)] };
}

async function batched(files: File[], room: number, onProgress: (message: string) => void = () => {}) {
  const { usePhotoUpload } = await import("@/hooks/use-photo-upload");
  const { result } = renderHook(() => usePhotoUpload());
  let answer!: Awaited<ReturnType<typeof result.current>>;
  await act(async () => {
    answer = await result.current("p1" as never, files, room, onProgress);
  });
  return answer;
}

/** Runs one way of uploading on a fresh backend, and says what the agent would end up with. */
async function outcome(way: "single" | "batched", files: () => File[], setUp: (b: ReturnType<typeof backend>) => void = () => {}, room = MAX_PHOTOS_PER_PROPERTY) {
  server = backend();
  setUp(server);
  const progress: string[] = [];
  const result = way === "single" ? await singleAttach("p1", files(), room, (m) => progress.push(m)) : await batched(files(), room, (m) => progress.push(m));
  // Storage ids are numbered in upload order, the same in both ways, so the final order can be compared directly.
  return { result, order: [...server.photos].sort((a, b) => a.position - b.position).map((p) => [p.storageId, p.smallStorageId ?? null]), progress };
}

describe("an upload that is not interrupted is the same as the single attach at the end", () => {
  it.each([
    ["one photo", () => photos(1), undefined, undefined],
    ["exactly five", () => photos(5), undefined, undefined],
    ["seven", () => photos(7), undefined, undefined],
    ["sixty", () => photos(60), undefined, undefined],
    ["more than there is room for", () => photos(12), undefined, 9],
    ["one not a picture, one too big, one that does not upload", () => [
      ...photos(6),
      photo("notes.pdf", "application/pdf"),
      new File([new Uint8Array(MAX_PHOTO_BYTES + 1)], "huge.jpg", { type: "image/jpeg" }),
    ], (b: ReturnType<typeof backend>) => b.failUploadOf.add("p3.jpg"), undefined],
    // p6 has a reduced copy, and its refusal comes back from the second attach.
    ["a photo the property refuses in a later batch", () => photos(9), (b: ReturnType<typeof backend>) => b.notAPicture.add("p6.jpg"), undefined],
  ])("%s: the same result, order, reduced copies and progress words", async (_name, files, setUp, room) => {
    const before = await outcome("single", files, setUp, room);
    const now = await outcome("batched", files, setUp, room);
    expect(now).toEqual(before);
  });
});

describe("photos are attached as they upload", () => {
  it("five at a time, in order, one attach at a time", async () => {
    await batched(photos(12), MAX_PHOTOS_PER_PROPERTY);
    expect(server.attachCalls.map((call) => call.length)).toEqual([5, 5, 2]);
    expect(server.mostAtOnce()).toBe(1);
    expect(server.photos.map((p) => p.position)).toEqual([...Array(12).keys()]);
  });

  it("the next photo is not uploaded until the batch before it is attached", async () => {
    const order: string[] = [];
    const fetchBefore = server.fetch.bind(server);
    server.fetch = async (url, init) => {
      if (init.body instanceof File) order.push(`upload ${init.body.name}`);
      return fetchBefore(url, init);
    };
    const attachBefore = server.addPhotos.bind(server);
    server.addPhotos = async (args) => {
      order.push(`attach ${args.storageIds.length}`);
      return attachBefore(args);
    };
    await batched(photos(7), MAX_PHOTOS_PER_PROPERTY);
    expect(order).toEqual(["upload p1.jpg", "upload p2.jpg", "upload p3.jpg", "upload p4.jpg", "upload p5.jpg", "attach 5", "upload p6.jpg", "upload p7.jpg", "attach 2"]);
  });

  it("when the connection drops part-way, the photos already attached stay, and it says the upload stopped", async () => {
    server.stopAtAttach = 2;
    const result = await batched(photos(14), MAX_PHOTOS_PER_PROPERTY);
    expect(server.photos).toHaveLength(10);
    expect(result).toEqual({ added: 10, problems: ["The upload stopped. Try again."] });
  });

  it("once the property is full (another tab added photos meanwhile), it uploads nothing more", async () => {
    server = backend(MAX_PHOTOS_PER_PROPERTY - 3);
    const uploads: string[] = [];
    const fetchBefore = server.fetch.bind(server);
    server.fetch = async (url, init) => {
      if (init.body instanceof File) uploads.push(init.body.name);
      return fetchBefore(url, init);
    };
    // This page still thinks there is room for 20.
    const result = await batched(photos(20), 20);
    expect(server.photos).toHaveLength(MAX_PHOTOS_PER_PROPERTY);
    expect(uploads).toEqual(["p1.jpg", "p2.jpg", "p3.jpg", "p4.jpg", "p5.jpg"]);
    expect(result).toEqual({ added: 3, problems: [`Only ${MAX_PHOTOS_PER_PROPERTY} photos fit on one property`] });
  });

  it("when a colleague fills the house between batches, it says the property is full, as before", async () => {
    server = backend(50);
    const attach = server.addPhotos.bind(server);
    server.addPhotos = async (args) => {
      const answer = await attach(args);
      // Someone else adds 5 right after the first batch: the house is now full.
      if (server.attachCalls.length === 1) for (let i = 0; i < 5; i++) server.photos.push({ storageId: `theirs-${i}`, position: 100 + i });
      return answer;
    };
    expect(await batched(photos(10), 10)).toEqual({ added: 5, problems: [`Only ${MAX_PHOTOS_PER_PROPERTY} photos fit on one property`] });
  });

  it("DELIBERATE CHANGE from before batches: a house already full when the upload starts says it is full, not to try again", async () => {
    // This page still thinks there is room; the house filled in another tab. Before, this said "The upload stopped. Try again."
    server = backend(MAX_PHOTOS_PER_PROPERTY);
    expect(await singleAttach("p1", photos(3), 3, () => {})).toEqual({ added: 0, problems: ["The upload stopped. Try again."] });
    server = backend(MAX_PHOTOS_PER_PROPERTY);
    expect(await batched(photos(3), 3)).toEqual({ added: 0, problems: [`Only ${MAX_PHOTOS_PER_PROPERTY} photos fit on one property`] });
  });

  it("a real drop still says to try again", async () => {
    server.fetch = async () => {
      throw new TypeError("Failed to fetch");
    };
    expect(await batched(photos(3), MAX_PHOTOS_PER_PROPERTY)).toEqual({ added: 0, problems: ["The upload stopped. Try again."] });
  });

  it("says, for the property, that an upload is running, whichever screen asks, until it ends, fails or stops", async () => {
    const { usePhotoUpload, useUploadProgress } = await import("@/hooks/use-photo-upload");
    const watching = renderHook(() => useUploadProgress("p1" as never));
    const other = renderHook(() => useUploadProgress("p2" as never));
    let finish!: () => void;
    const held = new Promise<void>((resolve) => (finish = resolve));
    const fetchBefore = server.fetch.bind(server);
    server.fetch = async (url, init) => {
      await held;
      return fetchBefore(url, init);
    };
    const { result } = renderHook(() => usePhotoUpload());
    let running!: Promise<unknown>;
    act(() => {
      running = result.current("p1" as never, photos(2), MAX_PHOTOS_PER_PROPERTY, () => {});
    });
    expect(watching.result.current).toBe("Uploading 1 of 2…");
    expect(other.result.current).toBeNull();
    await act(async () => {
      finish();
      await running;
    });
    expect(watching.result.current).toBeNull();

    // A drop, and an upload that stops on a refusal, end it too.
    server.fetch = async () => {
      throw new TypeError("Failed to fetch");
    };
    await act(async () => {
      await result.current("p1" as never, photos(2), MAX_PHOTOS_PER_PROPERTY, () => {});
    });
    expect(watching.result.current).toBeNull();
    server.generatePhotoUploadUrl = async () => {
      throw new Error("A property holds up to 60 photos");
    };
    await act(async () => {
      await result.current("p1" as never, photos(2), MAX_PHOTOS_PER_PROPERTY, () => {});
    });
    expect(watching.result.current).toBeNull();
  });

  it("goes on attaching when the screen that started it is left within the app", async () => {
    const { usePhotoUpload } = await import("@/hooks/use-photo-upload");
    const { result, unmount } = renderHook(() => usePhotoUpload());
    const running = result.current("p1" as never, photos(11), MAX_PHOTOS_PER_PROPERTY, () => {});
    unmount();
    await act(async () => {
      expect(await running).toEqual({ added: 11, problems: [] });
    });
    expect(server.attachCalls.map((call) => call.length)).toEqual([5, 5, 1]);
  });

  it("knows the backend's words for a full property", () => {
    const source = readFileSync("convex/properties.ts", "utf8");
    expect(source).toContain("reason = `Only ${MAX_PHOTOS_PER_PROPERTY} photos fit on one property`");
    // Refused before the upload, when the house filled meanwhile.
    expect(source).toContain("throw new ConvexError(`A property holds up to ${MAX_PHOTOS_PER_PROPERTY} photos`)");
  });
});

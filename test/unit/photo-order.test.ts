import { describe, expect, it } from "vitest";
import {
  PHOTO_GROUPS,
  groupOf,
  savedPhotoOrder,
  usualPhotoOrder,
  videoBlocksOrder,
  walkthroughOrder,
} from "../../convex/lib/photoOrder";
import type { Doc } from "../../convex/_generated/dataModel";

const ext = true;
const int = false;
const TABLE: [string, boolean, string][] = [
  ["front exterior", ext, "front"], ["exterior", ext, "front"], ["street view", ext, "front"], ["front porch", ext, "front"],
  ["rear exterior", ext, "outside"], ["backyard", ext, "outside"], ["pool and lanai", ext, "outside"],
  ["screened lanai", int, "outside"], ["side yard", ext, "outside"], ["outdoor kitchen", ext, "outside"],
  ["aerial view", ext, "air"], ["community pool", ext, "air"], ["floor plan", int, "air"],
  ["foyer", int, "entry"], ["staircase", int, "entry"],
  ["living room with pool view", int, "living"], ["great room", int, "living"], ["Florida room", int, "living"],
  ["KITCHEN", int, "kitchen"], ["kitchen and breakfast nook", int, "kitchen"],
  ["dining room", int, "dining"], ["breakfast nook", int, "dining"],
  ["master bathroom", int, "primary"], ["primary walk-in closet", int, "primary"],
  ["guest bedroom", int, "bedrooms"], ["hall bathroom", int, "bedrooms"], ["powder room", int, "bedrooms"],
  ["home office", int, "extras"], ["laundry room", int, "extras"], ["garage", int, "extras"], ["fireplace detail", int, "extras"],
  // Front views that name a side, or say "view", are still the front.
  ["Front and side exterior", ext, "front"], ["Front side of house", ext, "front"], ["Front exterior, side angle", ext, "front"],
  ["Side view of front exterior", ext, "front"], ["Exterior view", ext, "front"], ["Exterior view of home", ext, "front"],
  ["Twilight view of the home", ext, "front"], ["Façade", ext, "front"],
  // A bare view goes to the outside default; a named view keeps its own word.
  ["view", ext, "outside"], ["water view", ext, "outside"], ["canal view", ext, "outside"],
  ["Owner\u2019s suite", int, "primary"], ["Owner\u2018s bedroom", int, "primary"],
  ["kids' room", int, "bedrooms"], ["children's bedroom", int, "bedrooms"], ["bunk room", int, "bedrooms"],
  ["game room with pool table", int, "extras"], ["billiard room", int, "extras"],
];

describe("photo groups", () => {
  it.each(TABLE)("%s (outside: %s) is %s", (roomType, isExterior, group) => {
    expect(groupOf({ roomType, isExterior })).toBe(group);
  });
});

describe("the usual order", () => {
  it("is always all ten groups, once each, in the saved order then the standard one", () => {
    expect(usualPhotoOrder()).toEqual([...PHOTO_GROUPS]);
    expect(usualPhotoOrder(null)).toEqual([...PHOTO_GROUPS]);
    const order = usualPhotoOrder(["kitchen", "outside", "kitchen", "nonsense"]);
    expect(order.slice(0, 3)).toEqual(["kitchen", "outside", "front"]);
    expect(order).toHaveLength(10);
    expect(new Set(order).size).toBe(10);
  });

  it("is stored only when it differs from the standard order", () => {
    expect(savedPhotoOrder([...PHOTO_GROUPS])).toBeUndefined();
    expect(savedPhotoOrder([])).toBeUndefined();
    expect(savedPhotoOrder(["front"])).toBeUndefined();
    expect(savedPhotoOrder(["outside"])?.[0]).toBe("outside");
    expect(savedPhotoOrder([...Array(60).fill("front"), "air"])).toBeUndefined();
  });
});

describe("walkthrough order", () => {
  const photo = (id: string, roomType?: string, isExterior = false) => ({ _id: id, reading: roomType ? { roomType, isExterior } : undefined });
  const photos = [
    photo("pool", "pool", true), photo("k1", "kitchen"), photo("unread1"), photo("front", "front exterior", true),
    photo("k2", "kitchen"), photo("air", "aerial view", true), photo("unread2"), photo("bed", "guest bedroom"),
  ];

  it("sorts by group, keeps each group's order, and puts unread photos last in their order", () => {
    expect(walkthroughOrder(photos, PHOTO_GROUPS, false).map((p) => p._id)).toEqual([
      "front", "k1", "k2", "bed", "pool", "air", "unread1", "unread2",
    ]);
  });

  it("follows the agent's own order", () => {
    const order = usualPhotoOrder(["kitchen", "outside"]);
    expect(walkthroughOrder(photos, order, false).map((p) => p._id).slice(0, 4)).toEqual(["k1", "k2", "pool", "front"]);
  });

  it("can keep the cover first", () => {
    expect(walkthroughOrder(photos, PHOTO_GROUPS, true).map((p) => p._id)).toEqual([
      "pool", "front", "k1", "k2", "bed", "air", "unread1", "unread2",
    ]);
    expect(walkthroughOrder([], PHOTO_GROUPS, true)).toEqual([]);
  });
});

describe("when the promo video keeps the order", () => {
  const video = (state: string, photosSent: number, photosTotal: number) =>
    ({ slug: "s", state, phase: "sending", run: 1, photosTotal, photosSent, photosAdded: 0 }) as unknown as Doc<"properties">["video"];

  it("blocks only while photos are being sent, or a send stopped part way", () => {
    expect(videoBlocksOrder(undefined)).toBeNull();
    expect(videoBlocksOrder(video("sending", 2, 8))).toBe(
      "These photos are being sent to the video maker in the order they are in, so walkthrough order has to wait until they have all gone. Please do not move or remove photos until then.",
    );
    expect(videoBlocksOrder(video("stopped", 3, 8))).toBe(
      "The promo video stopped part way through sending these photos, so walkthrough order is not offered: their order is being kept for it.",
    );
    for (const state of ["stopped", "planning", "planned", "making", "ready"]) {
      expect(videoBlocksOrder(video(state, 8, 8))).toBeNull();
    }
  });
});

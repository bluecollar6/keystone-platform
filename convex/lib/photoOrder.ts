import type { Doc } from "../_generated/dataModel";

// Walkthrough order for a property's photos, from the readings already stored:
// the way a buyer walks through a house. Free: nothing is read again. No Convex
// runtime imports, so the browser can use these too.

export const PHOTO_GROUPS = ["front", "entry", "living", "kitchen", "dining", "primary", "bedrooms", "extras", "outside", "air"] as const;
export type PhotoGroup = (typeof PHOTO_GROUPS)[number];

export const PHOTO_GROUP_LABELS: Record<PhotoGroup, string> = {
  front: "Front of the home",
  entry: "Entry and hallways",
  living: "Living and family rooms",
  kitchen: "Kitchen",
  dining: "Dining",
  primary: "Primary bedroom and bath",
  bedrooms: "Other bedrooms and baths",
  extras: "Office, laundry, garage and other rooms",
  outside: "Back of the home, pool and water",
  air: "Aerial views, community and floor plans",
};

const AIR = /aerial|drone|bird'?s[- ]eye|overhead|community|neighbou?rhood|subdivision|clubhouse|amenit|golf|tennis|pickleball|marina|gated entr|gatehouse|floor ?plan|site plan|survey|\bmap\b/;
const FRONT_WORD = /\bfront\b|fa[cç]ade/;
const BACK = /\b(rear|back|side)/;
const FRONT = /street|curb|driveway|entrance|entry/;
/** Outdoor living and water, without "view" or "sunset": outside, those words say nothing about which side. */
const OUTSIDE_EXTERIOR = /pool|lanai|patio|deck|porch|veranda|terrace|balcony|yard|garden|lawn|dock|boat|lift|canal|water|lake|river|\bbay\b|gulf|ocean|beach|sea ?wall|\bspa\b|hot tub|fire ?pit|outdoor|summer kitchen|cabana|gazebo|pergola/;
const OUTSIDE = new RegExp(`${OUTSIDE_EXTERIOR.source}|view|sunset`);
const EXTERIOR = /exterior|house|home|garage|building|dusk|twilight/;

/**
 * Which group a read photo belongs to. The room label is free text, so this
 * works on its words, after splitting inside from outside. An odd label lands
 * in a sensible catch-all; the agent can correct the room or move the photo.
 */
export function groupOf(reading: { roomType: string; isExterior: boolean }): PhotoGroup {
  // Curly apostrophes as typed on a phone or written by the model ("Owner’s suite") count as straight ones.
  const room = reading.roomType.toLowerCase().replace(/[\u2018\u2019]/g, "'");
  if (reading.isExterior) {
    if (AIR.test(room)) return "air";
    if (FRONT_WORD.test(room)) return "front";
    if (BACK.test(room)) return "outside";
    if (FRONT.test(room)) return "front";
    if (OUTSIDE_EXTERIOR.test(room)) return "outside";
    if (EXTERIOR.test(room)) return "front";
    return "outside";
  }
  if (/primary|master|owner'?s|main bedroom|main suite/.test(room)) return "primary";
  if (/outdoor|summer kitchen/.test(room)) return "outside";
  if (/kitchen|pantry|butler/.test(room)) return "kitchen";
  if (/living|great room|family room|sitting room|lounge|parlou?r|sun ?room|florida room|\brec(reation)? room/.test(room)) return "living";
  if (/dining|breakfast|nook/.test(room)) return "dining";
  if (/bed|bath|powder|guest|nursery|suite|shower|toilet|kid|child|bunk/.test(room)) return "bedrooms";
  if (/foyer|entry|entrance|hall|corridor|stair|landing|mudroom|vestibule/.test(room)) return "entry";
  if (/pool table|billiard/.test(room)) return "extras";
  if (OUTSIDE.test(room)) return "outside";
  if (AIR.test(room)) return "air";
  return "extras";
}

/** A saved order made whole: known groups once each, then any missing ones in the standard order. Always all ten. */
export function usualPhotoOrder(saved?: readonly string[] | null): PhotoGroup[] {
  const order: PhotoGroup[] = [];
  for (const key of saved ?? []) {
    if ((PHOTO_GROUPS as readonly string[]).includes(key) && !order.includes(key as PhotoGroup)) order.push(key as PhotoGroup);
  }
  for (const group of PHOTO_GROUPS) if (!order.includes(group)) order.push(group);
  return order;
}

/** What to store for an order the agent saved: undefined when it is just the standard order. */
export function savedPhotoOrder(given: readonly string[]): PhotoGroup[] | undefined {
  const order = usualPhotoOrder(given.slice(0, 50));
  return order.every((group, index) => group === PHOTO_GROUPS[index]) ? undefined : order;
}

/**
 * The photos in walkthrough order: by group in `order`, photos not read yet
 * last, and photos of the same group (and the unread ones) keeping their
 * current order. With `keepCover`, the first photo stays first.
 */
export function walkthroughOrder<T extends { _id: string; reading?: { roomType: string; isExterior: boolean } | null }>(
  photos: readonly T[],
  order: readonly PhotoGroup[],
  keepCover: boolean,
): T[] {
  const ranked = (keepCover ? photos.slice(1) : photos).map((photo, index) => ({
    photo,
    index,
    rank: photo.reading ? order.indexOf(groupOf(photo.reading)) : order.length,
  }));
  ranked.sort((a, b) => a.rank - b.rank || a.index - b.index);
  const sorted = ranked.map((item) => item.photo);
  return keepCover && photos.length ? [photos[0], ...sorted] : sorted;
}

/**
 * Why the photos' order cannot change now, because of the promo video, or null.
 * The video reads photos by position only while it is sending them (and
 * resumes from there after a stop); afterwards it keeps its own list.
 */
export function videoBlocksOrder(video: Doc<"properties">["video"]): string | null {
  if (!video) return null;
  if (video.state === "sending") {
    return "These photos are being sent to the video maker in the order they are in, so walkthrough order has to wait until they have all gone. Please do not move or remove photos until then.";
  }
  if (video.photosSent < video.photosTotal) {
    return "The promo video stopped part way through sending these photos, so walkthrough order is not offered: their order is being kept for it.";
  }
  return null;
}

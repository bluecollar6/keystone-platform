// What Personalize's Save stores, from what it is sent: the one cleaning, used by personalize.save and by the form
// (which compares the changes it keeps in the tab on the same cleaning, so a Save's own trimming is never taken for
// a save made elsewhere). No Convex imports beyond types, so the browser can use it too.

import { TEAM_MAX, cleanTeamPeople, type TeamPerson } from "./agentTeam";
import type { FontStyle, PostLayout } from "./look";
import { savedPhotoOrder, type PhotoGroup } from "./photoOrder";
import { USUAL_MAX } from "./usualProperty";

/** Trimmed and capped; undefined when nothing is left. */
export const personalizeText = (value: string | undefined, max: number) => {
  const clean = value?.trim().slice(0, max);
  return clean ? clean : undefined;
};

export type PersonalizeSent = {
  name?: string;
  phone?: string;
  email?: string;
  brokerageName?: string;
  licenseNumber?: string;
  website?: string;
  title?: string;
  officePhone?: string;
  officeAddress?: string;
  accentColor?: string;
  secondColor?: string | null;
  fontStyle?: FontStyle;
  postLayout?: PostLayout;
  flyerShowPrice?: boolean;
  flyerSmallPrint?: string;
  writingStyle?: "plain" | "warm" | "luxury" | null;
  descriptionLength?: "short" | "medium" | "long";
  closingLine?: string;
  avoidWords?: string[];
  hashtags?: string;
  colorsChosen?: boolean;
  teamName?: string;
  teamMembers?: TeamPerson[];
  usualCity?: string;
  usualState?: string;
  usualPropertyType?: string;
  photoOrder?: PhotoGroup[];
};

/**
 * The values Save writes for what it is sent (not `updatedAt`). The whole form is saved each time, so a field left
 * blank is cleared. The team and the usual new-property values are the exception: touched only when given (given
 * but blank clears them), so callers that leave them out never change them. Checks that refuse a Save (a colour or
 * website that is not one) stay in the mutation.
 */
export function storedPersonalize(args: PersonalizeSent) {
  const avoid = [...new Set((args.avoidWords ?? []).map((word) => word.trim().slice(0, 60)).filter(Boolean))].slice(0, 30);
  return {
    name: personalizeText(args.name, 120),
    phone: personalizeText(args.phone, 40),
    email: personalizeText(args.email, 200),
    brokerageName: personalizeText(args.brokerageName, 120),
    licenseNumber: personalizeText(args.licenseNumber, 60),
    website: personalizeText(args.website, 200),
    title: personalizeText(args.title, 60),
    officePhone: personalizeText(args.officePhone, 40),
    officeAddress: personalizeText(args.officeAddress, 200),
    accentColor: args.accentColor?.toLowerCase(),
    secondColor: args.secondColor?.toLowerCase(),
    fontStyle: args.fontStyle,
    postLayout: args.postLayout,
    flyerShowPrice: args.flyerShowPrice,
    flyerSmallPrint: personalizeText(args.flyerSmallPrint, 300),
    writingStyle: args.writingStyle ?? undefined,
    descriptionLength: args.descriptionLength,
    closingLine: personalizeText(args.closingLine, 160),
    avoidWords: avoid.length ? avoid : undefined,
    hashtags: personalizeText(args.hashtags, 300),
    ...(args.colorsChosen ? { colorsChosen: true } : {}),
    ...(args.teamName !== undefined ? { teamName: personalizeText(args.teamName, TEAM_MAX.teamName) } : {}),
    ...(args.teamMembers !== undefined ? { teamMembers: cleanTeamPeople(args.teamMembers) } : {}),
    // The same caps properties.create enforces, so a usual value can never make Add property refuse.
    ...(args.usualCity !== undefined ? { usualCity: personalizeText(args.usualCity, USUAL_MAX.city) } : {}),
    ...(args.usualState !== undefined ? { usualState: personalizeText(args.usualState, USUAL_MAX.state) } : {}),
    ...(args.usualPropertyType !== undefined ? { usualPropertyType: personalizeText(args.usualPropertyType, USUAL_MAX.propertyType) } : {}),
    ...(args.photoOrder !== undefined ? { photoOrder: savedPhotoOrder(args.photoOrder) } : {}),
  };
}

/**
 * The details Personalize shows from elsewhere when none is saved (the person's own record, the sign-in, the
 * workspace): one cleared and saved comes back filled, so a cleared one cannot tell a save made elsewhere.
 */
export const FILLED_WHEN_EMPTY = ["name", "phone", "email", "brokerageName", "licenseNumber"] as const;

/**
 * Whether two saved copies (each `storedPersonalize` of what the form had as saved) are the same save: every value
 * alike, except one of FILLED_WHEN_EMPTY that was empty in the earlier copy, which may now show anything. Photo
 * orders are compared made whole, so an order kept before a photo group was added is still the same one.
 */
export function samePersonalizeCopy(earlier: Record<string, unknown>, now: Record<string, unknown>): boolean {
  const keys = new Set([...Object.keys(earlier), ...Object.keys(now)]);
  for (const key of keys) {
    if (earlier[key] === undefined && (FILLED_WHEN_EMPTY as readonly string[]).includes(key)) continue;
    if (!sameStoredValue(key, earlier[key], now[key])) return false;
  }
  return true;
}

/** One stored value against another, exactly (a photo order made whole first). */
export function sameStoredValue(key: string, one: unknown, other: unknown): boolean {
  const whole = (order: unknown) => savedPhotoOrder(Array.isArray(order) ? order.filter((group) => typeof group === "string") : []);
  const [a, b] = key === "photoOrder" ? [whole(one), whole(other)] : [one, other];
  return JSON.stringify(a) === JSON.stringify(b);
}

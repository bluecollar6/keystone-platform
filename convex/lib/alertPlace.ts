import { v, type Infer } from "convex/values";

/**
 * The screen a notice names, for the Notifications screen to show as a button ("Open Settings"). A fixed list of
 * in-app places, never an address: the screen maps each one to its own link and words.
 */
export const alertPlaceValidator = v.union(
  v.literal("mailing_address"), // Settings, where the mailing address for emails is typed
  v.literal("campaigns"),
  v.literal("templates"),
  v.literal("contact_tags"), // Settings → Contact tags
);
export type AlertPlace = Infer<typeof alertPlaceValidator>;

/**
 * A notice that is out of sight once the agent has fixed its cause, though it stays stored (alerts.list):
 * "mailing_address" while the workspace's mailing address is filled in. Emptied again, the notice is true again.
 */
export const alertKindValidator = v.literal("mailing_address");
export type AlertKind = Infer<typeof alertKindValidator>;

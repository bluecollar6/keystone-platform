import { v } from "convex/values";
import { query } from "./_generated/server";
import { openHouseOf } from "./openHouseSignIn";

/**
 * What the first online sign-in page (src/app/(portal)/portal/open-house/[code], hidden) reads. Signing in itself is
 * openHouseSignIn.ts; this goes with that page when the new one, which reads openHouseSignIn.page, takes its place.
 */
export const getRegistrationContext = query({
  args: { code: v.string() },
  handler: async (ctx, args) => {
    const found = await openHouseOf(ctx, args.code);
    return found && { organizationId: found.org._id, propertyAddress: found.property.address };
  },
});

import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import { MAILING_ADDRESS_MAX } from "../lib/marketingReady";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/** The mailing address that is too long is refused with a ConvexError carrying its words, so they reach a live screen. */

async function setup() {
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a", ownerId: "user_owner" });
  return { t, org, owner: t.withIdentity(makeIdentity("org_a", "user_owner")) };
}

describe("the mailing address", () => {
  it("too long: refused in its own words, and what was there stays", async () => {
    const { t, org, owner } = await setup();
    const before = (await t.run((ctx) => ctx.db.get(org)))?.physicalAddress;
    const error = await owner
      .mutation(api.websiteSettings.updateMailingAddress, { physicalAddress: "x".repeat(MAILING_ADDRESS_MAX + 1) })
      .then(() => null, (cause: unknown) => cause);
    expect(error).toBeInstanceOf(ConvexError);
    expect((error as ConvexError<string>).data).toBe("Keep the mailing address to 300 characters.");
    expect((await t.run((ctx) => ctx.db.get(org)))?.physicalAddress).toBe(before);
  });

  it("at the limit, and typed on lines, it is kept as before", async () => {
    const { t, org, owner } = await setup();
    await owner.mutation(api.websiteSettings.updateMailingAddress, { physicalAddress: "x".repeat(MAILING_ADDRESS_MAX) });
    expect((await t.run((ctx) => ctx.db.get(org)))?.physicalAddress).toBe("x".repeat(MAILING_ADDRESS_MAX));
    await owner.mutation(api.websiteSettings.updateMailingAddress, { physicalAddress: "123 Main St\nSuite 4\n Fort Myers, FL 33901" });
    expect((await t.run((ctx) => ctx.db.get(org)))?.physicalAddress).toBe("123 Main St, Suite 4, Fort Myers, FL 33901");
  });
});

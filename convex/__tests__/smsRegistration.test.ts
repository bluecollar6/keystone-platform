import { describe, it, expect } from "vitest";
import { api } from "../_generated/api";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

const complete = {
  businessType: "sole_proprietor" as const,
  legalName: "Jennifer Ruiz",
  street: "12 Palm Way",
  city: "Cape Coral",
  state: "fl",
  zip: "33904",
  website: "https://a.realplatform.com",
  contactFirstName: "Jennifer",
  contactLastName: "Ruiz",
  contactEmail: "Jennifer@Example.test",
  contactPhone: "(239) 555-0100",
};

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a", name: "Palm Realty" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b", name: "Gulf Homes" });
  return {
    t,
    orgA,
    orgB,
    asA: t.withIdentity(makeIdentity("org_a")),
    asB: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}

describe("texting signup", () => {
  it("starts prefilled from what is already known, with the filing text written for the agent", async () => {
    const { asA } = await setup();
    const start = await asA.query(api.smsRegistration.get, {});
    expect(start.stage).toBe("not_started");
    expect(start.canEdit).toBe(true);
    expect(start.fields).toMatchObject({
      businessType: "sole_proprietor",
      state: "FL",
      website: "https://a.realplatform.com",
      contactFirstName: "Test",
      contactLastName: "User",
      contactEmail: "test@example.com",
    });
    expect(start.filedForYou.useCase).toContain("Palm Realty");
    expect(start.filedForYou.howPeopleAgree).toContain("Reply STOP to opt out");
    expect(start.filedForYou.sampleMessages).toHaveLength(2);
  });

  it("saves a half-finished draft without checking it", async () => {
    const { asA } = await setup();
    await asA.mutation(api.smsRegistration.saveDraft, { ...complete, zip: "", contactPhone: "" });
    const draft = await asA.query(api.smsRegistration.get, {});
    expect(draft.stage).toBe("draft");
    expect(draft.fields).toMatchObject({ legalName: "Jennifer Ruiz", zip: "", state: "FL" });
  });

  it("says in plain words what is missing, and sends nothing until it is fixed", async () => {
    const { t, orgA, asA } = await setup();
    await expect(
      asA.mutation(api.smsRegistration.submit, { ...complete, zip: "339", contactPhone: "555" }),
    ).rejects.toThrow(/5-digit ZIP code.*10-digit mobile number/);
    await expect(
      asA.mutation(api.smsRegistration.submit, { ...complete, businessType: "business", legalName: "Palm Realty LLC", ein: "12-345" }),
    ).rejects.toThrow("9-digit business tax ID");
    const org = await t.run((ctx) => ctx.db.get(orgA));
    expect(org?.smsRegistration).toBeUndefined();
    expect(org?.twilio10dlcStatus).toBeUndefined();
  });

  it("marks a complete application as waiting, tidies the answers, and locks it", async () => {
    const { t, orgA, asA } = await setup();
    await asA.mutation(api.smsRegistration.submit, complete);
    const org = await t.run((ctx) => ctx.db.get(orgA));
    expect(org?.twilio10dlcStatus).toBe("pending");
    expect(org?.smsRegistration).toMatchObject({
      status: "submitted",
      state: "FL",
      contactEmail: "jennifer@example.test",
    });
    expect(org?.smsRegistration?.ein).toBeUndefined();
    expect((await asA.query(api.smsRegistration.get, {})).stage).toBe("waiting");
    await expect(asA.mutation(api.smsRegistration.saveDraft, complete)).rejects.toThrow("waiting for approval");
    await expect(asA.mutation(api.smsRegistration.submit, complete)).rejects.toThrow("waiting for approval");
  });

  it("keeps a business tax ID as digits only", async () => {
    const { t, orgA, asA } = await setup();
    await asA.mutation(api.smsRegistration.submit, {
      ...complete, businessType: "business", legalName: "Palm Realty LLC", ein: "12-3456789",
    });
    expect((await t.run((ctx) => ctx.db.get(orgA)))?.smsRegistration?.ein).toBe("123456789");
  });

  it("lets a rejected application be corrected and sent again", async () => {
    const { t, orgA, asA } = await setup();
    await asA.mutation(api.smsRegistration.submit, complete);
    await t.run(async (ctx) => {
      const org = await ctx.db.get(orgA);
      await ctx.db.patch(orgA, {
        twilio10dlcStatus: "rejected",
        smsRegistration: { ...org!.smsRegistration!, rejectionReason: "Name does not match tax records" },
      });
    });
    const rejected = await asA.query(api.smsRegistration.get, {});
    expect(rejected).toMatchObject({ stage: "rejected", rejectionReason: "Name does not match tax records" });

    await asA.mutation(api.smsRegistration.saveDraft, { ...complete, legalName: "Jennifer A Ruiz" });
    expect((await asA.query(api.smsRegistration.get, {})).stage).toBe("draft");
    await asA.mutation(api.smsRegistration.submit, { ...complete, legalName: "Jennifer A Ruiz" });
    expect((await asA.query(api.smsRegistration.get, {})).stage).toBe("waiting");
  });

  it("is refused once texting is approved", async () => {
    const { t, orgA, asA } = await setup();
    await asA.mutation(api.smsRegistration.submit, complete);
    await t.run((ctx) => ctx.db.patch(orgA, { twilio10dlcStatus: "approved" }));
    expect((await asA.query(api.smsRegistration.get, {})).stage).toBe("approved");
    await expect(asA.mutation(api.smsRegistration.saveDraft, complete)).rejects.toThrow("already approved");
  });

  it("keeps each organization's application to itself", async () => {
    const { t, orgB, asA, asB } = await setup();
    await asA.mutation(api.smsRegistration.submit, complete);
    const other = await asB.query(api.smsRegistration.get, {});
    expect(other.stage).toBe("not_started");
    expect(other.fields.legalName).toBe("");
    expect(other.fields.website).toBe("https://b.realplatform.com");
    expect((await t.run((ctx) => ctx.db.get(orgB)))?.smsRegistration).toBeUndefined();
  });

  it("only lets an owner or admin fill it in", async () => {
    const { t, orgA } = await setup();
    await t.run((ctx) =>
      ctx.db.insert("users", {
        clerkUserId: "user_agent", organizationId: orgA, role: "agent",
        email: "agent@example.test", name: "Avery Agent", createdAt: Date.now(),
      }),
    );
    const asAgent = t.withIdentity(makeIdentity("org_a", "user_agent"));
    expect((await asAgent.query(api.smsRegistration.get, {})).canEdit).toBe(false);
    await expect(asAgent.mutation(api.smsRegistration.saveDraft, complete)).rejects.toThrow("Forbidden");
    await expect(asAgent.mutation(api.smsRegistration.submit, complete)).rejects.toThrow("Forbidden");
    await expect(t.query(api.smsRegistration.get, {})).rejects.toThrow("Not authenticated");
  });
});

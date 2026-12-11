import { afterEach, describe, it, expect, vi } from "vitest";
import { api } from "../_generated/api";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

afterEach(() => vi.unstubAllEnvs());

const complete = {
  businessType: "sole_proprietor" as const,
  legalName: "Jennifer Ruiz",
  street: "12 Palm Way",
  city: "Cape Coral",
  state: "fl",
  zip: "33904",
  website: "https://palmrealty.example",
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
      website: "",
      contactFirstName: "Test",
      contactLastName: "User",
      contactEmail: "test@example.com",
    });
    expect(start.filedForYou.useCase).toContain("Palm Realty");
    expect(start.filedForYou.howPeopleAgree).toContain("Reply STOP to opt out");
    expect(start.filedForYou.sampleMessages).toHaveLength(2);
    // The stand-in address is nobody's website.
    expect(start.ownWebsite).toBeNull();
    expect(JSON.stringify(start)).not.toContain("realplatform.com");
  });

  it("fills in the workspace's own web address only once it is proved to be theirs", async () => {
    const { t, orgA, asA } = await setup();
    await t.run((ctx) => ctx.db.patch(orgA, { customDomain: "palmrealty.test", customDomainVerified: true }));
    expect((await asA.query(api.smsRegistration.get, {})).fields?.website).toBe("");
    await t.run((ctx) => ctx.db.patch(orgA, { domainVerificationSource: "cloudflare" }));
    const start = await asA.query(api.smsRegistration.get, {});
    expect(start).toMatchObject({ ownWebsite: "https://palmrealty.test", fields: { website: "https://palmrealty.test" } });
    expect(start.filedForYou.howPeopleAgree).toContain("sign-in at https://palmrealty.test. The box reads");
    // Emptied by the agent: it stays empty.
    await asA.mutation(api.smsRegistration.saveDraft, { ...complete, website: undefined });
    expect((await asA.query(api.smsRegistration.get, {})).fields?.website).toBe("");
  });

  it("a stand-in address saved by an earlier version, or typed, reads as empty and is said to be left out, and cannot be given as a website", async () => {
    const { t, orgA, asA } = await setup();
    await asA.mutation(api.smsRegistration.saveDraft, complete);
    expect((await asA.query(api.smsRegistration.get, {})).websiteLeftOut).toBeNull();
    await t.run(async (ctx) => {
      const org = await ctx.db.get(orgA);
      await ctx.db.patch(orgA, { smsRegistration: { ...org!.smsRegistration!, website: "https://a.realplatform.com" } });
    });
    const seen = await asA.query(api.smsRegistration.get, {});
    expect([seen.fields?.website, seen.websiteLeftOut]).toEqual(["", "https://a.realplatform.com"]);
    // Saved again with the box empty, as it shows: there is nothing left to say.
    await asA.mutation(api.smsRegistration.saveDraft, { ...complete, website: undefined });
    expect((await asA.query(api.smsRegistration.get, {})).websiteLeftOut).toBeNull();
    await expect(asA.mutation(api.smsRegistration.submit, { ...complete, website: "https://A.RealPlatform.com/contact" })).rejects.toThrow("This address does not work yet");
    await asA.mutation(api.smsRegistration.submit, { ...complete, website: "https://notrealplatform.com" });
  });

  it("a website must start with https://, as the box says", async () => {
    const { asA } = await setup();
    for (const website of ["http://palmrealty.example", "palmrealty.example"]) {
      await expect(asA.mutation(api.smsRegistration.submit, { ...complete, website })).rejects.toThrow("The website should start with https://");
    }
    await asA.mutation(api.smsRegistration.submit, { ...complete, website: "HTTPS://palmrealty.example" });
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
    await expect(
      asA.mutation(api.smsRegistration.submit, { ...complete, businessType: "business", legalName: "Palm Realty LLC", ein: "000000000", contactPhone: "0000000000" }),
    ).rejects.toThrow(/not a real tax ID.*not a real US phone number/);
    const org = await t.run((ctx) => ctx.db.get(orgA));
    expect(org?.smsRegistration).toBeUndefined();
    expect(org?.twilio10dlcStatus).toBeUndefined();
  });

  it("complete details are tidied and saved, never marked as sent, and can still be changed", async () => {
    const { t, orgA, asA } = await setup();
    await asA.mutation(api.smsRegistration.submit, complete);
    const org = await t.run((ctx) => ctx.db.get(orgA));
    expect(org?.twilio10dlcStatus).toBeUndefined();
    expect(org?.smsRegistration).toMatchObject({ status: "draft", state: "FL", contactEmail: "jennifer@example.test" });
    expect(org?.smsRegistration).not.toHaveProperty("submittedAt");
    expect(org?.smsRegistration?.ein).toBeUndefined();
    expect((await asA.query(api.smsRegistration.get, {})).stage).toBe("draft");
    await asA.mutation(api.smsRegistration.submit, { ...complete, city: "Naples" });
    await asA.mutation(api.smsRegistration.saveDraft, { ...complete, city: "Estero" });
    expect((await asA.query(api.smsRegistration.get, {})).fields?.city).toBe("Estero");
  });

  it("details an earlier version marked as sent were not: they read as saved and can be changed, even with Twilio keys set", async () => {
    vi.stubEnv("TWILIO_ACCOUNT_SID", "AC_test");
    vi.stubEnv("TWILIO_AUTH_TOKEN", "test");
    const { t, orgA, asA } = await setup();
    await asA.mutation(api.smsRegistration.submit, complete);
    await t.run(async (ctx) => {
      const org = await ctx.db.get(orgA);
      await ctx.db.patch(orgA, { twilio10dlcStatus: "pending", smsRegistration: { ...org!.smsRegistration!, status: "submitted", submittedAt: 1 } });
    });
    expect((await asA.query(api.smsRegistration.get, {})).stage).toBe("draft");
    await asA.mutation(api.smsRegistration.saveDraft, { ...complete, city: "Naples" });
    const org = await t.run((ctx) => ctx.db.get(orgA));
    expect([org?.twilio10dlcStatus, org?.smsRegistration?.status, org?.smsRegistration?.city]).toEqual([undefined, "draft", "Naples"]);
  });

  it("keeps a business tax ID as digits only", async () => {
    const { t, orgA, asA } = await setup();
    await asA.mutation(api.smsRegistration.submit, {
      ...complete, businessType: "business", legalName: "Palm Realty LLC", ein: "12-3456789",
    });
    expect((await t.run((ctx) => ctx.db.get(orgA)))?.smsRegistration?.ein).toBe("123456789");
  });

  it("lets refused details be corrected and saved", async () => {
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
    expect(await asA.query(api.smsRegistration.get, {})).toMatchObject({
      stage: "draft", rejectionReason: null, fields: { legalName: "Jennifer A Ruiz" },
    });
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
    expect(other.fields).toMatchObject({ legalName: "", website: "" });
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
    await expect(asAgent.mutation(api.smsRegistration.saveDraft, complete)).rejects.toThrow("Only the workspace's owner or an admin");
    await expect(asAgent.mutation(api.smsRegistration.submit, complete)).rejects.toThrow("Only the workspace's owner or an admin");
    await expect(t.query(api.smsRegistration.get, {})).rejects.toThrow("Not authenticated");
  });
});

describe("who is sent the answers", () => {
  // Words no other row holds, so finding one anywhere in an answer means it leaked.
  const secrets = {
    ...complete, businessType: "business" as const, legalName: "Zanzibar Holdings LLC", ein: "987654321",
    street: "77 Quokka Lane", city: "Umbertown", contactFirstName: "Xanthe", contactLastName: "Vimble",
    contactEmail: "xanthe@private.test", contactPhone: "239-555-0188",
  };
  const PRIVATE = ["Zanzibar", "987654321", "Quokka", "Umbertown", "Xanthe", "Vimble", "private.test", "555-0188", "smsRegistration"];
  const leaked = (answer: unknown) => PRIVATE.filter((word) => JSON.stringify(answer ?? null).includes(word));

  async function withAnswers(role: "owner" | "admin" | "agent" | "assistant") {
    const s = await setup();
    await s.asA.mutation(api.smsRegistration.submit, secrets);
    await s.t.run(async (ctx) => {
      const org = await ctx.db.get(s.orgA);
      // A refusal can quote the answers.
      await ctx.db.patch(s.orgA, {
        twilio10dlcStatus: "rejected",
        smsRegistration: { ...org!.smsRegistration!, rejectionReason: "Zanzibar Holdings LLC does not match 987654321" },
      });
      if (role !== "owner") {
        await ctx.db.insert("users", {
          clerkUserId: "user_them", organizationId: s.orgA, role, email: "them@example.test", name: "Sam Other", createdAt: Date.now(),
        });
      }
    });
    return { ...s, them: role === "owner" ? s.asA : s.t.withIdentity(makeIdentity("org_a", "user_them")) };
  }

  it.each(["agent", "assistant"] as const)("a colleague who is %s gets none of them, only where things stand", async (role) => {
    const { them } = await withAnswers(role);
    const answer = await them.query(api.smsRegistration.get, {});
    expect(answer).toMatchObject({ stage: "rejected", canEdit: false, fields: null, knownAddress: null, rejectionReason: null });
    expect(leaked(answer)).toEqual([]);
  });

  it.each(["owner", "admin"] as const)("the %s gets them", async (role) => {
    const { them } = await withAnswers(role);
    const answer = await them.query(api.smsRegistration.get, {});
    expect(answer.fields).toMatchObject({ legalName: "Zanzibar Holdings LLC", ein: "987654321", street: "77 Quokka Lane" });
    expect(answer.rejectionReason).toContain("does not match");
  });

  it.each(["owner", "admin", "agent", "assistant"] as const)("the workspace's own queries never carry them (%s)", async (role) => {
    const { them, orgA } = await withAnswers(role);
    const [current, soft] = [await them.query(api.organizations.getCurrent, {}), await them.query(api.organizations.getCurrentOrNull, {})];
    // The rest of the row still comes.
    expect(current).toMatchObject({ _id: orgA, name: "Palm Realty" });
    expect(soft).toMatchObject({ _id: orgA, name: "Palm Realty" });
    expect([leaked(current), leaked(soft)]).toEqual([[], []]);
  });

  // Every id and half-finished step the row keeps about the workspace's accounts at other companies.
  const accounts = {
    stripeCustomerId: "cus_secret", stripeSubscriptionId: "sub_secret", twilioSubAccountSid: "AC_secret", twilioPhoneSid: "PN_secret",
    cloudflareHostnameId: "cf_secret", resendDomainId: "re_secret", managedHostnameId: "mh_secret", managedEmailDomainId: "me_secret",
    checkoutReservation: { selection: "pick_secret", expires: 1 }, stripeSetupInProgress: true,
    emailDnsRecords: [{ type: "TXT", name: "dns_secret", value: "value_secret" }],
  };
  const everyRole = [["owner", true], ["admin", true], ["agent", false], ["assistant", false], ["nobody yet", false]] as const;
  async function withAccounts(role: (typeof everyRole)[number][0]) {
    const s = await withAnswers(role === "nobody yet" ? "owner" : role);
    await s.t.run((ctx) => ctx.db.patch(s.orgA, { ...accounts, physicalAddress: "1 Main St", customDomain: "palm.test" }));
    // "nobody yet": signed in to the workspace before our own row for them exists.
    return { ...s, them: role === "nobody yet" ? s.t.withIdentity(makeIdentity("org_a", "user_new")) : s.them };
  }

  it.each(everyRole)("the workspace's row carries no account ids, but for the owner and admins the one Billing reads (%s)", async (role, manages) => {
    const { them } = await withAccounts(role);
    for (const row of [await them.query(api.organizations.getCurrent, {}), await them.query(api.organizations.getCurrentOrNull, {})]) {
      // What the screens read, and the address printed on every email.
      expect(row).toMatchObject({ name: "Palm Realty", ownerId: expect.any(String), subdomain: "a", tier: expect.any(String), createdAt: expect.any(Number), physicalAddress: "1 Main St" });
      const { stripeCustomerId, ...rest } = row!;
      expect(stripeCustomerId).toBe(manages ? "cus_secret" : undefined);
      expect(JSON.stringify(rest)).not.toContain("_secret");
      for (const key of ["clerkOrgId", ...Object.keys(accounts).filter((one) => one !== "stripeCustomerId")]) expect(row).not.toHaveProperty(key);
    }
  });

  it.each(everyRole)("the web address page gets how far it has got and its records for the owner and admins only, and no ids (%s)", async (role, manages) => {
    const { them } = await withAccounts(role);
    const settings = await them.query(api.domains.getDomainSettings, {});
    expect(settings).toMatchObject({ canEdit: manages, subdomain: "a", customDomain: "palm.test" });
    expect(settings).toMatchObject(
      manages
        ? { websiteStarted: true, emailStarted: true, emailDnsRecords: accounts.emailDnsRecords }
        : { websiteStarted: false, emailStarted: false, emailDnsRecords: [] },
    );
    for (const id of ["cf_secret", "re_secret"]) expect(JSON.stringify(settings)).not.toContain(id);
  });

  it("the platform's list gets nine fields of each workspace, and its page four of each person", async () => {
    const { t, orgA } = await withAccounts("admin");
    await t.run((ctx) => ctx.db.patch(orgA, { mlsConnections: ["FGCMLS"], customDomainVerified: true }));
    const platform = t.withIdentity({ subject: "staff", platformAdmin: true } as never);
    const { rows } = await platform.query(api.adminApi.orgList, {});
    expect(Object.keys(rows.find((row) => row._id === orgA)!).sort()).toEqual(
      ["_id", "createdAt", "customDomain", "customDomainVerified", "mlsConnections", "name", "status", "subdomain", "tier"],
    );
    const detail = await platform.query(api.adminApi.orgDetail, { orgId: orgA, now: Date.now() });
    expect(detail?.users).toEqual([{ _id: expect.any(String), name: "Sam Other", email: "them@example.test", role: "admin" }]);
    expect(detail).toMatchObject({ clerkOrgId: "org_a", stripeCustomerId: "cus_secret", people: { count: 1, more: false } });
    // What its page shows and no more: no other company's ids, records or tokens, whatever the workspace gains later.
    const shown = [
      "_id", "clerkOrgId", "contacts", "createdAt", "customDomain", "customDomainVerified", "houses", "mlsConnections", "name", "ownerId",
      "people", "sentThisMonth", "status", "stripeCustomerId", "stripeSubscriptionId", "subdomain", "tier", "trialEndsAt", "users",
    ];
    expect(Object.keys(detail!).filter((key) => !shown.includes(key))).toEqual([]);
  });

  it("everyone is told whether there is a number to text from, which approval alone does not give", async () => {
    const { t, orgA, them } = await withAnswers("agent");
    await t.run((ctx) => ctx.db.patch(orgA, { twilio10dlcStatus: "approved" }));
    expect(await them.query(api.smsRegistration.get, {})).toMatchObject({ stage: "approved", hasNumber: false });
    await t.run((ctx) => ctx.db.patch(orgA, { twilioPhoneNumber: "+12395550001" }));
    expect(await them.query(api.smsRegistration.get, {})).toMatchObject({ stage: "approved", hasNumber: true });
  });

  it("the platform admin's lists and details do not carry them either", async () => {
    const { t, orgA } = await withAnswers("owner");
    const platform = t.withIdentity({ subject: "staff", platformAdmin: true } as never);
    const answers = [
      await platform.query(api.adminApi.orgList, {}),
      await platform.query(api.adminApi.orgDetail, { orgId: orgA, now: Date.now() }),
    ];
    for (const answer of answers) {
      expect(JSON.stringify(answer)).toContain("Palm Realty");
      expect(leaked(answer)).toEqual([]);
    }
  });
});

describe("numbers on the platform's Twilio account", () => {
  it("nothing that opens an account or finds or buys a number can be called from a browser", async () => {
    const actions = (await import("../smsActions")) as unknown as Record<string, { isPublic?: boolean; isInternal?: boolean }>;
    for (const name of ["provisionSubAccount", "searchNumbers", "purchaseNumber"]) {
      expect([name, actions[name].isInternal, actions[name].isPublic]).toEqual([name, true, undefined]);
    }
    expect(actions.sendSMS.isPublic).toBe(true);
  });
});

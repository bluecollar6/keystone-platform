import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { writeAddress } from "../lib/emailOptOut";
import type * as OptOut from "../lib/emailOptOut";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity, stubMarketingEnv } from "./helpers.test";

// The product's own web address is set up, so its unsubscribe links are real (lib/marketingReady).
vi.mock("../lib/platformDomain", async (original) => ({ ...(await original<object>()), PLATFORM_DOMAIN: "platform.test" }));

// The carry a send runs when it finds a contact whose address reads stopped, made to fail or to stop nobody, so
// the send's own handling of that can be seen.
const carry = vi.hoisted(() => ({ mode: "real" as "real" | "throws" | "stops_nobody" }));
vi.mock("../lib/emailOptOut", async (original) => {
  const actual = await original<typeof OptOut>();
  return {
    ...actual,
    carryEmailStop: async (...args: Parameters<typeof actual.carryEmailStop>) => {
      if (carry.mode === "throws") throw new Error("carry failed");
      if (carry.mode === "stops_nobody") return false;
      return await actual.carryEmailStop(...args);
    },
  };
});

type T = ReturnType<typeof createTestConvex>;

afterEach(() => {
  carry.mode = "real";
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function stubResend() {
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  const to: string[] = [];
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    const payload = JSON.parse(String(init?.body)) as { to: string | string[] } | Array<{ to: string | string[] }>;
    const emails = Array.isArray(payload) ? payload : [payload];
    for (const email of emails) to.push(...[email.to].flat());
    const body = Array.isArray(payload) ? { data: emails.map((_, i) => ({ id: `re_${to.length}_${i}` })) } : { id: `re_${to.length}` };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetch);
  return { fetch, to };
}

async function setup() {
  stubMarketingEnv();
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "sunrise", name: "Sunrise Realty" });
  await t.run((ctx) =>
    ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_test_default", role: "owner", name: "Sam Agent", email: "sam@example.test", createdAt: 1 }),
  );
  const dana = await createTestContact(t, orgA, { primaryName: "Dana Seller", primaryEmail: "dana@example.com" });
  const bo = await createTestContact(t, orgA, { primaryName: "Bo Buyer", primaryEmail: "bo@example.com" });
  // Dana's flag says she gets emails, but her address reads stopped.
  await t.run((ctx) => writeAddress(ctx, orgA, "dana@example.com", { decision: "stopped", source: "agent" }, { createdAt: 1 }));
  return { t, orgA, dana, bo, asA: t.withIdentity(makeIdentity("org_a")) };
}

async function drip(t: T, orgA: Id<"organizations">, contactId: Id<"contacts">) {
  return await t.run(async (ctx) => {
    const templateId = await ctx.db.insert("emailTemplates", { organizationId: orgA, name: "Welcome", subject: "Welcome", body: "<p>Hi</p>", createdAt: 1 });
    const campaignId = await ctx.db.insert("dripCampaigns", {
      organizationId: orgA, name: "Welcome", isActive: true, createdAt: 1, steps: [{ delayDays: 0, templateId, channel: "email" }],
    });
    return await ctx.db.insert("dripEnrollments", {
      organizationId: orgA, campaignId, contactId, status: "active", currentStep: 0, nextActionAt: Date.now() - 1000, enrolledAt: 1,
    });
  });
}

describe("what a send does when recording a stop it found does not work", () => {
  it("a newsletter still goes to its filtered recipients when the carry fails (D-2)", async () => {
    vi.useFakeTimers();
    const { t, orgA, dana, asA } = await setup();
    const id = await t.run((ctx) =>
      ctx.db.insert("newsletters", { organizationId: orgA, name: "Spring", subject: "Spring", body: "<p>Spring</p>", recipientFilter: "all", status: "draft", createdAt: 1 }),
    );
    const { to } = stubResend();
    carry.mode = "throws";
    await asA.mutation(api.newsletters.schedule, { id });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(to).toEqual(["bo@example.com"]);
    expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ status: "sent" });
    expect(await t.run(async (ctx) => (await ctx.db.get(dana))?.unsubscribed)).toBeFalsy();
  });

  it("a follow-up email waits on its step when the contact does not read unsubscribed after the carry (D-1)", async () => {
    const { t, orgA, dana } = await setup();
    const enrollment = await drip(t, orgA, dana);
    const { fetch } = stubResend();
    carry.mode = "stops_nobody";
    await t.action(internal.dripProcessorActions.processDueEnrollments, {});
    expect(fetch).not.toHaveBeenCalled();
    expect(await t.run((ctx) => ctx.db.get(enrollment))).toMatchObject({ status: "active", currentStep: 0 });
    // With the carry working, the contact is stopped and the enrollment ends (on the next day's run: a person who
    // waits is moved to the next run).
    carry.mode = "real";
    await t.run((ctx) => ctx.db.patch(enrollment, { nextActionAt: Date.now() - 1000 }));
    await t.action(internal.dripProcessorActions.processDueEnrollments, {});
    expect(fetch).not.toHaveBeenCalled();
    expect(await t.run((ctx) => ctx.db.get(enrollment))).toMatchObject({ status: "unsubscribed" });
    expect(await t.run(async (ctx) => (await ctx.db.get(dana))?.unsubscribed)).toBe(true);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { INQUIRY_ALERTS_AN_HOUR, MANY_INQUIRIES_ALERT, knownInquiryAlert, newInquiryAlert } from "../portalData";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-10T15:05:00Z") });
  vi.stubEnv("TURNSTILE_SECRET_KEY", "test-secret");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: true, action: "contact" }), { status: 200 })));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function setup() {
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const other = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const store = (email: string, extra: { name?: string; message?: string; honeypot?: string } = {}, organizationId = org) =>
    t.mutation(internal.portalData.storeContactForm, { organizationId, name: "Dana Reyes", email, message: "Is it still for sale?", ...extra });
  let sent = 0;
  // A new address each time, so only the form's own limits are met.
  const post = async (body: Record<string, unknown>) => {
    const response = await t.fetch("/public/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": `203.0.113.${++sent}` },
      body: JSON.stringify({ organizationId: org, name: "Dana Reyes", message: "Hello", challengeToken: "ok", ...body }),
    });
    return { status: response.status, body: await response.json() };
  };
  const alerts = (organizationId: Id<"organizations"> = org) =>
    t.run(async (ctx) => (await ctx.db.query("alerts").collect()).filter((alert) => alert.organizationId === organizationId));
  const addKnown = () => t.withIdentity(makeIdentity("org_a")).mutation(api.contacts.create, { primaryName: "Pat Client", primaryEmail: "pat@example.test" });
  return { t, org, other, store, post, alerts, addKnown };
}

describe("the website's contact form tells the agent", () => {
  it("one unread notification for someone new, linked to them, and nothing in another workspace", async () => {
    const { store, alerts, other } = await setup();
    const contactId = await store("dana@example.test");
    expect(await alerts()).toEqual([
      expect.objectContaining({
        contactId, type: "activity", isRead: false,
        message: "“Dana Reyes” filled in the contact form on your website and is now in your contacts.",
      }),
    ]);
    expect(await alerts(other)).toEqual([]);
  });

  it("says a known contact's address was used, not that they wrote, and never uses the name that was typed", async () => {
    const { store, alerts, addKnown } = await setup();
    const pat = await addKnown();
    expect(await store("pat@example.test", { name: "Somebody Else" })).toBe(pat);
    const [alert, ...more] = await alerts();
    expect(more).toEqual([]);
    expect(alert).toMatchObject({
      contactId: pat,
      message:
        "Someone filled in the contact form on your website with the email address of Pat Client. What they typed is in the notes on that contact's page.",
    });
  });

  it("the same address in two workspaces: each is told only of its own contact", async () => {
    const { store, alerts, other } = await setup();
    const here = await store("dana@example.test");
    const there = await store("dana@example.test", {}, other);
    expect((await alerts()).map((alert) => alert.contactId)).toEqual([here]);
    expect((await alerts(other)).map((alert) => alert.contactId)).toEqual([there]);
  });

  it("the visitor gets the same answer whether or not they are known", async () => {
    const { post, alerts, addKnown } = await setup();
    await addKnown();
    const known = await post({ email: "pat@example.test" });
    expect(known).toEqual({ status: 200, body: { ok: true } });
    expect(await post({ email: "new@example.test" })).toEqual(known);
    expect(await alerts()).toHaveLength(2);
  });

  it("the hidden box and a refused form make none", async () => {
    const { store, post, alerts } = await setup();
    await store("bot@example.test", { honeypot: "x" });
    expect((await post({ email: "bot@example.test", honeypot: "x" })).status).toBe(200);
    await expect(store("not an email")).rejects.toThrow("Invalid email format");
    for (let at = 0; at < 3; at++) await store("often@example.test");
    await expect(store("often@example.test")).rejects.toThrow("Too many submissions");
    expect(await alerts()).toHaveLength(3);
  });

  it("a flood makes so many an hour and one that says so; every message is kept, each answer is the same, the next hour starts afresh", async () => {
    const { t, store, post, alerts, other } = await setup();
    for (let at = 0; at < INQUIRY_ALERTS_AN_HOUR + 10; at++) {
      expect(await post({ email: `flood${at}@example.test` })).toEqual({ status: 200, body: { ok: true } });
    }
    const made = await alerts();
    expect(made).toHaveLength(INQUIRY_ALERTS_AN_HOUR + 1);
    expect(made.filter((alert) => alert.message === MANY_INQUIRIES_ALERT)).toHaveLength(1);
    expect(made.at(-1)).toMatchObject({ message: MANY_INQUIRIES_ALERT });
    expect(made.at(-1)?.contactId).toBeUndefined();
    expect(await t.run((ctx) => ctx.db.query("contacts").collect())).toHaveLength(INQUIRY_ALERTS_AN_HOUR + 10);

    // Another workspace's form is not held back by it.
    await store("elsewhere@example.test", {}, other);
    expect(await alerts(other)).toHaveLength(1);

    vi.setSystemTime(new Date("2026-12-10T16:00:01Z"));
    await store("later@example.test");
    expect(await alerts()).toHaveLength(INQUIRY_ALERTS_AN_HOUR + 2);
  });
});

describe("a typed name in a notification", () => {
  it("is one short line in quotes it cannot close", () => {
    expect(newInquiryAlert("Dana”\n\n“Estate‮ Vision")).toBe(
      "“Dana Estate Vision” filled in the contact form on your website and is now in your contacts.",
    );
    expect(newInquiryAlert("🏠".repeat(80))).toContain(`“${"🏠".repeat(60)}…”`);
    expect(newInquiryAlert('""')).toBe("Someone filled in the contact form on your website and is now in your contacts.");
    expect(knownInquiryAlert("  ")).toContain("the email address of one of your contacts.");
  });
});

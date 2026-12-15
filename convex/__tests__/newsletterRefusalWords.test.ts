import { ConvexError } from "convex/values";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { NO_MAILING_ADDRESS_MESSAGE } from "../lib/marketingReady";
import { unknownMergeFields, unknownMergeFieldsMessage } from "../lib/mergeFields";
import { NEWSLETTER_CHANGED_WHILE_SAVING } from "../lib/newsletterText";
import { TEMPLATE_LIMITS } from "../lib/templateText";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity, stubMarketingEnv } from "./helpers.test";

/**
 * Queue 28, S1: every refusal the Newsletters screen can meet is a ConvexError carrying its words, so they reach the
 * agent from a live backend too (a plain Error arrives there as "Server Error"). The words are as they were.
 */

vi.mock("../lib/platformDomain", async (original) => ({
  ...(await original<object>()),
  get PLATFORM_DOMAIN() {
    return "platform.test";
  },
}));

afterEach(() => {
  vi.unstubAllEnvs();
});

const GONE = "This newsletter is gone. Reload to see where it stands.";

async function setup() {
  stubMarketingEnv();
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run((ctx) =>
    ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_test_default", role: "owner", name: "Sam", email: "sam@example.test", createdAt: 1 }),
  );
  await createTestContact(t, orgA, { primaryName: "Ann Buyer", primaryEmail: "ann@example.com" });
  const letter = (fields: Record<string, unknown> = {}, org = orgA) =>
    t.run((ctx) =>
      ctx.db.insert("newsletters", {
        organizationId: org, name: "March", subject: "Hi", body: "<p>Hello</p>", recipientFilter: "all", status: "draft", createdAt: 1, ...fields,
      }),
    ) as Promise<Id<"newsletters">>;
  const gone = await letter();
  await t.run((ctx) => ctx.db.delete(gone));
  const theirs = await letter({}, orgB);
  return { t, orgA, letter, gone, theirs, asA: t.withIdentity(makeIdentity("org_a")) };
}

/** The refusal's words, and that it is a ConvexError carrying them. */
async function said(work: Promise<unknown>): Promise<unknown> {
  const error = await work.then(() => null, (cause: unknown) => cause);
  expect(error).toBeInstanceOf(ConvexError);
  return (error as ConvexError<string>).data;
}

describe("making and changing a draft", () => {
  it("create: no name, a long subject, a long body", async () => {
    const { asA } = await setup();
    const make = (fields: { name?: string; subject?: string; body?: string }) =>
      asA.mutation(api.newsletters.create, { name: "March", subject: "Hi", ...fields });
    expect(await said(make({ name: "  " }))).toBe("Give the newsletter a name.");
    expect(await said(make({ subject: "s".repeat(TEMPLATE_LIMITS.subject + 1) }))).toBe(`Keep the subject to ${TEMPLATE_LIMITS.subject} characters.`);
    expect(await said(make({ body: "b".repeat(TEMPLATE_LIMITS.body + 1) }))).toBe("The newsletter is too long. Shorten it.");
  });

  it("update: gone or another workspace's, not a draft, changed elsewhere, no name", async () => {
    const { asA, letter, gone, theirs } = await setup();
    for (const id of [gone, theirs]) expect(await said(asA.mutation(api.newsletters.update, { id, subject: "x" }))).toBe(GONE);
    expect(await said(asA.mutation(api.newsletters.update, { id: await letter({ status: "sent" }), subject: "x" }))).toBe(
      "This newsletter is not a draft any more, so it cannot be changed. Reload to see where it stands.",
    );
    const id = await letter();
    expect(await said(asA.mutation(api.newsletters.update, { id, subject: "x", basedOn: "an old version" }))).toBe(NEWSLETTER_CHANGED_WHILE_SAVING);
    expect(await said(asA.mutation(api.newsletters.update, { id, name: "" }))).toBe("Give the newsletter a name.");
  });

  it("more than 2,000 people named: refused when chosen, and when counted", async () => {
    const { t, orgA, asA, letter } = await setup();
    const ids = await t.run(async (ctx) => {
      const made: Id<"contacts">[] = [];
      for (let i = 0; i < 2001; i++) made.push(await ctx.db.insert("contacts", { organizationId: orgA, primaryName: `P${i}`, createdAt: 1 } as never));
      return made;
    });
    const words = "Choose at most 2,000 people by name. Use a tag to reach more.";
    expect(await said(asA.mutation(api.newsletters.create, { name: "M", subject: "Hi", recipientFilter: "manual", recipientContactIds: ids }))).toBe(words);
    const id = await letter({ recipientFilter: "manual", recipientContactIds: ids });
    expect(await said(asA.query(api.newsletters.getSendCount, { id }))).toBe(words);
  }, 30_000);
});

describe("sending", () => {
  it("schedule: not a draft, changed elsewhere, nobody chosen, a field nothing fills, a time gone by, nobody to send to", async () => {
    const { t, orgA, asA, letter, gone } = await setup();
    const schedule = (id: Id<"newsletters">, more: { scheduledAt?: number; basedOn?: string } = {}) =>
      asA.mutation(api.newsletters.schedule, { id, ...more });
    expect(await said(schedule(gone))).toBe(GONE);
    expect(await said(schedule(await letter({ status: "scheduled" })))).toBe("This newsletter is not a draft any more. Reload to see where it stands.");
    expect(await said(schedule(await letter(), { basedOn: "an old version" }))).toBe(NEWSLETTER_CHANGED_WHILE_SAVING);
    expect(await said(schedule(await letter({ recipientFilter: undefined })))).toBe("Choose who gets this newsletter first.");
    expect(await said(schedule(await letter({ body: "<p>Hi {{favoriteColor}}</p>" })))).toBe(
      unknownMergeFieldsMessage(unknownMergeFields("Hi", "<p>Hi {{favoriteColor}}</p>")),
    );
    expect(await said(schedule(await letter(), { scheduledAt: 1 }))).toBe("Choose a time that has not passed yet.");
    expect(await said(schedule(await letter({ recipientFilter: "tags", recipientTags: ["nobody-has-this"] })))).toBe(
      "No one chosen can get an email right now, so there is nobody to send it to.",
    );
    await t.run((ctx) => ctx.db.patch(orgA, { physicalAddress: undefined }));
    expect(await said(schedule(await letter()))).toBe(NO_MAILING_ADDRESS_MESSAGE);
  });

  it("unschedule, stop, carry on: each when it no longer applies", async () => {
    const { asA, letter } = await setup();
    const draft = await letter();
    expect(await said(asA.mutation(api.newsletters.unschedule, { id: draft }))).toBe(
      "This newsletter is not waiting to be sent any more. Reload to see where it stands.",
    );
    expect(await said(asA.mutation(api.newsletters.stop, { id: draft }))).toBe("This newsletter is not sending any more.");
    expect(await said(asA.mutation(api.newsletters.carryOn, { id: draft }))).toBe("Only a newsletter that stopped part-way can carry on.");
  });

  it("carry on while the mailing address is missing", async () => {
    const { t, orgA, asA, letter } = await setup();
    const id = await letter({ status: "sent", stoppedEarly: true, stopReason: "stopped" });
    await t.run((ctx) => ctx.db.patch(orgA, { physicalAddress: undefined }));
    expect(await said(asA.mutation(api.newsletters.carryOn, { id }))).toBe(NO_MAILING_ADDRESS_MESSAGE);
  });
});

describe("deleting, opening again, counting", () => {
  it("remove, reopen, the count: gone, and when it no longer applies", async () => {
    const { asA, letter, gone, theirs } = await setup();
    for (const id of [gone, theirs]) {
      expect(await said(asA.mutation(api.newsletters.remove, { id }))).toBe(GONE);
      expect(await said(asA.mutation(api.newsletters.reopen, { id }))).toBe(GONE);
      expect(await said(asA.query(api.newsletters.getSendCount, { id }))).toBe(GONE);
      for (const fn of [api.newsletters.unschedule, api.newsletters.stop, api.newsletters.carryOn] as const) {
        expect(await said(asA.mutation(fn, { id }))).toBe(GONE);
      }
    }
    expect(await said(asA.mutation(api.newsletters.remove, { id: await letter({ status: "sent" }) }))).toBe("Can only delete draft newsletters");
    expect(await said(asA.mutation(api.newsletters.reopen, { id: await letter() }))).toBe("Only a newsletter that sent nothing can be opened again");
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MINUTE } from "@convex-dev/rate-limiter";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";
import { api, components, internal } from "../_generated/api";
import crons from "../crons";
import { contactPhoneKey } from "../lib/contactMatchKeys";
import { SIGN_IN_OFTEN } from "../lib/openHouseSignIn";
import { visitorDay, visitorKey } from "../lib/publicForms";

// The per-visitor limits (one minute or ten, with an address, email or phone in the key) are kept in their own copy of
// the rate limiter, with the UTC day in front of every key, and that copy is cleared once a day of earlier days' counts.

const at = (iso: string) => vi.setSystemTime(new Date(iso));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: new Date("2026-12-14T10:00:05Z") });
  // A new count's window starts at a random point of the last window's length (the rate limiter's own way, unchanged):
  // here it starts at the first use, so how long a window lasts can be seen.
  vi.spyOn(Math, "random").mockReturnValue(0);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type T = ReturnType<typeof createTestConvex>;
const contact = (t: T, key: string) => t.mutation(internal.rateLimit.checkPublicLimit, { name: "contactIp", key });
/** When the count under this whole key (day included) was last written, or 0 when there is none. */
const written = async (t: T, component: "visitorLimits" | "rateLimiter", name: string, key: string, config: { kind: "fixed window"; rate: number; period: number }) =>
  ((await t.query((components as any)[component].lib.getValue, { name, key, config })) as { ts: number }).ts;
const minute = (rate: number) => ({ kind: "fixed window" as const, rate, period: MINUTE });
const tenMinutes = (rate: number) => ({ kind: "fixed window" as const, rate, period: 10 * MINUTE });

describe("the visitor limits, as a visitor meets them", () => {
  const ONE_MINUTE = [
    ["qrScan", 30],
    ["openHouseIp", 20],
    ["openHouseIpAllCodes", 60],
    ["contactIp", 3],
    ["searchIp", 60],
  ] as const;

  it.each(ONE_MINUTE)("%s: %i in a minute from one address, refused after that up to the minute's last second, and again a minute later", async (name, rate) => {
    const t = createTestConvex();
    const key = `o1:${name}:203.0.113.7`;
    const hit = () =>
      name === "qrScan"
        ? t.mutation(internal.rateLimit.checkQrScan, { key })
        : t.mutation(internal.rateLimit.checkPublicLimit, { name, key });
    for (let i = 0; i < rate; i++) expect(await hit()).toBe(true);
    expect(await hit()).toBe(false);
    // Counted in the visitor copy under the day, and nowhere under the address alone.
    expect(await written(t, "visitorLimits", name, `2026-12-14:${key}`, minute(rate))).toBeGreaterThan(0);
    expect(await written(t, "visitorLimits", name, key, minute(rate))).toBe(0);
    expect(await written(t, "rateLimiter", name, key, minute(rate))).toBe(0);
    at("2026-12-14T10:00:06Z");
    expect(await hit()).toBe(false);
    // 59 seconds in: still the same minute.
    at("2026-12-14T10:01:04Z");
    expect(await hit()).toBe(false);
    at("2026-12-14T10:01:05Z");
    expect(await hit()).toBe(true);
  });

  it("publicEmail: the contact form takes one email 3 times in ten minutes, in the same words after that, and again ten minutes later", async () => {
    const t = createTestConvex();
    const org = await createTestOrg(t);
    const send = (n: number) =>
      t.mutation(internal.portalData.storeContactForm, { organizationId: org, name: `Dana ${n}`, email: "Often@Example.test ", message: "Is it still for sale?" });
    for (let i = 0; i < 3; i++) await send(i);
    await expect(send(3)).rejects.toThrow("Too many submissions. Please try again later.");
    // The email as compared (trimmed, lower case), under the day, in the visitor copy only.
    const email = `${org}:often@example.test`;
    expect(await written(t, "visitorLimits", "publicEmail", `2026-12-14:${email}`, tenMinutes(3))).toBeGreaterThan(0);
    expect(await written(t, "visitorLimits", "publicEmail", email, tenMinutes(3))).toBe(0);
    expect(await written(t, "rateLimiter", "publicEmail", email, tenMinutes(3))).toBe(0);
    at("2026-12-14T10:09:05Z");
    await expect(send(4)).rejects.toThrow("Too many submissions. Please try again later.");
    at("2026-12-14T10:10:06Z");
    await send(5);
  });

  it("openHousePerson: one phone signs in 3 times in ten minutes at one open house, is told so after that, and again ten minutes later", async () => {
    at("2026-12-12T18:00:00Z");
    const t = createTestConvex();
    const org = await createTestOrg(t, { clerkOrgId: "org_a", ownerId: "user_a", subdomain: "a" });
    const house = await t.run(async (ctx) => {
      await ctx.db.insert("users", { organizationId: org, clerkUserId: "user_a", role: "owner", name: "Rosa", email: "rosa@example.test", createdAt: 1 });
      return await ctx.db.insert("properties", {
        organizationId: org, address: "7 Egret Court", stage: "live", stageChangedAt: 1, photoCount: 0, photosReadCount: 0, createdAt: 1,
      } as never);
    });
    const code = await t.withIdentity(makeIdentity("org_a", "user_a")).mutation(api.openHouseSignIn.makeCode, { propertyId: house, openHouseOn: "2026-12-12" });
    const signIn = (name: string) => t.mutation(internal.openHouseSignIn.store, { code, name, email: "", phone: "(239) 555-0101" });
    for (const name of ["One", "Two", "Three"]) expect(await signIn(name)).toEqual({ ok: true });
    expect(await signIn("Four")).toEqual({ ok: false, message: SIGN_IN_OFTEN });
    // The phone as compared, at this open house, under the day, in the visitor copy only.
    const person = `${code}:phone:${contactPhoneKey("(239) 555-0101")}`;
    expect(await written(t, "visitorLimits", "openHousePerson", `2026-12-12:${person}`, tenMinutes(3))).toBeGreaterThan(0);
    expect(await written(t, "visitorLimits", "openHousePerson", person, tenMinutes(3))).toBe(0);
    expect(await written(t, "rateLimiter", "openHousePerson", person, tenMinutes(3))).toBe(0);
    at("2026-12-12T18:09:00Z");
    expect(await signIn("Five")).toEqual({ ok: false, message: SIGN_IN_OFTEN });
    at("2026-12-12T18:10:01Z");
    expect(await signIn("Six")).toEqual({ ok: true });
  });

  it("two workspaces stay apart", async () => {
    const t = createTestConvex();
    for (let i = 0; i < 3; i++) await contact(t, "oA:203.0.113.7");
    expect(await contact(t, "oA:203.0.113.7")).toBe(false);
    expect(await contact(t, "oB:203.0.113.7")).toBe(true);
  });

  it("are kept under the UTC day: the key has it in front, and at midnight UTC a visitor's count starts again", async () => {
    expect(visitorDay(Date.parse("2026-12-14T23:59:59.999Z"))).toBe("2026-12-14");
    expect(visitorKey("o1:203.0.113.7", Date.parse("2026-12-15T00:00:00Z"))).toBe("2026-12-15:o1:203.0.113.7");
    const t = createTestConvex();
    at("2026-12-14T23:59:30Z");
    for (let i = 0; i < 3; i++) await contact(t, "o1:203.0.113.7");
    expect(await contact(t, "o1:203.0.113.7")).toBe(false);
    expect(await written(t, "visitorLimits", "contactIp", "2026-12-14:o1:203.0.113.7", minute(3))).toBeGreaterThan(0);
    // The one extra minute's allowance, once a day.
    at("2026-12-15T00:00:10Z");
    expect(await contact(t, "o1:203.0.113.7")).toBe(true);
  });
});

describe("the daily clear of the visitor limits", () => {
  it("deletes earlier days' counts and keeps today's, a count made just after midnight included", async () => {
    const t = createTestConvex();
    at("2026-12-13T12:00:00Z");
    for (let i = 0; i < 3; i++) await contact(t, "o1:198.51.100.1");
    at("2026-12-14T00:00:30Z");
    for (let i = 0; i < 3; i++) await contact(t, "o1:198.51.100.2");
    at("2026-12-14T00:30:00Z");
    await t.mutation(internal.rateLimit.clearOldVisitorCounts, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await written(t, "visitorLimits", "contactIp", "2026-12-13:o1:198.51.100.1", minute(3))).toBe(0);
    expect(await written(t, "visitorLimits", "contactIp", "2026-12-14:o1:198.51.100.2", minute(3))).toBeGreaterThan(0);
    // Still in force: the fourth in that minute is refused.
    at("2026-12-14T00:00:50Z");
    expect(await contact(t, "o1:198.51.100.2")).toBe(false);
  });

  it("goes through more than one batch of 100", async () => {
    const t = createTestConvex();
    at("2026-12-13T08:00:00Z");
    for (let i = 0; i < 230; i++) await contact(t, `o1:10.0.${Math.floor(i / 200)}.${i % 200}`);
    const key = (i: number) => `2026-12-13:o1:10.0.${Math.floor(i / 200)}.${i % 200}`;
    const sample = [0, 99, 100, 199, 229];
    // There before the clear, under that day's keys.
    for (const i of sample) expect(await written(t, "visitorLimits", "contactIp", key(i), minute(3))).toBeGreaterThan(0);
    at("2026-12-14T00:30:00Z");
    await t.mutation(internal.rateLimit.clearOldVisitorCounts, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    for (const i of sample) expect(await written(t, "visitorLimits", "contactIp", key(i), minute(3))).toBe(0);
  });

  it("leaves the other limits alone: every limit of the shared limiter keeps its count, and the app's own rows stay", async () => {
    const t = createTestConvex();
    const org = await createTestOrg(t);
    at("2026-12-13T12:00:00Z");
    const window = (rate: number, minutes: number) => ({ kind: "fixed window" as const, rate, period: minutes * MINUTE });
    const staying = [
      ["openHouseCode", window(60, 10)],
      ["publicOrganization", window(100, 10)],
      ["unsubscribeToken", window(10, 1)],
      ["unsubscribeBadLinkIp", window(30, 1)],
      ["emailAgainHour", window(1, 60)],
      ["emailAgainDay", window(3, 24 * 60)],
    ] as const;
    for (const [name, config] of staying) await t.mutation(components.rateLimiter.lib.rateLimit, { name, key: "k", config });
    at("2026-12-14T00:30:00Z");
    await t.mutation(internal.rateLimit.clearOldVisitorCounts, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    for (const [name, config] of staying) expect(await written(t, "rateLimiter", name, "k", config), name).toBeGreaterThan(0);
    expect(await t.run((ctx) => ctx.db.get(org))).not.toBeNull();
  });

  it("runs once a day at 00:30 UTC, and is the only job that clears a limiter", () => {
    const jobs = crons.crons as Record<string, { name: string; schedule: { type: string; hourUTC?: number; minuteUTC?: number } }>;
    expect(jobs["clear-old-visitor-counts"]).toMatchObject({ name: "rateLimit:clearOldVisitorCounts", schedule: { type: "daily", hourUTC: 0, minuteUTC: 30 } });
    expect(Object.values(jobs).filter((job) => /clearAll|rateLimit:/.test(job.name)).map((job) => job.name)).toEqual(["rateLimit:clearOldVisitorCounts"]);
  });
});

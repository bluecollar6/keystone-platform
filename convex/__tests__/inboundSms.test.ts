import { afterEach, describe, it, expect, vi } from "vitest";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createTestConvex, createTestOrg } from "./helpers.test";
import { contactMatchKeys } from "../lib/contactMatchKeys";
import { FAILED_TEXT_SCAN_KEEP_MS, TEXT_SCAN_MAX_RESUMES, TEXT_SCAN_STUCK_MS, failedTextScanMessage } from "../sms";

/** These tests seed hundreds or thousands of rows: on a loaded machine they can take longer than the 5 s default. */
const HEAVY_TEST_MS = 60_000;

type T = ReturnType<typeof createTestConvex>;
type Person = { primaryName: string; primaryPhone?: string; spousePhone?: string; deletedAt?: number; smsConsent?: "granted" | "revoked"; phoneKey?: string };

const NUMBER_A = "+12395550001";
const NUMBER_B = "+12395550002";

afterEach(() => {
  vi.useRealTimers();
});

async function workspaces() {
  vi.useFakeTimers();
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run(async (ctx) => {
    await ctx.db.patch(orgA, { twilioPhoneNumber: NUMBER_A });
    await ctx.db.patch(orgB, { twilioPhoneNumber: NUMBER_B });
  });
  /** Someone saved as every write site saves them now, with match keys, and textable. */
  const keyed = (p: Person, organizationId: Id<"organizations"> = orgA) =>
    t.run((ctx) => ctx.db.insert("contacts", { organizationId, smsConsent: "granted", ...p, ...contactMatchKeys(p), createdAt: Date.now() }));
  /** Someone saved before the match keys existed (or whose keys were never filled). */
  const unkeyed = (p: Person, organizationId: Id<"organizations"> = orgA) =>
    t.run((ctx) => ctx.db.insert("contacts", { organizationId, smsConsent: "granted", ...p, createdAt: Date.now() }));
  const text = (from: string, body: string, twilioSid: string, to = NUMBER_A) =>
    t.mutation(internal.sms.handleInboundSMS, { from, to, body, twilioSid });
  const settle = () => t.finishAllScheduledFunctions(vi.runAllTimers);
  return { t, orgA, orgB, keyed, unkeyed, text, settle };
}

const get = (t: T, id: Id<"contacts">) => t.run((ctx) => ctx.db.get(id));
const revocations = (t: T, contactId: Id<"contacts">) =>
  t.run(async (ctx) =>
    (await ctx.db.query("consentRecords").withIndex("by_contactId", (q) => q.eq("contactId", contactId)).collect()).filter((r) => r.action === "revoked"),
  );
const messages = (t: T) =>
  t.run(async (ctx) => (await ctx.db.query("communications").collect()).filter((m) => m.channel === "sms" && m.direction === "inbound"));
const alerts = (t: T) => t.run((ctx) => ctx.db.query("alerts").collect());
const scans = (t: T) => t.run((ctx) => ctx.db.query("textScans").collect());

describe("a STOP reply stops every contact on that number", () => {
  it("reaches an older contact with no key as well as a newer one with a key, one record each, one message", async () => {
    const { t, keyed, unkeyed, text, settle } = await workspaces();
    const older = await unkeyed({ primaryName: "Old Ann", primaryPhone: "239-555-0101" });
    const newer = await keyed({ primaryName: "New Ann", primaryPhone: "(239) 555-0101" });

    await text("+12395550101", "STOP", "SM1");
    // At once, by key: the newer contact.
    expect((await get(t, newer))?.smsConsent).toBe("revoked");
    await settle();
    // Then the background scan: the older one too.
    expect((await get(t, older))?.smsConsent).toBe("revoked");
    for (const id of [older, newer]) {
      const records = await revocations(t, id);
      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({ source: "stop_reply", phone: "+12395550101", detail: "STOP" });
    }
    const sent = await messages(t);
    expect(sent).toHaveLength(1);
    expect(sent[0].contactId).toBe(newer);
    expect(await alerts(t)).toHaveLength(1);
    expect(await scans(t)).toHaveLength(0);
  });

  it("stops a contact by the spouse's phone, and files the spouse's ordinary reply on that contact", async () => {
    const { t, keyed, text, settle } = await workspaces();
    const household = await keyed({ primaryName: "The Lees", primaryPhone: "239-555-0200", spousePhone: "239.555.0201" });
    await text("+12395550201", "Is Saturday still on?", "SM1");
    expect((await messages(t)).map((m) => m.contactId)).toEqual([household]);
    expect(await scans(t)).toHaveLength(0);

    await text("+1 (239) 555-0201", "stop", "SM2");
    await settle();
    expect((await get(t, household))?.smsConsent).toBe("revoked");
    expect(await revocations(t, household)).toHaveLength(1);
  });

  it("stops numbers saved with an extension, with or without the 1, but never files an ordinary reply on them", async () => {
    const { t, keyed, unkeyed, text, settle } = await workspaces();
    const plain = await keyed({ primaryName: "Office", primaryPhone: "239-555-0101 x12" });
    const withOne = await keyed({ primaryName: "Front Desk", spousePhone: "1-239-555-0101 ext 4" });
    const oldOffice = await unkeyed({ primaryName: "Old Office", primaryPhone: "(239) 555-0101 ext. 9" });
    const different = await keyed({ primaryName: "Someone Else", primaryPhone: "239-555-0102 x12" });

    await text("+12395550101", "Can you call me?", "SM1");
    await settle();
    expect(await messages(t)).toHaveLength(0);

    await text("+12395550101", "STOP", "SM2");
    expect((await get(t, plain))?.smsConsent).toBe("revoked");
    expect((await get(t, withOne))?.smsConsent).toBe("revoked");
    await settle();
    expect((await get(t, oldOffice))?.smsConsent).toBe("revoked");
    expect((await get(t, different))?.smsConsent).toBe("granted");
    // A STOP that matched only by extension is a consent record, not a message on someone.
    expect(await messages(t)).toHaveLength(0);
    for (const id of [plain, withOne, oldOffice]) expect(await revocations(t, id)).toHaveLength(1);
  });

  it("never takes a foreign number for an extension, but does take a # extension", async () => {
    const { t, keyed, unkeyed, text, settle } = await workspaces();
    const london = await keyed({ primaryName: "London", primaryPhone: "+44 7700 900123" });
    const londonOld = await unkeyed({ primaryName: "London Old", spousePhone: "+44 7700 900123" });
    const hash = await keyed({ primaryName: "Hash", primaryPhone: "447.700.9001#12" });
    await text("+14477009001", "STOP", "SM1");
    await settle();
    expect((await get(t, london))?.smsConsent).toBe("granted");
    expect((await get(t, londonOld))?.smsConsent).toBe("granted");
    expect((await get(t, hash))?.smsConsent).toBe("revoked");
  });

  it("the scan stops someone marked as agreed after the STOP too, and dates its records when the STOP came", async () => {
    const { t, unkeyed, text, settle } = await workspaces();
    const stopped = await unkeyed({ primaryName: "Old Stop", primaryPhone: "239-555-1111" });
    const agreedAgain = await unkeyed({ primaryName: "Said Yes", primaryPhone: "239-555-1111" });
    const arrived = Date.now();
    await text("+12395551111", "STOP", "SM1");
    // The scan is late; meanwhile one of them is marked as agreed. Anyone can tick a box for that number.
    vi.setSystemTime(arrived + 60_000);
    await t.run((ctx) => ctx.db.patch(agreedAgain, { smsConsent: "granted", smsConsentAt: Date.now() }));
    await settle();
    for (const id of [stopped, agreedAgain]) {
      const [record] = await revocations(t, id);
      expect(record.createdAt).toBe(arrived);
      expect(await get(t, id)).toMatchObject({ smsConsent: "revoked", smsConsentAt: arrived });
    }
  });

  it("a STOP is kept for the number, once, in that workspace only, even when no contact has it", async () => {
    const { t, orgA, orgB, text, settle } = await workspaces();
    const arrived = Date.now();
    await text("+12395550909", "STOP", "SM1");
    await settle();
    vi.setSystemTime(arrived + 60_000);
    await text("+12395550909", "Stop", "SM2");
    await settle();
    await text("+12395550909", "Hello", "SM3", NUMBER_B);
    await settle();
    const kept = await t.run((ctx) => ctx.db.query("smsStops").collect());
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ organizationId: orgA, phoneKey: "2395550909", stoppedAt: arrived, source: "stop_reply" });
    expect(kept[0].organizationId).not.toBe(orgB);
  });

  it("leaves a deleted contact and another workspace's contact as they were", async () => {
    const { t, orgB, keyed, unkeyed, text, settle } = await workspaces();
    const deleted = await keyed({ primaryName: "Gone", primaryPhone: "239-555-0303", deletedAt: 1 });
    const deletedOld = await unkeyed({ primaryName: "Gone Old", primaryPhone: "239-555-0303", deletedAt: 1 });
    const elsewhere = await keyed({ primaryName: "Theirs", primaryPhone: "239-555-0303" }, orgB);
    const elsewhereOld = await unkeyed({ primaryName: "Theirs Old", primaryPhone: "239-555-0303" }, orgB);
    await text("+12395550303", "STOP", "SM1");
    await settle();
    for (const id of [deleted, deletedOld, elsewhere, elsewhereOld]) {
      expect((await get(t, id))?.smsConsent).toBe("granted");
      expect(await revocations(t, id)).toHaveLength(0);
    }
    expect(await messages(t)).toHaveLength(0);
    expect(await scans(t)).toHaveLength(0);
  });

  it("never matches by a stale key: the phone on file decides", async () => {
    const { t, unkeyed, text, settle } = await workspaces();
    // Its key says 239-555-0404, but the phone on file was changed without the key following.
    const stale = await unkeyed({ primaryName: "Stale", primaryPhone: "239-555-0999", phoneKey: "2395550404" });
    await text("+12395550404", "Hello", "SM1");
    await text("+12395550404", "STOP", "SM2");
    await settle();
    expect((await get(t, stale))?.smsConsent).toBe("granted");
    expect(await messages(t)).toHaveLength(0);
  });
});

describe("a repeated Twilio request is applied once", () => {
  it("the same message id twice: one message, one alert; a repeated STOP still ends stopped, with one record", async () => {
    const { t, keyed, text, settle } = await workspaces();
    const ann = await keyed({ primaryName: "Ann", primaryPhone: "239-555-0505" });
    await text("+12395550505", "See you at 3", "SM1");
    await text("+12395550505", "See you at 3", "SM1");
    expect(await messages(t)).toHaveLength(1);
    expect(await alerts(t)).toHaveLength(1);

    await text("+12395550505", "STOP", "SM2");
    await text("+12395550505", "STOP", "SM2");
    await settle();
    expect((await get(t, ann))?.smsConsent).toBe("revoked");
    expect(await revocations(t, ann)).toHaveLength(1);
    expect(await messages(t)).toHaveLength(2);
  });

  it("a message with no id is handled every time, as before", async () => {
    const { t, keyed, text } = await workspaces();
    await keyed({ primaryName: "Ann", primaryPhone: "239-555-0505" });
    await text("+12395550505", "Hello", "");
    await text("+12395550505", "Hello again", "");
    expect(await messages(t)).toHaveLength(2);
  });
});

describe("ordinary replies", () => {
  it("go on the oldest contact with that number, at once, with no scan", async () => {
    const { t, keyed, text } = await workspaces();
    const first = await keyed({ primaryName: "First", primaryPhone: "239-555-0606" });
    await keyed({ primaryName: "Second", primaryPhone: "239-555-0606" });
    await text("+12395550606", "Thanks!", "SM1");
    const sent = await messages(t);
    expect(sent.map((m) => m.contactId)).toEqual([first]);
    expect((await alerts(t))[0].message).toBe("New text from First: Thanks!");
    expect((await get(t, first))?.lastContactedAt).toBeTypeOf("number");
    expect(await scans(t)).toHaveLength(0);
  });

  it("from a contact saved before the keys, still reach the agent once, through the background scan", async () => {
    const { t, unkeyed, text, settle } = await workspaces();
    const older = await unkeyed({ primaryName: "Old Bo", primaryPhone: "239-555-0707" });
    await unkeyed({ primaryName: "Newer Bo", primaryPhone: "239-555-0707" });
    await text("+12395550707", "Is the house still for sale?", "SM1");
    expect(await messages(t)).toHaveLength(0);
    await settle();
    const sent = await messages(t);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ contactId: older, body: "Is the house still for sale?", externalId: "SM1" });
    expect(await alerts(t)).toHaveLength(1);
    expect((await get(t, older))?.lastContactedAt).toBeTypeOf("number");
    expect(await scans(t)).toHaveLength(0);
  });

  it("from a number nobody has, are logged and dropped, and the scan is cleared", async () => {
    const { t, text, settle } = await workspaces();
    await text("+12395550808", "Who is this?", "SM1");
    await settle();
    expect(await messages(t)).toHaveLength(0);
    expect(await scans(t)).toHaveLength(0);
  });
});

describe("the background scan", () => {
  /** 1,050 contacts with no keys, the one on the number last, so it is on the second page. */
  async function bigWorkspace() {
    const all = await workspaces();
    await all.t.run(async (ctx) => {
      for (let i = 0; i < 1049; i++) {
        await ctx.db.insert("contacts", { organizationId: all.orgA, primaryName: `Filler ${i}`, primaryPhone: `941-555-${String(i).padStart(4, "0")}`, createdAt: i });
      }
    });
    const target = await all.unkeyed({ primaryName: "Last One", primaryPhone: "239-555-0909" });
    return { ...all, target };
  }

  it("goes on across pages, each page scheduling the next", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, target, text, settle } = await bigWorkspace();
    await text("+12395550909", "STOP", "SM1");
    // Run only the first page.
    vi.runOnlyPendingTimers();
    await t.finishInProgressScheduledFunctions();
    const [midway] = await scans(t);
    expect(midway.cursor).not.toBeNull();
    expect((await get(t, target))?.smsConsent).toBe("granted");

    await settle();
    expect((await get(t, target))?.smsConsent).toBe("revoked");
    expect(await revocations(t, target)).toHaveLength(1);
    expect(await messages(t)).toHaveLength(1);
    expect(await scans(t)).toHaveLength(0);
  });

  it("a scan that stopped part way is resumed by the cron from the page it reached", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, target, text, settle } = await bigWorkspace();
    await text("+12395550909", "STOP", "SM1");
    vi.runOnlyPendingTimers();
    await t.finishInProgressScheduledFunctions();
    // The next page never runs (it failed, or the deployment stopped it).
    await t.run(async (ctx) => {
      for (const job of await ctx.db.system.query("_scheduled_functions").collect()) {
        if (job.state.kind === "pending") await ctx.scheduler.cancel(job._id);
      }
    });
    const [stalled] = await scans(t);

    // Not yet stalled long enough: left alone.
    await t.mutation(internal.sms.resumeStuckTextScans, {});
    expect((await scans(t))[0].attempts).toBe(0);

    vi.setSystemTime(Date.now() + TEXT_SCAN_STUCK_MS + 1000);
    await t.mutation(internal.sms.resumeStuckTextScans, {});
    const [resumed] = await scans(t);
    expect(resumed.attempts).toBe(1);
    expect(resumed.cursor).toBe(stalled.cursor);
    await settle();
    expect((await get(t, target))?.smsConsent).toBe("revoked");
    expect(await revocations(t, target)).toHaveLength(1);
    expect(await scans(t)).toHaveLength(0);
  });

  it("resuming a scan that was only slow runs each page once", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, target, text, settle } = await bigWorkspace();
    await text("+12395550909", "STOP", "SM1");
    // The first page is still waiting when the cron decides it has stalled.
    vi.setSystemTime(Date.now() + TEXT_SCAN_STUCK_MS + 1000);
    await t.mutation(internal.sms.resumeStuckTextScans, {});
    await settle();
    expect(await revocations(t, target)).toHaveLength(1);
    expect(await messages(t)).toHaveLength(1);
    expect(await alerts(t)).toHaveLength(1);
    expect(await scans(t)).toHaveLength(0);
  });

  it("one that keeps failing is given up after about an hour: the agent is alerted once, and the row goes after 30 days", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, target, text } = await bigWorkspace();
    await text("+12395550909", "STOP", "SM1");
    const cancelPending = () =>
      t.run(async (ctx) => {
        for (const job of await ctx.db.system.query("_scheduled_functions").collect()) {
          if (job.state.kind === "pending") await ctx.scheduler.cancel(job._id);
        }
      });
    const stall = async () => {
      await cancelPending();
      vi.setSystemTime(Date.now() + TEXT_SCAN_STUCK_MS + 1000);
      await t.mutation(internal.sms.resumeStuckTextScans, {});
    };
    for (let i = 0; i < TEXT_SCAN_MAX_RESUMES; i++) await stall();
    const [stillTrying] = await scans(t);
    expect(stillTrying.attempts).toBe(TEXT_SCAN_MAX_RESUMES);
    expect(stillTrying.status).toBeUndefined();
    expect((await alerts(t)).filter((a) => a.type === "system")).toHaveLength(0);

    await stall();
    const [failed] = await scans(t);
    expect(failed.status).toBe("failed");
    const system = (await alerts(t)).filter((a) => a.type === "system");
    expect(system.map((a) => a.message)).toEqual(["A STOP from +12395550909 could not be fully applied. Do not text that number."]);
    // Not tried again, and no second alert.
    await stall();
    expect((await alerts(t)).filter((a) => a.type === "system")).toHaveLength(1);
    expect((await scans(t))[0].attempts).toBe(TEXT_SCAN_MAX_RESUMES);
    expect((await get(t, target))?.smsConsent).toBe("granted");

    await t.mutation(internal.sms.pruneFailedTextScans, {});
    expect(await scans(t)).toHaveLength(1);
    vi.setSystemTime(Date.now() + FAILED_TEXT_SCAN_KEEP_MS + 1000);
    await t.mutation(internal.sms.pruneFailedTextScans, {});
    expect(await scans(t)).toHaveLength(0);
  });

  it("words the alert for a reply that could not be filed, cutting a long message at 80 characters", () => {
    expect(failedTextScanMessage({ kind: "reply", from: "+12395550101", body: "Short one" })).toBe("A text from +12395550101 could not be filed: “Short one”");
    const long = "a".repeat(79) + "😀" + "tail";
    expect(failedTextScanMessage({ kind: "reply", from: "+12395550101", body: long })).toBe(`A text from +12395550101 could not be filed: “${"a".repeat(79)}😀…”`);
  });
});

import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { NO_ONES_PHONE_NUMBER, NOT_US_NUMBER, NUMBER_HAS_EXTENSION, TEXTS_USED_UP, WHERE_UNKNOWN } from "../lib/textHours";
import { TEXTS_NOT_WORKING_ALERT } from "../sms";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

// Twilio is a stand-in: no test here, or anywhere, reaches the real one.
const create = vi.hoisted(() => vi.fn());
vi.mock("twilio", () => ({ default: () => ({ messages: { create } }) }));

const NOON = new Date("2026-12-10T17:00:00Z");
const PHONE = "239-555-0101";
const SPOUSE = "239-555-0102";
const refused = (status: number, message = "The number is not valid") => Object.assign(new Error(message), { status });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON });
  vi.stubEnv("TWILIO_AUTH_TOKEN", "stand-in");
  create.mockReset().mockResolvedValue({ sid: "SM1" });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function setup() {
  const t = createTestConvex();
  const ready = async (clerkOrgId: string, subdomain: string, ownerId?: string) => {
    const org = await createTestOrg(t, { clerkOrgId, subdomain, ...(ownerId ? { ownerId } : {}) });
    await t.run((ctx) => ctx.db.patch(org, { twilio10dlcStatus: "approved", twilioSubAccountSid: "AC1", twilioPhoneNumber: "+12395550001" }));
    return org;
  };
  const org = await ready("org_a", "a");
  const other = await ready("org_b", "b", "user_b");
  const add = async (fields: Partial<Doc<"contacts">> = {}, organizationId: Id<"organizations"> = org) => {
    const id = await createTestContact(t, organizationId, { primaryName: "Pat", primaryPhone: PHONE });
    await t.run((ctx) => ctx.db.patch(id, { smsConsent: "granted", smsConsentAt: 1, ...fields }));
    return id;
  };
  const asA = t.withIdentity(makeIdentity("org_a"));
  const asB = t.withIdentity(makeIdentity("org_b", "user_b"));
  const send = (contactId: Id<"contacts">, to = PHONE, as = asA) => as.action(api.smsActions.sendSMS, { contactId, to, body: "Hello" });
  const sends = () => t.run((ctx) => ctx.db.query("smsSends").collect());
  return { t, org, other, asA, asB, add, send, sends };
}

/** What the agent is told. It has to be in `data`, or a live backend hides it. */
async function told(work: Promise<unknown>): Promise<{ message: string; nextAt?: number; unsure?: boolean }> {
  const error = await work.then(() => null, (cause: unknown) => cause);
  expect(error).toBeInstanceOf(ConvexError);
  const { data } = error as ConvexError<string | { message: string; nextAt?: number; unsure?: boolean }>;
  return typeof data === "string" ? { message: data } : data;
}

describe("sending a text: the hours and the count are the server's to keep", () => {
  it("inside the hours it goes once, is on the Timeline, and takes one place", async () => {
    const { add, send, sends, org, t } = await setup();
    const pat = await add();
    expect(await send(pat)).toEqual({ success: true, sid: "SM1", onTimeline: true });
    expect(create.mock.calls).toEqual([[{ from: "+12395550001", to: "+12395550101", body: "Hello" }]]);
    expect(await sends()).toEqual([expect.objectContaining({ organizationId: org, phoneKey: "2395550101", sentAt: NOON.getTime() })]);
    expect(await t.run((ctx) => ctx.db.query("communications").collect())).toEqual([expect.objectContaining({ channel: "sms", status: "sent" })]);
  });

  it("the number sent is always the one that was judged and counted; one that is not a US number goes nowhere", async () => {
    const { add, send, sends } = await setup();
    const mailingAddress = { street: "1 Main St", city: "Cape Coral", state: "FL", zip: "33904" };
    for (const phone of ["(239) 555-0111", "1 239.555.0111", "+1 239 555 0111"]) {
      await send(await add({ primaryPhone: phone, mailingAddress }), phone);
    }
    expect(create.mock.calls.map(([sent]) => sent.to)).toEqual(["+12395550111", "+12395550111", "+12395550111"]);
    expect((await sends()).map((row) => row.phoneKey)).toEqual(["2395550111", "2395550111", "2395550111"]);
    create.mockClear();
    for (const [phone, words] of [
      ["44 7700 900123", NOT_US_NUMBER], ["011 44 7700 900123", NOT_US_NUMBER], ["2395550101999", NOT_US_NUMBER], ["123-555-0101", NOT_US_NUMBER],
      ["023-555-0101", NOT_US_NUMBER], ["+239 555 0101", NOT_US_NUMBER], ["239-555-0101 x12", NUMBER_HAS_EXTENSION], ["800-555-0101", NO_ONES_PHONE_NUMBER],
    ]) {
      expect(await told(send(await add({ primaryPhone: phone, mailingAddress }), phone)), phone).toEqual({ message: words });
    }
    // Asked for without its "+", another country's number is still judged as the contact has it.
    expect(await told(send(await add({ primaryPhone: "+239 555 0133", mailingAddress }), "2395550133"))).toEqual({ message: NOT_US_NUMBER });
    expect(create).not.toHaveBeenCalled();
    expect(await sends()).toHaveLength(3);
  });

  it("an empty text or one over the limit never reaches the phone network", async () => {
    const { add, asA, sends } = await setup();
    const pat = await add();
    const write = (body: string) => told(asA.action(api.smsActions.sendSMS, { contactId: pat, to: PHONE, body }));
    expect((await write(" \n "))).toEqual({ message: "Type a message first." });
    expect((await write("a".repeat(1601)))).toEqual({ message: "That text did not go: it is too long. Shorten it, then try again." });
    expect(create).not.toHaveBeenCalled();
    expect(await sends()).toEqual([]);
  });

  it("outside the hours, or where nobody can tell the hour, nothing goes and nothing is counted", async () => {
    const { add, send, sends } = await setup();
    const pat = await add();
    const nowhere = await add({ primaryPhone: "232-555-0109" });
    expect(await told(send(nowhere, "232-555-0109"))).toEqual({ message: WHERE_UNKNOWN });
    vi.setSystemTime(new Date("2026-12-11T02:40:00Z"));
    expect(await told(send(pat))).toEqual({
      message: "It is 9:40 pm where they are. Texts only go between 8 am and 8 pm their time, so this was not sent.",
      nextAt: Date.parse("2026-12-11T13:00:00Z"),
    });
    expect(create).not.toHaveBeenCalled();
    expect(await sends()).toEqual([]);
  });

  it("the mailing address counts: a Fort Myers number at a California address waits for California's morning", async () => {
    const { add, send } = await setup();
    const pat = await add({ mailingAddress: { street: "1 Main St", city: "Fresno", state: "CA", zip: "93650" } });
    vi.setSystemTime(new Date("2026-12-10T14:00:00Z"));
    expect(await told(send(pat))).toMatchObject({ message: expect.stringContaining("6:00 am"), nextAt: Date.parse("2026-12-10T16:00:00Z") });
    vi.setSystemTime(new Date("2026-12-10T16:00:00Z"));
    await send(pat);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("three to a number in 24 hours, however it is written and on whichever contact; its spouse and another workspace count apart", async () => {
    const { add, send, sends, other, asB } = await setup();
    const pat = await add({ spousePhone: SPOUSE });
    const twin = await add({ primaryPhone: "+1 (239) 555-0101" });
    await send(pat);
    await send(pat);
    await send(twin, "+1 (239) 555-0101");
    expect(await told(send(pat))).toEqual({ message: TEXTS_USED_UP, nextAt: NOON.getTime() + 24 * 60 * 60 * 1000 });
    expect(await told(send(twin, "+1 (239) 555-0101"))).toMatchObject({ message: TEXTS_USED_UP });
    await send(pat, SPOUSE);
    const theirs = await add({}, other);
    await send(theirs, PHONE, asB);
    expect(create).toHaveBeenCalledTimes(5);

    // Two days on, the old places are cleared and the number can be texted again.
    vi.setSystemTime(new Date("2026-12-12T17:00:01Z"));
    await send(pat);
    expect((await sends()).filter((row) => row.phoneKey === "2395550101" && row.sentAt > NOON.getTime())).toHaveLength(1);
    expect(await sends()).toHaveLength(3);
  });

  it("several at the same moment never share the last place", async () => {
    const { add, send } = await setup();
    const pat = await add();
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => send(pat)));
    expect(results.filter((one) => one.status === "fulfilled")).toHaveLength(3);
    expect(create).toHaveBeenCalledTimes(3);
  });
});

describe("a place in the count is only ever a count", () => {
  it("a STOP after texts have gone is still the reason given, whatever the hour or the count", async () => {
    const { t, asA, add, send } = await setup();
    const pat = await add();
    for (let at = 0; at < 3; at++) await send(pat);
    await asA.mutation(api.consent.stopTexting, { contactId: pat });
    vi.setSystemTime(new Date("2026-12-11T02:40:00Z"));
    expect(await told(send(pat))).toEqual({ message: "This contact asked not to be texted." });
    // The number is stopped on a contact made later too, who would otherwise be allowed.
    vi.setSystemTime(new Date("2026-12-12T18:00:00Z"));
    const later = await add();
    expect(await told(send(later))).toEqual({ message: "This number asked to stop texts." });
    expect(create).toHaveBeenCalledTimes(3);
    expect(await t.run((ctx) => ctx.db.query("smsStops").collect())).toHaveLength(1);
  });

  it("the last check reads everything afresh: a STOP, a deletion, a changed number or a missing approval since the first one", async () => {
    const { t, org, other, asA, add, sends } = await setup();
    const reserve = (contactId: Id<"contacts">, to = PHONE, organizationId = org) => t.mutation(internal.sms.reserveText, { organizationId, contactId, to });
    const stopped = await add();
    await asA.mutation(api.consent.stopTexting, { contactId: stopped });
    expect(await told(reserve(stopped))).toEqual({ message: "This contact asked not to be texted." });
    expect((await told(reserve(await add({ smsConsent: undefined, primaryPhone: "239-555-0105" }), "239-555-0105"))).message).toContain("has not agreed");
    expect((await told(reserve(await add({ deletedAt: 5, primaryPhone: "239-555-0106" }), "239-555-0106"))).message).toContain("no longer in your contacts");
    expect((await told(reserve(await add({ primaryPhone: "239-555-0107" }), "239-555-0108"))).message).toContain("no longer on this contact");
    expect((await told(reserve(await add({ primaryPhone: "239-555-0107" }, other), "239-555-0107"))).message).toContain("no longer in your contacts");
    const fine = await add({ primaryPhone: "239-555-0109" });
    await t.run((ctx) => ctx.db.patch(org, { twilio10dlcStatus: "pending" }));
    expect(await told(reserve(fine, "239-555-0109"))).toEqual({ message: "Texting is not available yet." });
    expect(await sends()).toEqual([]);
  });
});

describe("when the text does not go through", () => {
  const NUMBER = "That text did not go: the phone network refused it. Check the number, then try again.";
  const OURS = "That text did not go. Texting is not working right now. That is ours to fix, not yours.";

  it.each([
    ["not a valid number", 400, 21211, NUMBER, ["A text to Pat did not go: the phone network refused their number. Check it on their contact page."]],
    ["not a mobile", 400, 21614, NUMBER, ["A text to Pat did not go: the phone network refused their number. Check it on their contact page."]],
    ["a landline", 400, 21635, NUMBER, ["A text to Pat did not go: the phone network refused their number. Check it on their contact page."]],
    ["too long", 400, 21617, "That text did not go: it is too long. Shorten it, then try again.", []],
    ["our keys", 401, 20003, OURS, [TEXTS_NOT_WORKING_ALERT]],
    ["no permission", 403, 21408, OURS, [TEXTS_NOT_WORKING_ALERT]],
    ["too many at once", 429, 20429, OURS, [TEXTS_NOT_WORKING_ALERT]],
    ["a no with no code", 400, undefined, OURS, [TEXTS_NOT_WORKING_ALERT]],
  ])("a clear no (%s) says whose it is to fix, without the service's own words; the place is given back and the alert comes once", async (_why, status, code, words, alerts) => {
    const { t, org, add, send, sends } = await setup();
    const pat = await add();
    create.mockRejectedValue(Object.assign(refused(status, "Error from Twilio"), { code }));
    expect(await told(send(pat))).toEqual({ message: words });
    expect(create).toHaveBeenCalledTimes(1);
    expect(await sends()).toEqual([]);
    await told(send(pat));
    const raised = await t.run((ctx) => ctx.db.query("alerts").collect());
    expect(raised.map((alert) => alert.message)).toEqual(alerts);
    for (const alert of raised) expect(alert).toMatchObject({ organizationId: org, type: "system", isRead: false });
  });

  describe("because the phone network says they asked to stop (21610)", () => {
    const stoppedThere = () => Object.assign(refused(400, "Attempt to send to unsubscribed recipient"), { code: 21610 });

    it("is kept as a STOP from that number: everyone on it is stopped, also where a key is missing or it has an extension, and nobody else", async () => {
      const { t, org, other, asB, add, send, sends } = await setup();
      const keys = { phoneKey: "2395550101" };
      const pat = await add(keys);
      const unkeyed = await add({ primaryName: "Old Pat", primaryPhone: "(239) 555-0101", phoneKey: undefined });
      const spouseOf = await add({ primaryPhone: "239-555-0120", spousePhone: PHONE, phoneKey: "2395550120", spousePhoneKey: "2395550101" });
      const office = await add({ primaryPhone: "239-555-0101 x12", phoneKey: "239555010112" });
      const someone = await add({ primaryPhone: "239-555-0130", phoneKey: "2395550130" });
      const theirs = await add(keys, other);
      create.mockRejectedValue(stoppedThere());
      expect(await told(send(pat))).toEqual({ message: "That text did not go: this number asked to stop texts." });
      expect(await sends()).toEqual([]);
      await t.finishAllScheduledFunctions(() => undefined);

      const { people, stops, records, rest } = await t.run(async (ctx) => ({
        people: await Promise.all([pat, unkeyed, spouseOf, office, someone, theirs].map(async (id) => (await ctx.db.get(id))?.smsConsent)),
        stops: await ctx.db.query("smsStops").collect(),
        records: await ctx.db.query("consentRecords").collect(),
        // Nothing made up on a Timeline, nobody told to fix anything, and the background look is finished.
        rest: [await ctx.db.query("communications").collect(), await ctx.db.query("alerts").collect(), await ctx.db.query("textScans").collect()],
      }));
      expect(people).toEqual(["revoked", "revoked", "revoked", "revoked", "granted", "granted"]);
      expect(stops).toEqual([expect.objectContaining({ organizationId: org, phoneKey: "2395550101", source: "stop_reply", stoppedAt: NOON.getTime() })]);
      expect(new Set(records.map((record) => record.contactId))).toEqual(new Set([pat, unkeyed, spouseOf, office]));
      expect(records).toHaveLength(4);
      for (const record of records) {
        expect(record).toMatchObject({
          action: "revoked", source: "stop_reply", phone: "+12395550101", detail: "The phone network says this number asked to stop texts.",
        });
      }
      expect(rest).toEqual([[], [], []]);

      // From now on it is refused here, before the phone network is asked; another workspace's own number is not stopped.
      create.mockClear().mockResolvedValue({ sid: "SM3" });
      expect(await told(send(pat))).toEqual({ message: "This contact asked not to be texted." });
      const later = await add(keys);
      expect(await told(send(later))).toEqual({ message: "This number asked to stop texts." });
      expect(create).not.toHaveBeenCalled();
      expect(await send(theirs, PHONE, asB)).toMatchObject({ sid: "SM3" });
    });

    it("is kept as well when an earlier try may have gone, which keeps its place and its warning", async () => {
      const { t, add, send, sends } = await setup();
      const pat = await add({ phoneKey: "2395550101" });
      create.mockRejectedValueOnce(new Error("socket hang up")).mockRejectedValue(stoppedThere());
      expect(await told(send(pat))).toMatchObject({ unsure: true });
      await t.finishAllScheduledFunctions(() => undefined);
      expect(await sends()).toHaveLength(1);
      expect(await told(send(pat))).toEqual({ message: "This contact asked not to be texted." });
      expect(create).toHaveBeenCalledTimes(2);
    });
  });

  it("a text that went but could not be put on the Timeline is never said to have failed, and stays counted", async () => {
    const { t, add, send, sends } = await setup();
    const pat = await add();
    // The contact goes while the text is on its way, so its record has nowhere to be kept.
    create.mockImplementation(async () => {
      await t.run((ctx) => ctx.db.delete(pat));
      return { sid: "SM9" };
    });
    expect(await send(pat)).toEqual({ success: true, sid: "SM9", onTimeline: false });
    expect(await sends()).toHaveLength(1);
    expect(await t.run((ctx) => ctx.db.query("communications").collect())).toEqual([]);
  });

  it("no clear answer keeps the place, also when a later try is refused: the first may have gone", async () => {
    const { add, send, sends } = await setup();
    const pat = await add();
    create.mockRejectedValueOnce(new Error("socket hang up")).mockRejectedValue(refused(400));
    expect(await told(send(pat))).toEqual({ message: "We could not confirm whether that text went. Check with them before you send it again.", unsure: true });
    expect(create).toHaveBeenCalledTimes(2);
    expect(await sends()).toHaveLength(1);
  });

  it("a retry that goes through takes one place; texting that is not set up takes none", async () => {
    const { t, org, add, send, sends } = await setup();
    const pat = await add();
    create.mockRejectedValueOnce(refused(503)).mockResolvedValue({ sid: "SM2" });
    expect(await send(pat)).toMatchObject({ sid: "SM2" });
    expect(await sends()).toHaveLength(1);
    vi.stubEnv("TWILIO_AUTH_TOKEN", "");
    expect((await told(send(pat))).message).toBe("Texting is not set up yet, so this was not sent. That is ours to do, not yours.");
    await t.run((ctx) => ctx.db.patch(org, { twilioPhoneNumber: undefined }));
    expect((await told(send(pat))).message).toContain("not set up yet");
    expect(await sends()).toHaveLength(1);
  });
});

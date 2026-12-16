import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { LOG_LIMITS } from "../lib/lastContacted";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

// The contact page's Timeline and Recent notes: finished fields, bounded, only this workspace's own contact; and
// logging a call, which can be taken back together with the "Last contacted" date it set.

const MINUTE = 60_000;
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 9, 12);
afterEach(() => vi.useRealTimers());

type Message = Partial<Doc<"communications">> & Pick<Doc<"communications">, "channel">;

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "log-a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "log-b" });
  const contactId = await createTestContact(t, orgA, { primaryName: "Dana", primaryEmail: "dana@example.test" });
  const theirs = await createTestContact(t, orgB, { primaryName: "Theirs", primaryEmail: "theirs@example.test" });
  const put = (message: Message, to: { organizationId: Id<"organizations">; contactId: Id<"contacts"> } = { organizationId: orgA, contactId }) =>
    t.run((ctx) => ctx.db.insert("communications", { direction: "outbound", createdAt: NOW, ...to, ...message }));
  const asA = t.withIdentity(makeIdentity("org_a"));
  const asB = t.withIdentity(makeIdentity("org_b", "user_b"));
  const asViewer = t.withIdentity(makeIdentity("org_a", "user_viewer"));
  await t.run(async (ctx) => {
    await ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_viewer", name: "V", email: "v@example.test", role: "assistant", createdAt: 1 });
    await ctx.db.insert("users", { organizationId: orgB, clerkUserId: "user_b", name: "B", email: "b@example.test", role: "agent", createdAt: 1 });
  });
  const read = (args: { channel?: "email" | "sms" | "call" | "note"; search?: string; limit?: number } = {}) =>
    asA.query(api.communicationLog.timeline, { contactId, ...args });
  const contact = async () => (await t.run((ctx) => ctx.db.get(contactId)))!;
  const all = () => t.run((ctx) => ctx.db.query("communications").collect());
  return { t, orgA, orgB, contactId, theirs, put, asA, asB, asViewer, read, contact, all };
}

describe("communicationLog.timeline", () => {
  it("gives each message's kind, direction, words and, for what was sent, its outcome; newest first by its date", async () => {
    const { put, read } = await setup();
    await put({ channel: "email", subject: "Homes", body: "<style>p{}</style><p>Two&nbsp;homes &amp; more</p>", toEmail: "dana@example.test", status: "opened", createdAt: NOW - 1 });
    await put({ channel: "sms", direction: "inbound", body: "Yes please", status: "delivered", createdAt: NOW - 2 });
    await put({ channel: "sms", body: "Can we talk?", status: "failed", createdAt: NOW - 3 });
    await put({ channel: "call", body: "Spoke\nabout January", status: "delivered", createdAt: NOW - 4 });
    await put({ channel: "note", body: "Likes blue", createdAt: NOW });
    await put({ channel: "note", direction: "inbound", body: "[Website inquiry]: Is it still for sale?", createdAt: NOW - 5 });
    const { rows, more, searched } = await read();
    expect({ more, searched }).toEqual({ more: false, searched: null });
    expect(rows.map(({ _id: _, at: __, mayChange: ___, ...row }) => row)).toEqual([
      { kind: "note", inbound: false, to: null, subject: null, preview: "Likes blue", opens: false, status: null },
      { kind: "email", inbound: false, to: "dana@example.test", subject: "Homes", preview: "Two homes & more", opens: true, status: "opened" },
      { kind: "sms", inbound: true, to: null, subject: null, preview: "Yes please", opens: false, status: null },
      { kind: "sms", inbound: false, to: null, subject: null, preview: "Can we talk?", opens: false, status: "failed" },
      { kind: "call", inbound: false, to: null, subject: null, preview: "Spoke about January", opens: true, status: null },
      { kind: "inquiry", inbound: true, to: null, subject: null, preview: "Is it still for sale?", opens: false, status: null },
    ]);
  });

  it("filters by kind, and a long message comes as one line with more to read", async () => {
    const { put, read } = await setup();
    await put({ channel: "note", body: "long ".repeat(100) });
    await put({ channel: "call" });
    const { rows } = await read({ channel: "note" });
    expect(rows).toHaveLength(1);
    expect(rows[0].preview.length).toBeLessThanOrEqual(141);
    expect(rows[0]).toMatchObject({ opens: true });
    expect((await read({ channel: "call" })).rows[0]).toMatchObject({ preview: "", opens: false });
  });

  it("shows 20 at first, never more than 100 or fewer than 1 whatever is asked, and says when there are older ones", async () => {
    const { put, read } = await setup();
    for (let at = 0; at < 105; at++) await put({ channel: "note", body: `n${at}`, createdAt: NOW - at });
    expect((await read()).rows).toHaveLength(20);
    expect((await read({ limit: 9_000 })).rows).toHaveLength(100);
    expect((await read({ limit: 9_000 })).more).toBe(true);
    expect((await read({ limit: -4 })).rows).toHaveLength(1);
    expect((await read({ channel: "call" })).more).toBe(false);
  });

  it("exactly twenty: nothing older is promised", async () => {
    const { put, read } = await setup();
    for (let at = 0; at < 20; at++) await put({ channel: "note", body: "n", createdAt: NOW - at });
    expect((await read()).more).toBe(false);
  });

  it("searches subjects and words, never markup, through the newest 200, and says when older ones were not searched", async () => {
    const { put, read } = await setup();
    await put({ channel: "note", body: "the oldest mentions a Dock", createdAt: NOW - DAY });
    for (let at = 0; at < 199; at++) await put({ channel: "note", body: "nothing", createdAt: NOW - at });
    expect(await read({ search: "dock" })).toMatchObject({ rows: [{ preview: "the oldest mentions a Dock" }], searched: { count: 200, older: false } });
    await put({ channel: "email", subject: "Closing date", body: '<p class="dock">Friday</p>', createdAt: NOW + 1 });
    expect(await read({ search: " DOCK " })).toMatchObject({ rows: [], more: false, searched: { count: 200, older: true } });
    expect((await read({ search: "closing  date" })).rows).toHaveLength(1);
    expect((await read({ search: "nothing" })).rows).toHaveLength(20);
    expect((await read({ search: "nothing" })).more).toBe(true);
    expect((await read({ search: "   " })).searched).toBeNull();
  });

  it("gives nothing for another workspace's contact, a deleted one, or a row another workspace wrote on this contact", async () => {
    const { t, orgB, contactId, theirs, put, asA, asB, read } = await setup();
    const nothing = { rows: [], more: false, searched: null };
    const mine = await put({ channel: "note", body: "mine" });
    const foreign = await put({ channel: "note", body: "theirs" }, { organizationId: orgB, contactId: theirs });
    const stray = await put({ channel: "note", body: "stray", createdAt: NOW + 1 }, { organizationId: orgB, contactId });
    expect(await asB.query(api.communicationLog.timeline, { contactId })).toEqual(nothing);
    expect(await asA.query(api.communicationLog.timeline, { contactId: theirs })).toEqual(nothing);
    expect(await asB.query(api.communicationLog.recentNotes, { contactId })).toEqual([]);
    expect((await read()).rows.map((row) => row.preview)).toEqual(["mine"]);
    expect((await asA.query(api.communicationLog.recentNotes, { contactId })).map((note) => note.body)).toEqual(["mine"]);
    expect(await asA.query(api.communicationLog.message, { id: mine })).toEqual({ text: "mine", html: false });
    for (const id of [foreign, stray]) expect(await asA.query(api.communicationLog.message, { id })).toBeNull();
    expect(await asB.query(api.communicationLog.message, { id: mine })).toBeNull();
    await expect(t.query(api.communicationLog.timeline, { contactId })).rejects.toThrow();
    await t.run((ctx) => ctx.db.patch(contactId, { deletedAt: NOW }));
    expect(await read()).toEqual(nothing);
    expect(await asA.query(api.communicationLog.recentNotes, { contactId })).toEqual([]);
    expect(await asA.query(api.communicationLog.message, { id: mine })).toBeNull();
  });
});

describe("communicationLog.message and recentNotes", () => {
  it("gives the full text: an email's markup marked as such, an inquiry without its mark", async () => {
    const { put, asA } = await setup();
    const email = await put({ channel: "email", body: "<p>Hi</p>" });
    const inquiry = await put({ channel: "note", direction: "inbound", body: "[Website inquiry]: Still\nfor sale?" });
    expect(await asA.query(api.communicationLog.message, { id: email })).toEqual({ text: "<p>Hi</p>", html: true });
    expect(await asA.query(api.communicationLog.message, { id: inquiry })).toEqual({ text: "Still\nfor sale?", html: false });
  });

  it("the newest three notes, in full, and no calls", async () => {
    const { contactId, put, asA } = await setup();
    for (let at = 0; at < 5; at++) await put({ channel: "note", body: `note ${at} ${"x".repeat(300)}`, createdAt: NOW - at });
    await put({ channel: "call", body: "a call", createdAt: NOW + 1 });
    const notes = await asA.query(api.communicationLog.recentNotes, { contactId });
    expect(notes.map(({ body, createdAt }) => ({ body, createdAt }))).toEqual(
      [0, 1, 2].map((at) => ({ body: `note ${at} ${"x".repeat(300)}`, createdAt: NOW - at })),
    );
    for (const note of notes) expect(Object.keys(note).sort()).toEqual(["_id", "body", "createdAt"]);
  });
});

describe("logging and taking back a call", () => {
  it("undo takes the call away and puts Last contacted back, also when there was none", async () => {
    const { t, contactId, asA, contact, all } = await setup();
    for (const before of [undefined, NOW - 30 * DAY]) {
      await t.run((ctx) => ctx.db.patch(contactId, { lastContactedAt: before }));
      const id = await asA.mutation(api.communicationLog.logCall, { contactId, direction: "outbound", body: "  Spoke  " });
      expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ body: "Spoke", lastContactedBefore: before ?? null });
      expect((await contact()).lastContactedAt).not.toBe(before);
      expect(await asA.mutation(api.communicationLog.undoCall, { id })).toBe(true);
      expect((await contact()).lastContactedAt).toBe(before);
      expect(await all()).toEqual([]);
      expect(await asA.mutation(api.communicationLog.undoCall, { id })).toBe(false);
    }
  });

  it("a call older than the last contact changes nothing, nor does taking it back", async () => {
    const { t, contactId, asA, contact } = await setup();
    const at = Date.now() - DAY;
    await t.run((ctx) => ctx.db.patch(contactId, { lastContactedAt: at }));
    const id = await asA.mutation(api.communicationLog.logCall, { contactId, direction: "inbound", callDate: at - DAY });
    expect(await t.run((ctx) => ctx.db.get(id))).not.toHaveProperty("lastContactedBefore");
    await asA.mutation(api.communicationLog.undoCall, { id });
    expect((await contact()).lastContactedAt).toBe(at);
  });

  it("something newer since keeps its date", async () => {
    const { t, contactId, asA, contact } = await setup();
    const id = await asA.mutation(api.communicationLog.logCall, { contactId, direction: "outbound", callDate: Date.now() - MINUTE });
    const newer = Date.now();
    await t.run((ctx) => ctx.db.patch(contactId, { lastContactedAt: newer }));
    expect(await asA.mutation(api.communicationLog.undoCall, { id })).toBe(true);
    expect((await contact()).lastContactedAt).toBe(newer);
  });

  it("the same call logged twice, both taken back in either order: the first date is back", async () => {
    const { t, contactId, asA, contact } = await setup();
    const first = Date.now() - 30 * DAY;
    for (const order of [[0, 1], [1, 0]]) {
      await t.run((ctx) => ctx.db.patch(contactId, { lastContactedAt: first }));
      const ids = [];
      for (const ago of [5, 4]) {
        ids.push(await asA.mutation(api.communicationLog.logCall, { contactId, direction: "outbound", callDate: Date.now() - ago * MINUTE }));
      }
      for (const at of order) expect(await asA.mutation(api.communicationLog.undoCall, { id: ids[at] })).toBe(true);
      expect((await contact()).lastContactedAt).toBe(first);
    }
  });

  it("the same call logged twice in one minute: undoing one leaves the other's date, undoing both brings the first back", async () => {
    const { t, contactId, asA, contact } = await setup();
    const at = Date.now() - 3 * MINUTE;
    for (const before of [undefined, at - 30 * DAY]) {
      for (const order of [[0, 1, 2], [2, 1, 0], [1, 2, 0]]) {
        await t.run((ctx) => ctx.db.patch(contactId, { lastContactedAt: before }));
        const ids: Id<"communications">[] = [];
        for (let press = 0; press < 3; press++) ids.push(await asA.mutation(api.communicationLog.logCall, { contactId, direction: "outbound", callDate: at }));
        for (const [done, which] of order.entries()) {
          expect(await asA.mutation(api.communicationLog.undoCall, { id: ids[which] })).toBe(true);
          expect((await contact()).lastContactedAt).toBe(done === 2 ? before : at);
        }
      }
    }
  });

  it("logged as now, then again as an hour ago: undoing the first leaves the hour ago, undoing both the date before", async () => {
    const { t, contactId, asA, contact } = await setup();
    const before = Date.now() - 30 * DAY;
    await t.run((ctx) => ctx.db.patch(contactId, { lastContactedAt: before }));
    const wrong = await asA.mutation(api.communicationLog.logCall, { contactId, direction: "outbound" });
    const anHourAgo = Date.now() - 60 * MINUTE;
    const right = await asA.mutation(api.communicationLog.logCall, { contactId, direction: "outbound", callDate: anHourAgo });
    await asA.mutation(api.communicationLog.undoCall, { id: wrong });
    expect((await contact()).lastContactedAt).toBe(anHourAgo);
    await asA.mutation(api.communicationLog.undoCall, { id: right });
    expect((await contact()).lastContactedAt).toBe(before);
  });

  it("an email sent before the call and confirmed after it keeps its date; a note, a newsletter or one that bounced never does", async () => {
    const { t, contactId, put, asA, contact } = await setup();
    const before = Date.now() - 30 * DAY;
    await t.run((ctx) => ctx.db.patch(contactId, { lastContactedAt: before }));
    const sentAt = Date.now() - 2 * MINUTE;
    await put({ channel: "email", status: "queued", externalId: "e1", createdAt: sentAt });
    await put({ channel: "email", status: "bounced", createdAt: sentAt + 1 });
    await put({ channel: "note", body: "x", createdAt: sentAt + 2 });
    // Waiting still: it does not count, so the date before comes back.
    const first = await asA.mutation(api.communicationLog.logCall, { contactId, direction: "outbound" });
    await asA.mutation(api.communicationLog.undoCall, { id: first });
    expect((await contact()).lastContactedAt).toBe(before);
    const second = await asA.mutation(api.communicationLog.logCall, { contactId, direction: "outbound" });
    await t.mutation(internal.communications.updateStatus, { externalId: "e1", status: "delivered" });
    await asA.mutation(api.communicationLog.undoCall, { id: second });
    expect((await contact()).lastContactedAt).toBe(sentAt);
  });

  it("only a logged call, for as long as it is kept, only by someone who may edit, only here, never on a deleted contact", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const { t, contactId, put, asA, asB, asViewer, all } = await setup();
    const id = await asA.mutation(api.communicationLog.logCall, { contactId, direction: "outbound" });
    const note = await put({ channel: "note", body: "kept" });
    expect(await asA.mutation(api.communicationLog.undoCall, { id: note })).toBe(false);
    expect(await asB.mutation(api.communicationLog.undoCall, { id })).toBe(false);
    await expect(asViewer.mutation(api.communicationLog.undoCall, { id })).rejects.toThrow();
    await t.run((ctx) => ctx.db.patch(contactId, { deletedAt: NOW }));
    expect(await asA.mutation(api.communicationLog.undoCall, { id })).toBe(false);
    await t.run((ctx) => ctx.db.patch(contactId, { deletedAt: undefined }));
    vi.setSystemTime(NOW + 3 * DAY);
    expect(await asA.mutation(api.communicationLog.undoCall, { id })).toBe(true);
    expect((await all()).map((row) => row._id)).toEqual([note]);
  });

  it("refuses a deleted contact, another workspace's, a viewer, an empty or over-long note, and a date that is not one", async () => {
    const { t, contactId, theirs, asA, asViewer, all } = await setup();
    const call = { contactId, direction: "outbound" as const };
    const tooLong = "x".repeat(LOG_LIMITS.words + 1);
    await expect(asA.mutation(api.communicationLog.logCall, { ...call, contactId: theirs })).rejects.toThrow("Contact not found");
    await expect(asA.mutation(api.communicationLog.addNote, { contactId: theirs, body: "x" })).rejects.toThrow("Contact not found");
    await expect(asViewer.mutation(api.communicationLog.logCall, call)).rejects.toThrow();
    await expect(asViewer.mutation(api.communicationLog.addNote, { contactId, body: "x" })).rejects.toThrow();
    await expect(asA.mutation(api.communicationLog.addNote, { contactId, body: "  \n " })).rejects.toThrow("Write the note first");
    await expect(asA.mutation(api.communicationLog.addNote, { contactId, body: tooLong })).rejects.toThrow("5000");
    await expect(asA.mutation(api.communicationLog.logCall, { ...call, body: tooLong })).rejects.toThrow("5000");
    for (const callDate of [0, Number.NaN, -Infinity]) await expect(asA.mutation(api.communicationLog.logCall, { ...call, callDate })).rejects.toThrow("Choose when");
    await t.run((ctx) => ctx.db.patch(contactId, { deletedAt: NOW }));
    await expect(asA.mutation(api.communicationLog.logCall, call)).rejects.toThrow("Contact not found");
    await expect(asA.mutation(api.communicationLog.addNote, { contactId, body: "x" })).rejects.toThrow("Contact not found");
    expect(await all()).toEqual([]);
  });
});

describe("taking back a call: only by whoever logged it, or the owner", () => {
  it("another agent of the workspace cannot take back someone's call; they and the owner can", async () => {
    const { t, orgA, contactId, asA, all } = await setup();
    await t.run((ctx) => ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_kim", name: "Kim", email: "k@example.test", role: "agent", createdAt: 1 }));
    await t.run((ctx) => ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_lou", name: "Lou", email: "l@example.test", role: "agent", createdAt: 1 }));
    const kim = t.withIdentity(makeIdentity("org_a", "user_kim"));
    const lou = t.withIdentity(makeIdentity("org_a", "user_lou"));
    const first = await kim.mutation(api.communicationLog.logCall, { contactId, direction: "outbound" });
    expect((await all()).find((row) => row._id === first)?.loggedBy).toBe("user_kim");
    expect(await lou.mutation(api.communicationLog.undoCall, { id: first })).toBe(false);
    expect((await all()).some((row) => row._id === first)).toBe(true);
    expect(await kim.mutation(api.communicationLog.undoCall, { id: first })).toBe(true);
    const second = await kim.mutation(api.communicationLog.logCall, { contactId, direction: "outbound" });
    // The workspace's owner.
    expect(await asA.mutation(api.communicationLog.undoCall, { id: second })).toBe(true);
    expect(await all()).toEqual([]);
  });

  it("a call logged before who logged it was kept is taken back by the owner only", async () => {
    const { t, orgA, contactId, asA, put } = await setup();
    await t.run((ctx) => ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_kim", name: "Kim", email: "k@example.test", role: "agent", createdAt: 1 }));
    const kim = t.withIdentity(makeIdentity("org_a", "user_kim"));
    const id = await put({ channel: "call", createdAt: Date.now() });
    expect(await kim.mutation(api.communicationLog.undoCall, { id })).toBe(false);
    expect(await asA.mutation(api.communicationLog.undoCall, { id })).toBe(true);
  });

  it("an admin cannot take back someone else's call (whether they should is the owner's question)", async () => {
    const { t, orgA, contactId, all } = await setup();
    await t.run(async (ctx) => {
      await ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_kim", name: "Kim", email: "k@example.test", role: "agent", createdAt: 1 });
      await ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_ada", name: "Ada", email: "a@example.test", role: "admin", createdAt: 1 });
    });
    const id = await t.withIdentity(makeIdentity("org_a", "user_kim")).mutation(api.communicationLog.logCall, { contactId, direction: "outbound" });
    expect(await t.withIdentity(makeIdentity("org_a", "user_ada")).mutation(api.communicationLog.undoCall, { id })).toBe(false);
    expect((await all()).map((row) => row._id)).toEqual([id]);
  });
});

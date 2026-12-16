import { afterEach, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { LOG_LIMITS } from "../lib/lastContacted";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

// A logged call can be changed (who called, when, the notes) by whoever logged it or the owner, for as long as it is
// kept, and "Last contacted" stays true: a changed time is as if the call were taken back and logged again at the new
// one. Taking a call back has no time limit; one from before the date it replaced was kept still leaves a true date.

const MINUTE = 60_000;
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 9, 12);
afterEach(() => vi.useRealTimers());

type Message = Partial<Doc<"communications">> & Pick<Doc<"communications">, "channel">;

async function setup() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "edit-a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "edit-b" });
  const contactId = await createTestContact(t, orgA, { primaryName: "Dana", primaryEmail: "dana@example.test" });
  const theirs = await createTestContact(t, orgB, { primaryName: "Theirs", primaryEmail: "theirs@example.test" });
  await t.run(async (ctx) => {
    for (const [clerkUserId, role] of [["user_kim", "agent"], ["user_lou", "agent"], ["user_viewer", "assistant"]] as const) {
      await ctx.db.insert("users", { organizationId: orgA, clerkUserId, name: clerkUserId, email: `${clerkUserId}@example.test`, role, createdAt: 1 });
    }
    await ctx.db.insert("users", { organizationId: orgB, clerkUserId: "user_b", name: "B", email: "b@example.test", role: "agent", createdAt: 1 });
  });
  const owner = t.withIdentity(makeIdentity("org_a"));
  const kim = t.withIdentity(makeIdentity("org_a", "user_kim"));
  const lou = t.withIdentity(makeIdentity("org_a", "user_lou"));
  const viewer = t.withIdentity(makeIdentity("org_a", "user_viewer"));
  const asB = t.withIdentity(makeIdentity("org_b", "user_b"));
  const put = (message: Message, to: { organizationId: Id<"organizations">; contactId: Id<"contacts"> } = { organizationId: orgA, contactId }) =>
    t.run((ctx) => ctx.db.insert("communications", { direction: "outbound", createdAt: NOW, ...to, ...message }));
  const last = async () => (await t.run((ctx) => ctx.db.get(contactId)))!.lastContactedAt;
  const setLast = (at: number | undefined) => t.run((ctx) => ctx.db.patch(contactId, { lastContactedAt: at }));
  const row = (id: Id<"communications">) => t.run((ctx) => ctx.db.get(id));
  const change = { direction: "outbound" as const, body: "" };
  return { t, orgA, orgB, contactId, theirs, owner, kim, lou, viewer, asB, put, last, setLast, row, change };
}

it("whoever logged a call, or the owner, can take it back days later; another agent still cannot", async () => {
  const { contactId, owner, kim, lou, row } = await setup();
  const first = await kim.mutation(api.communicationLog.logCall, { contactId, direction: "outbound" });
  const second = await kim.mutation(api.communicationLog.logCall, { contactId, direction: "outbound" });
  vi.setSystemTime(NOW + 5 * DAY);
  expect(await lou.mutation(api.communicationLog.undoCall, { id: first })).toBe(false);
  expect(await kim.mutation(api.communicationLog.undoCall, { id: first })).toBe(true);
  expect(await owner.mutation(api.communicationLog.undoCall, { id: second })).toBe(true);
  expect(await row(first)).toBeNull();
  expect(await row(second)).toBeNull();
});

it("an old call kept without the date it replaced, taken back, leaves the newest real contact before it, or none", async () => {
  const { put, owner, setLast, last } = await setup();
  const emailAt = NOW - 5 * DAY;
  await put({ channel: "email", status: "delivered", createdAt: emailAt });
  const callAt = NOW - 2 * DAY;
  const old = await put({ channel: "call", status: "delivered", createdAt: callAt });
  await setLast(callAt);
  expect(await owner.mutation(api.communicationLog.undoCall, { id: old })).toBe(true);
  expect(await last()).toBe(emailAt);
});

it("two old calls at the same time, neither keeping the date before: the date stays until both are gone", async () => {
  const { put, owner, setLast, last } = await setup();
  const callAt = NOW - 2 * DAY;
  const one = await put({ channel: "call", status: "delivered", createdAt: callAt });
  const two = await put({ channel: "call", status: "delivered", createdAt: callAt });
  await setLast(callAt);
  expect(await owner.mutation(api.communicationLog.undoCall, { id: one })).toBe(true);
  expect(await last()).toBe(callAt);
  expect(await owner.mutation(api.communicationLog.undoCall, { id: two })).toBe(true);
  expect(await last()).toBeUndefined();
});

it("who called and the notes are changed in place; the Timeline shows the call as corrected; the date is untouched", async () => {
  const { contactId, kim, last, row } = await setup();
  const id = await kim.mutation(api.communicationLog.logCall, { contactId, direction: "outbound", body: "Wrong words" });
  const at = (await row(id))!.createdAt;
  expect(await kim.mutation(api.communicationLog.editCall, { id, direction: "inbound", callDate: at, body: "  Asked about January  " })).toBe(true);
  expect(await row(id)).toMatchObject({ direction: "inbound", body: "Asked about January", createdAt: at, loggedBy: "user_kim" });
  expect(await last()).toBe(at);
  const { rows } = await kim.query(api.communicationLog.timeline, { contactId });
  expect(rows).toMatchObject([{ _id: id, kind: "call", inbound: true, preview: "Asked about January", at }]);
  // Notes emptied are gone, not kept as blank.
  expect(await kim.mutation(api.communicationLog.editCall, { id, direction: "inbound", callDate: at, body: "   " })).toBe(true);
  expect((await row(id))!.body).toBeUndefined();
});

it("a call moved to an earlier time: Last contacted follows it, but never before something real that is later", async () => {
  const { contactId, kim, put, setLast, last } = await setup();
  const before = NOW - 30 * DAY;
  await setLast(before);
  const id = await kim.mutation(api.communicationLog.logCall, { contactId, direction: "outbound" });
  expect(await last()).toBe(NOW);
  const anHourAgo = NOW - 60 * MINUTE;
  expect(await kim.mutation(api.communicationLog.editCall, { id, direction: "outbound", callDate: anHourAgo, body: "" })).toBe(true);
  expect(await last()).toBe(anHourAgo);
  // An email that went through three days ago is now the newest real contact once the call goes back past it.
  const emailAt = NOW - 3 * DAY;
  await put({ channel: "email", status: "delivered", createdAt: emailAt });
  expect(await kim.mutation(api.communicationLog.editCall, { id, direction: "outbound", callDate: NOW - 10 * DAY, body: "" })).toBe(true);
  expect(await last()).toBe(emailAt);
  // Taken back after all that, the date stays the email's.
  expect(await kim.mutation(api.communicationLog.undoCall, { id })).toBe(true);
  expect(await last()).toBe(emailAt);
});

it("a call moved later, then taken back: the date it replaced comes back", async () => {
  const { contactId, kim, setLast, last } = await setup();
  const before = NOW - 30 * DAY;
  await setLast(before);
  const id = await kim.mutation(api.communicationLog.logCall, { contactId, direction: "outbound", callDate: NOW - 2 * DAY });
  expect(await last()).toBe(NOW - 2 * DAY);
  expect(await kim.mutation(api.communicationLog.editCall, { id, direction: "outbound", callDate: NOW - DAY, body: "" })).toBe(true);
  expect(await last()).toBe(NOW - DAY);
  // A time later than now is held to now, as when logging.
  expect(await kim.mutation(api.communicationLog.editCall, { id, direction: "outbound", callDate: NOW + DAY, body: "" })).toBe(true);
  expect(await last()).toBe(NOW);
  expect(await kim.mutation(api.communicationLog.undoCall, { id })).toBe(true);
  expect(await last()).toBe(before);
});

it("a call that never held the date, moved to be the newest, takes it; moved back again, gives it back", async () => {
  const { contactId, kim, put, setLast, last } = await setup();
  const emailAt = NOW - DAY;
  await put({ channel: "email", status: "delivered", createdAt: emailAt });
  await setLast(emailAt);
  const id = await kim.mutation(api.communicationLog.logCall, { contactId, direction: "outbound", callDate: NOW - 5 * DAY });
  expect(await last()).toBe(emailAt);
  expect(await kim.mutation(api.communicationLog.editCall, { id, direction: "outbound", callDate: NOW - 60 * MINUTE, body: "" })).toBe(true);
  expect(await last()).toBe(NOW - 60 * MINUTE);
  expect(await kim.mutation(api.communicationLog.editCall, { id, direction: "outbound", callDate: NOW - 5 * DAY, body: "" })).toBe(true);
  expect(await last()).toBe(emailAt);
});

it("only whoever logged it or the owner, only a call, only here; a viewer is refused; bad notes or a date that is not one throw", async () => {
  const { t, contactId, theirs, owner, kim, lou, viewer, asB, put, row, change } = await setup();
  const id = await kim.mutation(api.communicationLog.logCall, { contactId, direction: "outbound", body: "Kept" });
  const edit = { id, ...change, callDate: NOW };
  expect(await lou.mutation(api.communicationLog.editCall, edit)).toBe(false);
  expect(await asB.mutation(api.communicationLog.editCall, edit)).toBe(false);
  await expect(viewer.mutation(api.communicationLog.editCall, edit)).rejects.toThrow();
  const note = await put({ channel: "note", body: "A note" });
  expect(await owner.mutation(api.communicationLog.editCall, { ...edit, id: note })).toBe(false);
  const theirCall = await asB.mutation(api.communicationLog.logCall, { contactId: theirs, direction: "outbound" });
  expect(await owner.mutation(api.communicationLog.editCall, { ...edit, id: theirCall })).toBe(false);
  await expect(kim.mutation(api.communicationLog.editCall, { ...edit, body: "x".repeat(LOG_LIMITS.words + 1) })).rejects.toThrow(
    `Keep the notes to ${LOG_LIMITS.words} characters.`,
  );
  await expect(kim.mutation(api.communicationLog.editCall, { ...edit, callDate: Date.UTC(1999, 0, 1) })).rejects.toThrow("Choose when the call was.");
  await expect(kim.mutation(api.communicationLog.editCall, { ...edit, callDate: Number.NaN })).rejects.toThrow("Choose when the call was.");
  expect((await row(id))!.body).toBe("Kept");
  await t.run((ctx) => ctx.db.patch(contactId, { deletedAt: NOW }));
  expect(await kim.mutation(api.communicationLog.editCall, edit)).toBe(false);
  // The owner may change anyone's.
  await t.run((ctx) => ctx.db.patch(contactId, { deletedAt: undefined }));
  expect(await owner.mutation(api.communicationLog.editCall, { ...edit, direction: "inbound" })).toBe(true);
  expect((await row(id))!.direction).toBe("inbound");
});

it("an admin who is not the owner can neither change nor take back someone else's call, and is not offered to", async () => {
  const { t, orgA, contactId, kim, row } = await setup();
  await t.run((ctx) => ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_ada", name: "Ada", email: "a@example.test", role: "admin", createdAt: 1 }));
  const ada = t.withIdentity(makeIdentity("org_a", "user_ada"));
  const id = await kim.mutation(api.communicationLog.logCall, { contactId, direction: "outbound", body: "Kept" });
  expect(await ada.mutation(api.communicationLog.editCall, { id, direction: "inbound", callDate: NOW, body: "" })).toBe(false);
  expect(await ada.mutation(api.communicationLog.undoCall, { id })).toBe(false);
  expect((await ada.query(api.communicationLog.timeline, { contactId })).rows.map((one) => one.mayChange)).toEqual([false]);
  expect(await row(id)).toMatchObject({ direction: "outbound", body: "Kept" });
  // Their own call they may.
  const own = await ada.mutation(api.communicationLog.logCall, { contactId, direction: "outbound" });
  expect(await ada.mutation(api.communicationLog.editCall, { id: own, direction: "inbound", callDate: NOW, body: "" })).toBe(true);
});

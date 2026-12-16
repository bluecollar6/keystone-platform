import { afterEach, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

// The contact Timeline says, on each call, whether this viewer may take it back or change it: exactly who undoCall and
// editCall let (whoever logged it, or the owner; an old one with nobody kept, the owner only), for as long as it is kept.
// False for everything else.

const MINUTE = 60_000;
const NOW = Date.UTC(2026, 11, 9, 12);
afterEach(() => vi.useRealTimers());

async function setup() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "rm-a" });
  const contactId = await createTestContact(t, orgA, { primaryName: "Dana", primaryEmail: "dana@example.test" });
  await t.run(async (ctx) => {
    for (const [clerkUserId, role] of [["user_agent", "agent"], ["user_other", "agent"], ["user_viewer", "assistant"]] as const) {
      await ctx.db.insert("users", { organizationId: orgA, clerkUserId, name: clerkUserId, email: `${clerkUserId}@example.test`, role, createdAt: 1 });
    }
  });
  const owner = t.withIdentity(makeIdentity("org_a"));
  const agent = t.withIdentity(makeIdentity("org_a", "user_agent"));
  const other = t.withIdentity(makeIdentity("org_a", "user_other"));
  const viewer = t.withIdentity(makeIdentity("org_a", "user_viewer"));
  type Reader = typeof owner;
  /** Each row and whether this person may change it, as they read the Timeline. */
  const until = async (who: Reader) =>
    (await who.query(api.communicationLog.timeline, { contactId })).rows.map((row) => [row._id, row.mayChange] as const);
  return { t, orgA, contactId, owner, agent, other, viewer, until };
}

it("a call: whoever logged it and the owner may change it; another member and a viewer may not", async () => {
  const { contactId, owner, agent, other, viewer, until } = await setup();
  const call = await agent.mutation(api.communicationLog.logCall, { contactId, direction: "outbound" });
  expect(await until(agent)).toEqual([[call, true]]);
  expect(await until(owner)).toEqual([[call, true]]);
  expect(await until(other)).toEqual([[call, false]]);
  expect(await until(viewer)).toEqual([[call, false]]);
});

it("the owner's own call is theirs to take back; nobody else's", async () => {
  const { contactId, owner, agent, until } = await setup();
  const call = await owner.mutation(api.communicationLog.logCall, { contactId, direction: "inbound" });
  expect(await until(owner)).toEqual([[call, true]]);
  expect(await until(agent)).toEqual([[call, false]]);
});

it("an old call with nobody kept as its logger: the owner only, as undoCall says", async () => {
  const { t, orgA, contactId, owner, agent, until } = await setup();
  const call = await t.run((ctx) =>
    ctx.db.insert("communications", { organizationId: orgA, contactId, channel: "call", direction: "outbound", createdAt: NOW }),
  );
  expect(await until(owner)).toEqual([[call, true]]);
  expect(await until(agent)).toEqual([[call, false]]);
});

it("a note, an email or a text is never offered; a call still is days later, and taking it back still works", async () => {
  const { t, orgA, contactId, owner, until } = await setup();
  for (const channel of ["note", "email", "sms"] as const) {
    await t.run((ctx) => ctx.db.insert("communications", { organizationId: orgA, contactId, channel, direction: "outbound", body: "x", createdAt: NOW - 1 }));
  }
  const call = await owner.mutation(api.communicationLog.logCall, { contactId, direction: "outbound" });
  const first = await until(owner);
  expect(first.map(([, value]) => value)).toEqual([true, false, false, false]);
  vi.setSystemTime(NOW + 3 * 24 * 60 * MINUTE);
  expect(await until(owner)).toEqual(first);
  expect(await owner.mutation(api.communicationLog.undoCall, { id: call })).toBe(true);
});

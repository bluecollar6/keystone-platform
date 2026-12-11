import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Webhook } from "svix";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { LOOK_ONLY_READ } from "../brandWebsite";
import { BRAND_READS_PER_HOUR } from "../lib/brandWebsite";
import { INVITE_DAYS, OWNS_THE_MOST, REFUSAL_WORDS, TEAM_INVITES_MAX, TEAM_WORDS, WORKSPACES_OWNED_MAX, roleFor } from "../lib/team";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/** Who may do what in a workspace: what Clerk's events do to people's roles, and the Team page's reads and changes. */

const secret = "whsec_" + Buffer.from("test-secret-with-sufficient-length").toString("base64");
beforeEach(() => void vi.stubEnv("CLERK_WEBHOOK_SECRET", secret));
afterEach(() => vi.unstubAllEnvs());

type T = ReturnType<typeof createTestConvex>;

/** Deliver one signed Clerk event, shaped as Clerk documents it. */
async function deliver(t: T, type: string, timestamp: number, data: unknown): Promise<number> {
  const body = JSON.stringify({ type, timestamp, data, object: "event" });
  const time = new Date();
  const id = `msg_${type}_${timestamp}`;
  const response = await t
    .fetch("/clerk-webhook", {
      method: "POST",
      body,
      headers: {
        "svix-id": id,
        "svix-timestamp": String(Math.floor(time.getTime() / 1000)),
        "svix-signature": new Webhook(secret).sign(id, time, body),
      },
    })
    // An error inside the handler is a 500 to Clerk, which sends the event again later.
    .catch(() => ({ status: 500 }));
  return response.status;
}

const person = (id: string, first: string | null, last: string | null, identifier: string) => ({
  user_id: id, first_name: first, last_name: last, identifier, image_url: `https://img.example.test/${id}`, has_image: false,
});
const membership = (org: string, role: string, who: ReturnType<typeof person>) => ({
  id: `mem_${who.user_id}`, role, organization: { id: org, name: "Ana's Real Estate" }, public_user_data: who, public_metadata: {},
});
const rowOf = (t: T, clerkUserId: string) =>
  t.run((ctx) => ctx.db.query("users").withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId)).first());

describe("the person who makes a workspace at sign-up", () => {
  const creator = person("user_ana", "Ana", "Reyes", "ana@example.test");
  const events = {
    org: (t: T) => deliver(t, "organization.created", 1000, { id: "org_new", name: "Ana's Real Estate", created_by: "user_ana", slug: "ana-1" }),
    member: (t: T) => deliver(t, "organizationMembership.created", 1001, membership("org_new", "org:admin", creator)),
    user: (t: T) =>
      deliver(t, "user.created", 900, {
        id: "user_ana", first_name: "Ana", last_name: "Reyes", image_url: "", primary_email_address_id: "e1",
        email_addresses: [{ id: "e1", email_address: "ana@example.test" }],
      }),
    /** The sign-up page itself, which does not wait for any event. */
    page: async (t: T) => {
      const me = t.withIdentity(makeIdentity("org_new", "user_ana"));
      await me.mutation(api.organizations.bootstrapFromIdentity, { name: "Ana's Real Estate" });
      await me.mutation(api.organizations.saveOnboardingProfile, { agentName: "Ana Reyes" });
      return 200;
    },
  };
  type Step = keyof typeof events;
  const orders = (steps: Step[]): Step[][] =>
    steps.length < 2 ? [steps] : steps.flatMap((first) => orders(steps.filter((step) => step !== first)).map((rest) => [first, ...rest]));

  it.each(orders(["org", "member", "user", "page"]).map((order) => [order.join(", "), order] as const))(
    "owns it and can do everything, whatever order it arrives in: %s",
    async (_name, order) => {
      const t = createTestConvex();
      const failed: Step[] = [];
      for (const step of order) if ((await events[step](t)) !== 200) failed.push(step);
      // Only the membership may arrive too early; Clerk sends it again.
      expect(failed.every((step) => step === "member")).toBe(true);
      for (const step of failed) expect(await events[step](t)).toBe(200);

      const rows = await t.run((ctx) => ctx.db.query("users").collect());
      expect(rows).toHaveLength(1);
      expect(rows[0].role).toBe("owner");
      expect(await t.run((ctx) => ctx.db.query("organizations").collect())).toHaveLength(1);
      const me = t.withIdentity(makeIdentity("org_new", "user_ana"));
      await me.mutation(api.contacts.create, { primaryName: "First client" });
      await me.mutation(api.websiteSettings.updateMailingAddress, { physicalAddress: "1 Main St" });
      expect((await me.query(api.users.list, {}))[0]).toMatchObject({ role: "owner", unchosen: false });
    },
  );

  it("is never made view-only, even if Clerk calls them a plain member", async () => {
    const t = createTestConvex();
    await events.org(t);
    expect(await deliver(t, "organizationMembership.created", 1001, membership("org_new", "org:member", creator))).toBe(200);
    expect((await rowOf(t, "user_ana"))?.role).toBe("owner");
  });

  it("is an admin with full edit when Clerk names someone else as the creator", async () => {
    const t = createTestConvex();
    await deliver(t, "organization.created", 1000, { id: "org_new", name: "Ana's", created_by: "user_other", slug: "ana-1" });
    await events.member(t);
    expect((await rowOf(t, "user_ana"))?.role).toBe("admin");
    await t.withIdentity(makeIdentity("org_new", "user_ana")).mutation(api.websiteSettings.updateMailingAddress, { physicalAddress: "1 Main St" });
  });
});

async function team() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", ownerId: "user_owner" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", ownerId: "user_b", subdomain: "b" });
  const add = (organizationId: Id<"organizations">, clerkUserId: string, role: "owner" | "admin" | "agent" | "assistant", name: string, viewOnly?: boolean) =>
    t.run((ctx) =>
      ctx.db.insert("users", { organizationId, clerkUserId, role, name, viewOnly, email: `${clerkUserId}@example.test`, phone: "239", createdAt: 5 }),
    );
  const ids = {
    owner: await add(orgA, "user_owner", "owner", "Olive"),
    admin: await add(orgA, "user_admin", "admin", "Adam"),
    agent: await add(orgA, "user_agent", "agent", "Zed"),
    viewer: await add(orgA, "user_viewer", "assistant", "Vera", true),
    other: await add(orgB, "user_b", "owner", "Bea"),
  };
  const as = (org: string, user: string) => t.withIdentity(makeIdentity(org, user));
  const join = (timestamp: number, role: string, id: string, identifier: string) =>
    deliver(t, "organizationMembership.created", timestamp, membership("org_a", role, person(id, "New", "Person", identifier)));
  return {
    t, orgA, orgB, ids, join,
    owner: as("org_a", "user_owner"), admin: as("org_a", "user_admin"), agent: as("org_a", "user_agent"), viewer: as("org_a", "user_viewer"),
    stranger: as("org_b", "user_b"),
  };
}

describe("joining by invitation", () => {
  it.each([["edit", "agent"], ["look", "assistant"]] as const)("someone invited as '%s' gets exactly that, and the invitation is used up", async (access, role) => {
    const { t, owner, join } = await team();
    await owner.mutation(api.users.keepInvite, { email: "  New@Example.test ", access });
    expect(await join(50, "org:member", "user_new", "new@example.TEST")).toBe(200);
    expect(await rowOf(t, "user_new")).toMatchObject({ role, viewOnly: access === "look", name: "New Person", email: "new@example.TEST" });
    expect(await owner.query(api.users.invites, {})).toEqual([]);
    expect((await owner.query(api.users.list, {})).find((one) => one.clerkUserId === "user_new")?.unchosen).toBe(false);
  });

  it("someone invited as an admin is one", async () => {
    const { t, owner, join } = await team();
    await owner.mutation(api.users.keepInvite, { email: "new@example.test", access: "admin" });
    await join(50, "org:admin", "user_new", "new@example.test");
    expect((await rowOf(t, "user_new"))?.role).toBe("admin");
  });

  it("someone with no invitation we know can only look until an admin chooses", async () => {
    const { t, owner, join } = await team();
    // They signed up with another address than the invited one, or with a phone number.
    await owner.mutation(api.users.keepInvite, { email: "work@example.test", access: "edit" });
    await join(50, "org:member", "user_new", "+12395550100");
    const row = await rowOf(t, "user_new");
    expect(row).toMatchObject({ role: "assistant", email: "" });
    expect(row?.viewOnly).toBeUndefined();
    const listed = (await owner.query(api.users.list, {})).find((one) => one.clerkUserId === "user_new")!;
    expect(listed.unchosen).toBe(true);
    await owner.mutation(api.users.setAccess, { id: listed._id as Id<"users">, access: "look" });
    expect((await owner.query(api.users.list, {})).find((one) => one.clerkUserId === "user_new")).toMatchObject({ role: "assistant", unchosen: false });
  });

  it.each([[INVITE_DAYS - 1, "agent", false], [INVITE_DAYS + 1, "assistant", true]] as const)(
    "what was chosen %i days before they joined makes them '%s', and is not kept either way",
    async (days, role, unchosen) => {
      const { t, owner, orgA, join } = await team();
      const joined = Date.now();
      await t.run(async (ctx) => {
        for (const email of ["new@example.test", "other@example.test"]) {
          await ctx.db.insert("teamInvites", { organizationId: orgA, email, access: "edit", createdAt: joined - days * 24 * 60 * 60 * 1000 });
        }
      });
      await join(joined, "org:member", "user_new", "new@example.test");
      expect((await owner.query(api.users.list, {})).find((one) => one.clerkUserId === "user_new")).toMatchObject({ role, unchosen });
      // The other one's is kept: it can still be sent again with what was chosen.
      expect((await owner.query(api.users.invites, {}))?.map((one) => one.email)).toEqual(["other@example.test"]);
    },
  );

  it("another workspace's invitation to the same address counts for nothing here", async () => {
    const { t, stranger, join } = await team();
    await stranger.mutation(api.users.keepInvite, { email: "new@example.test", access: "edit" });
    await join(50, "org:member", "user_new", "new@example.test");
    expect((await rowOf(t, "user_new"))?.role).toBe("assistant");
    expect(await stranger.query(api.users.invites, {})).toHaveLength(1);
  });
});

describe("later Clerk events", () => {
  const changed = (t: T, timestamp: number, role: string, id: string) =>
    deliver(t, "organizationMembership.updated", timestamp, membership("org_a", role, person(id, "Clerk", "Name", `${id}@example.test`)));

  it("leave what was chosen alone, and everyone who could edit before this page existed still can", async () => {
    const { t } = await team();
    await changed(t, 60, "org:member", "user_viewer");
    await changed(t, 60, "org:member", "user_agent"); // never chosen: an old row
    expect((await rowOf(t, "user_viewer"))?.role).toBe("assistant");
    expect((await rowOf(t, "user_agent"))?.role).toBe("agent");
  });

  it("make and unmake an admin, with the choice waiting underneath", async () => {
    const { t, owner, ids } = await team();
    await changed(t, 60, "org:admin", "user_viewer");
    expect((await rowOf(t, "user_viewer"))?.role).toBe("admin");
    // Lowered on the page: Clerk first, then ours, with the event landing on either side of it.
    await owner.mutation(api.users.setAccess, { id: ids.viewer, access: "edit" });
    await changed(t, 70, "org:member", "user_viewer");
    expect((await rowOf(t, "user_viewer"))?.role).toBe("agent");
    await changed(t, 80, "org:member", "user_admin");
    expect((await rowOf(t, "user_admin"))?.role).toBe("assistant");
    await owner.mutation(api.users.setAccess, { id: ids.admin, access: "edit" });
    expect((await rowOf(t, "user_admin"))?.role).toBe("agent");
  });

  it("keep the sign-in email right and never replace a name typed here", async () => {
    const { t } = await team();
    expect(
      await deliver(t, "user.updated", 90, {
        id: "user_agent", first_name: "Clerk", last_name: "Name", image_url: "https://img.example.test/z", primary_email_address_id: "e2",
        email_addresses: [{ id: "e1", email_address: "old@example.test" }, { id: "e2", email_address: "zed.new@example.test" }],
      }),
    ).toBe(200);
    expect(await rowOf(t, "user_agent")).toMatchObject({ name: "Zed", email: "zed.new@example.test", role: "agent" });
    expect((await rowOf(t, "user_viewer"))?.email).toBe("user_viewer@example.test");
  });

  it("removing a person ends their access; the owner's row stays and the workspace is told", async () => {
    const { t, agent, orgA } = await team();
    const gone = (timestamp: number, id: string) =>
      deliver(t, "organizationMembership.deleted", timestamp, membership("org_a", "org:member", person(id, null, null, `${id}@example.test`)));
    await gone(100, "user_agent");
    expect(await rowOf(t, "user_agent")).toBeNull();
    await expect(agent.mutation(api.contacts.create, { primaryName: "Late" })).rejects.toThrow(REFUSAL_WORDS.unknown);
    await gone(100, "user_owner");
    expect((await rowOf(t, "user_owner"))?.role).toBe("owner");
    const alerts = await t.run((ctx) => ctx.db.query("alerts").withIndex("by_organizationId", (q) => q.eq("organizationId", orgA)).collect());
    expect(alerts.map((alert) => alert.message)).toEqual([expect.stringContaining("Olive owns this workspace but is no longer a member")]);
  });

  it("an unsigned event changes nothing", async () => {
    const { t } = await team();
    const body = JSON.stringify({ type: "organizationMembership.deleted", timestamp: 999, data: membership("org_a", "org:member", person("user_agent", null, null, "x@example.test")) });
    const response = await t.fetch("/clerk-webhook", {
      method: "POST", body,
      headers: { "svix-id": "m", "svix-timestamp": String(Math.floor(Date.now() / 1000)), "svix-signature": "v1,AAAA" },
    });
    expect(response.status).toBe(401);
    expect(await rowOf(t, "user_agent")).not.toBeNull();
  });
});

describe("the Team page's list", () => {
  it("puts the owner first, then by access and name, and shows emails only to people who manage the team", async () => {
    const { owner, admin, agent, viewer, stranger } = await team();
    const seen = await owner.query(api.users.list, {});
    expect(seen.map((one) => one.name)).toEqual(["Olive", "Adam", "Zed", "Vera"]);
    expect(seen[2]).toEqual({
      _id: expect.any(String), clerkUserId: "user_agent", name: "Zed", email: "user_agent@example.test", photo: null, role: "agent", unchosen: false, joinedAt: 5,
    });
    expect((await admin.query(api.users.list, {})).every((one) => one.email)).toBe(true);
    for (const who of [agent, viewer]) {
      expect((await who.query(api.users.list, {})).map((one) => one.email)).toEqual([null, null, null, null]);
      expect(await who.query(api.users.invites, {})).toBeNull();
    }
    expect((await stranger.query(api.users.list, {})).map((one) => one.name)).toEqual(["Bea"]);
  });
});

describe("changing the team", () => {
  it("is for the owner and admins only", async () => {
    const { agent, viewer, ids } = await team();
    for (const who of [agent, viewer]) {
      await expect(who.mutation(api.users.keepInvite, { email: "a@example.test", access: "admin" })).rejects.toThrow(REFUSAL_WORDS.admin);
      await expect(who.mutation(api.users.forgetInvite, { email: "a@example.test" })).rejects.toThrow(REFUSAL_WORDS.admin);
      await expect(who.mutation(api.users.setAccess, { id: ids.viewer, access: "edit" })).rejects.toThrow(REFUSAL_WORDS.admin);
    }
  });

  it("never touches the owner, yourself, or another workspace's people", async () => {
    const { t, admin, stranger, ids } = await team();
    await expect(admin.mutation(api.users.setAccess, { id: ids.owner, access: "look" })).rejects.toThrow(TEAM_WORDS.ownerFixed);
    await expect(admin.mutation(api.users.setAccess, { id: ids.admin, access: "edit" })).rejects.toThrow(TEAM_WORDS.notYourself);
    await expect(stranger.mutation(api.users.setAccess, { id: ids.agent, access: "look" })).rejects.toThrow(TEAM_WORDS.notHere);
    expect((await rowOf(t, "user_agent"))?.role).toBe("agent");
  });

  it("takes effect on the next thing they press", async () => {
    const { owner, agent, viewer, ids } = await team();
    await owner.mutation(api.users.setAccess, { id: ids.agent, access: "look" });
    await owner.mutation(api.users.setAccess, { id: ids.viewer, access: "edit" });
    await expect(agent.mutation(api.contacts.create, { primaryName: "No" })).rejects.toThrow(REFUSAL_WORDS.look);
    await viewer.mutation(api.contacts.create, { primaryName: "Yes" });
  });

  it("keeps one choice per address, refuses a bad address or someone already here, and forgets on cancel", async () => {
    const { owner, stranger } = await team();
    await owner.mutation(api.users.keepInvite, { email: "new@example.test", access: "edit" });
    await owner.mutation(api.users.keepInvite, { email: "NEW@example.test", access: "look" });
    expect(await owner.query(api.users.invites, {})).toEqual([{ email: "new@example.test", access: "look" }]);
    await expect(owner.mutation(api.users.keepInvite, { email: "not an email", access: "edit" })).rejects.toThrow(TEAM_WORDS.badEmail);
    await expect(owner.mutation(api.users.keepInvite, { email: "USER_AGENT@example.test", access: "edit" })).rejects.toThrow(TEAM_WORDS.alreadyHere);
    await stranger.mutation(api.users.forgetInvite, { email: "new@example.test" });
    expect(await owner.query(api.users.invites, {})).toHaveLength(1);
    await owner.mutation(api.users.forgetInvite, { email: "new@example.test" });
    expect(await owner.query(api.users.invites, {})).toEqual([]);
  });
});

it("what was chosen for links that have run out never fills the list of invitations; open ones do", async () => {
  const { t, owner, orgA } = await team();
  const now = Date.now();
  const fill = (from: number, to: number, createdAt: number) =>
    t.run(async (ctx) => {
      for (let at = from; at < to; at++) await ctx.db.insert("teamInvites", { organizationId: orgA, email: `p${at}@example.test`, access: "look", createdAt });
    });
  await fill(0, TEAM_INVITES_MAX - 1, now);
  await fill(TEAM_INVITES_MAX - 1, TEAM_INVITES_MAX, now - (INVITE_DAYS + 1) * 24 * 60 * 60 * 1000);
  await owner.mutation(api.users.keepInvite, { email: "new@example.test", access: "edit" });
  const kept = await owner.query(api.users.invites, {});
  expect(kept).toHaveLength(TEAM_INVITES_MAX);
  expect(kept?.some((one) => one.email === `p${TEAM_INVITES_MAX - 1}@example.test`)).toBe(false);
  await expect(owner.mutation(api.users.keepInvite, { email: "more@example.test", access: "edit" })).rejects.toThrow(TEAM_WORDS.tooManyInvites);
});

it("someone who owns the most workspaces one person can is told so before another is made, and refused if one is", async () => {
  const { t, agent } = await team();
  expect(await agent.query(api.organizations.canStartWorkspace, {})).toBe(true);
  for (let at = 0; at < WORKSPACES_OWNED_MAX; at++) {
    expect(await agent.query(api.organizations.canStartWorkspace, {})).toBe(true);
    await createTestOrg(t, { clerkOrgId: `org_mine_${at}`, ownerId: "user_agent", subdomain: `mine-${at}` });
  }
  expect(await agent.query(api.organizations.canStartWorkspace, {})).toBe(false);
  const another = t.withIdentity(makeIdentity("org_fourth", "user_agent"));
  await expect(another.mutation(api.organizations.bootstrapFromIdentity, { name: "Fourth" })).rejects.toThrow(OWNS_THE_MOST);
  await expect(t.query(api.organizations.canStartWorkspace, {})).rejects.toThrow("Not authenticated");
  // The sign-in service's own message about it makes no fourth either.
  const args = { clerkOrgId: "org_fifth", name: "Fifth", createdBy: "user_agent", slug: "fifth" };
  expect(await t.mutation(internal.clerkWebhooks.handleOrganizationCreated, args)).toBeNull();
});

it("a person is told which of their own other workspaces they never finished setting up, and nobody else's", async () => {
  const { t, agent, owner } = await team();
  expect(await agent.query(api.organizations.unfinishedWorkspaces, {})).toEqual([]);
  const mine = await createTestOrg(t, { clerkOrgId: "org_mine", ownerId: "user_agent", subdomain: "mine" });
  await createTestOrg(t, { clerkOrgId: "org_closed", ownerId: "user_agent", subdomain: "closed", status: "canceled" });
  expect(await agent.query(api.organizations.unfinishedWorkspaces, {})).toEqual(["org_mine"]);
  // Not the one that is open, and not to the owner of the workspace they work in.
  expect(await t.withIdentity(makeIdentity("org_mine", "user_agent")).query(api.organizations.unfinishedWorkspaces, {})).toEqual([]);
  expect(await owner.query(api.organizations.unfinishedWorkspaces, {})).toEqual([]);
  await t.run((ctx) => ctx.db.patch(mine, { onboardingCompletedAt: 1 }));
  expect(await agent.query(api.organizations.unfinishedWorkspaces, {})).toEqual([]);
  // Found behind more finished or cancelled ones than anyone may own now.
  for (let at = 0; at < WORKSPACES_OWNED_MAX; at++) {
    await createTestOrg(t, { clerkOrgId: `org_old_${at}`, ownerId: "user_agent", subdomain: `old-${at}`, status: "canceled" });
  }
  await createTestOrg(t, { clerkOrgId: "org_later", ownerId: "user_agent", subdomain: "later" });
  expect(await agent.query(api.organizations.unfinishedWorkspaces, {})).toEqual(["org_later"]);
  await expect(t.query(api.organizations.unfinishedWorkspaces, {})).rejects.toThrow("Not authenticated");
});

it("a workspace that holds a contact or a house is in use, not one to finish", async () => {
  const { t, agent, orgA } = await team();
  const add = (name: string) => createTestOrg(t, { clerkOrgId: `org_${name}`, ownerId: "user_agent", subdomain: name });
  const [withContact, withHouse] = [await add("people"), await add("houses")];
  await add("empty");
  // What the workspace they work in holds says nothing about their own.
  await createTestContact(t, orgA, { primaryName: "Ana", primaryEmail: "ana@example.test" });
  expect(await agent.query(api.organizations.unfinishedWorkspaces, {})).toEqual(["org_people", "org_houses", "org_empty"]);
  await createTestContact(t, withContact, { primaryName: "Bo", primaryEmail: "bo@example.test" });
  await t.run((ctx) =>
    ctx.db.insert("properties", { organizationId: withHouse, address: "48 Heron Lane", stage: "live", stageChangedAt: 1, photoCount: 0, photosReadCount: 0, createdAt: 1 } as never),
  );
  expect(await agent.query(api.organizations.unfinishedWorkspaces, {})).toEqual(["org_empty"]);
  // Still in use once the contact is deleted and the house archived: someone worked there, and both are kept.
  await t.run(async (ctx) => {
    for (const contact of await ctx.db.query("contacts").collect()) await ctx.db.patch(contact._id, { deletedAt: 1 });
    for (const house of await ctx.db.query("properties").collect()) await ctx.db.patch(house._id, { archivedAt: 1 });
  });
  expect(await agent.query(api.organizations.unfinishedWorkspaces, {})).toEqual(["org_empty"]);
});

it("a sign-up message sent again for someone in two workspaces is accepted and changes nothing", async () => {
  const { t, orgB } = await team();
  await t.run((ctx) => ctx.db.insert("users", { organizationId: orgB, clerkUserId: "user_agent", role: "agent", name: "Zed", email: "z@example.test", createdAt: 6 }));
  const before = await t.run((ctx) => ctx.db.query("users").collect());
  expect(
    await deliver(t, "user.created", 900, {
      id: "user_agent", first_name: "Other", last_name: "Name", image_url: "", primary_email_address_id: "e1",
      email_addresses: [{ id: "e1", email_address: "other@example.test" }],
    }),
  ).toBe(200);
  expect(await t.run((ctx) => ctx.db.query("users").collect())).toEqual(before);
});

it("someone who can only look is told why they cannot read a website, and uses up none of the workspace's reads", async () => {
  const { owner, agent, viewer } = await team();
  for (let at = 0; at < BRAND_READS_PER_HOUR + 1; at++) {
    expect(await viewer.mutation(internal.brandWebsite.startRead, {})).toEqual({ ok: false, message: LOOK_ONLY_READ });
  }
  for (let at = 0; at < BRAND_READS_PER_HOUR; at++) {
    expect(await (at % 2 ? owner : agent).mutation(internal.brandWebsite.startRead, {})).toEqual({ ok: true });
  }
  expect(await agent.mutation(internal.brandWebsite.startRead, {})).toMatchObject({ ok: false, message: expect.stringContaining("this hour") });
});

it("someone who can only look cannot start either paid style read, and can still keep their own style", async () => {
  const { agent, viewer } = await team();
  await expect(viewer.mutation(internal.personalize.startLook, {})).rejects.toThrow(REFUSAL_WORDS.look);
  await expect(viewer.mutation(internal.personalize.startFlyerCopy, {})).rejects.toThrow(REFUSAL_WORDS.look);
  expect(await agent.mutation(internal.personalize.startLook, {})).toEqual({ ok: true });
  expect(await agent.mutation(internal.personalize.startFlyerCopy, {})).toEqual({ ok: true });
  await viewer.mutation(api.personalize.applyColors, { accentColor: "#123456", secondColor: null });
});

it("works out a role from Clerk's role and the choice", () => {
  expect(roleFor("org:member", true, true)).toBe("owner");
  expect(roleFor("org:admin", false, true)).toBe("admin");
  expect(roleFor("org:member", false, false)).toBe("agent");
  expect(roleFor("org:member", false, undefined)).toBe("assistant");
  expect(roleFor("org:member", false, undefined, "agent")).toBe("agent");
  expect(roleFor("org:member", false, undefined, "admin")).toBe("assistant");
});

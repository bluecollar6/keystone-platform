import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import { OTHER_WORKSPACE, isOtherWorkspace } from "../lib/otherWorkspace";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity, stubMarketingEnv } from "./helpers.test";

// Ready to send, so that only the workspace can be what refuses a send. Nothing can reach the network.
vi.mock("../lib/platformDomain", async (original) => ({ ...(await original<object>()), PLATFORM_DOMAIN: "platform.test" }));
beforeEach(() => {
  stubMarketingEnv();
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  vi.stubGlobal("fetch", vi.fn(async () => {
    throw new Error("No network in tests");
  }));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** One person with two workspaces: their own, and one where they may only look. `looks` is them signed in to that one. */
async function setup() {
  const t = createTestConvex();
  const own = await createTestOrg(t, { clerkOrgId: "org_own", subdomain: "own", ownerId: "user_sam" });
  const other = await createTestOrg(t, { clerkOrgId: "org_other", subdomain: "other", ownerId: "user_else" });
  const second = await createTestOrg(t, { clerkOrgId: "org_second", subdomain: "second", ownerId: "user_sam" });
  await t.run((ctx) =>
    ctx.db.insert("users", { organizationId: other, clerkUserId: "user_sam", role: "assistant", name: "Sam", email: "sam@example.test", createdAt: 1 }),
  );
  const saved = () => t.run((ctx) => ctx.db.query("newsletters").collect());
  return {
    t, own, other, second, saved,
    here: t.withIdentity(makeIdentity("org_own", "user_sam")),
    looks: t.withIdentity(makeIdentity("org_other", "user_sam")),
    writes: t.withIdentity(makeIdentity("org_second", "user_sam")),
  };
}
const words = { name: "March", subject: "March update", body: "<p>Hi</p>", recipientFilter: "all" as const };
/** What the form gets of a refusal: a live server passes on only its data. */
const refusal = async (work: Promise<unknown>) => {
  const error = await work.then(() => null, (cause: unknown) => cause);
  expect(error).toBeInstanceOf(ConvexError);
  return error as ConvexError<{ code: string; message: string }>;
};

describe("a newsletter made from a page opened in another workspace", () => {
  it("is refused with its own code, and neither workspace gets one", async () => {
    const { writes, own, saved } = await setup();
    const error = await refusal(writes.mutation(api.newsletters.create, { ...words, workspace: own }));
    expect(error.data).toEqual({ code: "other_workspace", message: OTHER_WORKSPACE });
    expect(isOtherWorkspace(error)).toBe(true);
    expect(await saved()).toEqual([]);
  });

  it("someone who may only look in the one open now gets that reason, not that they may not edit", async () => {
    const { looks, own, other, saved } = await setup();
    expect(isOtherWorkspace(await refusal(looks.mutation(api.newsletters.create, { ...words, workspace: own })))).toBe(true);
    // In the right workspace the role is still checked, with or without it.
    const role = await looks.mutation(api.newsletters.create, words).then(() => null, (cause: Error) => cause);
    expect(role).toBeInstanceOf(Error);
    expect(isOtherWorkspace(role)).toBe(false);
    await expect(looks.mutation(api.newsletters.create, { ...words, workspace: other })).rejects.toThrow(role!.message);
    expect(await saved()).toEqual([]);
  });

  it("in its own workspace it is saved as before, and so is one that does not say; the workspace given is not kept on it", async () => {
    const { here, own, saved } = await setup();
    await here.mutation(api.newsletters.create, { ...words, workspace: own });
    await here.mutation(api.newsletters.create, words);
    const rows = await saved();
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row).toMatchObject({ organizationId: own, name: "March", status: "draft" });
      expect(row).not.toHaveProperty("workspace");
    }
  });

  it("nobody signed in is refused before anything else", async () => {
    const { t, own, saved } = await setup();
    await expect(t.mutation(api.newsletters.create, { ...words, workspace: own })).rejects.toThrow("Not authenticated");
    expect(await saved()).toEqual([]);
  });
});

describe("a newsletter that exists is only ever changed by its own workspace", () => {
  it("every change, send and delete asked for from the person's other workspace does nothing", async () => {
    const { t, here, writes, own, second } = await setup();
    // There is somebody to send it to in both, so that is not what stops it.
    for (const [organizationId, name] of [[own, "Ann"], [second, "Bea"]] as const) {
      await createTestContact(t, organizationId, { primaryName: name, primaryEmail: `${name.toLowerCase()}@example.test` });
    }
    const make = async (more: object) => {
      const id = await here.mutation(api.newsletters.create, words);
      await t.run((ctx) => ctx.db.patch(id, more));
      return id;
    };
    const draft = await make({});
    const scheduled = await make({ status: "scheduled", scheduledAt: 4e12 });
    const sending = await make({ status: "sending" });
    const stopped = await make({ status: "sent", stoppedEarly: true, stopReason: "stopped" });
    const failed = await make({ status: "failed", failedReason: "not_sent" });
    const before = await t.run((ctx) => ctx.db.query("newsletters").collect());
    for (const attempt of [
      () => writes.mutation(api.newsletters.update, { id: draft, name: "Other" }),
      () => writes.mutation(api.newsletters.schedule, { id: draft }),
      () => writes.mutation(api.newsletters.schedule, { id: draft, scheduledAt: 4e12 }),
      () => writes.mutation(api.newsletters.remove, { id: draft }),
      () => writes.mutation(api.newsletters.unschedule, { id: scheduled }),
      () => writes.mutation(api.newsletters.stop, { id: sending }),
      () => writes.mutation(api.newsletters.carryOn, { id: stopped }),
      () => writes.mutation(api.newsletters.reopen, { id: failed }),
      () => writes.query(api.newsletters.getSendCount, { id: draft }),
    ]) {
      await expect(attempt()).rejects.toThrow("This newsletter is gone.");
    }
    expect(await t.run((ctx) => ctx.db.query("newsletters").collect())).toEqual(before);
    expect(await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).toEqual([]);
  });
});

describe("people named one by one who cannot be", () => {
  it("each reason has its code and the same words as before, on a new one and on a change; another workspace's person reads as gone, unnamed", async () => {
    const { t, here, own, second, saved } = await setup();
    const person = async (organizationId: typeof own, primaryName: string, more: object = {}) => {
      const id = await createTestContact(t, organizationId, { primaryName, primaryEmail: "p@example.test" });
      await t.run((ctx) => ctx.db.patch(id, more));
      return id;
    };
    const gone = { code: "person_gone", message: "Some of those people are not in your contacts. Reload and choose again." };
    const cases = [
      [await person(own, "Dee Deleted", { deletedAt: 1 }), gone],
      // Stopped too, but not theirs: that is not told.
      [await person(second, "Bob Other", { unsubscribed: true }), gone],
      [await person(own, "Stan Stopped", { unsubscribed: true }), { code: "person_stopped", message: "Stan Stopped asked not to get emails, so they cannot be added." }],
    ] as const;
    const draft = await here.mutation(api.newsletters.create, words);
    const before = await saved();
    for (const [who, data] of cases) {
      const named = { recipientFilter: "manual" as const, recipientContactIds: [who] };
      expect((await refusal(here.mutation(api.newsletters.create, { ...words, ...named }))).data).toEqual(data);
      expect((await refusal(here.mutation(api.newsletters.update, { id: draft, ...named }))).data).toEqual(data);
    }
    expect(await saved()).toEqual(before);
  });
});

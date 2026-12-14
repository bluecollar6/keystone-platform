import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import { OTHER_WORKSPACE, isOtherWorkspace } from "../lib/otherWorkspace";
import { TEMPLATES_MAX } from "../templates";
import {
  byteSize,
  characterCount,
  CAMPAIGNS_READ,
  TEMPLATE_CHANGED_WHILE_SAVING,
  TEMPLATE_LIMITS,
  templateProblem,
  templateVersion,
  usedInWords,
} from "../lib/templateText";
import { TEST_MAILING_ADDRESS, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run(async (ctx) => {
    await ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_helper", role: "assistant", name: "Helper", email: "h@example.test", createdAt: 1,
    });
  });
  return {
    t,
    orgA,
    owner: t.withIdentity(makeIdentity("org_a")),
    helper: t.withIdentity(makeIdentity("org_a", "user_helper")),
    stranger: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}
const write = { name: "Welcome", subject: "Hi {{firstName}}", body: "<p>Hello</p>" };
const long = (n: number) => "a".repeat(n);

describe("H2: email templates", () => {
  it("names and subjects are saved trimmed; empty or over-long ones are refused in plain words, on create and on edit", async () => {
    const { t, owner } = await setup();
    const id = await owner.mutation(api.templates.create, { ...write, name: "  Welcome  ", subject: " Hi {{firstName}} " });
    expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ name: "Welcome", subject: "Hi {{firstName}}" });
    await expect(owner.mutation(api.templates.create, { ...write, name: "   " })).rejects.toThrow("Give the template a name.");
    await expect(owner.mutation(api.templates.create, { ...write, subject: "" })).rejects.toThrow("Write the subject line.");
    await expect(owner.mutation(api.templates.create, { ...write, body: "<p> </p>" })).rejects.toThrow("Write the email.");
    await expect(owner.mutation(api.templates.create, { ...write, name: long(TEMPLATE_LIMITS.name + 1) })).rejects.toThrow("Keep the name to 100 characters.");
    await expect(owner.mutation(api.templates.create, { ...write, subject: long(TEMPLATE_LIMITS.subject + 1) })).rejects.toThrow("Keep the subject to 200 characters.");
    // The body's cap is on the stored HTML.
    const html = (n: number) => `<p>${long(n - 7)}</p>`;
    await owner.mutation(api.templates.create, { ...write, body: html(TEMPLATE_LIMITS.body) });
    await expect(owner.mutation(api.templates.create, { ...write, body: html(TEMPLATE_LIMITS.body + 1) })).rejects.toThrow("The email is too long.");
    // On edit too: an emptied name is refused, and a name given is trimmed; what is not given stays.
    await expect(owner.mutation(api.templates.update, { id, name: "" })).rejects.toThrow("Give the template a name.");
    await owner.mutation(api.templates.update, { id, name: " Welcome back " });
    expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ name: "Welcome back", subject: "Hi {{firstName}}", body: "<p>Hello</p>" });
  });

  it("a template in a campaign cannot be deleted, running or paused; the list names the campaigns first", async () => {
    const { t, owner } = await setup();
    const id = await owner.mutation(api.templates.create, write);
    const spare = await owner.mutation(api.templates.create, { ...write, name: "Spare" });
    const paused = await owner.mutation(api.campaigns.create, { name: "Buyer drip", steps: [{ delayDays: 1, templateId: id, channel: "email" }] });
    // Paused (never switched on): still refused.
    await expect(owner.mutation(api.templates.remove, { id })).rejects.toThrow(
      'This template is used in the campaign "Buyer drip". Choose another template there first, then delete it.',
    );
    for (const name of ["Seller drip", "Past clients", "Sphere", "Open house"]) {
      await owner.mutation(api.campaigns.create, { name, steps: [{ delayDays: 1, templateId: id, channel: "email" }, { delayDays: 2, templateId: id, channel: "email" }] });
    }
    await owner.mutation(api.campaigns.toggleActive, { id: paused });
    await expect(owner.mutation(api.templates.remove, { id })).rejects.toThrow(
      'This template is used in the campaigns "Buyer drip", "Seller drip" and 3 more. Choose another template there first, then delete it.',
    );
    const listed = (await owner.query(api.templates.list, {})).templates;
    // Newest first; each campaign named once, however many of its steps use it.
    expect(listed.map((row) => [row.name, row.usedIn])).toEqual([
      ["Spare", []],
      ["Welcome", ["Buyer drip", "Seller drip", "Past clients", "Sphere", "Open house"]],
    ]);
    await owner.mutation(api.templates.remove, { id: spare });
    expect(await t.run((ctx) => ctx.db.get(spare))).toBeNull();
    expect(await t.run((ctx) => ctx.db.get(id))).not.toBeNull();
  });

  it("someone who may not edit can read but not change; another workspace sees and changes nothing", async () => {
    const { owner, helper, stranger } = await setup();
    const id = await owner.mutation(api.templates.create, write);
    expect((await helper.query(api.templates.list, {})).templates.map((row) => row.name)).toEqual(["Welcome"]);
    expect(await helper.query(api.templates.get, { id })).toMatchObject({ name: "Welcome" });
    await expect(helper.mutation(api.templates.create, write)).rejects.toThrow("but not change it");
    await expect(helper.mutation(api.templates.update, { id, name: "X" })).rejects.toThrow("but not change it");
    await expect(helper.mutation(api.templates.remove, { id })).rejects.toThrow("but not change it");
    expect((await stranger.query(api.templates.list, {})).templates).toEqual([]);
    expect(await stranger.query(api.templates.get, { id })).toBeNull();
    await expect(stranger.mutation(api.templates.update, { id, name: "X" })).rejects.toThrow("Template not found");
    await expect(stranger.mutation(api.templates.remove, { id })).rejects.toThrow("Template not found");
  });

  it(`at ${TEMPLATES_MAX} templates a new one is refused, so the list always shows every one`, async () => {
    const { t, orgA, owner } = await setup();
    await t.run(async (ctx) => {
      for (let at = 0; at < TEMPLATES_MAX; at++) {
        await ctx.db.insert("emailTemplates", { organizationId: orgA, ...write, name: `T${at}`, createdAt: at });
      }
    });
    await expect(owner.mutation(api.templates.create, write)).rejects.toThrow(`You have ${TEMPLATES_MAX} templates`);
    const listed = await owner.query(api.templates.list, {});
    expect(listed.templates).toHaveLength(TEMPLATES_MAX);
    expect(listed.full).toBe(true);
  });

  it("a save based on an older version is refused and changes nothing; one based on the version now saved goes through", async () => {
    const { t, owner } = await setup();
    const id = await owner.mutation(api.templates.create, write);
    const seen = templateVersion((await t.run((ctx) => ctx.db.get(id)))!);
    // Saved elsewhere in the meantime.
    await owner.mutation(api.templates.update, { id, body: "<p>From the other tab</p>", basedOn: seen });
    await expect(owner.mutation(api.templates.update, { id, body: "<p>Mine</p>", basedOn: seen })).rejects.toThrow(TEMPLATE_CHANGED_WHILE_SAVING);
    const now = (await t.run((ctx) => ctx.db.get(id)))!;
    expect(now.body).toBe("<p>From the other tab</p>");
    expect(now).not.toHaveProperty("basedOn");
    await owner.mutation(api.templates.update, { id, body: "<p>Mine</p>", basedOn: templateVersion(now) });
    expect((await t.run((ctx) => ctx.db.get(id)))!.body).toBe("<p>Mine</p>");
  });

  it("the email's cap is in stored bytes: multi-byte text reaches it in fewer characters", async () => {
    const { owner } = await setup();
    // "é" is 2 bytes: 25,000 of them, wrapped, is over 50,000 bytes though under 50,000 characters.
    const accents = (n: number) => `<p>${"é".repeat(n)}</p>`;
    expect(accents(25_000).length).toBeLessThan(TEMPLATE_LIMITS.body);
    await expect(owner.mutation(api.templates.create, { ...write, body: accents(25_000) })).rejects.toThrow("The email is too long.");
    await owner.mutation(api.templates.create, { ...write, body: accents(24_996) });
    expect(byteSize(accents(24_996))).toBe(TEMPLATE_LIMITS.body - 1);
  });

  it("the list carries no bodies, says when it is full, and when there are more campaigns than were read", async () => {
    const { t, orgA, owner } = await setup();
    const id = await owner.mutation(api.templates.create, write);
    const first = await owner.query(api.templates.list, {});
    expect(first.templates[0]).not.toHaveProperty("body");
    expect(first).toMatchObject({ full: false, usedInComplete: true });
    await t.run(async (ctx) => {
      for (let at = 0; at < CAMPAIGNS_READ; at++) {
        await ctx.db.insert("dripCampaigns", { organizationId: orgA, name: `C${at}`, steps: [], isActive: false, createdAt: at });
      }
    });
    expect((await owner.query(api.templates.list, {})).usedInComplete).toBe(true);
    // One more, past the ones read, uses the template: the list says it may be incomplete; delete still refuses.
    await t.run((ctx) =>
      ctx.db.insert("dripCampaigns", {
        organizationId: orgA, name: "Late", isActive: true, createdAt: 9_999, steps: [{ delayDays: 0, templateId: id, channel: "email" }],
      }),
    );
    const late = await owner.query(api.templates.list, {});
    expect(late.usedInComplete).toBe(false);
    expect(late.templates[0].usedIn).toEqual([]);
    await expect(owner.mutation(api.templates.remove, { id })).rejects.toThrow('the campaign "Late"');
  });

  it("the list names fields a step cannot fill, without sending the body", async () => {
    const { t, orgA, owner } = await setup();
    await t.run((ctx) =>
      ctx.db.insert("emailTemplates", { organizationId: orgA, name: "Old", subject: "At {{propertyAddress}}", body: "<p>{{city}}</p>", createdAt: 1 }),
    );
    expect((await owner.query(api.templates.list, {})).templates[0].cannotFill).toEqual(["{{propertyAddress}}", "{{city}}"]);
  });

  it("the preview signs off as the sent email does: the owner's own details, empty where they are not filled in, only this workspace's", async () => {
    const { t, orgA, owner, helper, stranger } = await setup();
    await t.run((ctx) =>
      ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_test_default", role: "owner", name: "Sam Agent", email: "sam@example.test", createdAt: 2 }),
    );
    const given = { withheld: { phone: false, email: false }, signInEmail: true, own: true, nameMissing: false, nameIsWorkspace: false, mailingAddress: TEST_MAILING_ADDRESS };
    const sam = { agentName: "Sam Agent", agentPhone: "", agentEmail: "sam@example.test", companyName: "Test Org", ...given };
    expect(await owner.query(api.templates.previewAgent, {})).toEqual(sam);
    expect(await stranger.query(api.templates.previewAgent, {})).toEqual({
      agentName: "Test Org", agentPhone: "", agentEmail: "", companyName: "Test Org", ...given, signInEmail: false, own: true, nameMissing: true,
    });
    // Whoever looks, the email goes out signed by the owner. A teammate who can edit sees what goes out, and whose it is.
    const helperRow = (await t.run((ctx) => ctx.db.query("users").collect())).find((one) => one.clerkUserId === "user_helper")!;
    await t.run((ctx) => ctx.db.patch(helperRow._id, { role: "agent" }));
    expect(await helper.query(api.templates.previewAgent, {})).toEqual({ ...sam, own: false });
  });

  it("an owner recorded under the workspace's name is said to be, as a question and not as missing, until Personalize has a name", async () => {
    const { t, orgA, owner } = await setup();
    await t.run((ctx) =>
      ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_test_default", role: "owner", name: "Test Org", email: "sam@example.test", createdAt: 2 }),
    );
    const both = async () => [await owner.query(api.templates.previewAgent, {}), await owner.query(api.newsletters.sender, {})];
    for (const one of await both()) expect(one).toMatchObject({ nameMissing: false, nameIsWorkspace: true });
    // Typed by them, the same name is theirs: nothing more is asked.
    await t.run((ctx) => ctx.db.insert("agentStyles", { organizationId: orgA, clerkUserId: "user_test_default", name: "Test Org", updatedAt: 1 }));
    for (const one of await both()) expect(one).toMatchObject({ nameMissing: false, nameIsWorkspace: false });
  });

  it("never signs with a teammate: an owner with no team record leaves the workspace's name and blanks, and one behind a big team is still found", async () => {
    const { t, orgA, owner, helper } = await setup();
    // A teammate with everything filled in, wrongly marked as an owner too.
    await t.run((ctx) =>
      ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_mate", role: "owner", name: "Mate", email: "mate@example.test", phone: "555-0300", createdAt: 1 }),
    );
    expect(await owner.query(api.templates.previewAgent, {})).toEqual({
      agentName: "Test Org", agentPhone: "", agentEmail: "", companyName: "Test Org", withheld: { phone: false, email: false }, signInEmail: false, own: true,
      nameMissing: true, nameIsWorkspace: false, mailingAddress: TEST_MAILING_ADDRESS,
    });
    expect((await helper.query(api.templates.previewAgent, {})).agentName).toBe("Test Org");
    await t.run(async (ctx) => {
      for (let at = 0; at < 501; at++) {
        await ctx.db.insert("users", { organizationId: orgA, clerkUserId: `user_${at}`, role: "agent", name: `Agent ${at}`, email: `a${at}@example.test`, createdAt: 1 });
      }
      await ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_test_default", role: "owner", name: "Sam Agent", email: "sam@example.test", createdAt: 2 });
    });
    expect(await owner.query(api.templates.previewAgent, {})).toMatchObject({ agentName: "Sam Agent", agentEmail: "sam@example.test" });
  });

  it("someone who may only look never receives the owner's email or phone, anywhere in the answer; only that there is one", async () => {
    const { t, orgA, owner, helper } = await setup();
    await t.run(async (ctx) => {
      await ctx.db.insert("users", {
        organizationId: orgA, clerkUserId: "user_test_default", role: "owner", name: "Sam Agent", email: "signin@example.test", phone: "555-0100", createdAt: 2,
      });
    });
    const seen = async () => {
      const answer = await helper.query(api.templates.previewAgent, {});
      expect(JSON.stringify(answer)).not.toMatch(/555|example\.test/);
      return answer;
    };
    expect(await seen()).toEqual({
      agentName: "Sam Agent", agentPhone: "", agentEmail: "", companyName: "Test Org", withheld: { phone: true, email: true }, signInEmail: false, own: false,
      nameMissing: false, nameIsWorkspace: false, mailingAddress: TEST_MAILING_ADDRESS,
    });
    // From Personalize, the same; and the owner is no longer told it is the sign-in one.
    expect((await owner.query(api.templates.previewAgent, {})).signInEmail).toBe(true);
    await t.run((ctx) =>
      ctx.db.insert("agentStyles", { organizationId: orgA, clerkUserId: "user_test_default", email: " hello@example.test ", phone: "555-0200", updatedAt: 1 }),
    );
    expect((await seen()).withheld).toEqual({ phone: true, email: true });
    expect(await owner.query(api.templates.previewAgent, {})).toMatchObject({ agentEmail: "hello@example.test", agentPhone: "555-0200", signInEmail: false });
    // Someone with no record in the team is told no more than that.
    const unknown = t.withIdentity(makeIdentity("org_a", "user_unknown"));
    expect(JSON.stringify(await unknown.query(api.templates.previewAgent, {}))).not.toMatch(/555|example\.test/);
  });

  it("names and subjects count characters as a person does: a common emoji is one (not two)", async () => {
    const { owner } = await setup();
    const emoji = "🏡";
    expect(emoji.length).toBe(2);
    expect(characterCount(`${"a".repeat(99)}${emoji}`)).toBe(100);
    await owner.mutation(api.templates.create, { ...write, name: `${"a".repeat(99)}${emoji}` });
    await expect(owner.mutation(api.templates.create, { ...write, name: `${"a".repeat(100)}${emoji}` })).rejects.toThrow("Keep the name to 100 characters.");
    expect(templateProblem("subject", emoji.repeat(200))).toBeNull();
    expect(templateProblem("subject", emoji.repeat(201))).toBe("Keep the subject to 200 characters.");
  });

  it("past the most templates there can be (data from before the limit), the newest are listed and `more` says so", async () => {
    const { t, orgA, owner } = await setup();
    await t.run(async (ctx) => {
      for (let at = 0; at < TEMPLATES_MAX + 3; at++) {
        await ctx.db.insert("emailTemplates", { organizationId: orgA, ...write, name: `T${at}`, createdAt: at });
      }
    });
    const listed = await owner.query(api.templates.list, {});
    expect(listed).toMatchObject({ full: true, more: true });
    expect(listed.templates).toHaveLength(TEMPLATES_MAX);
    expect(listed.templates[0].name).toBe(`T${TEMPLATES_MAX + 2}`);
  });

  it("the words: problems and the campaign list", () => {
    expect(templateProblem("name", " ok ")).toBeNull();
    expect(templateProblem("body", "<p>&nbsp;</p><p><br></p>")).toBe("Write the email.");
    expect(usedInWords(["A"])).toBe("A");
    expect(usedInWords(["A", "B"])).toBe("A and B");
    expect(usedInWords(["A", "B", "C"])).toBe("A, B and C");
    expect(usedInWords(["A", "B", "C", "D"])).toBe("A, B and 2 more");
  });
});

describe("a new template made from a page opened in another workspace", () => {
  const orgB = (t: Awaited<ReturnType<typeof setup>>["t"]) =>
    t.run(async (ctx) => (await ctx.db.query("organizations").withIndex("by_clerkOrgId", (q) => q.eq("clerkOrgId", "org_b")).unique())!._id);
  const made = (t: Awaited<ReturnType<typeof setup>>["t"]) => t.run((ctx) => ctx.db.query("emailTemplates").collect());

  it("is refused with its own code, before what they may do there is looked at, and neither workspace gets one", async () => {
    const { t, orgA, stranger, helper } = await setup();
    for (const [who, openedIn] of [[stranger, orgA], [helper, await orgB(t)]] as const) {
      const error = await who.mutation(api.templates.create, { ...write, workspace: openedIn }).then(() => null, (cause: unknown) => cause);
      expect(error).toBeInstanceOf(ConvexError);
      expect(isOtherWorkspace(error)).toBe(true);
      expect((error as ConvexError<{ message: string }>).data.message).toBe(OTHER_WORKSPACE);
    }
    expect(await made(t)).toEqual([]);
  });

  it("in its own workspace it is made as before, and so is one that does not say; the workspace given is not kept", async () => {
    const { t, orgA, owner, helper } = await setup();
    await owner.mutation(api.templates.create, { ...write, workspace: orgA });
    await owner.mutation(api.templates.create, { ...write, name: "Second" });
    // Someone who may only look is still told that.
    const role = await helper.mutation(api.templates.create, { ...write, workspace: orgA }).then(() => null, (cause: unknown) => cause);
    expect(role).toBeInstanceOf(Error);
    expect(isOtherWorkspace(role)).toBe(false);
    const rows = await made(t);
    expect(rows.map((row) => row.name)).toEqual(["Welcome", "Second"]);
    for (const row of rows) {
      expect(row.organizationId).toBe(orgA);
      expect(row).not.toHaveProperty("workspace");
    }
  });
});

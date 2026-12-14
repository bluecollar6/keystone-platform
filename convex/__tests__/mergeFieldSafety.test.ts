import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { fillMergeFields, refuseUnknownMergeFields, unknownMergeFields, unknownMergeFieldsMessage } from "../lib/mergeFields";
import { SEED_TEMPLATES } from "../seedTestData";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity, stubMarketingEnv, emailBody } from "./helpers.test";

// The product's own web address, set up: while it is the stand-in, no marketing email goes.
vi.mock("../lib/platformDomain", async (original) => ({ ...(await original<object>()), PLATFORM_DOMAIN: "platform.test" }));

// The email service is a stubbed fetch: nothing is sent to anyone.
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

type T = ReturnType<typeof createTestConvex>;
type Email = { to: string | string[]; subject: string; html: string };

/** Answers both the newsletter batch call (an array) and a single drip email. */
function stubResend() {
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  stubMarketingEnv();
  const sent: Email[] = [];
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    const payload = JSON.parse(String(init?.body)) as Email | Email[];
    const emails = Array.isArray(payload) ? payload : [payload];
    sent.push(...emails.map((email) => ({ ...email, to: [email.to].flat()[0] })));
    const body = Array.isArray(payload) ? { data: emails.map((_, i) => ({ id: `re_${sent.length}_${i}` })) } : { id: `re_${sent.length}` };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetch);
  return { fetch, sent };
}

// A name anyone can type into the public website form.
const LINK_NAME = '<a/href="https://evil.example/claim">Claim_your_closing_credit</a> Smith';
const LINK_ESCAPED = "&lt;a/href=&quot;https://evil.example/claim&quot;&gt;Claim_your_closing_credit&lt;/a&gt;";
// As it reaches the inbox: the body is cleaned before the footer is added, and the cleaner writes a quote inside
// text as a plain quote (harmless there). The angle brackets stay escaped, so it is still text, never a link.
const LINK_SENT = LINK_ESCAPED.replace(/&quot;/g, '"');
const FIELD_NAME = "{{agentPhone}} X";
const KNOWN = "{{firstName}}, {{lastName}}, {{spouseName}}, {{agentName}}, {{agentPhone}}, {{agentEmail}}, {{companyName}}";

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  await t.run((ctx) =>
    ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_test_default", role: "owner", name: "Sam Agent", email: "sam@example.test",
      phone: "555-0100", createdAt: 1,
    }),
  );
  const linky = await createTestContact(t, orgA, { primaryName: LINK_NAME, primaryEmail: "linky@example.com" });
  const fieldy = await createTestContact(t, orgA, { primaryName: FIELD_NAME, primaryEmail: "fieldy@example.com" });
  return { t, orgA, linky, fieldy, asA: t.withIdentity(makeIdentity("org_a")) };
}

describe("the one merge-field helper", () => {
  it("fills in one pass, escapes values in HTML only, and leaves a field it cannot fill as typed", () => {
    const values = { "{{firstName}}": "<b>Dana</b> & 'Co'", "{{agentPhone}}": "555", "{{lastName}}": "{{agentPhone}}" };
    expect(fillMergeFields("<p>{{firstName}} {{ lastName }} {{shoeSize}}</p>", values, "html")).toBe(
      "<p>&lt;b&gt;Dana&lt;/b&gt; &amp; &#39;Co&#39; {{agentPhone}} {{shoeSize}}</p>",
    );
    expect(fillMergeFields("Hi {{firstName}} {{lastName}}", values, "text")).toBe("Hi <b>Dana</b> & 'Co' {{agentPhone}}");
  });

  it("names the fields it cannot fill, each once, and the ones it can", () => {
    expect(unknownMergeFields("{{propertyAddress}} {{firstName}}", "{{ propertyAddress }} {{city}}")).toEqual(["{{propertyAddress}}", "{{city}}"]);
    expect(unknownMergeFieldsMessage(["{{propertyAddress}}"])).toBe(
      `This uses {{propertyAddress}}, which cannot be filled in. Remove it or use one of: ${KNOWN}.`,
    );
    expect(unknownMergeFieldsMessage(["{{a}}", "{{b}}"])).toMatch(/^This uses \{\{a\}\} and \{\{b\}\}, which/);
  });
});

describe("newsletters", () => {
  it("never turns a contact's name into a link or into another field", async () => {
    vi.useFakeTimers();
    const { t, orgA, asA } = await setup();
    const id = await t.run((ctx) =>
      ctx.db.insert("newsletters", {
        organizationId: orgA, name: "March", subject: "For {{firstName}}", body: "<p>Hi {{firstName}}, call {{agentName}}</p>",
        recipientFilter: "all", status: "draft", createdAt: 1,
      }),
    );
    const { sent } = stubResend();
    await asA.mutation(api.newsletters.schedule, { id });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const to = (address: string) => sent.find((email) => email.to === address);
    expect(emailBody(to("linky@example.com")?.html ?? "")).toBe(`<p>Hi ${LINK_SENT}, call Sam Agent</p>`);
    expect(emailBody(to("linky@example.com")?.html ?? "")).not.toContain("<a");
    // The subject is plain text, as the email service shows it: not escaped.
    expect(to("linky@example.com")?.subject).toBe('For <a/href="https://evil.example/claim">Claim_your_closing_credit</a>');
    expect(emailBody(to("fieldy@example.com")?.html ?? "")).toBe("<p>Hi {{agentPhone}}, call Sam Agent</p>");
    expect(to("fieldy@example.com")?.subject).toBe("For {{agentPhone}}");
  });

  it("refuses to send one that uses a field nothing can fill, and sends nothing", async () => {
    const { t, orgA, asA } = await setup();
    const id = await t.run((ctx) =>
      ctx.db.insert("newsletters", {
        organizationId: orgA, name: "Open house", subject: "Great Meeting You at {{propertyAddress}}!", body: "<p>Hi</p>",
        recipientFilter: "all", status: "draft", createdAt: 1,
      }),
    );
    const { fetch } = stubResend();
    await expect(asA.mutation(api.newsletters.schedule, { id })).rejects.toThrow(
      `This uses {{propertyAddress}}, which cannot be filled in. Remove it or use one of: ${KNOWN}.`,
    );
    expect((await t.run((ctx) => ctx.db.get(id)))?.status).toBe("draft");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not send one scheduled before the check that uses such a field", async () => {
    const { t, orgA } = await setup();
    const id = await t.run((ctx) =>
      ctx.db.insert("newsletters", {
        organizationId: orgA, name: "Old", subject: "Hi", body: "<p>{{city}}</p>", recipientFilter: "all", status: "sending",
        sendStartedAt: Date.now(), createdAt: 1,
      }),
    );
    const { fetch } = stubResend();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await t.action(internal.newsletterActions.sendNewsletter, { newsletterId: id });
    error.mockRestore();
    expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ status: "failed", failedReason: "not_sent" });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("drips", () => {
  async function drip(t: T, orgA: Id<"organizations">, contactId: Id<"contacts">, template: { subject: string; body: string }) {
    return await t.run(async (ctx) => {
      const templateId = await ctx.db.insert("emailTemplates", { organizationId: orgA, name: "Welcome", ...template, createdAt: 1 });
      const campaignId = await ctx.db.insert("dripCampaigns", {
        organizationId: orgA, name: "Welcome", isActive: true, createdAt: 1, steps: [{ delayDays: 0, templateId, channel: "email" }],
      });
      const enrollmentId = await ctx.db.insert("dripEnrollments", {
        organizationId: orgA, campaignId, contactId, status: "active", currentStep: 0,
        nextActionAt: Date.now() - 1000, enrolledAt: Date.now() - 1000,
      });
      return { templateId, enrollmentId };
    });
  }
  const run = (t: T) => t.action(internal.dripProcessorActions.processDueEnrollments, {});

  it("name, phone and email are the owner's from Personalize first, then their team record's, and the preview shows what goes", async () => {
    const samRecord = { agentName: "Sam Agent", agentPhone: "555-0100", agentEmail: "sam@example.test", companyName: "Test Org" };
    const { t, orgA, fieldy, linky, asA } = await setup();
    const words = { subject: "Welcome", body: "<p>{{agentName}} {{agentPhone}} {{agentEmail}}</p>" };
    const { sent } = stubResend();
    await drip(t, orgA, fieldy, words);
    await run(t);
    expect(emailBody(sent[0].html)).toBe("<p>Sam Agent 555-0100 sam@example.test</p>");
    expect(await asA.query(api.templates.previewAgent, {})).toMatchObject(samRecord);
    const other = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b" });
    const ownStyle = await t.run(async (ctx) => {
      const save = (organizationId: Id<"organizations">, clerkUserId: string, saved: { name?: string; phone?: string; email?: string }) =>
        ctx.db.insert("agentStyles", { organizationId, clerkUserId, updatedAt: 1, ...saved });
      // A teammate's details, and the owner's own in another workspace, are never used.
      await save(orgA, "user_helper", { name: "Helper", phone: "555-0300", email: "helper@example.test" });
      await save(other, "user_test_default", { name: "Other", phone: "555-0400", email: "other@example.test" });
      return await save(orgA, "user_test_default", { name: "Samantha Agent", phone: "555-0200", email: "samantha@example.test" });
    });
    await drip(t, orgA, linky, words);
    await run(t);
    expect(sent).toHaveLength(2);
    expect(emailBody(sent[1].html)).toBe("<p>Samantha Agent 555-0200 samantha@example.test</p>");
    expect(await asA.query(api.templates.previewAgent, {})).toMatchObject({
      agentName: "Samantha Agent", agentPhone: "555-0200", agentEmail: "samantha@example.test", companyName: "Test Org",
    });
    // Each on its own: one not saved in Personalize, or not an email address, is the team record's.
    await t.run((ctx) => ctx.db.patch(ownStyle, { name: undefined, email: "sam at home" }));
    expect(await asA.query(api.templates.previewAgent, {})).toMatchObject({ ...samRecord, agentPhone: "555-0200" });
  });

  it("an owner with no team record: the email carries the workspace's name and nothing of a teammate's", async () => {
    const { t, orgA, fieldy } = await setup();
    await t.run(async (ctx) => {
      for (const one of await ctx.db.query("users").collect()) await ctx.db.delete(one._id);
      await ctx.db.insert("users", {
        organizationId: orgA, clerkUserId: "user_mate", role: "agent", name: "Mate", email: "mate@example.test", phone: "555-0300", createdAt: 1,
      });
    });
    const { sent } = stubResend();
    await drip(t, orgA, fieldy, { subject: "From {{agentName}}", body: "<p>{{agentName}} [{{agentPhone}}] [{{agentEmail}}]</p>" });
    await run(t);
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe("From Test Org");
    expect(emailBody(sent[0].html)).toBe("<p>Test Org [] []</p>");
    expect(JSON.stringify(sent[0])).not.toMatch(/Mate|mate@|555-0300/);
  });

  it("escapes a name in the email body and never reads it as a field", async () => {
    const { t, orgA, linky, fieldy } = await setup();
    await drip(t, orgA, linky, { subject: "Welcome {{firstName}}", body: "<p>Hi {{firstName}}</p>" });
    await drip(t, orgA, fieldy, { subject: "Welcome {{firstName}}", body: "<p>Hi {{firstName}}</p>" });
    const { sent } = stubResend();
    await run(t);
    const to = (address: string) => sent.find((email) => email.to === address);
    expect(emailBody(to("linky@example.com")?.html ?? "")).toBe(`<p>Hi ${LINK_SENT}</p>`);
    expect(emailBody(to("fieldy@example.com")?.html ?? "")).toBe("<p>Hi {{agentPhone}}</p>");
    expect(to("fieldy@example.com")?.subject).toBe("Welcome {{agentPhone}}");
  });

  it("does not send a step whose template uses a field nothing can fill, leaves the enrollment, and tells the agent once", async () => {
    const { t, orgA, linky, fieldy } = await setup();
    const one = await drip(t, orgA, linky, { subject: "Great Meeting You at {{propertyAddress}}!", body: "<p>Hi {{firstName}}</p>" });
    const before = await t.run((ctx) => ctx.db.get(one.enrollmentId));
    // A second contact on a step using the same template: still one alert.
    await t.run(async (ctx) => {
      const campaignId = await ctx.db.insert("dripCampaigns", {
        organizationId: orgA, name: "Again", isActive: true, createdAt: 1, steps: [{ delayDays: 0, templateId: one.templateId, channel: "email" }],
      });
      await ctx.db.insert("dripEnrollments", {
        organizationId: orgA, campaignId, contactId: fieldy, status: "active", currentStep: 0, nextActionAt: Date.now() - 1000, enrolledAt: 1,
      });
    });
    const { fetch } = stubResend();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await run(t);
    // The next day's run (a person who waits is moved to the next run).
    await t.run(async (ctx) => {
      for (const row of await ctx.db.query("dripEnrollments").collect()) await ctx.db.patch(row._id, { nextActionAt: Date.now() - 1000 });
    });
    await run(t);
    warn.mockRestore();
    expect(fetch).not.toHaveBeenCalled();
    // Waiting: same step and state; only its due time moves on.
    expect(await t.run((ctx) => ctx.db.get(one.enrollmentId))).toEqual({ ...before, nextActionAt: expect.any(Number) });
    const alerts = await t.run((ctx) => ctx.db.query("alerts").collect());
    expect(alerts).toEqual([
      expect.objectContaining({
        organizationId: orgA, type: "system", isRead: false,
        message: `Campaign emails that use the template "Welcome" are waiting and have not been sent. This uses {{propertyAddress}}, which cannot be filled in. Remove it or use one of: ${KNOWN}.`,
      }),
    ]);
  });

  it("a flood of other notices never makes it tell the agent again; another workspace is told of its own", async () => {
    const { t, orgA } = await setup();
    const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
    const template = (organizationId: Id<"organizations">) =>
      t.run((ctx) => ctx.db.insert("emailTemplates", { organizationId, name: "Welcome", subject: "At {{city}}", body: "<p>Hi</p>", createdAt: 1 }));
    const [ours, theirs] = [await template(orgA), await template(orgB)];
    const tell = (templateId: Id<"emailTemplates">) => t.mutation(internal.dripProcessor.alertUnknownMergeFields, { templateId, unknown: ["{{city}}"] });
    const told = (organizationId: Id<"organizations">) =>
      t.run(async (ctx) => (await ctx.db.query("alerts").collect()).filter((alert) => alert.organizationId === organizationId && alert.type === "system").length);
    await tell(ours);
    // More than a day of website forms can make, all after it.
    await t.run(async (ctx) => {
      for (let at = 0; at < 600; at++) {
        await ctx.db.insert("alerts", { organizationId: orgA, type: "activity", message: `Form ${at}`, isRead: false, createdAt: at });
      }
    });
    await tell(ours);
    expect(await told(orgA)).toBe(1);
    await tell(theirs);
    await tell(theirs);
    expect([await told(orgA), await told(orgB)]).toEqual([1, 1]);
  });

  it("refuses to save a template that uses a field nothing can fill", async () => {
    const { t, asA } = await setup();
    await expect(
      asA.mutation(api.templates.create, { name: "Open house", subject: "At {{propertyAddress}}", body: "<p>Hi</p>" }),
    ).rejects.toThrow("This uses {{propertyAddress}}, which cannot be filled in.");
    const id = await asA.mutation(api.templates.create, { name: "Welcome", subject: "Hi {{firstName}}", body: "<p>Hi</p>" });
    await expect(asA.mutation(api.templates.update, { id, body: "<p>{{city}}</p>" })).rejects.toThrow("This uses {{city}}");
    expect((await t.run((ctx) => ctx.db.get(id)))?.body).toBe("<p>Hi</p>");
  });
});

describe("seed data", () => {
  it.each(SEED_TEMPLATES.map((template) => [template.name, template] as const))(
    "the seeded template %s uses only fields that can be filled",
    (_name, template) => {
      expect(() => refuseUnknownMergeFields(template.subject, template.body)).not.toThrow();
      // Its list of fields names only known ones too.
      expect(unknownMergeFields(...template.variables.map((name) => `{{${name}}}`))).toEqual([]);
    },
  );
});

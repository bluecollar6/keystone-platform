import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { INK_ALLOWANCE_MAX, MAX_EMAIL_BYTES, cleanMarketingBody, cutMarks, inkAllowance, prepareMarketingEmail } from "../lib/marketingEmail";
import { writeAddress } from "../lib/emailOptOut";
import {
  EMAIL_SERVICE_NOT_SET_UP_MESSAGE,
  LINK_NOT_SET_UP_MESSAGE,
  NO_MAILING_ADDRESS_MESSAGE,
  NO_WEB_ADDRESS_MESSAGE,
  marketingProblems,
} from "../lib/marketingReady";
import { linkKeysFromEnv } from "../lib/unsubscribeToken";
import { dripTooLongAlert, sendingWaitsAlert } from "../dripProcessor";

// The notice that follow-up emails wait, for each thing that stops them (one notice says all of them; Set N).
const DRIP_WEB_ADDRESS_ALERT = sendingWaitsAlert(["web_address_not_set_up"]);
const DRIP_EMAIL_SERVICE_ALERT = sendingWaitsAlert(["email_not_set_up"]);
const MAILING_ADDRESS_ALERT = sendingWaitsAlert(["no_mailing_address"]);
import {
  TEST_LINK_SECRET,
  TEST_MAILING_ADDRESS,
  TEST_SITE_URL,
  createTestContact,
  createTestConvex,
  createTestOrg,
  emailBody,
  makeIdentity,
  stubMarketingEnv,
} from "./helpers.test";

// The product's own web address, set up: while it is the stand-in, no marketing email goes (tested below).
const platform = vi.hoisted(() => ({ domain: "platform.test" }));
vi.mock("../lib/platformDomain", async (original) => ({
  ...(await original<object>()),
  get PLATFORM_DOMAIN() {
    return platform.domain;
  },
}));

type T = ReturnType<typeof createTestConvex>;
type Email = { to: string | string[]; subject: string; html: string; headers?: Record<string, string> };

afterEach(() => {
  platform.domain = "platform.test";
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function stubResend() {
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  const sent: Email[] = [];
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    const payload = JSON.parse(String(init?.body)) as Email | Email[];
    const emails = Array.isArray(payload) ? payload : [payload];
    sent.push(...emails);
    const body = Array.isArray(payload) ? { data: emails.map((_, i) => ({ id: `re_${sent.length}_${i}` })) } : { id: `re_${sent.length}` };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetch);
  return { fetch, sent };
}

async function setup(org: { physicalAddress?: string | null } = {}) {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "sunrise", name: "Sunrise Realty", ...org });
  await t.run((ctx) =>
    ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_test_default", role: "owner", name: "Sam Agent", email: "sam@example.test", createdAt: 1,
    }),
  );
  const dana = await createTestContact(t, orgA, { primaryName: "Dana Seller", primaryEmail: "dana@example.com" });
  return { t, orgA, dana, asA: t.withIdentity(makeIdentity("org_a")) };
}

const newsletter = (t: T, orgA: Id<"organizations">, body = "<p>Spring market update</p>") =>
  t.run((ctx) =>
    ctx.db.insert("newsletters", {
      organizationId: orgA, name: "Spring", subject: "Spring", body, recipientFilter: "all", status: "draft", createdAt: 1,
    }),
  );

async function drip(t: T, orgA: Id<"organizations">, contactId: Id<"contacts">, body = "<p>Hi {{firstName}}</p>") {
  return await t.run(async (ctx) => {
    const templateId = await ctx.db.insert("emailTemplates", { organizationId: orgA, name: "Welcome", subject: "Welcome", body, createdAt: 1 });
    const campaignId = await ctx.db.insert("dripCampaigns", {
      organizationId: orgA, name: "Welcome", isActive: true, createdAt: 1, steps: [{ delayDays: 0, templateId, channel: "email" }],
    });
    return await ctx.db.insert("dripEnrollments", {
      organizationId: orgA, campaignId, contactId, status: "active", currentStep: 0, nextActionAt: Date.now() - 1000, enrolledAt: 1,
    });
  });
}
const runDrips = (t: T) => t.action(internal.dripProcessorActions.processDueEnrollments, {});

/** The checks every marketing email must pass, and its link opening this contact's page. */
async function expectUnsubscribable(t: T, email: Email | undefined, contactId: Id<"contacts">) {
  expect(email).toBeDefined();
  const html = email!.html;
  const footer = html.slice(html.indexOf('data-part="footer"'));
  expect(footer).toContain(`Sunrise Realty · ${TEST_MAILING_ADDRESS}`);
  const pageLink = /href="https:\/\/sunrise\.platform\.test\/unsubscribe\/([A-Za-z0-9._-]+)"/.exec(footer);
  expect(pageLink).not.toBeNull();
  const token = pageLink![1];
  expect(email!.headers).toEqual({
    "List-Unsubscribe": `<${TEST_SITE_URL}/unsubscribe/one-click?t=${encodeURIComponent(token)}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  });
  // Signed where it was sent, verified by the page: the same helper, both ways.
  expect(await t.query(api.unsubscribe.lookup, { token })).toMatchObject({ state: "subscribed", orgName: "Sunrise Realty" });
  const stopped = await t.mutation(api.unsubscribe.stop, { token });
  expect(stopped).toBe("stopped");
  expect((await t.run((ctx) => ctx.db.get(contactId)))?.unsubscribed).toBe(true);
}

describe("every marketing email carries the footer and the one-click headers", () => {
  it("newsletters", async () => {
    vi.useFakeTimers();
    stubMarketingEnv();
    const { t, orgA, dana, asA } = await setup();
    const id = await newsletter(t, orgA);
    const { sent } = stubResend();
    await asA.mutation(api.newsletters.schedule, { id });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(emailBody(sent[0].html)).toBe("<p>Spring market update</p>");
    await expectUnsubscribable(t, sent[0], dana);
  });

  it("follow-up (drip) emails, while the agent's history keeps the body without the footer", async () => {
    stubMarketingEnv();
    const { t, orgA, dana } = await setup();
    await drip(t, orgA, dana);
    const { sent } = stubResend();
    await runDrips(t);
    expect(emailBody(sent[0].html)).toBe("<p>Hi Dana</p>");
    const history = await t.run((ctx) => ctx.db.query("communications").collect());
    expect(history[0].body).toBe("<p>Hi Dana</p>");
    expect(history[0].body).not.toContain("unsubscribe");
    await expectUnsubscribable(t, sent[0], dana);
  });
});

describe("a backstop at send time: a main address that reads stopped is never sent to, whatever the flag says", () => {
  const stopAddress = (t: T, orgA: Id<"organizations">, address: string) =>
    t.run((ctx) => writeAddress(ctx, orgA, address, { decision: "stopped", source: "agent" }, { createdAt: 1 }));
  const flag = (t: T, id: Id<"contacts">) => t.run(async (ctx) => (await ctx.db.get(id))?.unsubscribed);

  it("newsletters leave that recipient out, and the contact is recorded as stopped so its flag and card tell the truth", async () => {
    vi.useFakeTimers();
    stubMarketingEnv();
    const { t, orgA, dana, asA } = await setup();
    await createTestContact(t, orgA, { primaryName: "Bo Buyer", primaryEmail: "bo@example.com" });
    // Dana's flag says she gets emails, but her address reads stopped.
    await stopAddress(t, orgA, "dana@example.com");
    const id = await newsletter(t, orgA);
    const { sent } = stubResend();
    await asA.mutation(api.newsletters.schedule, { id });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(sent.map((email) => email.to).flat()).toEqual(["bo@example.com"]);
    expect(await flag(t, dana)).toBe(true);
    expect(await t.run((ctx) => ctx.db.query("emailOptOutRecords").withIndex("by_contactId", (q) => q.eq("contactId", dana)).collect())).toEqual([
      expect.objectContaining({ action: "stopped", source: "carried", clerkUserId: "system", address: "dana@example.com" }),
    ]);
    expect(await asA.query(api.emailOptOut.forContact, { contactId: dana })).toMatchObject({ unsubscribed: true });
    // The agent is told, as Dana's card had said she gets emails.
    expect((await t.run((ctx) => ctx.db.query("alerts").collect())).map((alert) => alert.message)).toEqual([
      "Dana Seller was left out of a newsletter because dana@example.com asked not to get emails; their record now shows that.",
    ]);
  });

  it("one alert per send however many were stopped, across batches: the count and up to five names", async () => {
    vi.useFakeTimers();
    const { t, orgA } = await setup();
    const ids: Id<"contacts">[] = [];
    for (let i = 0; i < 30; i++) {
      ids.push(await createTestContact(t, orgA, { primaryName: `Person ${i}`, primaryEmail: `p${i}@example.com` }));
      await stopAddress(t, orgA, `p${i}@example.com`);
    }
    await t.mutation(internal.emailOptOut.carryStopsFoundAtSend, { contactIds: ids, send: "drip" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await t.run((ctx) => ctx.db.query("alerts").collect())).map((alert) => alert.message)).toEqual([
      "30 contacts were left out of a follow-up email because their email addresses asked not to get emails: Person 0, Person 1, Person 2, Person 3, Person 4, and 25 more. Their records now show that.",
    ]);
    // Nobody stopped (all already were): no alert.
    await t.mutation(internal.emailOptOut.carryStopsFoundAtSend, { contactIds: ids, send: "newsletter" });
    expect(await t.run((ctx) => ctx.db.query("alerts").collect())).toHaveLength(1);
  });

  it("one send is one workspace: a contact from another is skipped and never named", async () => {
    const { t, orgA, dana } = await setup();
    const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
    const bo = await createTestContact(t, orgB, { primaryName: "Bo Other", primaryEmail: "bo@example.com" });
    await stopAddress(t, orgA, "dana@example.com");
    await t.run((ctx) => writeAddress(ctx, orgB, "bo@example.com", { decision: "stopped", source: "agent" }, { createdAt: 1 }));
    await t.mutation(internal.emailOptOut.carryStopsFoundAtSend, { contactIds: [dana, bo], send: "newsletter" });
    expect(await flag(t, dana)).toBe(true);
    expect(await flag(t, bo)).toBeFalsy();
    const alerts = await t.run((ctx) => ctx.db.query("alerts").collect());
    expect(alerts.map((alert) => [alert.organizationId, alert.message])).toEqual([
      [orgA, "Dana Seller was left out of a newsletter because dana@example.com asked not to get emails; their record now shows that."],
    ]);
  });

  it("follow-up emails send nothing; the contact is recorded as stopped and the enrollment ends as for any stopped contact", async () => {
    stubMarketingEnv();
    const { t, orgA, dana } = await setup();
    const enrollment = await drip(t, orgA, dana);
    await stopAddress(t, orgA, "dana@example.com");
    const { fetch } = stubResend();
    await runDrips(t);
    expect(fetch).not.toHaveBeenCalled();
    expect(await flag(t, dana)).toBe(true);
    expect(await t.run((ctx) => ctx.db.get(enrollment))).toMatchObject({ status: "unsubscribed", currentStep: 0 });
  });

  it("keeps one current-state row per address, set from its newest decision even when an older one is written later", async () => {
    const { t, orgA } = await setup();
    const state = () => t.run((ctx) => ctx.db.query("emailAddressStates").collect());
    await t.run((ctx) => writeAddress(ctx, orgA, "x@example.com", { decision: "stopped", source: "link" }, { createdAt: 10 }));
    expect(await state()).toEqual([expect.objectContaining({ address: "x@example.com", stopped: true, source: "link", at: 10 })]);
    await t.run((ctx) => writeAddress(ctx, orgA, "x@example.com", { decision: "on", lift: "person" }, { createdAt: 20 }));
    // A backfilled decision from before does not overwrite the newer one.
    await t.run((ctx) => writeAddress(ctx, orgA, "x@example.com", { decision: "stopped", source: "agent" }, { createdAt: 5 }));
    expect(await state()).toEqual([expect.objectContaining({ address: "x@example.com", stopped: false, lift: "person", at: 20 })]);
  });
});

describe("while the product's own web address is the stand-in, the unsubscribe link would not work, so nothing goes", () => {
  it("neither a newsletter nor a follow-up, even from a workspace with its own sending address; the agent is told once a day, and it goes once the address is real", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    stubMarketingEnv();
    const { t, orgA, dana, asA } = await setup();
    await t.run((ctx) => ctx.db.patch(orgA, { customDomain: "sunrise.test", resendDomainVerified: true, emailVerificationSource: "resend" }));
    const enrollment = await drip(t, orgA, dana);
    const id = await newsletter(t, orgA);
    const { fetch, sent } = stubResend();
    platform.domain = "realplatform.com";
    await expect(asA.mutation(api.newsletters.schedule, { id })).rejects.toThrow(NO_WEB_ADDRESS_MESSAGE);
    expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ status: "draft" });
    await runDrips(t);
    await t.run((ctx) => ctx.db.patch(enrollment, { nextActionAt: Date.now() - 1 }));
    await runDrips(t);
    expect(fetch).not.toHaveBeenCalled();
    expect(await t.run((ctx) => ctx.db.get(enrollment))).toMatchObject({ status: "active", currentStep: 0 });
    expect((await t.run((ctx) => ctx.db.query("alerts").collect())).map((alert) => alert.message)).toEqual([DRIP_WEB_ADDRESS_ALERT]);
    platform.domain = "platform.test";
    await t.run((ctx) => ctx.db.patch(enrollment, { nextActionAt: Date.now() - 1 }));
    await runDrips(t);
    expect(sent).toHaveLength(1);
  });

  it("every blocker is listed, not only the first", () => {
    platform.domain = "realplatform.com";
    expect(marketingProblems({ subdomain: "a" }, {})).toEqual([
      "link_not_set_up", "email_not_set_up", "web_address_not_set_up", "no_mailing_address",
    ]);
    platform.domain = "platform.test";
    expect(marketingProblems({ subdomain: "a", physicalAddress: " " }, { RESEND_API_KEY: "re", CONVEX_SITE_URL: TEST_SITE_URL, UNSUBSCRIBE_LINK_SECRET: TEST_LINK_SECRET })).toEqual(["no_mailing_address"]);
  });

  it("a follow-up's sender name has none of the characters that mean something in a sender line", async () => {
    stubMarketingEnv();
    const { t, orgA, dana } = await setup();
    await t.run((ctx) => ctx.db.patch(orgA, { name: 'Smith, Jones "Gulf" <Realty>' }));
    await drip(t, orgA, dana);
    const { sent } = stubResend();
    await runDrips(t);
    expect((sent[0] as Email & { from: string }).from).toBe("Smith Jones Gulf Realty <sunrise@mail.platform.test>");
  });

  it("a workspace name made only of those: the agent's name instead, and with none the address alone, never an empty name", async () => {
    stubMarketingEnv();
    const { t, orgA, dana } = await setup();
    const other = await createTestContact(t, orgA, { primaryName: "Bo Lee", primaryEmail: "bo@example.com" });
    await t.run((ctx) => ctx.db.patch(orgA, { name: '<"@">' }));
    const { sent } = stubResend();
    await drip(t, orgA, dana);
    await runDrips(t);
    await t.run(async (ctx) => ctx.db.patch((await ctx.db.query("users").first())!._id, { name: " " }));
    await drip(t, orgA, other);
    await runDrips(t);
    expect(sent.map((email) => (email as Email & { from: string }).from)).toEqual([
      "Sam Agent <sunrise@mail.platform.test>", "sunrise@mail.platform.test",
    ]);
  });
});

describe("with no email service set up nothing is counted, advanced or said to be sent", () => {
  it("a follow-up email waits on its step, nothing is recorded, and the agent is told once a day; with the service it goes as before", async () => {
    stubMarketingEnv();
    const { t, orgA, dana } = await setup();
    const enrollment = await drip(t, orgA, dana);
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await runDrips(t);
    await runDrips(t);
    expect(fetch).not.toHaveBeenCalled();
    expect(await t.run((ctx) => ctx.db.get(enrollment))).toMatchObject({ status: "active", currentStep: 0 });
    expect(await t.run((ctx) => ctx.db.query("communications").collect())).toEqual([]);
    expect((await t.run((ctx) => ctx.db.query("alerts").collect())).map((alert) => alert.message)).toEqual([DRIP_EMAIL_SERVICE_ALERT]);
    const { sent } = stubResend();
    // The next day's run (a person who waits is moved to the next run).
    await t.run((ctx) => ctx.db.patch(enrollment, { nextActionAt: Date.now() - 1000 }));
    await runDrips(t);
    expect(sent).toHaveLength(1);
    expect(await t.run((ctx) => ctx.db.get(enrollment))).toMatchObject({ status: "completed" });
    expect(await t.run((ctx) => ctx.db.query("communications").collect())).toEqual([expect.objectContaining({ status: "sent" })]);
  });

  it("a newsletter is refused when scheduled, and one already scheduled ends failed with a plain reason before any batch", async () => {
    vi.useFakeTimers();
    stubMarketingEnv();
    const { t, orgA, asA } = await setup();
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const id = await newsletter(t, orgA);
    await expect(asA.mutation(api.newsletters.schedule, { id })).rejects.toThrow(EMAIL_SERVICE_NOT_SET_UP_MESSAGE);
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    await asA.mutation(api.newsletters.schedule, { id });
    vi.stubEnv("RESEND_API_KEY", "");
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(fetch).not.toHaveBeenCalled();
    expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ status: "failed", failedReason: "email_not_set_up" });
  });
});

describe("an email too long for Gmail to show whole is not sent", () => {
  /** A body whose prepared email for Dana is exactly `bytes` long. */
  async function bodyOfSize(t: T, orgA: Id<"organizations">, dana: Id<"contacts">, bytes: number) {
    const keys = (await linkKeysFromEnv())!;
    const org = (await t.run((ctx) => ctx.db.get(orgA)))!;
    const size = async (body: string) =>
      new TextEncoder().encode((await prepareMarketingEmail({ keys, org, contactId: dana, address: "dana@example.com", html: body })).html).length;
    const base = await size("<p></p>");
    const body = `<p>${"a".repeat(bytes - base)}</p>`;
    expect(await size(body)).toBe(bytes);
    return body;
  }

  it("a newsletter from before the limit on its words: exactly Gmail's limit is sent; one byte over ends failed, too long, nothing sent", async () => {
    vi.useFakeTimers();
    stubMarketingEnv();
    const { t, orgA, dana, asA } = await setup();
    const atLimit = await newsletter(t, orgA, await bodyOfSize(t, orgA, dana, MAX_EMAIL_BYTES));
    const over = await newsletter(t, orgA, await bodyOfSize(t, orgA, dana, MAX_EMAIL_BYTES + 1));
    const { sent } = stubResend();
    await expect(asA.mutation(api.newsletters.schedule, { id: atLimit })).rejects.toThrow("The email is too long. Shorten it.");
    for (const id of [atLimit, over]) {
      await t.run((ctx) => ctx.db.patch(id, { status: "sending", sendStartedAt: Date.now(), sentBy: "user_test_default" }));
      await t.action(internal.newsletterActions.sendNewsletter, { newsletterId: id });
      expect(sent).toHaveLength(1);
    }
    expect(await t.run((ctx) => ctx.db.get(atLimit))).toMatchObject({ status: "sent" });
    expect(await t.run((ctx) => ctx.db.get(over))).toMatchObject({ status: "failed", failedReason: "too_long" });
  });

  it("a follow-up email over the limit waits on its step and the agent is told once a day", async () => {
    stubMarketingEnv();
    const { t, orgA, dana } = await setup();
    const enrollment = await drip(t, orgA, dana, await bodyOfSize(t, orgA, dana, MAX_EMAIL_BYTES + 1));
    const { fetch } = stubResend();
    await runDrips(t);
    await runDrips(t);
    expect(fetch).not.toHaveBeenCalled();
    expect(await t.run((ctx) => ctx.db.get(enrollment))).toMatchObject({ status: "active", currentStep: 0 });
    expect((await t.run((ctx) => ctx.db.query("alerts").collect())).map((alert) => alert.message)).toEqual([dripTooLongAlert("Welcome")]);
  });

  it("a follow-up email at exactly the limit is sent", async () => {
    stubMarketingEnv();
    const { t, orgA, dana } = await setup();
    await drip(t, orgA, dana, await bodyOfSize(t, orgA, dana, MAX_EMAIL_BYTES));
    const { sent } = stubResend();
    await runDrips(t);
    expect(sent).toHaveLength(1);
  });
});

describe("the agent's own HTML cannot hide the footer", () => {
  const cases = [
    ["an unclosed comment", "<p>Hello</p><!--"],
    ["an unclosed hidden div", '<p>Hello</p><div style="display:none">'],
    ["a hidden table cell", '<table><tr><td style="display: none; color: red">'],
    ["a style block", "<style>td { display:none }</style><p>Hello</p>"],
    ["a negative margin pulling over the footer", '<p style="margin:0 0 -900px 0">Hello</p>'],
    ["a negative margin in another spelling", '<div style="margin-bottom: -.5em; line-height:-2">Hello</div>'],
    ["display none on a table cell", '<table><tr><td style="display:none" width="100">x</td></tr></table>'],
    ["a background image", '<p style="background:url(https://x.test/a.png)">Hello</p>'],
  ];
  it.each(cases)("%s", async (_name, body) => {
    const keys = await linkKeysFromEnv({ UNSUBSCRIBE_LINK_SECRET: TEST_LINK_SECRET });
    vi.stubEnv("CONVEX_SITE_URL", TEST_SITE_URL);
    const { html } = await prepareMarketingEmail({
      keys: keys!, org: { name: "Sunrise Realty", subdomain: "sunrise", physicalAddress: TEST_MAILING_ADDRESS },
      contactId: "k57abcdefghijklmnopqrstuvw", address: "dana@example.com", html: body,
    });
    const own = emailBody(html);
    expect(own).not.toBeNull();
    expect(own).not.toContain("<!--");
    expect(own).not.toMatch(/display:\s*none|<style|-\s*[\d.]|url\(/i);
    expect(html).toMatch(/<a href="https:\/\/sunrise\.platform\.test\/unsubscribe\/[^"]+"[^>]*>Unsubscribe<\/a> from these emails\.<\/td><\/tr><\/table>$/);
  });

  it("keeps what an ordinary email layout uses (the reviewer's sample), and drops only what could hide or move content", () => {
    const html =
      '<table width="600" cellpadding="10" bgcolor="#f4f4f4" align="center"><tr><td width="50%" style="height:40px;background:#003366">' +
      '<img src="https://x.test/logo.png" alt="Logo" style="display:block;border:0" width="200"></td><td><a href="https://x.test/listing" ' +
      'style="color:#003366;font-weight:bold">See the listing</a><br><font color="red">Price cut</font></td></tr></table>' +
      '<p style="margin:0 0 -900px 0;background-color:#fff">x</p><!--';
    const cleaned = cleanMarketingBody(html);
    expect(cleaned).toContain('<table width="600" cellpadding="10" bgcolor="#f4f4f4" align="center">');
    // A height style goes (a height is kept only as a capped attribute); the background stays.
    expect(cleaned).toContain('<td width="50%" style="background:#003366">');
    expect(cleaned).toContain('<img src="https://x.test/logo.png" alt="Logo" style="display:block;border:0" width="200" />');
    expect(cleaned).toContain('<a href="https://x.test/listing" style="color:#003366;font-weight:bold">See the listing</a>');
    expect(cleaned).toContain("Price cut");
    // The negative margin goes; the rest of that paragraph's style stays.
    expect(cleaned).toContain('<p style="background-color:#fff">x</p>');
    expect(cleaned).not.toContain("<!--");
  });

  it("the second review's samples: no height style, no functions, no negatives, lengths capped, no breaking out of the body's table", () => {
    const clean = (html: string) => cleanMarketingBody(html);
    // A zero-height box with a tall painted child: both heights go, so nothing can overflow onto the footer.
    expect(clean('<div style="height:0px"><div style="height:60px;background:#666666"></div></div>')).toBe(
      '<div><div style="background:#666666"></div></div>',
    );
    expect(clean('<div style="height:1px;background:#666666;display:block"><div style="height:300px;background-color:#666666">.</div></div>')).toBe(
      '<div style="background:#666666;display:block"><div style="background-color:#666666">.</div></div>',
    );
    // Huge lengths go; the attribute height is capped.
    expect(clean('<p style="margin-bottom:99999px">push</p>')).toBe("<p>push</p>");
    expect(clean('<table height="99999"><tr><td height="99999" bgcolor="#ffffff">tall</td></tr></table>')).toBe(
      '<table height="2000"><tr><td height="2000" bgcolor="#ffffff">tall</td></tr></table>',
    );
    expect(clean('<p style="padding:2001px">x</p>')).toBe("<p>x</p>");
    expect(clean('<p style="padding:2000px">x</p>')).toBe('<p style="padding:2000px">x</p>');
    // calc() (which dodged the negative check), var(), expression(), url() and viewport units go.
    expect(clean('<p style="margin-bottom:calc(1px - (400px));height:400px;background:#666666">neg</p>')).toBe(
      '<p style="background:#666666">neg</p>',
    );
    for (const value of ["var(--x)", "expression(alert(1))", "url(x)", "100vh", "-400px", "+5px", "1e5px", "5in"]) {
      expect(clean(`<p style="margin-top:${value}">x</p>`)).toBe("<p>x</p>");
    }
    // A line height below the text's own cannot stack glyphs over what follows: only a factor of at least 1.
    expect(clean('<p style="line-height:0px;font-size:300px;color:#666666">x</p>')).toBe('<p style="font-size:96px;color:#666666">x</p>');
    for (const value of ["0.5", "18px", "1em", "120%"]) {
      expect(clean(`<p style="line-height:${value}">x</p>`)).toBe("<p>x</p>");
    }
    expect(clean('<p style="line-height:1.4">x</p>')).toBe('<p style="line-height:1.4">x</p>');
    expect(clean('<p style="line-height:normal">x</p>')).toBe('<p style="line-height:normal">x</p>');
    // Positioning, clipping and hiding were never allowed.
    expect(clean('<div style="position:absolute;top:0">pos</div><div style="overflow:hidden">ov</div><div style="display:none">dn</div>')).toBe(
      "<div>pos</div><div>ov</div><div>dn</div>",
    );
    // A stray row and cell (which would close the cell the body sits in) and an unbalanced table are removed;
    // their words stay.
    const escaped = clean("<p>a</p></td></tr><tr><td>escaped row</td></tr></table><table><tr><td>");
    expect(escaped).toBe("<p>a</p>escaped row<table><tr><td></td></tr></table>");
    // A table opened straight inside a table (the browser would close the outer one) is removed with its close.
    expect(clean("<table><tr><td>a</td></tr><table><tr><td>b</td></tr></table></table>")).toBe(
      "<table><tr><td>a</td></tr><tr><td>b</td></tr></table>",
    );
    // A height attribute only on tables, cells and images.
    expect(clean('<table><tr><th height="50">h</th></tr></table>')).toBe("<table><tr><th>h</th></tr></table>");
  });

  it("cuts marks that format characters split, and marks in alt and title text; leaves emoji and ordinary text alone", () => {
    const zwj = "g" + "\u0316\u200d".repeat(30);
    // The joiners between marks go; the last one has no mark after it, so it stays.
    expect(cleanMarketingBody(`<p>${zwj}</p>`)).toBe("<p>g\u0316\u0316\u0316\u200d</p>");
    expect(cutMarks("g" + "\u0317\u2060\u0318\ufe0f\u0319\u200c\u031a")).toBe("g\u0317\u0318\ufe0f\u0319");
    // An emoji built with a variation selector and a joiner keeps both; a family emoji keeps its joiners.
    expect(cutMarks("\u2764\ufe0f\u200d\ud83d\udd25 \ud83d\udc68\u200d\ud83d\udc69\u200d\ud83d\udc67")).toBe("\u2764\ufe0f\u200d\ud83d\udd25 \ud83d\udc68\u200d\ud83d\udc69\u200d\ud83d\udc67");
    expect(cutMarks("Ti\u1ebfng Vi\u1ec7t, \u0928\u092e\u0938\u094d\u0924\u0947")).toBe("Ti\u1ebfng Vi\u1ec7t, \u0928\u092e\u0938\u094d\u0924\u0947");
    const marks = "\u0316\u0317\u0318\u0319\u031c";
    expect(cleanMarketingBody(`<img src="https://example.com/a.png" alt="a${marks.repeat(9)}">`)).toBe(
      `<img src="https://example.com/a.png" alt="a${marks.slice(0, 3)}" />`,
    );
    expect(cleanMarketingBody(`<a href="https://example.com" title="b${marks}">b</a>`)).toBe(`<a href="https://example.com" title="b${marks.slice(0, 3)}">b</a>`);
    // The room under the body counts marks in the text only, never an emoji's variation selector, and is capped.
    expect(inkAllowance(`<img alt="a\u0316\u0317\u0318" src="https://example.com/a.png" /><p>plain</p>`)).toBe(0);
    expect(inkAllowance("<p>\u2764\ufe0f thanks</p>")).toBe(0);
    expect(inkAllowance(`<p style="font-size:2000px">g\u0316\u0317\u0318</p>`)).toBe(Math.ceil(96 * (0.2 + 0.8 * 3)));
  });

  it("counts marks along the whole text: comments, removed tags and empty elements do not split a run", () => {
    const m3 = "\u0332\u0333\u0347";
    // A comment or an unknown tag between runs is removed, and the runs then count as one on their letter.
    expect(cleanMarketingBody(`<p>g${m3}<!-- x -->${m3}<!-- -->${m3}x</p>`)).toBe(`<p>g${m3}x</p>`);
    expect(cleanMarketingBody(`<p>g${m3}<foo></foo>${m3}<bar>${m3}</bar>x</p>`)).toBe(`<p>g${m3}x</p>`);
    // Marks after a tag belong to a letter in another element: removed.
    expect(cleanMarketingBody(`<p>g${m3}${`<span></span>${m3}`.repeat(20)}x</p>`)).toBe(`<p>g${m3}${"<span></span>".repeat(20)}x</p>`);
    expect(cleanMarketingBody(`<p><b>e</b>\u0301x</p>`)).toBe("<p><b>e</b>x</p>");
    // Joiners between runs are removed too, wherever the tags fall.
    expect(cleanMarketingBody(`<p>g${m3}<!-- -->\u200d<!-- -->${m3}x</p>`)).toBe(`<p>g${m3}x</p>`);
  });

  it("leaves the joiners real scripts and emoji use, removing only those between marks", () => {
    const unchanged = [
      "\u0dc1\u0dca\u200d\u0dbb\u0dd3 \u0dbd\u0d82\u0d9a\u0dcf", // Sinhala
      "\u09b0\u200d\u09cd\u09af\u09be\u09ac", // Bengali
      "\u0d05\u0d35\u0d28\u0d4d\u200d", // Malayalam
      "\u0915\u094d\u200d\u0937", // Hindi half form
      "\u0915\u094d\u200c\u0937", // Hindi explicit virama
      "\u0930\u094d\u200d\u092f", // Marathi
      "\u06a9\u0627\u0645\u0644\u0627\u064b\u200c\u0647\u0627", // Persian
      "\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645", // Persian
      "Nguy\u1ec5n Vi\u1ec7t",
      "\ud83d\udc68\u200d\ud83d\udc69\u200d\ud83d\udc67\u200d\ud83d\udc66", // family
      "\ud83d\udc69\ud83c\udffd\u200d\u2695\ufe0f", // health worker
      "\ud83c\udff3\ufe0f\u200d\ud83c\udf08", // rainbow flag
      "\u2764\ufe0f\u200d\ud83d\udd25", // heart on fire
      "\ud83c\uddfa\ud83c\uddf8", // flag
      "\ud83c\udff4\udb40\udc67\udb40\udc62\udb40\udc65\udb40\udc6e\udb40\udc67\udb40\udc7f", // England
      "1\ufe0f\u20e3", // keycap
    ];
    for (const text of unchanged) {
      expect(cutMarks(text)).toBe(text);
      expect(cleanMarketingBody(`<p>${text}</p>`)).toBe(`<p>${text}</p>`);
    }
    // The attack shape: marks with joiners between them.
    expect(cutMarks("l" + "\u0332\u0333\u0347\u200d".repeat(3))).toBe("l\u0332\u0333\u0347\u200d");
  });

  it("caps every font size at 96px, gives larger headings a fixed size, and keeps line height at 1.2 or more", () => {
    expect(cleanMarketingBody('<p style="font-size:600px">x</p>')).toBe('<p style="font-size:96px">x</p>');
    expect(cleanMarketingBody('<p style="font-size:100pt">x</p>')).toBe('<p style="font-size:96px">x</p>');
    expect(cleanMarketingBody('<p style="font-size:7rem">x</p>')).toBe('<p style="font-size:96px">x</p>');
    expect(cleanMarketingBody('<p style="font-size:96px">x</p>')).toBe('<p style="font-size:96px">x</p>');
    expect(cleanMarketingBody('<div style="font-size:96px"><h1>x</h1><h2 style="font-size:40px">y</h2><h3>z</h3><h4>w</h4></div>')).toBe(
      '<div style="font-size:96px"><h1 style="font-size:32px">x</h1><h2 style="font-size:40px">y</h2><h3 style="font-size:19px">z</h3><h4>w</h4></div>',
    );
    expect(cleanMarketingBody('<p style="line-height:1">x</p>')).toBe("<p>x</p>");
    expect(cleanMarketingBody('<p style="line-height:1.2">x</p>')).toBe('<p style="line-height:1.2">x</p>');
    // Three marks at the largest size fit inside the room left for them: the 400px cap never binds.
    expect(inkAllowance(cleanMarketingBody(`<p style="font-size:2000px">g\u0316\u0317\u0318</p>`))).toBe(Math.ceil(96 * (0.2 + 0.8 * 3)));
    expect(Math.ceil(96 * (0.2 + 0.8 * 3))).toBeLessThan(INK_ALLOWANCE_MAX);
  });

  it("keeps only listed font families, and drops the font shorthand", () => {
    expect(cleanMarketingBody(`<p style="font-family:'Helvetica Neue', Arial, sans-serif">x</p>`)).toBe(
      `<p style="font-family:'Helvetica Neue', Arial, sans-serif">x</p>`,
    );
    expect(cleanMarketingBody('<p style="font-family:&quot;TIMES NEW ROMAN&quot;, serif">x</p>')).toBe(
      '<p style="font-family:&quot;TIMES NEW ROMAN&quot;, serif">x</p>',
    );
    // Unlisted families go; the rest stay in order. None left: the declaration goes and the client's default shows.
    expect(cleanMarketingBody('<p style="font-family:Zapfino, Georgia, cursive">x</p>')).toBe('<p style="font-family:Georgia">x</p>');
    expect(cleanMarketingBody('<p style="font-family:Papyrus">x</p>')).toBe("<p>x</p>");
    expect(cleanMarketingBody("<p style=\"font-family:'Zapfino', fantasy\">x</p>")).toBe("<p>x</p>");
    expect(cleanMarketingBody('<p style="font:96px/1 Zapfino;color:#333333">x</p>')).toBe('<p style="color:#333333">x</p>');
  });

  it("text-decoration keeps only its lines and a colour: no thickness", () => {
    expect(cleanMarketingBody('<span style="text-decoration:line-through 2000px #555555">x</span>')).toBe("<span>x</span>");
    expect(cleanMarketingBody('<span style="text-decoration:underline 4px">x</span>')).toBe("<span>x</span>");
    expect(cleanMarketingBody('<span style="text-decoration:underline from-font">x</span>')).toBe("<span>x</span>");
    expect(cleanMarketingBody('<span style="text-decoration-thickness:2000px">x</span>')).toBe("<span>x</span>");
    expect(cleanMarketingBody('<a href="https://example.com" style="text-decoration:underline #173e38">x</a>')).toBe(
      '<a href="https://example.com" style="text-decoration:underline #173e38">x</a>',
    );
    expect(cleanMarketingBody('<span style="text-decoration:line-through rgb(85, 85, 85)">x</span>')).toBe(
      '<span style="text-decoration:line-through rgb(85, 85, 85)">x</span>',
    );
    expect(cleanMarketingBody('<span style="text-decoration:none">x</span>')).toBe('<span style="text-decoration:none">x</span>');
  });

  it("removes !important and checks the declaration like any other", () => {
    expect(cleanMarketingBody('<table style="max-width:600px !important;width:100%!important"><tr><td>x</td></tr></table>')).toBe(
      '<table style="max-width:600px;width:100%"><tr><td>x</td></tr></table>',
    );
    // A dangerous value with the flag is still refused.
    expect(cleanMarketingBody('<p style="margin-top:-400px !important;line-height:0 !important;font-size:2000px !important;position:absolute !important">x</p>')).toBe(
      '<p style="font-size:96px">x</p>',
    );
  });

  it("keeps vertical padding and borders only on block and table elements", () => {
    expect(cleanMarketingBody('<p>Hi <span style="background:#555555;padding-bottom:300px;padding-left:4px">x</span></p>')).toBe(
      '<p>Hi <span style="background:#555555;padding-left:4px">x</span></p>',
    );
    expect(cleanMarketingBody('<p><a href="https://example.com" style="padding:0 0 500px 0;border-bottom:2000px solid #555555">a</a><b style="border:9px solid #555555">b</b></p>')).toBe(
      '<p><a href="https://example.com">a</a><b>b</b></p>',
    );
    // A value that paints nothing stays (an image's usual border:0).
    expect(cleanMarketingBody('<img src="https://example.com/a.png" style="border:0;padding:0">')).toBe('<img src="https://example.com/a.png" style="border:0;padding:0" />');
    expect(cleanMarketingBody('<div style="padding:8px;border:1px solid #dddddd">a</div><table><tr><td style="padding-bottom:8px;border-bottom:1px solid #dddddd">b</td></tr></table>')).toBe(
      '<div style="padding:8px;border:1px solid #dddddd">a</div><table><tr><td style="padding-bottom:8px;border-bottom:1px solid #dddddd">b</td></tr></table>',
    );
  });

  it("composes text and keeps at most three marks on a letter; leaves room below marks where clients do not clip", () => {
    const marks = "\u0316\u0317\u0318\u0319\u031c";
    expect(cleanMarketingBody(`<p>M${marks.repeat(40)}x</p>`)).toBe(`<p>M${marks.slice(0, 3)}x</p>`);
    // Composed where a composed letter exists; ordinary accents untouched.
    expect(cleanMarketingBody("<p>Cafe\u0301 Ph\u1edf</p>")).toBe("<p>Caf\u00e9 Ph\u1edf</p>");
    expect(inkAllowance("<p>plain words</p>")).toBe(0);
    expect(inkAllowance(`<p style="font-size:72px">g${marks.slice(0, 3)}</p>`)).toBe(Math.ceil(72 * (0.2 + 0.8 * 3)));
    expect(inkAllowance(cleanMarketingBody(`<h1>g${marks.slice(0, 1)}</h1>`))).toBe(Math.ceil(32 * 1));
    // A font size that compounds through nesting is not kept.
    expect(cleanMarketingBody('<div style="font-size:100em"><p style="font-size:400%">x</p></div>')).toBe("<div><p>x</p></div>");
    expect(cleanMarketingBody('<p style="font-size:2rem">x</p>')).toBe('<p style="font-size:2rem">x</p>');
    expect(cleanMarketingBody('<p style="font-size:x-large">x</p>')).toBe('<p style="font-size:x-large">x</p>');
  });

  it("puts the footer in its own table, directly after the body's table, with its own colours", async () => {
    const keys = await linkKeysFromEnv({ UNSUBSCRIBE_LINK_SECRET: TEST_LINK_SECRET });
    vi.stubEnv("CONVEX_SITE_URL", TEST_SITE_URL);
    const { html } = await prepareMarketingEmail({
      keys: keys!, org: { name: "Sunrise Realty", subdomain: "sunrise", physicalAddress: TEST_MAILING_ADDRESS },
      contactId: "k57abcdefghijklmnopqrstuvw", address: "dana@example.com",
      html: "<p>a</p></td></tr><tr><td>escaped row</td></tr></table><table><tr><td>",
    });
    expect(emailBody(html)).toBe("<p>a</p>escaped row<table><tr><td></td></tr></table>");
    // Exactly two top-level tables: the body's, then the footer's.
    expect(html).toContain('<tr><td><div style="overflow:hidden">');
    expect(html).toMatch(/^<table [^>]*data-part="body">[\s\S]*<\/table><table [^>]*bgcolor="#ffffff" style="background:#ffffff;[^"]*" data-part="footer"><tr><td bgcolor="#ffffff" style="background:#ffffff;[^"]*color:#555555">/);
  });

  it("keeps ordinary formatting: links, pictures, colour and bold", async () => {
    const keys = await linkKeysFromEnv({ UNSUBSCRIBE_LINK_SECRET: TEST_LINK_SECRET });
    const body = '<h2 style="color: #173e38">New listing</h2><p><strong>3 beds</strong> <a href="https://example.com/home">See it</a></p><img src="https://example.com/a.jpg" alt="Front">';
    const { html } = await prepareMarketingEmail({
      keys: keys!, org: { name: "Sunrise Realty", subdomain: "sunrise", physicalAddress: TEST_MAILING_ADDRESS },
      contactId: "k57abcdefghijklmnopqrstuvw", address: "dana@example.com", html: body,
    });
    // The cleaner writes styles without spaces, gives the heading its fixed size and closes the picture tag; nothing is lost.
    expect(emailBody(html)).toBe(body.replace("color: #173e38", "color:#173e38;font-size:24px").replace('alt="Front">', 'alt="Front" />'));
  });
});

describe("nothing is sent without the link secret or the mailing address", () => {
  it("a newsletter is refused with a plain message when the secret is missing", async () => {
    const { t, orgA, asA } = await setup();
    const id = await newsletter(t, orgA);
    const { fetch } = stubResend();
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(asA.mutation(api.newsletters.schedule, { id })).rejects.toThrow(LINK_NOT_SET_UP_MESSAGE);
    expect((await t.run((ctx) => ctx.db.get(id)))?.status).toBe("draft");
    expect(fetch).not.toHaveBeenCalled();
    // No agent alert: agents cannot set it.
    expect(await t.run((ctx) => ctx.db.query("alerts").collect())).toEqual([]);
  });

  it("a newsletter is refused until the mailing address is filled in", async () => {
    stubMarketingEnv();
    const { t, orgA, asA } = await setup({ physicalAddress: null });
    const id = await newsletter(t, orgA);
    const { fetch } = stubResend();
    await expect(asA.mutation(api.newsletters.schedule, { id })).rejects.toThrow(NO_MAILING_ADDRESS_MESSAGE);
    expect(fetch).not.toHaveBeenCalled();
    // Two lines in the box become one, joined with ", ".
    await asA.mutation(api.websiteSettings.updateMailingAddress, { physicalAddress: "123 Main St\nSuite 4\n Fort Myers, FL 33901" });
    expect((await t.run((ctx) => ctx.db.get(orgA)))?.physicalAddress).toBe("123 Main St, Suite 4, Fort Myers, FL 33901");
    await asA.mutation(api.websiteSettings.updateMailingAddress, { physicalAddress: "  PO Box 12,\n Fort Myers, FL 33902 " });
    expect((await t.run((ctx) => ctx.db.get(orgA)))?.physicalAddress).toBe("PO Box 12, Fort Myers, FL 33902");
    expect(await asA.mutation(api.newsletters.schedule, { id })).toMatchObject({ recipientCount: 1 });
  });

  it("one already sending when the secret disappears fails with that reason, and sends nothing", async () => {
    const { t, orgA } = await setup();
    const id = await t.run((ctx) =>
      ctx.db.insert("newsletters", {
        organizationId: orgA, name: "Old", subject: "Hi", body: "<p>Hi</p>", recipientFilter: "all", status: "sending",
        sendStartedAt: Date.now(), createdAt: 1,
      }),
    );
    const { fetch } = stubResend();
    vi.spyOn(console, "error").mockImplementation(() => {});
    await t.action(internal.newsletterActions.sendNewsletter, { newsletterId: id });
    expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ status: "failed", failedReason: "link_not_set_up" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("a drip waits without the secret: logged for the server, no agent alert", async () => {
    const { t, orgA, dana } = await setup();
    const enrollment = await drip(t, orgA, dana);
    const before = await t.run((ctx) => ctx.db.get(enrollment));
    const { fetch } = stubResend();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await runDrips(t);
    expect(fetch).not.toHaveBeenCalled();
    // Waiting: same step and state; only its due time moves to the next run.
    expect(await t.run((ctx) => ctx.db.get(enrollment))).toEqual({ ...before, nextActionAt: expect.any(Number) });
    expect(await t.run((ctx) => ctx.db.query("alerts").collect())).toEqual([]);
    expect(error.mock.calls.flat().join(" ")).toContain("the unsubscribe link is not set up");
  });

  it("a drip waits without the mailing address, and the agent is told once a day", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-08T14:00:00Z")); // the daily send's time
    stubMarketingEnv();
    const { t, orgA, dana } = await setup({ physicalAddress: null });
    const enrollment = await drip(t, orgA, dana);
    const before = await t.run((ctx) => ctx.db.get(enrollment));
    const { fetch } = stubResend();
    await runDrips(t);
    await t.run((ctx) => ctx.db.patch(enrollment, { nextActionAt: Date.now() - 1000 }));
    await runDrips(t);
    expect(fetch).not.toHaveBeenCalled();
    // Waiting: same step and state; only its due time moves to the next run.
    expect(await t.run((ctx) => ctx.db.get(enrollment))).toEqual({ ...before, nextActionAt: expect.any(Number) });
    const alerts = await t.run((ctx) => ctx.db.query("alerts").collect());
    // It names Settings, and carries the button there.
    expect(alerts).toEqual([
      expect.objectContaining({ organizationId: orgA, type: "system", message: MAILING_ADDRESS_ALERT, place: "mailing_address" }),
    ]);
    expect(MAILING_ADDRESS_ALERT).toContain("Add your mailing address in Settings.");
    vi.setSystemTime(Date.now() + 25 * 60 * 60 * 1000);
    await runDrips(t);
    expect(await t.run((ctx) => ctx.db.query("alerts").collect())).toHaveLength(2);
  });

  it("only admins set the mailing address, and it has a length limit", async () => {
    const { t, asA } = await setup();
    await t.run(async (ctx) => {
      const org = (await ctx.db.query("organizations").first())!;
      await ctx.db.insert("users", {
        organizationId: org._id, clerkUserId: "user_agent", role: "agent", name: "Al", email: "al@example.test", createdAt: 1,
      });
    });
    await expect(
      t.withIdentity({ ...makeIdentity("org_a", "user_agent"), orgRole: "org:member" }).mutation(api.websiteSettings.updateMailingAddress, {
        physicalAddress: "1 Main St",
      }),
    ).rejects.toThrow();
    await expect(asA.mutation(api.websiteSettings.updateMailingAddress, { physicalAddress: "x".repeat(301) })).rejects.toThrow("300 characters");
  });
});

describe("release readiness", () => {
  it("names a missing or too-short unsubscribe link secret", async () => {
    const t = createTestConvex();
    vi.stubEnv("UNSUBSCRIBE_LINK_SECRET", "");
    let ready = await t.query(internal.release.readiness, {});
    expect(ready.missing).toContain("UNSUBSCRIBE_LINK_SECRET");
    expect(ready.unsubscribeLink).toBe("missing");
    vi.stubEnv("UNSUBSCRIBE_LINK_SECRET", btoa("too short"));
    ready = await t.query(internal.release.readiness, {});
    expect(ready.unsubscribeLink).toBe("too_short");
    stubMarketingEnv();
    ready = await t.query(internal.release.readiness, {});
    expect(ready.missing).not.toContain("UNSUBSCRIBE_LINK_SECRET");
    expect(ready.unsubscribeLink).toBe("ready");
  });
});

describe("one helper for every marketing sender", () => {
  // Every file in convex/ that sends email through the email service. A marketing sender must use
  // prepareMarketingEmail (footer and headers); the others send one-to-one or transactional email.
  const NOT_MARKETING = new Set([
    "communicationActions.ts", // an agent's one-to-one email from a contact's page
    "weeklyReportActions.ts", // the agent's own weekly report
    "unsubscribeActions.ts", // the "email me again" confirmation
  ]);
  // convex/ and convex/lib/: anything that sends through the email service's SDK, calls its API directly, or hands over (handOver).
  const sources = {
    ...import.meta.glob("../*.ts", { query: "?raw", import: "default", eager: true }),
    ...import.meta.glob("../lib/*.ts", { query: "?raw", import: "default", eager: true }),
  } as Record<string, string>;
  const SENDS = /\.(emails|batch)\.send\(|api\.resend\.com|\bhandOver\(/;
  const senders = Object.entries(sources).filter(([, text]) => SENDS.test(text));

  it("finds the senders", () => {
    expect(senders.map(([path]) => path.replace("../", "")).sort()).toEqual(
      expect.arrayContaining(["dripProcessorActions.ts", "newsletterActions.ts"]),
    );
  });

  it.each(senders)("%s", (path, text) => {
    const file = path.replace("../", "");
    if (NOT_MARKETING.has(file)) return;
    expect(text).toContain("prepareMarketingEmail(");
    expect(text).toContain("headers: ready.headers");
    expect(text).toContain("html: ready.html");
  });
});

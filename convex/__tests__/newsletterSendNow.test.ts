import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { PAGE_PEOPLE, RECIPIENT_COUNT_CAP, SENDER_DEAD_MS, SEND_GIVEN_UP_MS } from "../newsletters";
import { NO_WEB_ADDRESS_MESSAGE } from "../lib/marketingReady";
import { NEWSLETTER_CHANGED_WHILE_SAVING, newsletterVersion } from "../lib/newsletterText";
import { mergeFields, substituteVariables } from "../templates";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity, stubMarketingEnv, emailBody } from "./helpers.test";

// The product's own web address: set up, except where a test says otherwise.
const site = vi.hoisted(() => ({ domain: "platform.test" }));
vi.mock("../lib/platformDomain", async (original) => ({
  ...(await original<object>()),
  get PLATFORM_DOMAIN() {
    return site.domain;
  },
}));

// The email service is a stubbed fetch: nothing is sent to anyone.
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  site.domain = "platform.test";
});

type T = ReturnType<typeof createTestConvex>;
type Email = { to: string; subject: string; html: string; reply_to?: string | string[] };

/** The count alone: who it names comes with it, and is tested in newsletterRecipients. */
function countOf(answer: { count: number; more: boolean; sharing?: number; people?: unknown }) {
  const { people, ...count } = answer;
  void people;
  return count;
}

function stubResend() {
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  stubMarketingEnv();
  const sent: Email[] = [];
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    const email = JSON.parse(String(init?.body)) as Omit<Email, "to"> & { to: string[] };
    sent.push({ ...email, to: email.to[0] });
    return new Response(JSON.stringify({ id: `re_${sent.length}` }), { status: 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetch);
  return { fetch, sent };
}

async function setup(people = 3) {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run(async (ctx) => {
    await ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_test_default", role: "owner", name: "Sam Agent", email: "sam@example.test",
      phone: "555-0100", createdAt: 1,
    });
    await ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_helper", role: "assistant", name: "Helper", email: "h@example.test", createdAt: 1,
    });
  });
  for (let i = 0; i < people; i++) {
    await createTestContact(t, orgA, { primaryName: `Person${i} Seller`, primaryEmail: `p${i}@example.com` });
  }
  const draft = (fields: Record<string, unknown> = {}) =>
    t.run((ctx) =>
      ctx.db.insert("newsletters", {
        organizationId: orgA, name: "March", subject: "Hi {{firstName}}", body: "<p>Dear {{firstName}}, from {{agentName}}</p>",
        recipientFilter: "all", status: "draft", createdAt: 1, ...fields,
      }),
    );
  return { t, orgA, draft, asA: t.withIdentity(makeIdentity("org_a")) };
}
const get = (t: T, id: Id<"newsletters">) => t.run((ctx) => ctx.db.get(id));

describe("Send now", () => {
  it("actually sends: marked as sending with the send started, then sent to everyone, merge fields filled", async () => {
    vi.useFakeTimers();
    const { t, draft, asA } = await setup(3);
    const id = await draft();
    const { sent } = stubResend();
    expect(await asA.mutation(api.newsletters.schedule, { id })).toEqual({ recipientCount: 3 });
    expect(await get(t, id)).toMatchObject({ status: "sending", sendStartedAt: expect.any(Number), stats: { sent: 0 } });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await get(t, id)).toMatchObject({ status: "sent", recipientCount: 3, stats: { sent: 3 } });
    const toP0 = sent.find((email) => email.to === "p0@example.com");
    // Known fields filled as drips fill them (the agent is the workspace owner).
    expect(toP0?.subject).toBe("Hi Person0");
    expect(emailBody(toP0?.html ?? "")).toBe("<p>Dear Person0, from Sam Agent</p>");
    // The history keeps the subject this person got.
    const rows = await t.run(async (ctx) => (await ctx.db.query("communications").collect()).filter((row) => row.newsletterId === id));
    expect(rows.map((row) => row.subject).sort()).toEqual(["Hi Person0", "Hi Person1", "Hi Person2"]);
  });

  it("never sends a newsletter that is not marked as sending", async () => {
    const { t, draft } = await setup(2);
    const { fetch } = stubResend();
    for (const status of ["draft", "sent", "failed", "scheduled"] as const) {
      const id = await draft({ status });
      await t.action(internal.newsletterActions.sendNewsletter, { newsletterId: id });
      expect((await get(t, id))?.status).toBe(status);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("while our own web address is not set up, so the unsubscribe link would go nowhere: refused when sent or scheduled, and one already due ends with that reason", async () => {
    const { t, orgA, draft, asA } = await setup(1);
    const { fetch } = stubResend();
    site.domain = "realplatform.com";
    // Even for a workspace with its own sending address.
    await t.run((ctx) => ctx.db.patch(orgA, { customDomain: "a.test", resendDomainVerified: true, emailVerificationSource: "resend" }));
    const id = await draft();
    for (const when of [{}, { scheduledAt: Date.now() + 60_000 }]) {
      await expect(asA.mutation(api.newsletters.schedule, { id, ...when })).rejects.toThrow(NO_WEB_ADDRESS_MESSAGE);
    }
    await t.run((ctx) => ctx.db.patch(id, { status: "sending", sendStartedAt: Date.now() }));
    await t.action(internal.newsletterActions.sendNewsletter, { newsletterId: id });
    expect(await get(t, id)).toMatchObject({ status: "failed", failedReason: "web_address_not_set_up" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("says why nothing was sent when no one chosen can get it", async () => {
    const { t, draft } = await setup(0);
    const id = await draft({ status: "sending", sendStartedAt: Date.now() });
    stubResend();
    await t.action(internal.newsletterActions.sendNewsletter, { newsletterId: id });
    expect(await get(t, id)).toMatchObject({ status: "failed", failedReason: "no_recipients" });
  });
});

describe("before it goes", () => {
  it("asks for what is missing: the subject, the words, a time still to come, an address for replies, and someone to send it to", async () => {
    const { t, orgA, draft, asA } = await setup(1);
    const { fetch } = stubResend();
    const refusal = async (fields: Record<string, unknown>, when: { scheduledAt?: number } = {}) => {
      const id = await draft(fields);
      const said = await asA.mutation(api.newsletters.schedule, { id, ...when }).then(() => "it went", (error: Error) => error.message);
      expect((await get(t, id))?.status).toBe("draft");
      return said;
    };
    expect(await refusal({ subject: " " })).toMatch(/subject/i);
    expect(await refusal({ body: "<p></p>" })).not.toBe("it went");
    expect(await refusal({}, { scheduledAt: Date.now() - 1000 })).toBe("Choose a time that has not passed yet.");
    expect(await refusal({ recipientFilter: "tags", recipientTags: ["Nobody has it"] })).toBe("No one chosen can get an email right now, so there is nobody to send it to.");
    await t.run(async (ctx) => {
      for (const user of await ctx.db.query("users").withIndex("by_organizationId", (q) => q.eq("organizationId", orgA)).collect()) await ctx.db.patch(user._id, { email: "" });
    });
    const id = await draft();
    const noEmail = { ...makeIdentity("org_a"), email: undefined };
    await expect(t.withIdentity(noEmail).mutation(api.newsletters.schedule, { id })).rejects.toThrow("Open Personalize, check your email address and press Save first, so their replies reach you.");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("the agent fields and the replies are those of whoever pressed Send, as they were then", async () => {
    vi.useFakeTimers();
    const { t, orgA, draft } = await setup(1);
    await t.run(async (ctx) => {
      await ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_lee", role: "agent", name: "Lee Agent", email: "lee@example.test", createdAt: 1 });
    });
    const id = await draft();
    const { sent } = stubResend();
    await t.withIdentity(makeIdentity("org_a", "user_lee")).mutation(api.newsletters.schedule, { id });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(emailBody(sent[0].html)).toBe("<p>Dear Person0, from Lee Agent</p>");
    expect([sent[0].reply_to].flat()).toEqual(["lee@example.test"]);
    expect(await get(t, id)).toMatchObject({ sentBy: "user_lee", replyTo: "lee@example.test" });
  });

  it("words longer than a newsletter keeps are refused when saved", async () => {
    const { asA, draft } = await setup(0);
    const id = await draft();
    await expect(asA.mutation(api.newsletters.update, { id, name: "n".repeat(5000) })).rejects.toThrow("Keep the name to");
    await expect(asA.mutation(api.newsletters.update, { id, subject: "s".repeat(5000) })).rejects.toThrow("Keep the subject to");
    await expect(asA.mutation(api.newsletters.create, { name: "Big", subject: "Big", body: "b".repeat(200_000), recipientFilter: "all" })).rejects.toThrow("The newsletter is too long. Shorten it.");
  });
});

describe("what the screens read and save", () => {
  it("a save or a send based on a version that changed meanwhile is refused, and nothing is done", async () => {
    const { t, draft, asA } = await setup(1);
    stubResend();
    const id = await draft({ recipientFilter: "tags", recipientTags: ["Buyers"] });
    const basedOn = newsletterVersion((await get(t, id))!);
    // A tag renamed while the form was open.
    await t.run((ctx) => ctx.db.patch(id, { recipientTags: ["Buyer"] }));
    await expect(asA.mutation(api.newsletters.update, { id, recipientTags: ["Buyers"], basedOn })).rejects.toThrow(NEWSLETTER_CHANGED_WHILE_SAVING);
    await expect(asA.mutation(api.newsletters.schedule, { id, basedOn })).rejects.toThrow(NEWSLETTER_CHANGED_WHILE_SAVING);
    expect(await get(t, id)).toMatchObject({ status: "draft", recipientTags: ["Buyer"] });
    const now = newsletterVersion((await get(t, id))!);
    await asA.mutation(api.newsletters.update, { id, name: " April ", basedOn: now });
    expect(await get(t, id)).toMatchObject({ name: "April" });
    expect(await get(t, id)).not.toHaveProperty("basedOn");
    await expect(asA.mutation(api.newsletters.update, { id, name: " " })).rejects.toThrow("Give the newsletter a name.");
  });

  it("the list leaves out the words and the names, keeps to the status asked for, and to the workspace", async () => {
    const { t, draft, asA } = await setup(0);
    await draft();
    const sent = await draft({ status: "sent", stats: { sent: 1, opens: 0, clicks: 0, bounces: 0 } });
    const all = await asA.query(api.newsletters.list, {});
    expect(all).toHaveLength(2);
    for (const row of all) for (const field of ["body", "blocks", "recipientContactIds"]) expect(row).not.toHaveProperty(field);
    expect((await asA.query(api.newsletters.list, { status: "sent" })).map((row) => row._id)).toEqual([sent]);
    expect(await t.withIdentity(makeIdentity("org_b", "user_b")).query(api.newsletters.list, {})).toEqual([]);
  });

  it("the sender is whoever is looking, until it is sent: then whoever sent it, with the replies address it went with", async () => {
    const { t, orgA, draft, asA } = await setup(0);
    stubResend();
    await t.run(async (ctx) => {
      await ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_lee", role: "agent", name: "Lee Agent", email: "lee@example.test", createdAt: 1 });
    });
    expect(await asA.query(api.newsletters.sender, {})).toMatchObject({ problems: [], repliesTo: "sam@example.test", agent: { agentName: "Sam Agent", agentPhone: "555-0100" } });
    const id = await draft({ status: "sent", sentBy: "user_lee", replyTo: "lee.old@example.test" });
    expect(await asA.query(api.newsletters.sender, { id })).toMatchObject({ repliesTo: "lee.old@example.test", agent: { agentName: "Lee Agent", agentEmail: "lee.old@example.test" } });
    // Another workspace's newsletter says nothing about its sender.
    const theirs = await t.withIdentity(makeIdentity("org_b", "user_b")).query(api.newsletters.sender, { id });
    expect(JSON.stringify(theirs)).not.toMatch(/Lee|lee\.old|Sam/);
    vi.stubEnv("RESEND_API_KEY", "");
    expect((await asA.query(api.newsletters.sender, {})).problems).toEqual(["email_not_set_up"]);
  });

  it("the preview is signed as the email is: never with a sign-in name the email would not carry, and it says when none is saved", async () => {
    const { t, orgA, draft, asA } = await setup(1);
    const { sent } = stubResend();
    // Signed in as "Test User", with no name saved anywhere here.
    await t.run(async (ctx) => {
      const me = (await ctx.db.query("users").collect()).find((user) => user.clerkUserId === "user_test_default");
      await ctx.db.patch(me!._id, { name: "" });
    });
    const workspace = (await t.run((ctx) => ctx.db.get(orgA)))!.name;
    const id = await draft({ subject: "From {{agentName}}" });
    for (const args of [{}, { id }]) {
      expect(await asA.query(api.newsletters.sender, args)).toMatchObject({ nameMissing: true, agent: { agentName: workspace }, repliesTo: "sam@example.test" });
    }
    vi.useFakeTimers();
    await asA.mutation(api.newsletters.schedule, { id });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(sent.map((email) => email.subject)).toEqual([`From ${workspace}`]);
    await t.run((ctx) => ctx.db.insert("agentStyles", { organizationId: orgA, clerkUserId: "user_test_default", name: "Sam Prints", updatedAt: 1 }));
    expect(await asA.query(api.newsletters.sender, {})).toMatchObject({ nameMissing: false, agent: { agentName: "Sam Prints" } });
  });

  it("names who it did not surely reach, never to another workspace", async () => {
    const { t, orgA, draft, asA } = await setup(0);
    const id = await draft({ status: "sent" });
    const statuses = ["sent", "failed", "unconfirmed", "bounced", "delivered"] as const;
    for (const status of statuses) {
      const contactId = await createTestContact(t, orgA, { primaryName: `Was ${status}`, primaryEmail: `${status}@example.com` });
      await t.run(async (ctx) => {
        await ctx.db.insert("communications", {
          organizationId: orgA, contactId, channel: "email", direction: "outbound", status, newsletterId: id, toEmail: `${status}@example.com`, createdAt: 1,
        });
        if (status === "bounced") await ctx.db.patch(contactId, { deletedAt: 1 });
      });
    }
    const missed = await asA.query(api.newsletters.notReached, { id });
    expect(missed?.more).toBe(false);
    expect(missed?.people.map((one) => [one.name, one.why])).toEqual([
      ["Was failed", "refused"], ["Was unconfirmed", "unconfirmed"], ["Someone no longer in your contacts", "bounced"],
    ]);
    // Nothing of someone deleted since, not even their address.
    expect(missed?.people[2]).toMatchObject({ contactId: null, email: "" });
    expect(missed?.people[0].email).toBe("failed@example.com");
    expect(await t.withIdentity(makeIdentity("org_b", "user_b")).query(api.newsletters.notReached, { id })).toBeNull();
  });
});

describe("scheduled, and a sender that died", () => {
  const tick = (t: T) => t.mutation(internal.newsletters.startDue, {});

  it("goes when its time comes, not before, and someone added after that is not sent it", async () => {
    vi.useFakeTimers();
    const { t, orgA, draft, asA } = await setup(2);
    const id = await draft();
    const { sent } = stubResend();
    await asA.mutation(api.newsletters.schedule, { id, scheduledAt: Date.now() + 60 * 60 * 1000 });
    await tick(t);
    expect((await get(t, id))?.status).toBe("scheduled");
    vi.setSystemTime(Date.now() + 61 * 60 * 1000);
    await tick(t);
    expect((await get(t, id))?.status).toBe("sending");
    vi.setSystemTime(Date.now() + 1000);
    await createTestContact(t, orgA, { primaryName: "Late Comer", primaryEmail: "late@example.com" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(sent.map((email) => email.to).sort()).toEqual(["p0@example.com", "p1@example.com"]);
    expect((await get(t, id))?.status).toBe("sent");
  });

  it("is counted again when its time comes: someone who asked to stop in between is no surprise at the end", async () => {
    vi.useFakeTimers();
    const { t, draft, asA } = await setup(3);
    const id = await draft();
    const { sent } = stubResend();
    await asA.mutation(api.newsletters.schedule, { id, scheduledAt: Date.now() + 60 * 60 * 1000 });
    expect((await get(t, id))?.recipientCount).toBe(3);
    await t.run(async (ctx) => {
      const one = (await ctx.db.query("contacts").collect()).find((contact) => contact.primaryEmail === "p1@example.com")!;
      await ctx.db.patch(one._id, { unsubscribed: true });
    });
    vi.setSystemTime(Date.now() + 61 * 60 * 1000);
    await tick(t);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(sent.map((email) => email.to).sort()).toEqual(["p0@example.com", "p2@example.com"]);
    const after = await get(t, id);
    expect(after).toMatchObject({ status: "sent", recipientCount: 2, stats: { sent: 2 } });
    expect(after?.fewerLeft).toBeUndefined();
    expect(await t.run((ctx) => ctx.db.query("alerts").collect())).toEqual([]);
  });

  it("can be taken back before its time, and then never goes", async () => {
    vi.useFakeTimers();
    const { t, draft, asA } = await setup(1);
    const id = await draft();
    const { fetch } = stubResend();
    await asA.mutation(api.newsletters.schedule, { id, scheduledAt: Date.now() + 1000 });
    await asA.mutation(api.newsletters.unschedule, { id });
    expect(await get(t, id)).toMatchObject({ status: "draft" });
    expect((await get(t, id))?.scheduledAt).toBeUndefined();
    await expect(asA.mutation(api.newsletters.unschedule, { id })).rejects.toThrow("not waiting to be sent any more");
    vi.setSystemTime(Date.now() + 60 * 60 * 1000);
    await tick(t);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("a sender that died is gone on from where it got to: those in hand stay unconfirmed and nobody gets it twice", async () => {
    vi.useFakeTimers();
    const { t, draft } = await setup(PAGE_PEOPLE + 5);
    const id = await draft({ status: "sending", sendStartedAt: Date.now() + 1, lastPageAt: Date.now() });
    const { sent } = stubResend();
    // The first sender took a page and died before saying what became of it.
    const page = await t.mutation(internal.newsletters.claimPage, { newsletterId: id });
    expect(page.is === "page" && page.people.length).toBe(PAGE_PEOPLE);
    await tick(t);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(sent).toHaveLength(0);
    vi.setSystemTime(Date.now() + SENDER_DEAD_MS + 1000);
    await tick(t);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(sent.map((email) => email.to).sort()).toEqual([0, 1, 2, 3, 4].map((i) => `p${PAGE_PEOPLE + i}@example.com`));
    expect(await get(t, id)).toMatchObject({ status: "sent", recipientCount: PAGE_PEOPLE + 5, stats: { sent: 5 }, unconfirmed: PAGE_PEOPLE });
  });

  it("one nothing has moved for two hours is ended, and a running one is left alone", async () => {
    const { t, draft } = await setup(1);
    const { fetch } = stubResend();
    const long = Date.now() - SEND_GIVEN_UP_MS - 1000;
    const stats = (sent: number) => ({ sent, opens: 0, clicks: 0, bounces: 0 });
    const partWay = await draft({ status: "sending", sendStartedAt: long, stats: stats(50), recipientCount: 60 });
    const none = await draft({ status: "sending", sendStartedAt: long, stats: stats(0) });
    const beforeTheFix = await draft({ status: "sending" });
    const running = await draft({ status: "sending", sendStartedAt: long, lastPageAt: Date.now() - 5 * 60 * 1000, stats: stats(10) });
    await tick(t);
    expect(await get(t, partWay)).toMatchObject({ status: "sent", stoppedEarly: true, stopReason: "interrupted", sentAt: expect.any(Number) });
    expect(await get(t, none)).toMatchObject({ status: "failed", failedReason: "not_sent", stopReason: "interrupted" });
    expect(await get(t, beforeTheFix)).toMatchObject({ status: "failed", failedReason: "not_sent" });
    expect((await get(t, running))?.status).toBe("sending");
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("trying again", () => {
  it("turns a failed newsletter that sent nothing back into a draft", async () => {
    const { t, draft, asA } = await setup(0);
    const id = await draft({ status: "failed", failedReason: "not_sent", sendStartedAt: 1, fewerLeft: true, removedTags: ["Old"], stats: { sent: 0, opens: 0, clicks: 0, bounces: 0 } });
    await asA.mutation(api.newsletters.reopen, { id });
    const after = await get(t, id);
    expect(after?.status).toBe("draft");
    for (const gone of ["failedReason", "stats", "fewerLeft", "removedTags"] as const) expect(after?.[gone]).toBeUndefined();
  });

  it("refuses once anything was sent, for another workspace, and for a read-only member", async () => {
    const { t, draft, asA } = await setup(0);
    const partly = await draft({ status: "failed", stats: { sent: 5, opens: 0, clicks: 0, bounces: 0 } });
    await expect(asA.mutation(api.newsletters.reopen, { id: partly })).rejects.toThrow("Only a newsletter that sent nothing can be opened again");
    const maybe = await draft({ status: "failed", unconfirmed: 1 });
    await expect(asA.mutation(api.newsletters.reopen, { id: maybe })).rejects.toThrow("Only a newsletter that sent nothing can be opened again");
    const failed = await draft({ status: "failed", failedReason: "not_sent" });
    await expect(t.withIdentity(makeIdentity("org_b", "user_b")).mutation(api.newsletters.reopen, { id: failed })).rejects.toThrow(
      "This newsletter is gone.",
    );
    await expect(t.withIdentity(makeIdentity("org_a", "user_helper")).mutation(api.newsletters.reopen, { id: failed })).rejects.toThrow();
    expect((await get(t, failed))?.status).toBe("failed");
  });
});

describe("merge fields", () => {
  it("fills the known ones the same way for drips and newsletters", () => {
    const fields = mergeFields({ primaryName: "Dana Seller", spouseName: "Alex" }, { name: "Sam", phone: "555", email: "s@x.test" }, { name: "Acme" });
    expect(substituteVariables("{{firstName}} {{lastName}} & {{spouseName}}: {{agentName}} {{agentPhone}} {{companyName}}", fields, "text")).toBe(
      "Dana Seller & Alex: Sam 555 Acme",
    );
    expect(substituteVariables("Hi {{firstName}}", mergeFields({ primaryName: "Dana" }, null, { name: "Acme" }), "text")).toBe("Hi Dana");
  });
});

describe("who it would go to", () => {
  it("counts from the server: no email, asked to stop, bounced and deleted left out; tags as chosen", async () => {
    const { t, orgA, asA } = await setup(2);
    const noEmail = await createTestContact(t, orgA, { primaryName: "No Email" });
    await t.run((ctx) => ctx.db.patch(noEmail, { primaryEmail: undefined }));
    const stopped = await createTestContact(t, orgA, { primaryName: "Stopped", primaryEmail: "s@example.com" });
    await t.run((ctx) => ctx.db.patch(stopped, { unsubscribed: true }));
    const bounced = await createTestContact(t, orgA, { primaryName: "Bounced", primaryEmail: "b@example.com", tags: ["Buyer"] });
    await t.run((ctx) => ctx.db.patch(bounced, { emailBounces: [{ address: "b@example.com", type: "permanent", at: 1 }] }));
    const gone = await createTestContact(t, orgA, { primaryName: "Gone", primaryEmail: "g@example.com" });
    await t.run((ctx) => ctx.db.patch(gone, { deletedAt: 1 }));
    await createTestContact(t, orgA, { primaryName: "Buyer", primaryEmail: "buyer@example.com", tags: ["Buyer"] });
    expect(countOf(await asA.query(api.newsletters.getRecipientCount, { recipientFilter: "all" }))).toEqual({ count: 3, more: false });
    expect(countOf(await asA.query(api.newsletters.getRecipientCount, { recipientFilter: "tags", recipientTags: ["Buyer"] }))).toEqual({
      count: 1, more: false,
    });
    // Nothing chosen: nobody is read, so nobody is named either.
    expect(await asA.query(api.newsletters.getRecipientCount, { recipientFilter: "tags", recipientTags: [] })).toEqual({ count: 0, more: false });
  });

  it(`reads at most ${RECIPIENT_COUNT_CAP} contacts and then says "at least"`, async () => {
    const { t, orgA, asA } = await setup(0);
    await t.run(async (ctx) => {
      for (let i = 0; i <= RECIPIENT_COUNT_CAP; i++) {
        await ctx.db.insert("contacts", {
          organizationId: orgA, primaryName: `P${i}`, primaryEmail: `p${i}@example.com`, source: "manual", createdAt: 1,
        } as never);
      }
    });
    expect(countOf(await asA.query(api.newsletters.getRecipientCount, { recipientFilter: "all" }))).toEqual({ count: RECIPIENT_COUNT_CAP, more: true });
  }, 60_000);

  it("leaves out an address that asked to stop even when its contact still says it gets emails, as the send does", async () => {
    const { t, orgA, asA } = await setup();
    const before = await asA.query(api.newsletters.getRecipientCount, { recipientFilter: "all" });
    await t.run(async (ctx) => {
      const contact = (await ctx.db.query("contacts").collect()).find((one) => one.organizationId === orgA && one.primaryEmail && !one.unsubscribed && !one.deletedAt);
      const address = contact!.primaryEmail!.trim().toLowerCase();
      await ctx.db.insert("emailAddressDecisions", { organizationId: orgA, address, decision: "stopped", source: "link", createdAt: 1 });
      await ctx.db.insert("emailAddressStates", { organizationId: orgA, address, stopped: true, source: "link", at: 1 });
    });
    expect(countOf(await asA.query(api.newsletters.getRecipientCount, { recipientFilter: "all" }))).toEqual({ count: before.count - 1, more: false });
  });

  it("counts the saved newsletter for Send now, only in its own workspace", async () => {
    const { t, draft, asA } = await setup(3);
    const id = await draft({ recipientFilter: "tags", recipientTags: ["Nobody"] });
    expect(await asA.query(api.newsletters.getSendCount, { id })).toEqual({ count: 0, more: false });
    await t.run((ctx) => ctx.db.patch(id, { recipientFilter: "all" }));
    expect(await asA.query(api.newsletters.getSendCount, { id })).toEqual({ count: 3, more: false });
    await expect(t.withIdentity(makeIdentity("org_b", "user_b")).query(api.newsletters.getSendCount, { id })).rejects.toThrow(
      "This newsletter is gone.",
    );
  });
});

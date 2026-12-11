import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

// No outside service is called: fetch is a stub, and the email service a stand-in.
const platform = vi.hoisted(() => ({ domain: "platform.test" }));
vi.mock("../lib/platformDomain", async (original) => ({
  ...(await original<object>()),
  get PLATFORM_DOMAIN() {
    return platform.domain;
  },
}));
const email = vi.hoisted(() => ({ create: vi.fn(), verify: vi.fn(), get: vi.fn() }));
vi.mock("../../src/lib/resend", async (original) => ({
  ...(await original<object>()),
  getResendClient: () => {
    if (!process.env.RESEND_API_KEY) throw new Error("RESEND_API_KEY is not set");
    return { domains: email };
  },
}));

const KEYS = { CLOUDFLARE_API_TOKEN: "cf-token", CLOUDFLARE_ZONE_ID: "zone", CLOUDFLARE_CNAME_TARGET: "sites.platform.test", RESEND_API_KEY: "re_key" };
const THEIRS = "Zone 4471 quota exceeded for account acme";
let logged: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  platform.domain = "platform.test";
  for (const [key, value] of Object.entries(KEYS)) vi.stubEnv(key, value);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: false, errors: [{ message: THEIRS }] }), { status: 200 })));
  for (const one of Object.values(email)) one.mockReset().mockResolvedValue({ data: null, error: { message: THEIRS } });
  logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function setup(fields: Partial<Doc<"organizations">> = {}) {
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  await t.run((ctx) => ctx.db.patch(org, fields));
  return { t, org, owner: t.withIdentity(makeIdentity("org_a")), row: () => t.run((ctx) => ctx.db.get(org)) };
}

/** What the person is told: the refusal must carry its words in `data`, or a live backend hides them. */
async function told(work: Promise<unknown>): Promise<string> {
  const error = await work.then(() => null, (cause: unknown) => cause);
  expect(error).toBeInstanceOf(ConvexError);
  const { data } = error as ConvexError<string>;
  expect(data).not.toMatch(/quota|acme|cloudflare|resend|token|key|zone|provider|configur|CNAME/i);
  return data;
}

describe("what the Domain page is told it can do", () => {
  const can = async () => {
    const { canConnect, canSendFrom } = await (await setup()).owner.query(api.domains.getDomainSettings, {});
    return { canConnect, canSendFrom };
  };

  it("both, once every account is set up and the platform has its real address", async () => {
    expect(await can()).toEqual({ canConnect: true, canSendFrom: true });
  });

  it.each(["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ZONE_ID", "CLOUDFLARE_CNAME_TARGET"])("neither without %s", async (key) => {
    vi.stubEnv(key, " ");
    expect(await can()).toEqual({ canConnect: false, canSendFrom: false });
  });

  it("no email without the email service, and nothing at all on the stand-in address", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    expect(await can()).toEqual({ canConnect: true, canSendFrom: false });
    vi.stubEnv("RESEND_API_KEY", "re_key");
    platform.domain = "realplatform.com";
    expect(await can()).toEqual({ canConnect: false, canSendFrom: false });
  });
});

describe("refusals are our own plain words; what the outside service said is only in the log", () => {
  it("connecting: the service says no, and the address stays saved so it can be tried again", async () => {
    const { owner, row } = await setup();
    expect(await told(owner.action(api.domainActions.configureWebsite, { domain: "www.agent.test" }))).toBe(
      "The address could not be connected just now. Try again in a few minutes.",
    );
    expect(await row()).toMatchObject({ customDomain: "www.agent.test", customDomainVerified: false });
    expect(String(logged.mock.calls)).toContain(THEIRS);
  });

  it("connecting: not set up on the server, a made-up address, and one another workspace has", async () => {
    const { t, owner, row } = await setup();
    const other = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
    await t.run((ctx) => ctx.db.patch(other, { customDomain: "www.taken.test" }));
    expect(await told(owner.action(api.domainActions.configureWebsite, { domain: "my site" }))).toBe("That does not look like a web address. For example: www.yourname.com");
    expect(await told(owner.action(api.domainActions.configureWebsite, { domain: "www.taken.test" }))).toBe("Another workspace already uses that web address.");
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "");
    expect(await told(owner.action(api.domainActions.configureWebsite, { domain: "www.agent.test" }))).toBe("A web address cannot be connected yet. That is ours to set up, not yours.");
    expect(fetch).not.toHaveBeenCalled();
    expect((await row())?.customDomain).toBeUndefined();
  });

  it("connecting: refused whenever the page is told it cannot, before anything is saved or called", async () => {
    const words = "A web address cannot be connected yet. That is ours to set up, not yours.";
    const { owner, row } = await setup();
    const tryIt = () => told(owner.action(api.domainActions.configureWebsite, { domain: "www.agent.test" }));
    for (const key of ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ZONE_ID", "CLOUDFLARE_CNAME_TARGET"] as const) {
      vi.stubEnv(key, " ");
      expect(await tryIt(), key).toBe(words);
      vi.stubEnv(key, KEYS[key]);
    }
    platform.domain = "realplatform.com";
    expect(await tryIt()).toBe(words);
    expect(fetch).not.toHaveBeenCalled();
    expect((await row())?.customDomain).toBeUndefined();
  });

  it("checking: nothing to check yet, then the service says no", async () => {
    const none = await setup();
    expect(await told(none.owner.action(api.domainActions.verifyWebsite, {}))).toBe("Connect your web address first.");
    const { owner } = await setup({ customDomain: "www.agent.test", cloudflareHostnameId: "host" });
    expect(await told(owner.action(api.domainActions.verifyWebsite, {}))).toBe("The address could not be checked just now. Try again in a few minutes.");
  });

  it("email: setting up and checking, when the service says no, is not set up, or answers for another address", async () => {
    const before = await setup({ customDomain: "www.agent.test" });
    const setUp = "Email from your address could not be set up just now. Try again in a few minutes.";
    expect(await told(before.owner.action(api.domainActions.configureEmail, {}))).toBe(setUp);
    expect(await told(before.owner.action(api.domainActions.verifyEmail, {}))).toBe("Set up email from your address first.");
    vi.stubEnv("RESEND_API_KEY", "");
    expect(await told(before.owner.action(api.domainActions.configureEmail, {}))).toBe(setUp);
    vi.stubEnv("RESEND_API_KEY", "re_key");

    const { owner, row } = await setup({ customDomain: "www.agent.test", resendDomainId: "mail" });
    const checked = "The email records could not be checked just now. Try again in a few minutes.";
    expect(await told(owner.action(api.domainActions.verifyEmail, {}))).toBe(checked);
    email.verify.mockResolvedValue({ data: {}, error: null });
    email.get.mockResolvedValue({ data: { name: "www.someone-else.test", status: "verified", records: [] }, error: null });
    expect(await told(owner.action(api.domainActions.verifyEmail, {}))).toBe(checked);
    expect((await row())?.resendDomainVerified).not.toBe(true);
  });
});

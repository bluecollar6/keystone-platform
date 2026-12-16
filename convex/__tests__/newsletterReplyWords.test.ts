import { ConvexError } from "convex/values";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity, stubMarketingEnv } from "./helpers.test";

/**
 * With no address for replies on the server, a send is refused in words that say what to do: Personalize may show
 * the sign-in address in its box, which the server does not have until Save is pressed there (the walk of 2026-12-15).
 */
const site = vi.hoisted(() => ({ domain: "platform.test" }));
vi.mock("../lib/platformDomain", async (original) => ({
  ...(await original<object>()),
  get PLATFORM_DOMAIN() {
    return site.domain;
  },
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("a newsletter with nowhere for replies to go", () => {
  it("is refused in words that say to check the address in Personalize and press Save; nothing is sent", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    stubMarketingEnv();
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const t = createTestConvex();
    const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
    await t.run((ctx) =>
      ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_test_default", role: "owner", name: "Sam Agent", email: "", createdAt: 1 }),
    );
    await createTestContact(t, orgA, { primaryName: "Pat Seller", primaryEmail: "pat@example.com" });
    const id = await t.run((ctx) =>
      ctx.db.insert("newsletters", { organizationId: orgA, name: "March", subject: "Hi", body: "<p>Hello</p>", recipientFilter: "all", status: "draft", createdAt: 1 }),
    );
    const noEmail = { ...makeIdentity("org_a"), email: undefined };
    const error = await t.withIdentity(noEmail).mutation(api.newsletters.schedule, { id }).then(() => null, (cause: unknown) => cause);
    expect(error).toBeInstanceOf(ConvexError);
    expect((error as ConvexError<string>).data).toBe("Open Personalize, check your email address and press Save first, so their replies reach you.");
    expect((await t.run((ctx) => ctx.db.get(id)))?.status).toBe("draft");
    expect(fetch).not.toHaveBeenCalled();
  });
});

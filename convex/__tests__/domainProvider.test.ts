import { afterEach, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
it("only enables custom domains after Cloudflare confirms the same hostname and active SSL", async () => {
  vi.stubEnv("CLOUDFLARE_API_TOKEN", "test-token");
  vi.stubEnv("CLOUDFLARE_ZONE_ID", "zone");
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "provider" });
  await t.run((ctx) => ctx.db.patch(org, { customDomain: "agent.example.test", cloudflareHostnameId: "host", customDomainVerified: true }));
  expect(await t.query(api.subdomains.getByCustomDomain, { domain: "agent.example.test" })).toBeNull();
  const user = t.withIdentity(makeIdentity("provider"));
  const fetch = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ success: true, result: { hostname: "agent.example.test", status: "active", ssl: { status: "pending" } } })));
  vi.stubGlobal("fetch", fetch);
  expect(await user.action(api.domainActions.verifyWebsite, {})).toEqual({ verified: false });
  fetch.mockImplementation(async () => new Response(JSON.stringify({ success: true, result: { hostname: "agent.example.test", status: "active", ssl: { status: "active" } } })));
  expect(await user.action(api.domainActions.verifyWebsite, {})).toEqual({ verified: true });
  expect(await t.query(api.subdomains.getByCustomDomain, { domain: "agent.example.test" })).not.toBeNull();
});

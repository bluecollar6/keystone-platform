import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/**
 * The records to add for email from the agent's own address keep a mail (MX) record's priority, so the Domain page can
 * show the number the agent's domain host asks for. No outside service is called: the email service is a stand-in.
 */

const email = vi.hoisted(() => ({ create: vi.fn(), verify: vi.fn(), get: vi.fn() }));
vi.mock("../../src/lib/resend", async (original) => ({
  ...(await original<object>()),
  getResendClient: () => ({ domains: email }),
}));

const FROM_THEM = [
  { record: "SPF", type: "MX", name: "send.www", value: "feedback-smtp.mail.test", ttl: "Auto", status: "not_started", priority: 10 },
  { record: "SPF", type: "TXT", name: "send.www", value: "v=spf1 include:mail.test ~all", ttl: "Auto", status: "not_started" },
  { record: "DKIM", type: "TXT", name: "key._domainkey.www", value: "p=MIGf", ttl: "Auto", status: "not_started", priority: "high" },
];
const KEPT = [
  { type: "MX", name: "send.www", value: "feedback-smtp.mail.test", priority: 10 },
  { type: "TXT", name: "send.www", value: "v=spf1 include:mail.test ~all" },
  { type: "TXT", name: "key._domainkey.www", value: "p=MIGf" },
];

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "made-up");
  for (const one of Object.values(email)) one.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

async function setup(fields: Partial<Doc<"organizations">>) {
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  await t.run((ctx) => ctx.db.patch(org, fields));
  return { owner: t.withIdentity(makeIdentity("org_a")) };
}

it("setting up email keeps each record's priority where it has a number, and the Domain page is given it", async () => {
  email.create.mockResolvedValue({ data: { id: "mail", records: FROM_THEM }, error: null });
  const { owner } = await setup({ customDomain: "www.agent.test" });
  await owner.action(api.domainActions.configureEmail, {});
  expect((await owner.query(api.domains.getDomainSettings, {})).emailDnsRecords).toEqual(KEPT);
});

it("checking the records keeps it too", async () => {
  email.verify.mockResolvedValue({ data: {}, error: null });
  email.get.mockResolvedValue({ data: { name: "www.agent.test", status: "pending", records: FROM_THEM }, error: null });
  const { owner } = await setup({ customDomain: "www.agent.test", resendDomainId: "mail" });
  await owner.action(api.domainActions.verifyEmail, {});
  expect((await owner.query(api.domains.getDomainSettings, {})).emailDnsRecords).toEqual(KEPT);
});

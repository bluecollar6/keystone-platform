import { afterEach, expect, it, vi } from "vitest";
import { Webhook } from "svix";
import { createTestConvex, createTestOrg } from "./helpers.test";

const secret = "whsec_" + Buffer.from("test-secret-with-sufficient-length").toString("base64");
afterEach(() => vi.unstubAllEnvs());

it("accepts signed Clerk and Resend events after the Svix 2 upgrade", async () => {
  vi.stubEnv("CLERK_WEBHOOK_SECRET", secret);
  vi.stubEnv("RESEND_WEBHOOK_SECRET", secret);
  const t = createTestConvex();
  const body = JSON.stringify({ type: "test.event", data: {} });
  const time = new Date();
  const signature = new Webhook(secret).sign("test_message", time, body);
  for (const path of ["/clerk-webhook", "/resend-webhook"]) {
    const response = await t.fetch(path, { method: "POST", body, headers: {
      "svix-id": "test_message", "svix-timestamp": String(Math.floor(time.getTime() / 1000)), "svix-signature": signature,
    } });
    expect(response.status).toBe(200);
    const invalid = await t.fetch(path, { method: "POST", body: body + "tampered", headers: {
      "svix-id": "test_message", "svix-timestamp": String(Math.floor(time.getTime() / 1000)), "svix-signature": signature,
    } });
    expect(invalid.status).toBe(401);
  }
});

it("resolves QR code path prefixes for contact, open-house, and construction scans", async () => {
  const t = createTestConvex();
  const org = await createTestOrg(t);
  await t.run((ctx) => ctx.db.insert("qrCodes", { organizationId: org, code: "test-code", type: "contact", destinationUrl: "https://example.test/contact", scanCount: 0, createdAt: Date.now() }));
  for (const path of ["/qr/test-code", "/qr/oh/test-code", "/qr/nc/test-code"]) {
    const response = await t.fetch(path);
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("https://example.test/contact");
  }
});

it("accepts rotated Stripe signatures, deduplicates retries, and waits for confirmed checkout payment", async () => {
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_stripe_test");
  const t = createTestConvex();
  const org = await createTestOrg(t, { status: "trialing" });
  async function send(id: string, type: string, object: Record<string, unknown>, badTimestamp?: string) {
    const body = JSON.stringify({ id, type, data: { object } });
    const timestamp = badTimestamp ?? String(Math.floor(Date.now() / 1000));
    const { createHmac } = await import("node:crypto");
    const signature = createHmac("sha256", "whsec_stripe_test").update(`${timestamp}.${body}`).digest("hex");
    return t.fetch("/stripe-webhook", { method: "POST", body, headers: { "stripe-signature": `t=${timestamp},v1=old-key-signature,v1=${signature}` } });
  }
  const session = { metadata: { organizationId: org, tier: "team" }, customer: "cus_test", subscription: "sub_test", payment_status: "unpaid" };
  expect((await send("evt_checkout", "checkout.session.completed", session)).status).toBe(200);
  expect((await t.run((ctx) => ctx.db.get(org)))?.status).toBe("past_due");
  expect((await send("evt_paid", "checkout.session.async_payment_succeeded", { ...session, payment_status: "paid" })).status).toBe(200);
  expect((await t.run((ctx) => ctx.db.get(org)))?.status).toBe("active");
  for (let i = 0; i < 2; i++) expect((await send("evt_failed", "invoice.payment_failed", { customer: "cus_test" })).status).toBe(200);
  expect(await t.run((ctx) => ctx.db.query("alerts").collect())).toHaveLength(1);
  expect((await send("evt_invalid", "invoice.paid", { customer: "cus_test" }, "NaN")).status).toBe(401);
  expect((await t.run((ctx) => ctx.db.get(org)))?.status).toBe("past_due");
});

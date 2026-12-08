import { afterEach, expect, it, vi } from "vitest";
import { createTestConvex, createTestOrg } from "./helpers.test";

afterEach(() => {
  vi.useRealTimers();
});

/** A QR scan as it reaches the route, with the x-forwarded-for header a caller (or a proxy) set. */
async function setUp() {
  // One fixed moment, so the 30-a-minute window cannot roll over part way through.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-08T10:00:05Z") });
  const t = createTestConvex();
  const org = await createTestOrg(t);
  await t.run((ctx) =>
    ctx.db.insert("qrCodes", { organizationId: org, code: "sign", type: "contact", destinationUrl: "https://example.test/contact", scanCount: 0, createdAt: Date.now() }),
  );
  const scan = (forwardedFor?: string) =>
    t.fetch("/qr/sign", forwardedFor === undefined ? {} : { headers: { "x-forwarded-for": forwardedFor } });
  return { scan };
}

it("limits QR scans to 30 a minute per caller, even when the caller changes what it puts first in x-forwarded-for", async () => {
  const { scan } = await setUp();
  // The first entry is whatever the caller sent; the last is the address the nearest proxy saw.
  for (let i = 0; i < 30; i++) expect((await scan(`10.0.0.${i}, 203.0.113.7`)).status).toBe(302);
  expect((await scan("10.9.9.9, 203.0.113.7")).status).toBe(429);
  expect((await scan("203.0.113.7")).status).toBe(429);
  // Someone else is not held back by it.
  expect((await scan("10.0.0.1, 198.51.100.4")).status).toBe(302);
});

it("reads the address with or without spaces, and a request with no address at all shares one limit", async () => {
  const { scan } = await setUp();
  for (let i = 0; i < 30; i++) expect((await scan(i % 2 ? "1.1.1.1,203.0.113.8" : " 203.0.113.8 ")).status).toBe(302);
  expect((await scan("203.0.113.8")).status).toBe(429);
  for (let i = 0; i < 30; i++) expect((await scan()).status).toBe(302);
  expect((await scan()).status).toBe(429);
});

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/**
 * When the property assistant cannot run for a reason that is ours to fix, the notice an agent reads says so, and never
 * repeats the provider's own words. What the screen is told at that moment is not changed here.
 */

const sdk = vi.hoisted(() => {
  class APIError extends Error { status = 500; }
  class AuthenticationError extends APIError { status = 401; }
  class PermissionDeniedError extends APIError { status = 403; }
  class RateLimitError extends APIError { status = 429; }
  class BadRequestError extends APIError { status = 400; }
  return { create: vi.fn(), errors: { APIError, AuthenticationError, PermissionDeniedError, RateLimitError, BadRequestError } };
});

vi.mock("@anthropic-ai/sdk", () => {
  class Anthropic {
    beta = { messages: { create: sdk.create } };
    static APIError = sdk.errors.APIError;
    static AuthenticationError = sdk.errors.AuthenticationError;
    static PermissionDeniedError = sdk.errors.PermissionDeniedError;
    static RateLimitError = sdk.errors.RateLimitError;
    static BadRequestError = sdk.errors.BadRequestError;
  }
  return { default: Anthropic };
});

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  sdk.create.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

async function readingFails(error: Error) {
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const asA = t.withIdentity(makeIdentity("org_a"));
  const propertyId = await asA.mutation(api.properties.create, { address: "12 Palm Way", beds: 3, baths: 2 });
  const storageId = await t.run(async (ctx) => {
    const id = await ctx.storage.store(new Blob([new Uint8Array(10)], { type: "image/jpeg" }));
    await (ctx.db as unknown as { patch: (id: string, value: { contentType: string }) => Promise<void> }).patch(id, { contentType: "image/jpeg" });
    return id;
  });
  await asA.mutation(api.properties.addPhotos, { propertyId, storageIds: [storageId] });
  const photoId = (await asA.query(api.properties.get, { id: propertyId }))!.photos[0]._id;
  sdk.create.mockRejectedValue(error);
  const result = await asA.action(api.propertyAssistantActions.readPhoto, { photoId });
  const notices = await t.run(async (ctx) => (await ctx.db.query("alerts").collect()).map((alert) => alert.message));
  return { result, notices };
}

it("a refused key: the notice says it is ours to fix, and the screen is told what it was told before", async () => {
  const { result, notices } = await readingFails(new sdk.errors.AuthenticationError("invalid x-api-key"));
  expect(notices).toEqual(["The property assistant could not run: our key for it was refused. This is ours to fix, not yours."]);
  expect(result).toEqual({ ok: false, message: "The assistant's API key was rejected. It needs to be replaced in the backend settings." });
});

it("a refused request: the notice says it is ours to fix, without the provider's own words", async () => {
  const { result, notices } = await readingFails(new sdk.errors.BadRequestError("messages.0.content.1.image.source: invalid base64 data"));
  expect(notices).toEqual(["The property assistant could not run: the service it uses refused the request. This is ours to fix, not yours."]);
  expect(notices[0]).not.toMatch(/base64|Anthropic/);
  expect(result).toEqual({ ok: false, message: "The assistant could not process that. Nothing was charged." });
});

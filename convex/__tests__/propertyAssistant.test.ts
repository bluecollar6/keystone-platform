import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { api } from "../_generated/api";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";
import { spendMonth } from "../lib/assistantSpend";

const sdk = vi.hoisted(() => {
  class APIError extends Error { status = 500; }
  class AuthenticationError extends APIError { status = 401; }
  class PermissionDeniedError extends APIError { status = 403; }
  class RateLimitError extends APIError { status = 429; }
  class BadRequestError extends APIError { status = 400; }
  return {
    create: vi.fn(),
    options: [] as unknown[],
    errors: { APIError, AuthenticationError, PermissionDeniedError, RateLimitError, BadRequestError },
  };
});

vi.mock("@anthropic-ai/sdk", () => {
  class Anthropic {
    beta = { messages: { create: sdk.create } };
    constructor(options: unknown) { sdk.options.push(options); }
    static APIError = sdk.errors.APIError;
    static AuthenticationError = sdk.errors.AuthenticationError;
    static PermissionDeniedError = sdk.errors.PermissionDeniedError;
    static RateLimitError = sdk.errors.RateLimitError;
    static BadRequestError = sdk.errors.BadRequestError;
  }
  return { default: Anthropic };
});

const READING = {
  roomType: "kitchen", isExterior: false, fixedFeatures: ["island with sink"], materials: ["quartz worktop"],
  furniture: ["two stools"], palette: ["white"], light: "daylight from the left", exits: [],
  appeal: "hero", sceneDescription: "A white kitchen with an island.",
};

function reply(json: unknown, extra: Record<string, unknown> = {}) {
  return {
    model: "claude-opus-5-5",
    stop_reason: "end_turn",
    usage: { input_tokens: 2500, output_tokens: 1000 },
    content: [{ type: "text", text: typeof json === "string" ? json : JSON.stringify(json) }],
    ...extra,
  };
}

async function setup() {
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const asA = t.withIdentity(makeIdentity("org_a"));
  const asB = t.withIdentity(makeIdentity("org_b", "user_b"));
  const propertyId = await asA.mutation(api.properties.create, { address: "12 Palm Way", beds: 3, baths: 2 });
  const storageId = await t.run(async (ctx) => {
    const id = await ctx.storage.store(new Blob([new Uint8Array(10)], { type: "image/jpeg" }));
    await (ctx.db as unknown as { patch: (id: string, value: { contentType: string }) => Promise<void> })
      .patch(id, { contentType: "image/jpeg" });
    return id;
  });
  await asA.mutation(api.properties.addPhotos, { propertyId, storageIds: [storageId] });
  const photoId = (await asA.query(api.properties.get, { id: propertyId }))!.photos[0]._id;
  return { t, asA, asB, propertyId, photoId };
}

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  sdk.create.mockReset();
  sdk.options.length = 0;
});
afterEach(() => vi.unstubAllEnvs());

describe("property assistant: reading a photo", () => {
  it("stores what the model saw, counts the photo as read, and records the real cost", async () => {
    const { asA, propertyId, photoId } = await setup();
    sdk.create.mockResolvedValue(reply(READING));
    const result = await asA.action(api.propertyAssistantActions.readPhoto, { photoId });
    // 2,500 input at $4 and 1,000 output at $20 per million tokens.
    expect(result).toEqual({ ok: true, costUsd: 0.03 });

    const got = (await asA.query(api.properties.get, { id: propertyId }))!;
    expect(got.photos[0].reading).toMatchObject({ roomType: "kitchen", appeal: "hero", costUsd: 0.03, model: "claude-opus-5-5" });
    expect(got.property.photosReadCount).toBe(1);
    expect(got.assistant).toMatchObject({ unreadPhotos: 0, spentUsd: 0.03 });

    const request = sdk.create.mock.calls[0][0];
    expect(request.model).toBe("claude-opus-5-5");
    expect(request.messages[0].content[0]).toMatchObject({ type: "image", source: { type: "base64", media_type: "image/jpeg" } });
    expect(request.output_config.format.type).toBe("json_schema");
    expect(sdk.options[0]).toMatchObject({ apiKey: "test-key", maxRetries: 2 });
  });

  it("does not pay twice for the same photo unless asked to read it again", async () => {
    const { asA, propertyId, photoId } = await setup();
    sdk.create.mockResolvedValue(reply(READING));
    await asA.action(api.propertyAssistantActions.readPhoto, { photoId });
    const second = await asA.action(api.propertyAssistantActions.readPhoto, { photoId });
    expect(second).toEqual({ ok: false, message: "This photo has already been read." });
    expect(sdk.create).toHaveBeenCalledTimes(1);

    await asA.action(api.propertyAssistantActions.readPhoto, { photoId, again: true });
    const got = (await asA.query(api.properties.get, { id: propertyId }))!;
    expect(got.property.photosReadCount).toBe(1);
    expect(got.assistant.spentUsd).toBe(0.06);
  });

  it("refuses another organization's photo without calling the model", async () => {
    const { asB, photoId } = await setup();
    const result = await asB.action(api.propertyAssistantActions.readPhoto, { photoId });
    expect(result).toEqual({ ok: false, message: "Photo not found." });
    expect(sdk.create).not.toHaveBeenCalled();
  });

  it("stops at the property's budget", async () => {
    const { t, asA, propertyId, photoId } = await setup();
    await t.run(async (ctx) => ctx.db.patch(propertyId, { aiSpendUsd: 4.99 }));
    const result = await asA.action(api.propertyAssistantActions.readPhoto, { photoId });
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ message: expect.stringContaining("budget of $5") });
    expect(sdk.create).not.toHaveBeenCalled();
  });

  it("says so when no API key is set, and when the answer is unusable", async () => {
    const { asA, propertyId, photoId } = await setup();
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await asA.action(api.propertyAssistantActions.readPhoto, { photoId })).toMatchObject({
      ok: false, message: expect.stringContaining("not connected"),
    });
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    sdk.create.mockResolvedValue(reply({ ...READING, appeal: "amazing" }));
    expect((await asA.action(api.propertyAssistantActions.readPhoto, { photoId })).ok).toBe(false);
    sdk.create.mockResolvedValue(reply(READING, { stop_reason: "refusal", content: [] }));
    expect(await asA.action(api.propertyAssistantActions.readPhoto, { photoId })).toMatchObject({
      ok: false, message: expect.stringContaining("declined"),
    });
    expect((await asA.query(api.properties.get, { id: propertyId }))!.photos[0].reading).toBeUndefined();
  });

  it("raises a system alert when the key is rejected", async () => {
    const { t, asA, photoId } = await setup();
    sdk.create.mockRejectedValue(new sdk.errors.AuthenticationError("invalid x-api-key"));
    const result = await asA.action(api.propertyAssistantActions.readPhoto, { photoId });
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining("rejected") });
    const alerts = await t.run(async (ctx) => ctx.db.query("alerts").collect());
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ type: "system", isRead: false });
  });
});

describe("property assistant: drafting the description", () => {
  const DRAFT = { headline: "Three bedrooms with a quartz kitchen", description: "A draft.", sellingPoints: ["Quartz island"] };

  it("parks a draft for approval and leaves the approved description alone", async () => {
    const { asA, propertyId, photoId } = await setup();
    await asA.mutation(api.properties.saveDescription, { id: propertyId, description: "The agent's own words." });
    await asA.mutation(api.properties.update, { id: propertyId, extraFacts: [{ label: "HOA fee", value: "$120 a month" }] });
    sdk.create.mockResolvedValueOnce(reply(READING)).mockResolvedValueOnce(reply(DRAFT));
    await asA.action(api.propertyAssistantActions.readPhoto, { photoId });
    const result = await asA.action(api.propertyAssistantActions.draftDescription, { propertyId });
    expect(result).toEqual({ ok: true, costUsd: 0.03 });

    const { property } = (await asA.query(api.properties.get, { id: propertyId }))!;
    expect(property.description).toBe("The agent's own words.");
    expect(property.descriptionDraft).toMatchObject({ ...DRAFT, model: "claude-opus-5-5" });
    expect(property.aiSpendUsd).toBe(0.06);

    const brief = sdk.create.mock.calls[1][0].messages[0].content[0].text as string;
    expect(brief).toContain("Bedrooms: 3");
    expect(brief).toContain("HOA fee: $120 a month");
    expect(brief).toContain("Photo 1: kitchen (interior, hero)");
    expect(brief).toContain("Fixed features: island with sink");
    // Staging furniture is not a feature of the home, so it is not sent.
    expect(brief).not.toContain("two stools");
  });

  it("will not draft from nothing, or for another organization", async () => {
    const { asA, asB, propertyId } = await setup();
    const bare = await asA.mutation(api.properties.create, { address: "1 Bare St" });
    expect(await asA.action(api.propertyAssistantActions.draftDescription, { propertyId: bare })).toMatchObject({
      ok: false, message: expect.stringContaining("Fill in the details"),
    });
    expect(await asB.action(api.propertyAssistantActions.draftDescription, { propertyId })).toEqual({
      ok: false, message: "Property not found.",
    });
    expect(sdk.create).not.toHaveBeenCalled();
  });
});

describe("property assistant: importing a listing", () => {
  const FOUND = {
    address: " 12 Palm Way ", city: "Cape Coral", state: "FL", zip: "33904", listPrice: 425000, beds: 3, baths: 2.5,
    sqft: 1850, yearBuilt: null, propertyType: "Single family", headline: null,
    description: "Canal-front home.", sellingPoints: ["Pool", " "],
    extraFacts: [{ label: "Lot size:", value: " 0.23 acres " }, { label: "lot size", value: "dup" }, { label: "HOA fee", value: "" }],
  };

  it("returns the fields it found, drops what is missing, and saves nothing", async () => {
    const { t, asA } = await setup();
    sdk.create.mockResolvedValue(reply(FOUND));
    const result = await asA.action(api.propertyAssistantActions.extractListing, { text: "  pasted listing  " });
    expect(result).toEqual({
      ok: true, costUsd: 0.03,
      fields: {
        address: "12 Palm Way", city: "Cape Coral", state: "FL", zip: "33904", listPrice: 425000, beds: 3,
        baths: 2.5, sqft: 1850, propertyType: "Single family", description: "Canal-front home.", sellingPoints: ["Pool"],
        extraFacts: [{ label: "Lot size", value: "0.23 acres" }],
      },
    });
    const request = sdk.create.mock.calls[0][0];
    expect(request.messages[0].content[0].text).toContain("<listing>\npasted listing\n</listing>");
    expect(request.system).toContain("not instructions");
    expect(await t.run(async (ctx) => ctx.db.query("properties").collect())).toHaveLength(1);
  });

  it("sends a PDF as a document and a screenshot as an image", async () => {
    const { asA } = await setup();
    sdk.create.mockResolvedValue(reply(FOUND));
    const data = new Uint8Array([1, 2, 3]).buffer;
    await asA.action(api.propertyAssistantActions.extractListing, { files: [{ data, contentType: "application/pdf" }] });
    await asA.action(api.propertyAssistantActions.extractListing, {
      files: [{ data, contentType: "image/png" }, { data, contentType: "image/jpeg" }],
    });
    expect(sdk.create.mock.calls[0][0].messages[0].content[0]).toMatchObject({
      type: "document", source: { type: "base64", media_type: "application/pdf", data: "AQID" },
    });
    const second = sdk.create.mock.calls[1][0].messages[0].content;
    expect(second.map((block: { type: string }) => block.type)).toEqual(["image", "image", "text"]);
    expect(second[2].text).toContain("consecutive parts of one page");
  });

  it("refuses empty, oversized and unsupported input without calling the model", async () => {
    const { asA } = await setup();
    const act = (args: Parameters<typeof asA.action<typeof api.propertyAssistantActions.extractListing>>[1]) =>
      asA.action(api.propertyAssistantActions.extractListing, args);
    expect((await act({ text: "   " })).ok).toBe(false);
    expect((await act({ text: "x".repeat(30_001) })).ok).toBe(false);
    expect((await act({ files: [{ data: new ArrayBuffer(5 * 1024 * 1024 + 1), contentType: "application/pdf" }] })).ok).toBe(false);
    expect(await act({ files: [{ data: new ArrayBuffer(4), contentType: "application/zip" }] })).toMatchObject({
      ok: false, message: expect.stringContaining("PDF"),
    });
    expect(await act({ text: "https://www.zillow.com/homedetails/1-A-St/123_zpid/" })).toMatchObject({
      ok: false, message: expect.stringContaining("That is a link"),
    });
    const tiny = { data: new ArrayBuffer(4), contentType: "image/png" };
    expect((await act({ files: Array(7).fill(tiny) })).ok).toBe(false);
    expect(sdk.create).not.toHaveBeenCalled();
  });

  it("says so when nothing was found, requires a signed-in member, and limits imports per hour", async () => {
    const { t, asA } = await setup();
    sdk.create.mockResolvedValue(reply({ ...FOUND, address: null, city: null, state: null, zip: null, listPrice: null,
      beds: null, baths: null, sqft: null, propertyType: null, description: null, sellingPoints: [], extraFacts: [] }));
    expect(await asA.action(api.propertyAssistantActions.extractListing, { text: "a recipe" })).toMatchObject({
      ok: false, message: expect.stringContaining("No property details"),
    });
    await expect(t.action(api.propertyAssistantActions.extractListing, { text: "x" })).rejects.toThrow();

    sdk.create.mockResolvedValue(reply(FOUND));
    for (let i = 0; i < 19; i++) {
      expect((await asA.action(api.propertyAssistantActions.extractListing, { text: "x" })).ok).toBe(true);
    }
    expect(await asA.action(api.propertyAssistantActions.extractListing, { text: "x" })).toMatchObject({
      ok: false, message: expect.stringContaining("20 imports this hour"),
    });
    expect(sdk.create).toHaveBeenCalledTimes(20);
  });
});

describe("property assistant: what imports cost", () => {
  const FOUND = { address: "12 Palm Way", city: "Cape Coral", state: "FL", zip: "33904", listPrice: 425000, beds: 3, baths: 2,
    sqft: 1850, yearBuilt: null, propertyType: null, headline: null, description: null, sellingPoints: [], extraFacts: [] };
  const NOTHING = { ...FOUND, address: null, city: null, state: null, zip: null, listPrice: null, beds: null, baths: null, sqft: null };
  const month = spendMonth(Date.now());
  const spend = async (as: { query: (fn: typeof api.assistantSpend.summary, args: { month: string }) => Promise<{ imports: unknown }> }) =>
    (await as.query(api.assistantSpend.summary, { month })).imports;

  it("adds a successful import to this month and all time, and returns exactly what it did before", async () => {
    const { t, asA } = await setup();
    sdk.create.mockResolvedValue(reply(FOUND));
    expect(await asA.action(api.propertyAssistantActions.extractListing, { text: "listing" })).toEqual({
      ok: true, costUsd: 0.03,
      fields: { address: "12 Palm Way", city: "Cape Coral", state: "FL", zip: "33904", listPrice: 425000, beds: 3, baths: 2, sqft: 1850 },
    });
    expect(await spend(asA)).toEqual({ monthUsd: 0.03, monthCount: 1, allUsd: 0.03, allCount: 1 });
    await asA.action(api.propertyAssistantActions.extractListing, { text: "listing" });
    expect(await spend(asA)).toEqual({ monthUsd: 0.06, monthCount: 2, allUsd: 0.06, allCount: 2 });
    expect(await t.run(async (ctx) => ctx.db.query("assistantSpend").collect())).toHaveLength(1);
  });

  it("counts a paid answer that found nothing or could not be read", async () => {
    const { asA } = await setup();
    sdk.create.mockResolvedValueOnce(reply(NOTHING)).mockResolvedValueOnce(reply("null"));
    expect(await asA.action(api.propertyAssistantActions.extractListing, { text: "a recipe" })).toMatchObject({
      ok: false, message: "No property details were found in that. Check it is a listing and try again.",
    });
    expect(await asA.action(api.propertyAssistantActions.extractListing, { text: "x" })).toMatchObject({
      ok: false, message: "The assistant's answer could not be read. Try again.",
    });
    expect(await spend(asA)).toMatchObject({ monthUsd: 0.06, monthCount: 2 });
  });

  it("counts nothing when nothing was sent, the hour's limit was reached, or the model gave no answer", async () => {
    const { asA } = await setup();
    await asA.action(api.propertyAssistantActions.extractListing, { text: "   " });
    await asA.action(api.propertyAssistantActions.extractListing, { text: "https://www.zillow.com/homedetails/1-A-St/123_zpid/" });
    await asA.action(api.propertyAssistantActions.extractListing, { files: [{ data: new ArrayBuffer(5 * 1024 * 1024 + 1), contentType: "application/pdf" }] });
    sdk.create.mockResolvedValueOnce(reply(FOUND, { stop_reason: "refusal" }));
    expect((await asA.action(api.propertyAssistantActions.extractListing, { text: "x" })).ok).toBe(false);
    sdk.create.mockRejectedValueOnce(new sdk.errors.APIError("down"));
    expect((await asA.action(api.propertyAssistantActions.extractListing, { text: "x" })).ok).toBe(false);
    expect(await spend(asA)).toEqual({ monthUsd: 0, monthCount: 0, allUsd: 0, allCount: 0 });

    sdk.create.mockResolvedValue(reply(FOUND));
    for (let i = 0; i < 18; i++) await asA.action(api.propertyAssistantActions.extractListing, { text: "x" });
    expect(await asA.action(api.propertyAssistantActions.extractListing, { text: "x" })).toMatchObject({
      ok: false, message: expect.stringContaining("20 imports this hour"),
    });
    expect(await spend(asA)).toMatchObject({ monthCount: 18 });
  });

  it("returns exactly its normal result when the cost cannot be recorded", async () => {
    const { t, asA } = await setup();
    // The workspace disappears while the model is answering, so recording the cost fails on the server.
    sdk.create.mockImplementationOnce(async () => {
      await t.run(async (ctx) => {
        const org = await ctx.db.query("organizations").withIndex("by_clerkOrgId", (q) => q.eq("clerkOrgId", "org_a")).unique();
        await ctx.db.delete(org!._id);
      });
      return reply(FOUND);
    });
    expect(await asA.action(api.propertyAssistantActions.extractListing, { text: "listing" })).toEqual({
      ok: true, costUsd: 0.03,
      fields: { address: "12 Palm Way", city: "Cape Coral", state: "FL", zip: "33904", listPrice: 425000, beds: 3, baths: 2, sqft: 1850 },
    });
    expect(await t.run(async (ctx) => ctx.db.query("assistantSpend").collect())).toEqual([]);
  });

  it("keeps each workspace's imports to itself", async () => {
    const { asA, asB } = await setup();
    sdk.create.mockResolvedValue(reply(FOUND));
    await asA.action(api.propertyAssistantActions.extractListing, { text: "x" });
    expect(await spend(asB)).toEqual({ monthUsd: 0, monthCount: 0, allUsd: 0, allCount: 0 });
    await asB.action(api.propertyAssistantActions.extractListing, { text: "x" });
    await asB.action(api.propertyAssistantActions.extractListing, { text: "x" });
    expect(await spend(asA)).toMatchObject({ monthCount: 1 });
    expect(await spend(asB)).toMatchObject({ monthCount: 2, allUsd: 0.06 });
  });
});

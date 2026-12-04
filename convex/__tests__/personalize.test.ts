import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { api } from "../_generated/api";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

const sdk = vi.hoisted(() => {
  class APIError extends Error { status = 500; }
  return { create: vi.fn(), APIError };
});

vi.mock("@anthropic-ai/sdk", () => {
  class Anthropic {
    beta = { messages: { create: sdk.create } };
    static APIError = sdk.APIError;
    static AuthenticationError = class extends sdk.APIError {};
    static PermissionDeniedError = class extends sdk.APIError {};
    static RateLimitError = class extends sdk.APIError {};
    static BadRequestError = class extends sdk.APIError {};
  }
  return { default: Anthropic };
});

function reply(json: unknown) {
  return {
    model: "claude-opus-5-5",
    stop_reason: "end_turn",
    usage: { input_tokens: 1000, output_tokens: 500 },
    content: [{ type: "text", text: JSON.stringify(json) }],
  };
}

async function setup() {
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  return {
    t,
    asA: t.withIdentity(makeIdentity("org_a")),
    asA2: t.withIdentity(makeIdentity("org_a", "user_a2")),
    asB: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}

const POSTS = { facebook: "A Facebook post.", instagram: "A caption.\n\n#CapeCoral", short: "Short post." };

beforeEach(() => {
  sdk.create.mockReset();
  process.env.ANTHROPIC_API_KEY = "test-key";
});
afterEach(() => {
  delete process.env.ANTHROPIC_API_KEY;
});

describe("personalize", () => {
  it("starts from the sign-in's own name and email, then keeps what the agent saves", async () => {
    const { asA } = await setup();
    expect(await asA.query(api.personalize.get, {})).toMatchObject({
      name: "Test User", email: "test@example.com", accentColor: "#17403a", flyerShowPrice: true,
      writingStyle: null, descriptionLength: "medium", saved: false,
    });
    await asA.mutation(api.personalize.save, {
      name: " Sam Agent ", phone: "239-555-0100", brokerageName: "Sample Realty", website: "samagent.com",
      accentColor: "#1F3A5F", flyerShowPrice: false, writingStyle: "warm", descriptionLength: "short",
      closingLine: "Call Sam today.", avoidWords: ["nestled", " ", "nestled", "boasts"], hashtags: "#SWFL",
    });
    expect(await asA.query(api.personalize.get, {})).toMatchObject({
      name: "Sam Agent", phone: "239-555-0100", brokerageName: "Sample Realty", website: "samagent.com",
      accentColor: "#1f3a5f", flyerShowPrice: false, writingStyle: "warm", descriptionLength: "short",
      closingLine: "Call Sam today.", avoidWords: ["nestled", "boasts"], hashtags: "#SWFL", saved: true,
    });
    // Saving again replaces the row rather than adding a second one, and a blank field is cleared.
    await asA.mutation(api.personalize.save, { name: "Sam Agent", writingStyle: null });
    expect(await asA.query(api.personalize.get, {})).toMatchObject({ phone: "", writingStyle: null, closingLine: "" });
  });

  it("rejects a colour or website that is not one", async () => {
    const { asA } = await setup();
    await expect(asA.mutation(api.personalize.save, { accentColor: "red" })).rejects.toThrow("colour");
    await expect(asA.mutation(api.personalize.save, { website: "not a site" })).rejects.toThrow("website");
  });

  it("keeps each person's preferences to themselves, within a workspace and across workspaces", async () => {
    const { asA, asA2, asB } = await setup();
    await asA.mutation(api.personalize.save, { name: "Sam Agent", phone: "239-555-0100", accentColor: "#111111" });
    expect(await asA2.query(api.personalize.get, {})).toMatchObject({ phone: "", accentColor: "#17403a", saved: false });
    expect(await asB.query(api.personalize.get, {})).toMatchObject({ phone: "", saved: false });
  });

  it("puts the saved contact line and look on the property the flyer is made from", async () => {
    const { asA } = await setup();
    await asA.mutation(api.personalize.save, { name: "Sam Agent", phone: "239-555-0100", accentColor: "#111111", flyerSmallPrint: "Equal Housing Opportunity." });
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    expect((await asA.query(api.properties.get, { id }))?.agent).toMatchObject({
      name: "Sam Agent", phone: "239-555-0100", accentColor: "#111111", flyerShowPrice: true, flyerSmallPrint: "Equal Housing Opportunity.",
    });
  });
});

describe("social posts", () => {
  it("will not write posts before a description is approved, and spends nothing", async () => {
    const { asA } = await setup();
    const propertyId = await asA.mutation(api.properties.create, { address: "1 A St" });
    const result = await asA.action(api.propertyAssistantActions.draftSocialPosts, { propertyId, occasion: "just_listed" });
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining("description") });
    expect(sdk.create).not.toHaveBeenCalled();
  });

  it("writes posts from the approved description and the agent's preferences, and keeps them on the property", async () => {
    const { asA } = await setup();
    await asA.mutation(api.personalize.save, { name: "Sam Agent", writingStyle: "warm", closingLine: "Call Sam today.", avoidWords: ["nestled"], hashtags: "#SWFL" });
    const propertyId = await asA.mutation(api.properties.create, { address: "1 A St", city: "Cape Coral", listPrice: 389000, beds: 3 });
    await asA.mutation(api.properties.saveDescription, { id: propertyId, headline: "Bright home", description: "A canal-front home.", sellingPoints: ["Pool"] });
    sdk.create.mockResolvedValueOnce(reply(POSTS));

    const result = await asA.action(api.propertyAssistantActions.draftSocialPosts, {
      propertyId, occasion: "open_house", note: "Saturday 1 to 4 pm",
    });
    expect(result).toMatchObject({ ok: true, costUsd: expect.any(Number) });
    const brief = sdk.create.mock.calls[0][0].messages[0].content[0].text as string;
    for (const part of ["OCCASION: Open house", "Saturday 1 to 4 pm", "Asking price: $389,000", "A canal-front home.", "#SWFL", "Tone: Warm", "Call Sam today.", "nestled"]) {
      expect(brief).toContain(part);
    }
    const saved = (await asA.query(api.properties.get, { id: propertyId }))?.property;
    expect(saved?.socialPosts).toMatchObject({ ...POSTS, occasion: "open_house", note: "Saturday 1 to 4 pm" });
    expect(saved?.aiSpendUsd).toBeGreaterThan(0);
  });

  it("another workspace cannot have posts written for this property", async () => {
    const { asA, asB } = await setup();
    const propertyId = await asA.mutation(api.properties.create, { address: "1 A St" });
    await asA.mutation(api.properties.saveDescription, { id: propertyId, headline: "H", description: "D", sellingPoints: [] });
    const result = await asB.action(api.propertyAssistantActions.draftSocialPosts, { propertyId, occasion: "sold" });
    expect(result).toMatchObject({ ok: false, message: "Property not found." });
    expect(sdk.create).not.toHaveBeenCalled();
  });

  it("the agent's writing preferences reach the description draft too", async () => {
    const { asA } = await setup();
    await asA.mutation(api.personalize.save, { writingStyle: "luxury", descriptionLength: "long" });
    const propertyId = await asA.mutation(api.properties.create, { address: "1 A St", beds: 3, baths: 2 });
    sdk.create.mockResolvedValueOnce(reply({ headline: "H", description: "D", sellingPoints: ["P"] }));
    await asA.action(api.propertyAssistantActions.draftDescription, { propertyId });
    const brief = sdk.create.mock.calls[0][0].messages[0].content[0].text as string;
    expect(brief).toContain("THE AGENT'S WRITING PREFERENCES");
    expect(brief).toContain("Tone: Polished");
    expect(brief).toContain("200 to 260 words");
  });
});

describe("properties on a contact", () => {
  it("lists the properties a contact is selling, only inside their workspace", async () => {
    const { t, asA, asB } = await setup();
    const { createTestContact } = await import("./helpers.test");
    const orgA = await t.run(async (ctx) => (await ctx.db.query("organizations").collect()).find((org) => org.clerkOrgId === "org_a")!._id);
    const seller = await createTestContact(t, orgA, { primaryName: "Dana Seller" });
    await asA.mutation(api.properties.create, { address: "1 A St", sellerContactId: seller });
    await asA.mutation(api.properties.create, { address: "2 B St" });
    expect((await asA.query(api.properties.forContact, { contactId: seller })).map((p) => p.address)).toEqual(["1 A St"]);
    expect(await asB.query(api.properties.forContact, { contactId: seller })).toEqual([]);
  });
});

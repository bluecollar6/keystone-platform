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

  it("M1: stores exactly this row for a messy Save (pinned: the form compares its kept changes on the same cleaning)", async () => {
    const { t, asA } = await setup();
    const long = (n: number) => "x".repeat(n);
    await asA.mutation(api.personalize.save, {
      name: ` ${long(130)} `, phone: ` ${long(50)}`, email: long(210), brokerageName: "  Sample Realty", licenseNumber: long(70),
      website: ` a.${long(210)} `, title: long(70), officePhone: long(50), officeAddress: ` ${long(210)}`,
      accentColor: "#1F3A5F", secondColor: "#C9A24B", fontStyle: "elegant", postLayout: "frame", flyerShowPrice: false,
      flyerSmallPrint: ` ${long(310)}`, writingStyle: null, descriptionLength: "long", closingLine: ` ${long(170)} `,
      avoidWords: ["nestled", " ", " nestled ", long(70), ...Array.from({ length: 40 }, (_, at) => `w${at}`)],
      hashtags: ` ${long(310)}`, colorsChosen: true,
      teamName: ` ${long(130)} `,
      teamMembers: [{ name: " Jordan Lee ", phone: " 239 ", email: "" }, { name: " ", phone: "1" }],
      usualCity: ` ${long(130)} `, usualState: long(70), usualPropertyType: long(90),
      photoOrder: ["kitchen", "outside", "kitchen"],
    });
    const row = await t.run(async (ctx) => (await ctx.db.query("agentStyles").collect())[0]);
    const { _id, _creationTime, organizationId, clerkUserId, updatedAt, ...stored } = row;
    expect([typeof _id, typeof _creationTime, typeof organizationId, clerkUserId, typeof updatedAt]).toEqual([
      "string", "number", "string", "user_test_default", "number",
    ]);
    expect(stored).toEqual({
      name: long(120), phone: long(40), email: long(200), brokerageName: "Sample Realty", licenseNumber: long(60),
      website: `a.${long(198)}`, title: long(60), officePhone: long(40),
      officeAddress: long(200), accentColor: "#1f3a5f", secondColor: "#c9a24b", fontStyle: "elegant", postLayout: "frame",
      flyerShowPrice: false, flyerSmallPrint: long(300), descriptionLength: "long", closingLine: long(160),
      avoidWords: ["nestled", long(60), ...Array.from({ length: 28 }, (_, at) => `w${at}`)],
      hashtags: long(300), colorsChosen: true, teamName: long(120),
      teamMembers: [{ name: "Jordan Lee", phone: "239" }],
      usualCity: long(120), usualState: long(60), usualPropertyType: long(80),
      photoOrder: ["kitchen", "outside", "front", "entry", "living", "dining", "primary", "bedrooms", "extras", "air"],
    });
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

describe("team", () => {
  const person = (name: string, extra: Record<string, string> = {}) => ({ name, ...extra });

  it("trims and caps the team, drops a person with no name, and keeps at most ten", async () => {
    const { asA } = await setup();
    await asA.mutation(api.personalize.save, {
      teamName: `  ${"P".repeat(130)}  `,
      teamMembers: [
        person(" Jordan Lee ", { phone: " (239) 555-0101 ", email: " jordan@example.com " }),
        person("   ", { phone: "239-555-0000" }),
        person("Riley Park", { phone: "  ", email: "" }),
        ...Array.from({ length: 10 }, (_, i) => person(`Person ${i + 3}`)),
      ],
    });
    const got = await asA.query(api.personalize.get, {});
    expect(got.teamName).toBe("P".repeat(120));
    expect(got.teamMembers).toHaveLength(10);
    expect(got.teamMembers[0]).toEqual({ name: "Jordan Lee", phone: "(239) 555-0101", email: "jordan@example.com" });
    // An empty phone or email is not stored at all.
    expect(got.teamMembers[1]).toEqual({ name: "Riley Park" });
    expect(got.teamMembers[9].name).toBe("Person 10");
  });

  it("is left alone by a Save that does not mention it, and cleared by a blank one", async () => {
    const { asA } = await setup();
    await asA.mutation(api.personalize.save, { teamName: "The Palmetto Group", teamMembers: [person("Jordan Lee")] });
    await asA.mutation(api.personalize.save, { name: "Sam" });
    expect(await asA.query(api.personalize.get, {})).toMatchObject({ name: "Sam", teamName: "The Palmetto Group", teamMembers: [{ name: "Jordan Lee" }] });
    await asA.mutation(api.personalize.save, { teamName: "", teamMembers: [] });
    expect(await asA.query(api.personalize.get, {})).toMatchObject({ teamName: "", teamMembers: [] });
  });

  it("belongs to one person: a teammate and another workspace see none of it, and their Saves never touch it", async () => {
    const { asA, asA2, asB, t } = await setup();
    await asA.mutation(api.personalize.save, { teamName: "The Palmetto Group", teamMembers: [person("Jordan Lee")] });
    expect(await asA2.query(api.personalize.get, {})).toMatchObject({ teamName: "", teamMembers: [] });
    expect(await asB.query(api.personalize.get, {})).toMatchObject({ teamName: "", teamMembers: [] });
    await asA2.mutation(api.personalize.save, { teamName: "", teamMembers: [] });
    await asB.mutation(api.personalize.save, { teamName: "Other Team", teamMembers: [person("Pat")] });
    expect(await asA.query(api.personalize.get, {})).toMatchObject({ teamName: "The Palmetto Group", teamMembers: [{ name: "Jordan Lee" }] });
    expect(await asB.query(api.personalize.get, {})).toMatchObject({ teamName: "Other Team" });
    await expect(t.mutation(api.personalize.save, { teamName: "x" })).rejects.toThrow("Not authenticated");
  });

  it("is never printed: what a property's flyers use has no team in it", async () => {
    const { asA } = await setup();
    await asA.mutation(api.personalize.save, { name: "Sam Agent", teamName: "The Palmetto Group", teamMembers: [person("Jordan Lee")] });
    const id = await asA.mutation(api.properties.create, { address: "12 Palm Way" });
    const agent = (await asA.query(api.properties.get, { id }))?.agent as Record<string, unknown>;
    expect(agent.name).toBe("Sam Agent");
    expect(Object.keys(agent).some((key) => /team/i.test(key))).toBe(false);
    expect(JSON.stringify(agent)).not.toContain("Palmetto");
  });
});

describe("usual values for a new property", () => {
  const USUAL = { usualCity: " Cape Coral ", usualState: " FL ", usualPropertyType: " Single family " };

  it("trims and keeps them, and hands them to Add property", async () => {
    const { asA } = await setup();
    expect(await asA.query(api.personalize.newPropertyDefaults, {})).toBeNull();
    await asA.mutation(api.personalize.save, USUAL);
    expect(await asA.query(api.personalize.get, {})).toMatchObject({
      usualCity: "Cape Coral", usualState: "FL", usualPropertyType: "Single family",
    });
    expect(await asA.query(api.personalize.newPropertyDefaults, {})).toEqual({ city: "Cape Coral", state: "FL", propertyType: "Single family" });
  });

  it("is kept by a Save that leaves it out, and cleared by blank values", async () => {
    const { asA } = await setup();
    await asA.mutation(api.personalize.save, USUAL);
    await asA.mutation(api.personalize.save, { name: "Sam", teamName: "" });
    expect(await asA.query(api.personalize.newPropertyDefaults, {})).toMatchObject({ city: "Cape Coral" });
    await asA.mutation(api.personalize.save, { usualCity: "", usualState: "  " });
    expect(await asA.query(api.personalize.newPropertyDefaults, {})).toEqual({ city: "", state: "", propertyType: "Single family" });
    await asA.mutation(api.personalize.save, { usualPropertyType: "" });
    expect(await asA.query(api.personalize.newPropertyDefaults, {})).toBeNull();
  });

  it("caps them so Add property always accepts them", async () => {
    const { asA } = await setup();
    await asA.mutation(api.personalize.save, { usualCity: "C".repeat(200), usualState: "S".repeat(200), usualPropertyType: "T".repeat(200) });
    const usual = (await asA.query(api.personalize.newPropertyDefaults, {}))!;
    expect([usual.city.length, usual.state.length, usual.propertyType.length]).toEqual([120, 60, 80]);
    const id = await asA.mutation(api.properties.create, { address: "12 Palm Way", ...usual });
    expect((await asA.query(api.properties.get, { id }))?.property).toMatchObject({ city: usual.city, state: usual.state, propertyType: usual.propertyType });
  });

  it("belongs to one person: a teammate and another workspace get nothing, and signed-out callers are refused", async () => {
    const { t, asA, asA2, asB } = await setup();
    await asA.mutation(api.personalize.save, USUAL);
    expect(await asA2.query(api.personalize.newPropertyDefaults, {})).toBeNull();
    expect(await asB.query(api.personalize.newPropertyDefaults, {})).toBeNull();
    await expect(t.query(api.personalize.newPropertyDefaults, {})).rejects.toThrow("Not authenticated");
  });
});

describe("usual photo order", () => {
  const STANDARD = ["front", "entry", "living", "kitchen", "dining", "primary", "bedrooms", "extras", "outside", "air"];

  it("keeps a cleaned order, clears it when it is the standard one, and is left alone by a Save that leaves it out", async () => {
    const { asA } = await setup();
    expect(await asA.query(api.personalize.photoOrder, {})).toEqual({ order: STANDARD, own: false });
    await asA.mutation(api.personalize.save, { photoOrder: ["kitchen", "outside", "kitchen"] });
    const mine = ["kitchen", "outside", "front", "entry", "living", "dining", "primary", "bedrooms", "extras", "air"];
    expect(await asA.query(api.personalize.photoOrder, {})).toEqual({ order: mine, own: true });
    expect((await asA.query(api.personalize.get, {})).photoOrder).toEqual(mine);
    await asA.mutation(api.personalize.save, { name: "Sam" });
    expect(await asA.query(api.personalize.photoOrder, {})).toEqual({ order: mine, own: true });
    await asA.mutation(api.personalize.save, { photoOrder: STANDARD as never });
    expect(await asA.query(api.personalize.photoOrder, {})).toEqual({ order: STANDARD, own: false });
    await expect(asA.mutation(api.personalize.save, { photoOrder: ["attic"] as never })).rejects.toThrow();
  });

  it("belongs to one person: a teammate and another workspace see the standard order", async () => {
    const { t, asA, asA2, asB } = await setup();
    await asA.mutation(api.personalize.save, { photoOrder: ["outside"] });
    expect(await asA2.query(api.personalize.photoOrder, {})).toEqual({ order: STANDARD, own: false });
    expect(await asB.query(api.personalize.photoOrder, {})).toEqual({ order: STANDARD, own: false });
    await expect(t.query(api.personalize.photoOrder, {})).rejects.toThrow("Not authenticated");
  });
});

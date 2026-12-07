import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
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

const POSTS = { facebook: "A Facebook post.", instagram: "A caption.\n\n#CapeCoral", short: "Short post." };
const sent = (call = 0) => sdk.create.mock.calls[call][0];
const briefOf = (call = 0) => sent(call).messages[0].content[0].text as string;

async function setup() {
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const asA = t.withIdentity(makeIdentity("org_a"));
  const asB = t.withIdentity(makeIdentity("org_b", "user_b"));
  const propertyId = await asA.mutation(api.properties.create, { address: "1 A St", city: "Cape Coral", listPrice: 389000, beds: 3 });
  await asA.mutation(api.properties.saveDescription, { id: propertyId, headline: "Bright home", description: "A canal-front home.", sellingPoints: ["Pool"] });
  return { t, asA, asB, propertyId };
}

type Caller = Awaited<ReturnType<typeof setup>>["asA"];
async function postsOf(as: Caller, propertyId: Id<"properties">) {
  const social = await as.query(api.propertySocial.forProperty, { propertyId });
  return Object.fromEntries((social?.posts ?? []).map((post) => [`${post.occasion}/${post.platform}`, post]));
}

beforeEach(() => {
  sdk.create.mockReset();
  process.env.ANTHROPIC_API_KEY = "test-key";
});
afterEach(() => {
  delete process.env.ANTHROPIC_API_KEY;
});

describe("a property's social posts", () => {
  it("keeps each occasion's posts, so writing open house posts does not replace the launch posts", async () => {
    const { asA, propertyId } = await setup();
    sdk.create.mockResolvedValueOnce(reply(POSTS));
    sdk.create.mockResolvedValueOnce(reply({ facebook: "Open Saturday.", instagram: "Open house.\n\n#OpenHouse", short: "Open Sat." }));
    await asA.action(api.propertyAssistantActions.draftSocialPosts, { propertyId, occasion: "just_listed" });
    await asA.action(api.propertyAssistantActions.draftSocialPosts, { propertyId, occasion: "open_house", note: "Saturday 1 to 4 pm" });

    const posts = await postsOf(asA, propertyId);
    expect(Object.keys(posts).sort()).toEqual([
      "just_listed/facebook", "just_listed/instagram", "just_listed/short",
      "open_house/facebook", "open_house/instagram", "open_house/short",
    ]);
    expect(posts["just_listed/facebook"]).toMatchObject({ text: "A Facebook post.", canUndo: false, note: null });
    expect(posts["open_house/instagram"]).toMatchObject({ text: "Open house.\n\n#OpenHouse", note: "Saturday 1 to 4 pm" });
    // The property still carries its latest set, which the stage checklist reads.
    const property = (await asA.query(api.properties.get, { id: propertyId }))?.property;
    expect(property?.socialPosts).toMatchObject({ occasion: "open_house", facebook: "Open Saturday." });
  });

  it("starts with emoji off and the price shown, writes to the agent's choices, and remembers them", async () => {
    const { asA, propertyId } = await setup();
    expect((await asA.query(api.propertySocial.forProperty, { propertyId }))?.choices).toEqual({
      tone: "plain", length: "medium", showPrice: true, emoji: false,
    });
    sdk.create.mockResolvedValue(reply(POSTS));
    await asA.action(api.propertyAssistantActions.draftSocialPosts, { propertyId, occasion: "just_listed" });
    expect(briefOf()).toContain("Emoji: none.");
    expect(briefOf()).toContain("Asking price: $389,000");

    const choices = { tone: "upbeat", length: "short", showPrice: false, emoji: true } as const;
    await asA.action(api.propertyAssistantActions.draftSocialPosts, { propertyId, occasion: "just_listed", choices });
    expect(briefOf(1)).toContain("Tone: Upbeat");
    expect(briefOf(1)).toContain("Emoji: welcome");
    expect(briefOf(1)).toContain("Leave the asking price out");
    expect(briefOf(1)).not.toContain("389,000");
    // The length reaches each platform's own format.
    const format = sent(1).output_config.format.schema.properties;
    expect(format.facebook.description).toContain("30 to 50 words");
    expect(format.facebook.description).toContain("No hashtags");
    expect(format.instagram.description).toContain("15 to 30 words");
    expect(format.instagram.description).toContain("hashtags on one last line");
    expect((await asA.query(api.propertySocial.forProperty, { propertyId }))?.choices).toEqual(choices);

    // The usual reason for a launch post is to engage; the agent can pick another, and it reaches the assistant.
    expect(briefOf()).toContain("Purpose: to engage.");
    await asA.action(api.propertyAssistantActions.draftSocialPosts, { propertyId, occasion: "just_listed", purpose: "inform" });
    expect(briefOf(2)).toContain("Purpose: to inform.");
    expect((await postsOf(asA, propertyId))["just_listed/facebook"].purpose).toBe("inform");
    sdk.create.mockClear();

    // A price change is about the price: it is given even when the price is switched off.
    await asA.action(api.propertyAssistantActions.draftSocialPosts, { propertyId, occasion: "price_change", note: "now $379,000" });
    expect(briefOf(0)).toContain("Asking price: $389,000");
    expect(briefOf(0)).not.toContain("Leave the asking price out");
    expect(briefOf(0)).toContain("Purpose: to inform.");
  });

  it("saves a change made by hand to one post, refuses one that is too long, and undoes it", async () => {
    const { asA, propertyId } = await setup();
    sdk.create.mockResolvedValueOnce(reply(POSTS));
    await asA.action(api.propertyAssistantActions.draftSocialPosts, { propertyId, occasion: "just_listed" });
    const one = { propertyId, occasion: "just_listed", platform: "instagram" } as const;

    expect(await asA.mutation(api.propertySocial.saveEdit, { ...one, text: "  My own caption.  " })).toEqual({ ok: true });
    let posts = await postsOf(asA, propertyId);
    expect(posts["just_listed/instagram"]).toMatchObject({ text: "My own caption.", canUndo: true });
    expect(posts["just_listed/facebook"]).toMatchObject({ text: "A Facebook post.", canUndo: false });
    expect((await asA.query(api.properties.get, { id: propertyId }))?.property.socialPosts?.instagram).toBe("My own caption.");

    expect(await asA.mutation(api.propertySocial.saveEdit, { ...one, text: "x".repeat(2201) })).toMatchObject({
      ok: false, message: "Instagram takes at most 2,200 characters. This is 2,201.",
    });
    expect(await asA.mutation(api.propertySocial.saveEdit, { ...one, text: "   " })).toMatchObject({ ok: false });

    expect(await asA.mutation(api.propertySocial.undo, one)).toEqual({ ok: true });
    posts = await postsOf(asA, propertyId);
    expect(posts["just_listed/instagram"]).toMatchObject({ text: "A caption.\n\n#CapeCoral", canUndo: true });
    expect(await asA.mutation(api.propertySocial.undo, { ...one, platform: "short" })).toMatchObject({ ok: false, message: "There is nothing to undo." });
    expect(sdk.create).toHaveBeenCalledTimes(1);
  });

  it("has the assistant change one post as asked, leaves the others alone, and counts the cost", async () => {
    const { asA, propertyId } = await setup();
    sdk.create.mockResolvedValueOnce(reply(POSTS));
    await asA.action(api.propertyAssistantActions.draftSocialPosts, { propertyId, occasion: "just_listed" });
    const before = (await asA.query(api.properties.get, { id: propertyId }))?.property.aiSpendUsd ?? 0;
    const one = { propertyId, occasion: "just_listed", platform: "facebook" } as const;

    expect(await asA.action(api.propertyAssistantActions.reviseSocialPost, { ...one, instruction: "  " })).toMatchObject({
      ok: false, message: "Type the change you want first.",
    });
    expect(sdk.create).toHaveBeenCalledTimes(1);

    sdk.create.mockResolvedValueOnce(reply({ text: "The pool comes first." }));
    const result = await asA.action(api.propertyAssistantActions.reviseSocialPost, { ...one, instruction: "Lead with the pool" });
    expect(result).toMatchObject({ ok: true, costUsd: expect.any(Number) });
    for (const part of ["THE CHANGE THE AGENT ASKS FOR: Lead with the pool", "A Facebook post.", "THE FORMAT: A Facebook post", "A canal-front home.", "Emoji: none.", "Purpose: to engage."]) {
      expect(briefOf(1)).toContain(part);
    }
    expect(sent(1).system).toContain("fair housing");

    const posts = await postsOf(asA, propertyId);
    expect(posts["just_listed/facebook"]).toMatchObject({ text: "The pool comes first.", canUndo: true });
    expect(posts["just_listed/instagram"]).toMatchObject({ text: "A caption.\n\n#CapeCoral", canUndo: false });
    expect((await asA.query(api.properties.get, { id: propertyId }))?.property.aiSpendUsd).toBeGreaterThan(before);

    await asA.mutation(api.propertySocial.undo, one);
    expect((await postsOf(asA, propertyId))["just_listed/facebook"].text).toBe("A Facebook post.");
  });

  it("will not change a post that has not been written", async () => {
    const { asA, propertyId } = await setup();
    const one = { propertyId, occasion: "sold", platform: "facebook" } as const;
    expect(await asA.action(api.propertyAssistantActions.reviseSocialPost, { ...one, instruction: "Shorter" })).toMatchObject({
      ok: false, message: "Write the posts first, then change them.",
    });
    expect(await asA.mutation(api.propertySocial.saveEdit, { ...one, text: "Mine" })).toMatchObject({ ok: false });
    expect(sdk.create).not.toHaveBeenCalled();
  });

  it("still shows posts written before each occasion kept its own set, and moves them over on the first change", async () => {
    const { t, asA, propertyId } = await setup();
    await t.run(async (ctx) => {
      await ctx.db.patch(propertyId, {
        socialPosts: { occasion: "sold", note: "Thank you", facebook: "Old Facebook", instagram: "Old Instagram", short: "Old short", generatedAt: 5 },
      });
    });
    expect((await postsOf(asA, propertyId))["sold/instagram"]).toMatchObject({ text: "Old Instagram", note: "Thank you", canUndo: false });
    await asA.mutation(api.propertySocial.saveEdit, { propertyId, occasion: "sold", platform: "short", text: "New short" });
    const posts = await postsOf(asA, propertyId);
    expect(Object.keys(posts).sort()).toEqual(["sold/facebook", "sold/instagram", "sold/short"]);
    expect(posts["sold/short"]).toMatchObject({ text: "New short", canUndo: true });
    expect(posts["sold/facebook"]).toMatchObject({ text: "Old Facebook", canUndo: false });
  });

  it("another workspace cannot read, edit, undo or change this property's posts", async () => {
    const { asA, asB, propertyId } = await setup();
    sdk.create.mockResolvedValueOnce(reply(POSTS));
    await asA.action(api.propertyAssistantActions.draftSocialPosts, { propertyId, occasion: "just_listed" });
    await asA.mutation(api.propertySocial.saveEdit, { propertyId, occasion: "just_listed", platform: "facebook", text: "Mine" });
    const one = { propertyId, occasion: "just_listed", platform: "facebook" } as const;

    expect(await asB.query(api.propertySocial.forProperty, { propertyId })).toBeNull();
    expect(await asB.mutation(api.propertySocial.saveEdit, { ...one, text: "Theirs" })).toEqual({ ok: false, message: "Property not found." });
    expect(await asB.mutation(api.propertySocial.undo, one)).toEqual({ ok: false, message: "Property not found." });
    expect(await asB.action(api.propertyAssistantActions.reviseSocialPost, { ...one, instruction: "Shorter" })).toEqual({
      ok: false, message: "Property not found.",
    });
    expect(sdk.create).toHaveBeenCalledTimes(1);
    expect((await postsOf(asA, propertyId))["just_listed/facebook"].text).toBe("Mine");
  });
});

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { api } from "../_generated/api";
import { LOOKS_PER_HOUR } from "../lib/look";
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
    usage: { input_tokens: 10000, output_tokens: 200 },
    content: [{ type: "text", text: JSON.stringify(json) }],
  };
}

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  // A colleague who can edit: the paid reads are refused to anyone who cannot.
  await t.run((ctx) =>
    ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_a2", role: "agent", name: "Colleague", email: "a2@example.test", createdAt: 1 }),
  );
  return {
    t,
    asA: t.withIdentity(makeIdentity("org_a")),
    asA2: t.withIdentity(makeIdentity("org_a", "user_a2")),
    asB: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}

async function storeFile(t: ReturnType<typeof createTestConvex>, type: string, bytes = 10) {
  return await t.run(async (ctx) => {
    const storageId = await ctx.storage.store(new Blob([new Uint8Array(bytes)], { type }));
    // The real backend records the upload's Content-Type; convex-test does not.
    await (ctx.db as unknown as {
      patch: (id: string, value: { contentType: string }) => Promise<void>;
    }).patch(storageId, { contentType: type });
    return storageId;
  });
}

const exists = (t: ReturnType<typeof createTestConvex>, id: string) =>
  t.run(async (ctx) => (await ctx.db.system.get("_storage", id as never)) !== null);

const post = () => ({ data: new Uint8Array(20).buffer, contentType: "image/jpeg" });
const LOOK = {
  consistent: true, accentColor: "#1F3A5F", secondColor: "#C9A24B", fontStyle: "elegant", postLayout: "frame",
  summary: "Your posts use a navy band with gold lettering.",
};

beforeEach(() => {
  sdk.create.mockReset();
  process.env.ANTHROPIC_API_KEY = "test-key";
});
afterEach(() => {
  delete process.env.ANTHROPIC_API_KEY;
});

describe("design: colours, fonts and layout", () => {
  it("starts from a complete default look, then keeps what the agent picks", async () => {
    const { asA } = await setup();
    expect(await asA.query(api.personalize.get, {})).toMatchObject({
      accentColor: "#17403a", secondColor: null, fontStyle: "clean", postLayout: "band", logoUrl: null, headshotUrl: null,
    });
    await asA.mutation(api.personalize.save, { accentColor: "#111111", secondColor: "#C9A24B", fontStyle: "bold", postLayout: "overlay" });
    expect(await asA.query(api.personalize.get, {})).toMatchObject({
      accentColor: "#111111", secondColor: "#c9a24b", fontStyle: "bold", postLayout: "overlay",
    });
    // "Same as the main colour" clears the second colour.
    await asA.mutation(api.personalize.save, { accentColor: "#111111", secondColor: null, fontStyle: "bold", postLayout: "overlay" });
    expect((await asA.query(api.personalize.get, {})).secondColor).toBeNull();
    await expect(asA.mutation(api.personalize.save, { secondColor: "gold" })).rejects.toThrow("colour");
  });

  it("puts the look on the property that flyers and pictures are made from, falling back to the main colour", async () => {
    const { asA } = await setup();
    await asA.mutation(api.personalize.save, { accentColor: "#111111", fontStyle: "classic", postLayout: "frame" });
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    expect((await asA.query(api.properties.get, { id }))?.agent).toMatchObject({
      accentColor: "#111111", secondColor: "#111111", fontStyle: "classic", postLayout: "frame", logoUrl: null, headshotUrl: null,
    });
  });
});

describe("design: logo and headshot", () => {
  it("keeps an uploaded logo and headshot, shows them on properties, and survives a Save of the form", async () => {
    const { t, asA } = await setup();
    const logo = await storeFile(t, "image/png");
    const headshot = await storeFile(t, "image/jpeg");
    expect(await asA.mutation(api.personalize.setDesignImage, { kind: "logo", storageId: logo })).toEqual({ ok: true });
    expect(await asA.mutation(api.personalize.setDesignImage, { kind: "headshot", storageId: headshot })).toEqual({ ok: true });
    await asA.mutation(api.personalize.save, { name: "Sam Agent" });
    const saved = await asA.query(api.personalize.get, {});
    expect(saved.logoUrl).toEqual(expect.any(String));
    expect(saved.headshotUrl).toEqual(expect.any(String));
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    expect((await asA.query(api.properties.get, { id }))?.agent.logoUrl).toEqual(expect.any(String));
  });

  it("replacing or removing a picture deletes the old file", async () => {
    const { t, asA } = await setup();
    const first = await storeFile(t, "image/png");
    const second = await storeFile(t, "image/png");
    await asA.mutation(api.personalize.setDesignImage, { kind: "logo", storageId: first });
    await asA.mutation(api.personalize.setDesignImage, { kind: "logo", storageId: second });
    expect(await exists(t, first)).toBe(false);
    expect(await asA.mutation(api.personalize.setDesignImage, { kind: "logo", storageId: null })).toEqual({ ok: true });
    expect(await exists(t, second)).toBe(false);
    expect((await asA.query(api.personalize.get, {})).logoUrl).toBeNull();
  });

  it("refuses a file that is not a PNG or JPG, or is too large, and throws it away", async () => {
    const { t, asA } = await setup();
    const pdf = await storeFile(t, "application/pdf");
    expect(await asA.mutation(api.personalize.setDesignImage, { kind: "logo", storageId: pdf })).toMatchObject({
      ok: false, message: expect.stringContaining("PNG or JPG"),
    });
    expect(await exists(t, pdf)).toBe(false);
    const huge = await storeFile(t, "image/png", 5 * 1024 * 1024 + 1);
    expect(await asA.mutation(api.personalize.setDesignImage, { kind: "headshot", storageId: huge })).toMatchObject({
      ok: false, message: expect.stringContaining("5 MB"),
    });
    expect((await asA.query(api.personalize.get, {})).headshotUrl).toBeNull();
  });

  it("nobody can take another person's logo, or a property photo, as their own", async () => {
    const { t, asA, asA2, asB } = await setup();
    const logo = await storeFile(t, "image/png");
    await asA.mutation(api.personalize.setDesignImage, { kind: "logo", storageId: logo });
    for (const other of [asA2, asB]) {
      expect(await other.mutation(api.personalize.setDesignImage, { kind: "headshot", storageId: logo })).toMatchObject({ ok: false });
      expect(await other.query(api.personalize.get, {})).toMatchObject({ logoUrl: null, headshotUrl: null });
    }
    // The refusal must not delete the owner's file.
    expect(await exists(t, logo)).toBe(true);

    const photo = await storeFile(t, "image/jpeg");
    const propertyId = await asA.mutation(api.properties.create, { address: "1 A St" });
    await asA.mutation(api.properties.addPhotos, { propertyId, storageIds: [photo] });
    expect(await asB.mutation(api.personalize.setDesignImage, { kind: "logo", storageId: photo })).toMatchObject({ ok: false });
    expect(await exists(t, photo)).toBe(true);
  });

  it("needs a sign-in", async () => {
    const { t } = await setup();
    await expect(t.mutation(api.personalize.generateDesignUploadUrl, {})).rejects.toThrow();
    await expect(t.mutation(api.personalize.setDesignImage, { kind: "logo", storageId: null })).rejects.toThrow();
    await expect(t.action(api.designActions.learnLook, { posts: [post(), post(), post()] })).rejects.toThrow();
    expect(sdk.create).not.toHaveBeenCalled();
  });
});

describe("design: learning the look from past posts", () => {
  it("will not look at too few or too many posts, and spends nothing", async () => {
    const { asA } = await setup();
    expect(await asA.action(api.designActions.learnLook, { posts: [post(), post()] })).toMatchObject({
      ok: false, message: expect.stringContaining("at least 3"),
    });
    expect(await asA.action(api.designActions.learnLook, { posts: Array.from({ length: 11 }, post) })).toMatchObject({
      ok: false, message: expect.stringContaining("at most 10"),
    });
    expect(await asA.action(api.designActions.learnLook, { posts: [post(), post(), { ...post(), contentType: "application/pdf" }] })).toMatchObject({ ok: false });
    expect(sdk.create).not.toHaveBeenCalled();
  });

  it("shows the assistant the pictures and the measured colours, and proposes a look without saving it", async () => {
    const { asA } = await setup();
    sdk.create.mockResolvedValueOnce(reply(LOOK));
    const result = await asA.action(api.designActions.learnLook, {
      posts: [post(), post(), post(), post()],
      measuredColors: ["#1F3A5F", "not a colour", "#1f3a5f", "#c9a24b"],
    });
    expect(result).toMatchObject({
      ok: true,
      costUsd: expect.any(Number),
      proposal: { consistent: true, accentColor: "#1f3a5f", secondColor: "#c9a24b", fontStyle: "elegant", postLayout: "frame" },
    });
    const content = sdk.create.mock.calls[0][0].messages[0].content as { type: string; text?: string }[];
    expect(content.filter((part) => part.type === "image")).toHaveLength(4);
    expect(content.at(-1)?.text).toContain("#1f3a5f, #c9a24b");
    // A proposal only: the agent's look is unchanged until they choose to use it.
    expect(await asA.query(api.personalize.get, {})).toMatchObject({ accentColor: "#17403a", fontStyle: "clean", lookSummary: "" });
  });

  it("keeps a proposed look when the agent says so, without touching their contact line or anyone else's look", async () => {
    const { asA, asA2, asB } = await setup();
    await asA.mutation(api.personalize.save, { name: "Sam Agent", phone: "239-555-0100", closingLine: "Call Sam today." });
    await asA.mutation(api.personalize.applyLook, {
      accentColor: "#1F3A5F", secondColor: "#C9A24B", fontStyle: "elegant", postLayout: "frame", summary: LOOK.summary,
    });
    expect(await asA.query(api.personalize.get, {})).toMatchObject({
      name: "Sam Agent", phone: "239-555-0100", closingLine: "Call Sam today.",
      accentColor: "#1f3a5f", secondColor: "#c9a24b", fontStyle: "elegant", postLayout: "frame", lookSummary: LOOK.summary,
    });
    for (const other of [asA2, asB]) {
      expect(await other.query(api.personalize.get, {})).toMatchObject({ accentColor: "#17403a", fontStyle: "clean", lookSummary: "" });
    }
    await expect(
      asA.mutation(api.personalize.applyLook, { accentColor: "navy", secondColor: null, fontStyle: "clean", postLayout: "band" }),
    ).rejects.toThrow("colour");
  });

  it("says so when the assistant's answer is not a usable look", async () => {
    const { asA } = await setup();
    sdk.create.mockResolvedValueOnce(reply({ ...LOOK, accentColor: "navy blue" }));
    expect(await asA.action(api.designActions.learnLook, { posts: [post(), post(), post()] })).toMatchObject({
      ok: false, message: expect.stringContaining("could not be read"),
    });
  });

  it("stops after the hourly limit, per person, and says nothing was charged", async () => {
    const { asA, asA2 } = await setup();
    sdk.create.mockResolvedValue(reply(LOOK));
    for (let run = 0; run < LOOKS_PER_HOUR; run++) {
      expect((await asA.action(api.designActions.learnLook, { posts: [post(), post(), post()] })).ok).toBe(true);
    }
    expect(await asA.action(api.designActions.learnLook, { posts: [post(), post(), post()] })).toMatchObject({
      ok: false, message: expect.stringContaining("Nothing was charged"),
    });
    expect(sdk.create).toHaveBeenCalledTimes(LOOKS_PER_HOUR);
    // Someone else in the same workspace has their own allowance.
    expect((await asA2.action(api.designActions.learnLook, { posts: [post(), post(), post()] })).ok).toBe(true);
  });
});

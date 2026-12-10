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

const reply = (json: unknown) => ({
  model: "claude-opus-5-5",
  stop_reason: "end_turn",
  usage: { input_tokens: 3000, output_tokens: 1500 },
  content: [{ type: "text", text: JSON.stringify(json) }],
});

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

const block = (kind: string, x: number, y: number, w: number, h: number, more: Record<string, unknown> = {}) => ({
  kind, x, y, w, h, color: "dark", align: "left", size: 0, ...more,
});
const READ = {
  readable: true,
  accentColor: "#5B2333",
  secondColor: "#D9B26F",
  fontStyle: "elegant",
  summary: "Your flyer has a wine-coloured column down the left and one large photo.",
  blocks: [
    block("panel", 0, 0, 0.36, 1, { color: "accent" }),
    block("photo", 0.36, 0, 0.64, 0.42),
    block("address", 0.04, 0.1, 0.28, 0.14, { color: "white", size: 22 }),
    block("description", 0.4, 0.6, 0.56, 0.2, { size: 10.5 }),
    block("agent", 0.04, 0.8, 0.29, 0.1, { color: "white", size: 11 }),
  ],
};
const picture = () => ({ data: new Uint8Array(40).buffer, contentType: "image/jpeg" });
const agentOf = async (as: Awaited<ReturnType<typeof setup>>["asA"]) => {
  const id = await as.mutation(api.properties.create, { address: `${Math.random()} Test St` });
  return (await as.query(api.properties.get, { id }))!.agent;
};

beforeEach(() => {
  sdk.create.mockReset();
  process.env.ANTHROPIC_API_KEY = "test-key";
});
afterEach(() => {
  delete process.env.ANTHROPIC_API_KEY;
});

describe("reading an agent's own flyer", () => {
  it("shows the assistant the flyer and the measured colours, and returns a tidy layout without saving it", async () => {
    const { asA } = await setup();
    sdk.create.mockResolvedValueOnce(reply(READ));
    const result = await asA.action(api.flyerCopyActions.read, { picture: picture(), measuredColors: ["#5B2333", "nope", "#d9b26f"] });
    expect(result).toMatchObject({
      ok: true,
      costUsd: expect.any(Number),
      copy: { accentColor: "#5b2333", secondColor: "#d9b26f", fontStyle: "elegant", summary: expect.stringContaining("Your flyer") },
    });
    if (!result.ok) throw new Error("expected a layout");
    expect(result.copy.blocks.map((item) => item.kind)).toEqual(["panel", "photo", "address", "description", "agent"]);
    const content = sdk.create.mock.calls[0][0].messages[0].content as { type: string; text?: string }[];
    expect(content.filter((part) => part.type === "image")).toHaveLength(1);
    expect(content.at(-1)?.text).toContain("#5b2333, #d9b26f");
    // Nothing is kept until the agent says so.
    expect((await agentOf(asA)).flyerCopy).toBeNull();
  });

  it("refuses the wrong kind of file, a huge one, and a signed-out visitor, before anything is spent", async () => {
    const { t, asA } = await setup();
    expect(await asA.action(api.flyerCopyActions.read, { picture: { ...picture(), contentType: "application/pdf" } })).toMatchObject({
      ok: false, message: expect.stringContaining("Nothing was charged"),
    });
    expect(await asA.action(api.flyerCopyActions.read, { picture: { data: new Uint8Array(4 * 1024 * 1024 + 1).buffer, contentType: "image/png" } })).toMatchObject({
      ok: false, message: expect.stringContaining("too large"),
    });
    await expect(t.action(api.flyerCopyActions.read, { picture: picture() })).rejects.toThrow();
    expect(sdk.create).not.toHaveBeenCalled();
  });

  it("says so in plain words when the picture is not a flyer, or has no place for the address and the agent", async () => {
    const { asA } = await setup();
    sdk.create.mockResolvedValueOnce(reply({ ...READ, readable: false }));
    expect(await asA.action(api.flyerCopyActions.read, { picture: picture() })).toMatchObject({
      ok: false, message: expect.stringContaining("does not look like a one-page property flyer"),
    });
    sdk.create.mockResolvedValueOnce(reply({ ...READ, blocks: READ.blocks.filter((item) => item.kind !== "agent") }));
    expect(await asA.action(api.flyerCopyActions.read, { picture: picture() })).toMatchObject({
      ok: false, message: expect.stringContaining("could not find"),
    });
  });

  it("stops after the hourly limit for that person only, without calling the assistant again", async () => {
    const { asA, asA2 } = await setup();
    sdk.create.mockResolvedValue(reply(READ));
    for (let count = 0; count < LOOKS_PER_HOUR; count++) {
      expect((await asA.action(api.flyerCopyActions.read, { picture: picture() })).ok).toBe(true);
    }
    expect(await asA.action(api.flyerCopyActions.read, { picture: picture() })).toMatchObject({
      ok: false, message: expect.stringContaining("Nothing was charged"),
    });
    expect(sdk.create).toHaveBeenCalledTimes(LOOKS_PER_HOUR);
    expect((await asA2.action(api.flyerCopyActions.read, { picture: picture() })).ok).toBe(true);
  });
});

describe("the agent's own details on the flyer", () => {
  const PRINTED = {
    name: "  Derek   Williamson ",
    phone: "(206) 555-4455",
    email: "not an email",
    brokerageName: "Pacific Real Estate Solutions",
    licenseNumber: "",
    website: "www.pacrealsolutions.com",
    title: "Listing Agent",
    officePhone: "(206) 555-5232",
    officeAddress: "8800 Waterfront Dr, Suite 100,\nSeattle, WA, 98109",
  };

  it("are read in the same look, tidied, and not saved by the reading", async () => {
    const { asA } = await setup();
    sdk.create.mockResolvedValueOnce(reply({ ...READ, agentDetails: PRINTED }));
    const result = await asA.action(api.flyerCopyActions.read, { picture: picture() });
    if (!result.ok) throw new Error("expected a layout");
    // The blank line and the value that is not an email are left out.
    expect(result.details).toEqual({
      name: "Derek Williamson",
      phone: "(206) 555-4455",
      brokerageName: "Pacific Real Estate Solutions",
      website: "www.pacrealsolutions.com",
      title: "Listing Agent",
      officePhone: "(206) 555-5232",
      officeAddress: "8800 Waterfront Dr, Suite 100, Seattle, WA, 98109",
    });
    expect((await agentOf(asA)).name ?? "").not.toBe("Derek Williamson");
    // An older answer with no details still works.
    sdk.create.mockResolvedValueOnce(reply(READ));
    expect(await asA.action(api.flyerCopyActions.read, { picture: picture() })).toMatchObject({ ok: true, details: {} });
  });

  it("fill only the lines the agent chose, for that person only, and leave the rest of Personalize alone", async () => {
    const { t, asA, asA2, asB } = await setup();
    await asA.mutation(api.personalize.save, { name: "Old Name", email: "kept@example.com", closingLine: "Call me today" });
    expect(await asA.mutation(api.personalize.fillDetails, { name: " Derek Williamson ", phone: "(206) 555-4455", email: "nonsense", website: "" })).toEqual({
      saved: ["name", "phone"],
    });
    const mine = await asA.query(api.personalize.get, {});
    expect(mine).toMatchObject({ name: "Derek Williamson", phone: "(206) 555-4455", email: "kept@example.com", closingLine: "Call me today" });
    // A colleague and another workspace are untouched.
    expect((await asA2.query(api.personalize.get, {})).name).not.toBe("Derek Williamson");
    expect((await asB.query(api.personalize.get, {})).name).not.toBe("Derek Williamson");
    // It also works for someone who has never opened Personalize, and not for a signed-out visitor.
    expect(await asB.mutation(api.personalize.fillDetails, { brokerageName: "Pacific Real Estate Solutions" })).toEqual({ saved: ["brokerageName"] });
    expect((await asB.query(api.personalize.get, {})).brokerageName).toBe("Pacific Real Estate Solutions");
    await expect(t.mutation(api.personalize.fillDetails, { name: "Nobody" })).rejects.toThrow();
    // The title, office phone and office address are kept, reach the flyer's contact block, and survive a Save of the form.
    await asA.mutation(api.personalize.fillDetails, { title: "Listing Agent", officePhone: "(206) 555-5232", officeAddress: "8800 Waterfront Dr, Seattle, WA 98109" });
    expect(await agentOf(asA)).toMatchObject({ title: "Listing Agent", officePhone: "(206) 555-5232", officeAddress: "8800 Waterfront Dr, Seattle, WA 98109" });
    const form = await asA.query(api.personalize.get, {});
    await asA.mutation(api.personalize.save, { name: form.name, title: form.title, officePhone: "", officeAddress: form.officeAddress });
    expect(await asA.query(api.personalize.get, {})).toMatchObject({ title: "Listing Agent", officePhone: "", officeAddress: "8800 Waterfront Dr, Seattle, WA 98109" });
    expect((await agentOf(asB)).title).toBeUndefined();
  });
});

describe("keeping a copied layout", () => {
  it("becomes that person's usual flyer, tidied, and nobody else's", async () => {
    const { t, asA, asA2, asB } = await setup();
    const wild = { ...READ, blocks: [...READ.blocks, block("price", 0.9, 0.9, 5, 5, { size: 900, color: "second" })] };
    const { readable: _readable, ...copy } = wild;
    expect(await asA.mutation(api.propertyFlyer.saveCopy, { copy: copy as never })).toEqual({ ok: true });
    const agent = await agentOf(asA);
    expect(agent.flyerLayout).toBe("custom");
    expect(agent.flyerCopy).toMatchObject({ accentColor: "#5b2333", fontStyle: "elegant" });
    // A box that ran off the page and lettering far too large were pulled back into range.
    const price = agent.flyerCopy!.blocks.find((item) => item.kind === "price")!;
    expect(price.x + price.w).toBeLessThanOrEqual(1);
    expect(price.y + price.h).toBeLessThanOrEqual(1);
    expect(price.size).toBeLessThanOrEqual(44);
    // A colleague in the same workspace looking at the same property still gets their own (ready-made) flyer.
    const shared = await asA.mutation(api.properties.create, { address: "1 Shared St" });
    expect((await asA2.query(api.properties.get, { id: shared }))!.agent).toMatchObject({ flyerCopy: null, flyerLayout: "classic" });
    expect(await agentOf(asB)).toMatchObject({ flyerCopy: null, flyerLayout: "classic" });
    await expect(t.mutation(api.propertyFlyer.saveCopy, { copy: null })).rejects.toThrow();
  });

  it("refuses a layout with no place for a photo, the address or the agent, and keeps nothing", async () => {
    const { asA } = await setup();
    const { readable: _readable, ...copy } = { ...READ, blocks: READ.blocks.filter((item) => item.kind !== "photo") };
    expect(await asA.mutation(api.propertyFlyer.saveCopy, { copy: copy as never })).toMatchObject({ ok: false });
    expect((await agentOf(asA)).flyerCopy).toBeNull();
  });

  it("is forgotten when the agent removes it, and their flyers go back to a ready-made design", async () => {
    const { asA } = await setup();
    const { readable: _readable, ...copy } = READ;
    await asA.mutation(api.propertyFlyer.saveCopy, { copy: copy as never });
    await asA.mutation(api.personalize.save, { name: "Sam Agent" });
    expect((await agentOf(asA)).flyerCopy).not.toBeNull();
    expect(await asA.mutation(api.propertyFlyer.saveCopy, { copy: null })).toEqual({ ok: true });
    expect(await agentOf(asA)).toMatchObject({ flyerCopy: null, flyerLayout: "classic" });
  });
});

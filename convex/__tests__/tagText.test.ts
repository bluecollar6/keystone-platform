import { describe, expect, it } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  TAG_LIMITS,
  TAG_SEPARATE_HINT,
  cleanTags,
  inKnownSpelling,
  joinTags,
  knownSpellings,
  tagKey,
  tagSuggestions,
  tagsFromText,
  tagsToStore,
  withTags,
} from "../lib/tagText";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

// Tags typed with commas are separate tags, read one way everywhere (E-f2).

describe("tags as typed", () => {
  it("splits on commas, trims, makes inner spaces single, drops empty ones and repeats (capitals aside), first spelling kept", () => {
    expect(tagsFromText("Buyer, Past Client")).toEqual(["Buyer", "Past Client"]);
    expect(tagsFromText("  Buyer ,, , past   client,BUYER,")).toEqual(["Buyer", "past client"]);
    expect(tagsFromText("")).toEqual([]);
    expect(tagsFromText(" , ")).toEqual([]);
    expect(cleanTags(["VIP", "vip", "Buyer, Seller"])).toEqual(["VIP", "Buyer", "Seller"]);
    expect(tagKey("  Past   CLIENT ")).toBe("past client");
  });

  it("adds typed tags to a contact's, never one it already has, whatever the capitals", () => {
    expect(withTags(["Buyer"], "buyer, Past Client")).toEqual(["Buyer", "Past Client"]);
    expect(withTags([], "Buyer")).toEqual(["Buyer"]);
    expect(withTags(["Buyer"], "")).toEqual(["Buyer"]);
  });

  it("says the tags in plain words, and the box's line under it", () => {
    expect(joinTags(["Buyer"])).toBe("Buyer");
    expect(joinTags(["Buyer", "Past Client"])).toBe("Buyer and Past Client");
    expect(joinTags(["Buyer", "Seller", "Past Client"])).toBe("Buyer, Seller and Past Client");
    expect(TAG_SEPARATE_HINT).toBe("Separate tags with commas.");
  });
});

describe("the server's backstop: every tag write reads commas the same way", () => {
  async function setup() {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    return { t, user: t.withIdentity(makeIdentity("org_a")) };
  }
  const tagsOf = (t: ReturnType<typeof createTestConvex>, id: Id<"contacts">) => t.run(async (ctx) => (await ctx.db.get(id))?.tags);

  it("create, update and updateTags store separate tags, each once", async () => {
    const { t, user } = await setup();
    const id = await user.mutation(api.contacts.create, { primaryName: "Ana Ruiz", tags: ["Buyer, Past Client", "buyer"] });
    expect(await tagsOf(t, id)).toEqual(["Buyer", "Past Client"]);
    await user.mutation(api.contacts.update, { id, tags: ["Seller,  Investor ", ""] });
    expect(await tagsOf(t, id)).toEqual(["Seller", "Investor"]);
    await user.mutation(api.contacts.updateTags, { id, tags: ["Seller", "VIP, vip"] });
    expect(await tagsOf(t, id)).toEqual(["Seller", "VIP"]);
  });

  it("an imported file's tags too, new contacts and merged ones", async () => {
    const { t, user } = await setup();
    await user.mutation(api.contactImport.importBatch, {
      duplicateAction: "merge",
      contacts: [{ primaryName: "Bo Lee", primaryEmail: "bo@example.test", tags: ["Buyer, Past Client"] }],
    });
    await user.mutation(api.contactImport.importBatch, {
      duplicateAction: "merge",
      contacts: [{ primaryName: "Bo Lee", primaryEmail: "bo@example.test", tags: ["past client, Seller"] }],
    });
    const tags = await t.run(async (ctx) => (await ctx.db.query("contacts").collect()).map((contact) => contact.tags));
    expect(tags).toEqual([["Buyer", "Past Client", "Seller"]]);
  });
});

describe("the reviewer's fix: a contact's own tags are left exactly as stored; only typed text is cleaned", () => {
  // An old one-piece tag and two spellings of one tag, as older builds and files left them.
  const OLD = ["Buyer, VIP", "buyer", "Buyer"];

  async function withOldTags(tags: string[] = OLD) {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_a" });
    const user = t.withIdentity(makeIdentity("org_a"));
    const id = await t.run((ctx) =>
      ctx.db.insert("contacts", {
        organizationId: orgId,
        primaryName: "Ann Old",
        primaryEmail: "ann@example.test",
        primaryPhone: "239-555-0100",
        tags,
        createdAt: 1,
      }),
    );
    const tagsNow = async () => (await t.run((ctx) => ctx.db.get(id)))?.tags;
    return { t, orgId, user, id, tagsNow };
  }

  it("a phone-only save sends the tags back and they stay byte for byte", async () => {
    const { user, id, tagsNow } = await withOldTags();
    await user.mutation(api.contacts.update, { id, primaryPhone: "239-555-0199", tags: OLD });
    expect(await tagsNow()).toEqual(OLD);
  });

  it("an open house sign-in that matches the contact adds its tag and leaves the rest", async () => {
    const { t, orgId, tagsNow } = await withOldTags();
    await t.mutation(internal.openHouse.storeRegistration, { organizationId: orgId, name: "Ann Old", email: "ann@example.test", phone: "239-555-0100" });
    expect(await tagsNow()).toEqual([...OLD, "Open House"]);
  });

  it("an import merge adds the file's tags, cleaned, and leaves the contact's own", async () => {
    const { user, tagsNow } = await withOldTags();
    await user.mutation(api.contactImport.importBatch, {
      duplicateAction: "merge",
      contacts: [{ primaryName: "Ann Old", primaryEmail: "ann@example.test", tags: ["seller,  BUYER"] }],
    });
    expect(await tagsNow()).toEqual([...OLD, "seller"]);
  });

  it("adding Seller on the contact's page adds only Seller", async () => {
    const { user, id, tagsNow } = await withOldTags();
    await user.mutation(api.contacts.updateTags, { id, tags: [...OLD, "Seller"] });
    expect(await tagsNow()).toEqual([...OLD, "Seller"]);
  });

  it("caps: 60 characters a tag and 50 tags a contact, for added tags only; a sign-in is never refused", async () => {
    expect(TAG_LIMITS.tooLong).toBe("A tag can be at most 60 characters.");
    expect(TAG_LIMITS.tooMany).toBe("A contact can have at most 50 tags. Remove some before adding another.");
    const { user, id, tagsNow } = await withOldTags();
    await expect(user.mutation(api.contacts.updateTags, { id, tags: [...OLD, "x".repeat(61)] })).rejects.toThrow(TAG_LIMITS.tooLong);
    await user.mutation(api.contacts.updateTags, { id, tags: [...OLD, "x".repeat(60)] });
    expect(await tagsNow()).toHaveLength(4);
    await expect(user.mutation(api.contacts.create, { primaryName: "Bo", tags: Array.from({ length: 51 }, (_, at) => `T${at}`) })).rejects.toThrow(
      TAG_LIMITS.tooMany,
    );
    // A contact already over the cap (an older import) still saves its phone, and a sign-in still adds its tag.
    const many = Array.from({ length: 55 }, (_, at) => `Old ${at}`);
    const old = await withOldTags(many);
    await old.user.mutation(api.contacts.update, { id: old.id, primaryPhone: "239-555-0101", tags: many });
    await expect(old.user.mutation(api.contacts.updateTags, { id: old.id, tags: [...many, "One more"] })).rejects.toThrow(TAG_LIMITS.tooMany);
    await old.t.mutation(internal.openHouse.storeRegistration, { organizationId: old.orgId, name: "Ann Old", email: "ann@example.test", phone: "239-555-0100" });
    expect(await old.tagsNow()).toEqual([...many, "Open House"]);
    // An imported row over the caps is not imported, and the row's message says why.
    const result = await old.user.mutation(api.contactImport.importBatch, {
      duplicateAction: "merge",
      contacts: [{ primaryName: "Ann Old", primaryEmail: "ann@example.test", tags: ["Seller"] }],
    });
    expect(result.errors).toEqual([`Error importing Ann Old: ${TAG_LIMITS.tooMany}`]);
  });

  it("the pure rule: stored tags keep their places and spelling; typed ones are cleaned and never repeat one there", () => {
    expect(tagsToStore(["Buyer, VIP", "buyer", "Seller,Golf", " golf "], ["Buyer, VIP", "buyer"])).toEqual(["Buyer, VIP", "buyer", "Seller", "Golf"]);
    expect(tagsToStore(["Seller", "Buyer"], ["Buyer"])).toEqual(["Seller", "Buyer"]);
    expect(tagsToStore(["buyer", "Buyer"], ["Buyer"])).toEqual(["Buyer"]);
    expect(withTags(["Buyer, VIP", "buyer"], "BUYER, Seller")).toEqual(["Buyer, VIP", "buyer", "Seller"]);
  });
});

describe("E-f3: the workspace's own tags, suggested and kept in one spelling", () => {
  it("a typed tag the workspace already has (capitals and spacing aside) takes its spelling; the most used wins", () => {
    const known = knownSpellings([{ name: "buyer", count: 1 }, { name: "Buyer", count: 5 }, { name: "Past Client", count: 0 }]);
    expect(known).toEqual(["Buyer", "buyer", "Past Client"]);
    expect(inKnownSpelling(["BUYER", "past   client", "Golf"], known)).toEqual(["Buyer", "Past Client", "Golf"]);
    // "buyer" is itself in use, so it stays as typed (SF2); "BUYER" is not, so it takes the most used spelling.
    expect(withTags(["SOI"], "buyer, soi, Golf", known)).toEqual(["SOI", "buyer", "Golf"]);
    expect(withTags(["SOI"], "BUYER", known)).toEqual(["SOI", "Buyer"]);
    // The contact's own spelling still comes first.
    expect(withTags(["buyer"], "BUYER", known)).toEqual(["buyer"]);
  });

  it("suggests the tags the contact has not got, whatever the capitals", () => {
    expect(tagSuggestions([{ name: "Buyer" }, { name: "Past Client" }, { name: "SOI" }], ["soi", "BUYER"])).toEqual(["Past Client"]);
  });

  it("SF2: a tag typed in a spelling already in use stays as typed, even where another spelling is used more", () => {
    const known = knownSpellings([{ name: "buyer", count: 5 }, { name: "Buyer", count: 3 }, { name: "VIP", count: 1 }, { name: "vip", count: 4 }]);
    expect(inKnownSpelling(["Buyer", "VIP", "buyer"], known)).toEqual(["Buyer", "VIP", "buyer"]);
    // A spelling not in use takes the most used one.
    expect(inKnownSpelling(["BUYER", "Vip"], known)).toEqual(["buyer", "vip"]);
    expect(withTags([], "Buyer, Vip", known)).toEqual(["Buyer", "vip"]);
  });

  it("SF2: a known spelling with doubled spaces is offered and applied single-spaced, as the server stores typed text", () => {
    const list = [{ name: "Past  Client", count: 4 }, { name: " Past Client ", count: 1 }, { name: "SOI", count: 0 }];
    expect(knownSpellings(list)).toEqual(["Past Client", "SOI"]);
    expect(tagSuggestions(list, [])).toEqual(["Past Client", "SOI"]);
    const applied = withTags([], "past client", knownSpellings(list));
    expect(applied).toEqual(["Past Client"]);
    // What the server stores for it: the same.
    expect(tagsToStore(applied)).toEqual(applied);
  });

  it("only this workspace's own tags (and the standard ones) are suggested, never another workspace's", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    await createTestOrg(t, { clerkOrgId: "org_b" });
    const a = t.withIdentity(makeIdentity("org_a"));
    const b = t.withIdentity(makeIdentity("org_b"));
    await a.mutation(api.contacts.create, { primaryName: "Ana Ruiz", tags: ["Golf Club"] });
    await b.mutation(api.contacts.create, { primaryName: "Bo Lee", tags: ["Secret Client List"] });
    const ofA = (await a.query(api.tags.list, {})).tags;
    const ofB = (await b.query(api.tags.list, {})).tags;
    expect(tagSuggestions(ofA, [])).toContain("Golf Club");
    expect(tagSuggestions(ofA, [])).not.toContain("Secret Client List");
    expect(tagSuggestions(ofB, [])).toContain("Secret Client List");
    expect(tagSuggestions(ofB, [])).not.toContain("Golf Club");
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { BIO_MAX, HOMES_MAX, HOME_PHOTOS_MAX, QUOTES_MAX, QUOTE_NAME_MAX, QUOTE_TEXT_MAX } from "../lib/website";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

afterEach(() => {
  vi.useRealTimers();
});

const OWNER = "user_test_default";

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a", name: "Sam's Workspace" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run(async (ctx) => {
    const person = (organizationId: Id<"organizations">, clerkUserId: string, role: Doc<"users">["role"]) =>
      ctx.db.insert("users", { organizationId, clerkUserId, role, name: `Signed in ${role}`, email: `${role}-signs-in@example.test`, phone: "555-9999", createdAt: 1 });
    await person(orgA, OWNER, "owner");
    await person(orgA, "user_admin", "admin");
    await person(orgA, "user_agent", "agent");
    await person(orgB, "user_b", "owner");
  });
  const home = (fields: Partial<Doc<"properties">> = {}, organizationId = orgA) =>
    t.run((ctx) =>
      ctx.db.insert("properties", { organizationId, address: "12 Palm Ave", stage: "live", stageChangedAt: 1, photoCount: 0, photosReadCount: 0, createdAt: 1, ...fields }),
    );
  const photo = (propertyId: Id<"properties">, createdAt: number, name: string, small = false) =>
    t.run(async (ctx) => {
      const storageId = await ctx.storage.store(new Blob([name]));
      const smallStorageId = small ? await ctx.storage.store(new Blob([`${name} small`])) : undefined;
      await ctx.db.insert("propertyPhotos", { organizationId: orgA, propertyId, storageId, smallStorageId, position: createdAt, caption: "A private caption", createdAt });
      return await ctx.storage.getUrl(smallStorageId ?? storageId);
    });
  const style = (fields: Partial<Doc<"agentStyles">>, clerkUserId = OWNER) =>
    t.run((ctx) => ctx.db.insert("agentStyles", { organizationId: orgA, clerkUserId, updatedAt: 1, ...fields }));
  const as = (user: string, org = "org_a") => t.withIdentity(makeIdentity(org, user));
  return { t, orgA, orgB, home, photo, style, owner: as(OWNER), admin: as("user_admin"), agent: as("user_agent"), other: as("user_b", "org_b") };
}

describe("the website as visitors would see it", () => {
  it("holds exactly these fields, and nothing about the seller, offers, notes, drafts or photo readings", async () => {
    const { t, orgA, home, photo, style, owner } = await setup();
    await style({
      name: "Sam Agent", title: "Broker Associate", phone: "555-0100", email: "sam@prints.test", licenseNumber: "SL123", brokerageName: "Gulf Homes LLC",
      officeAddress: "9 Office Rd", website: "old.test", accentColor: "#123456", closingLine: "secret closing line", teamName: "secret team",
    });
    const seller = await createTestContact(t, orgA, { primaryName: "Secret Seller", primaryEmail: "seller@example.com" });
    const id = await home({
      city: "Cape Coral", state: "FL", zip: "33904", listPrice: 450000, beds: 3, baths: 2.5, sqft: 1850, headline: " Bright corner home ", description: "Approved words.",
      sellerContactId: seller, extraFacts: [{ label: "Gate code", value: "secret 4411" }], sellingPoints: ["secret point"],
      descriptionDraft: { headline: "draft", description: "secret draft", sellingPoints: [], generatedAt: 1, model: "m" },
    });
    const full = await photo(id, 10, "one");
    const small = await photo(id, 20, "two", true);
    await owner.mutation(api.websiteSettings.showHome, { propertyId: id, show: true });
    await owner.mutation(api.websiteSettings.confirmPhotos, { propertyId: id, upTo: 20 });
    await owner.mutation(api.websiteSettings.saveWords, { bio: " Twelve years in Fort Myers. ", quotes: [{ name: " Dana ", text: " Honest. " }, { name: "", text: " " }] });
    const { page } = await owner.query(api.websiteSettings.preview, {});
    expect(page).toEqual({
      agent: {
        name: "Sam Agent", title: "Broker Associate", phone: "555-0100", email: "sam@prints.test", license: "SL123", brokerage: "Gulf Homes LLC",
        photoUrl: null, logoUrl: null, accentColor: "#123456",
      },
      bio: "Twelve years in Fort Myers.",
      quotes: [{ name: "Dana", text: "Honest." }],
      homes: [
        {
          address: "12 Palm Ave", city: "Cape Coral", state: "FL", zip: "33904", standing: "For sale", price: 450000, beds: 3, baths: 2.5, sqft: 1850,
          headline: "Bright corner home", description: "Approved words.", photoUrls: [full, small],
        },
      ],
    });
  });

  it("uses only what the owner saved in Personalize: no sign-in details, nobody else's, and never the workspace's name as the brokerage", async () => {
    const { t, style, owner, admin } = await setup();
    const empty = { name: null, title: null, phone: null, email: null, license: null, brokerage: null, photoUrl: null, logoUrl: null };
    await style({ name: "Ada Admin", email: "ada@prints.test", brokerageName: "Ada's Brokerage" }, "user_admin");
    expect((await owner.query(api.websiteSettings.preview, {})).page.agent).toMatchObject(empty);
    expect(await admin.query(api.websiteSettings.preview, {})).toMatchObject({ page: { agent: empty }, isOwner: false, canChange: true, brokerageToConfirm: null });
    const mine = await style({ brokerageName: " sam's workspace " });
    expect(await owner.query(api.websiteSettings.preview, {})).toMatchObject({ page: { agent: { brokerage: null } }, isOwner: true, brokerageToConfirm: "sam's workspace" });
    await t.run((ctx) => ctx.db.patch(mine, { brokerageName: "Gulf Homes LLC" }));
    expect(await owner.query(api.websiteSettings.preview, {})).toMatchObject({ page: { agent: { brokerage: "Gulf Homes LLC" } }, brokerageToConfirm: null });
  });

  it("shows the workspace's name as the brokerage once the owner or an admin says it is the licensed name, and asks again about another", async () => {
    const { t, orgA, style, owner, admin, agent, other } = await setup();
    const mine = await style({ brokerageName: "Sam's Workspace" });
    const confirm = (as: typeof admin, name = "Sam's Workspace") => as.mutation(api.websiteSettings.confirmBrokerage, { name });
    const see = async () => {
      const { page, brokerageToConfirm } = await owner.query(api.websiteSettings.preview, {});
      return [page.agent.brokerage, brokerageToConfirm];
    };
    await expect(confirm(agent)).rejects.toThrow("Only the owner or an admin can change the website.");
    await expect(confirm(t as unknown as typeof admin)).rejects.toThrow("Not authenticated");
    // Another workspace has its own Personalize: nothing here is confirmed by it.
    await expect(confirm(other)).rejects.toThrow("was changed a moment ago");
    // Not the name they were looking at.
    await expect(confirm(admin, "Some Other Name")).rejects.toThrow("was changed a moment ago");
    expect(await see()).toEqual([null, "Sam's Workspace"]);
    await confirm(admin);
    expect(await see()).toEqual(["Sam's Workspace", null]);
    expect((await t.run((ctx) => ctx.db.get(orgA)))?.websiteBrokerageOk).toEqual({ name: "Sam's Workspace", at: expect.any(Number), clerkUserId: "user_admin" });
    // The workspace and Personalize both take another name: that one was never confirmed.
    await t.run(async (ctx) => {
      await ctx.db.patch(orgA, { name: "Team Sam" });
      await ctx.db.patch(mine, { brokerageName: "Team Sam" });
    });
    expect(await see()).toEqual([null, "Team Sam"]);
  });

  it("leaves the price out when the owner keeps prices off what they make", async () => {
    const { home, style, owner } = await setup();
    await style({ flyerShowPrice: false });
    const id = await home({ listPrice: 450000 });
    await owner.mutation(api.websiteSettings.showHome, { propertyId: id, show: true });
    const website = await owner.query(api.websiteSettings.preview, {});
    expect(website.page.homes).toEqual([expect.objectContaining({ price: null })]);
    expect(website.showsPrices).toBe(false);
  });

  it("is for people signed in to the workspace only", async () => {
    const { t, home, owner, other } = await setup();
    const id = await home();
    await owner.mutation(api.websiteSettings.showHome, { propertyId: id, show: true });
    await expect(t.query(api.websiteSettings.preview, {})).rejects.toThrow("Not authenticated");
    const theirs = await other.query(api.websiteSettings.preview, {});
    expect(theirs.page.homes).toEqual([]);
    expect(theirs.homes).toEqual([]);
  });
});

describe("homes on the website", () => {
  it("offers only Live and Under contract homes of this workspace, and never shows one nobody chose", async () => {
    const { orgB, home, owner } = await setup();
    const live = await home({ address: "1 Live St" });
    const contract = await home({ address: "2 Contract St", stage: "under_contract" });
    for (const stage of ["prospect", "prep", "marketing", "closed"] as const) await home({ address: `No ${stage}`, stage });
    await home({ address: "Archived", archivedAt: 5 });
    await home({ address: "Theirs", onWebsiteAt: 5 }, orgB);
    const website = await owner.query(api.websiteSettings.preview, {});
    expect(website.homes.map((one) => one._id).sort()).toEqual([live, contract].sort());
    expect(website.homes.every((one) => !one.shown)).toBe(true);
    expect(website.page.homes).toEqual([]);
    expect(website.moreHomes).toBe(false);
  });

  it("one that is sold or archived leaves by itself, and when it comes back it needs both ticks again", async () => {
    const { t, home, photo, owner } = await setup();
    const id = await home();
    await photo(id, 10, "one");
    const tick = async () => {
      await owner.mutation(api.websiteSettings.showHome, { propertyId: id, show: true });
      await owner.mutation(api.websiteSettings.confirmPhotos, { propertyId: id, upTo: 10 });
    };
    const ticks = async () => {
      const row = (await t.run((ctx) => ctx.db.get(id)))!;
      return [row.onWebsiteAt, row.websitePhotosOk];
    };
    await tick();
    const standing = async () => (await owner.query(api.websiteSettings.preview, {})).page.homes.map((one) => one.standing);
    expect(await standing()).toEqual(["For sale"]);
    await owner.mutation(api.properties.setStage, { id, stage: "under_contract" });
    expect(await standing()).toEqual(["Under contract"]);
    await owner.mutation(api.properties.setStage, { id, stage: "closed" });
    expect(await standing()).toEqual([]);
    expect(await ticks()).toEqual([undefined, undefined]);
    await owner.mutation(api.properties.setStage, { id, stage: "live" });
    expect(await standing()).toEqual([]);
    await owner.mutation(api.websiteSettings.showHome, { propertyId: id, show: true });
    const [back] = (await owner.query(api.websiteSettings.preview, {})).homes;
    expect(back).toMatchObject({ shown: true, photosConfirmed: 0, photosWaiting: 1 });
    await tick();
    for (const archived of [true, false]) {
      await owner.mutation(api.properties.setArchived, { id, archived });
      expect(await standing()).toEqual([]);
      expect(await ticks()).toEqual([undefined, undefined]);
    }
    // Taking it out of the archive, or moving between the two stages, takes no tick away.
    await tick();
    await owner.mutation(api.properties.setArchived, { id, archived: false });
    await owner.mutation(api.properties.setStage, { id, stage: "under_contract" });
    expect(await ticks()).toEqual([expect.any(Number), expect.objectContaining({ at: 10 })]);
  });

  it(`holds ${HOMES_MAX}, in the order they were chosen; sold ones make room`, async () => {
    vi.useFakeTimers();
    const { t, home, owner } = await setup();
    const ids: Id<"properties">[] = [];
    for (let i = 0; i <= HOMES_MAX + 1; i++) ids.push(await home({ address: `${i} Palm Ave` }));
    const show = (propertyId: Id<"properties">) => {
      vi.advanceTimersByTime(1000);
      return owner.mutation(api.websiteSettings.showHome, { propertyId, show: true });
    };
    for (const id of ids.slice(0, HOMES_MAX).reverse()) await show(id);
    await show(ids[0]); // already on it
    await expect(show(ids[HOMES_MAX])).rejects.toThrow(`up to ${HOMES_MAX} homes`);
    const addresses = async () => (await owner.query(api.websiteSettings.preview, {})).page.homes.map((one) => one.address);
    expect(await addresses()).toEqual(ids.slice(0, HOMES_MAX).map((_, i) => `${i} Palm Ave`).reverse());
    await t.run((ctx) => ctx.db.patch(ids[3], { stage: "closed" }));
    await show(ids[HOMES_MAX]);
    expect((await addresses()).at(-1)).toBe(`${HOMES_MAX} Palm Ave`);
    expect(await addresses()).toHaveLength(HOMES_MAX);
    // The sold one was cleared, so it does not come back and make thirteen.
    await t.run((ctx) => ctx.db.patch(ids[3], { stage: "live" }));
    expect(await addresses()).toHaveLength(HOMES_MAX);
    expect(await addresses()).not.toContain("3 Palm Ave");
    await owner.mutation(api.websiteSettings.showHome, { propertyId: ids[0], show: false });
    expect(await addresses()).not.toContain("0 Palm Ave");
  });

  it("refuses a home in another stage, archived, or in another workspace", async () => {
    const { orgB, home, owner } = await setup();
    for (const id of [await home({ stage: "prep" }), await home({ stage: "closed" }), await home({ archivedAt: 5 })]) {
      await expect(owner.mutation(api.websiteSettings.showHome, { propertyId: id, show: true })).rejects.toThrow("Live or Under contract");
      await expect(owner.mutation(api.websiteSettings.confirmPhotos, { propertyId: id, upTo: 5 })).rejects.toThrow("Live or Under contract");
    }
    const theirs = await home({}, orgB);
    await expect(owner.mutation(api.websiteSettings.showHome, { propertyId: theirs, show: true })).rejects.toThrow("Property not found");
    await expect(owner.mutation(api.websiteSettings.confirmPhotos, { propertyId: theirs, upTo: 5 })).rejects.toThrow("Property not found");
  });

  it("shows only photos the agent confirmed: none before, not one added since, none when it is taken back; and keeps who confirmed", async () => {
    const { t, home, photo, admin } = await setup();
    const id = await home();
    await admin.mutation(api.websiteSettings.showHome, { propertyId: id, show: true });
    const first = await photo(id, 10, "one");
    const see = async () => {
      const { page, homes } = await admin.query(api.websiteSettings.preview, {});
      const { photosConfirmed, photosWaiting, newestPhotoAt } = homes[0];
      return { urls: page.homes[0].photoUrls, photosConfirmed, photosWaiting, newestPhotoAt };
    };
    expect(await see()).toEqual({ urls: [], photosConfirmed: 0, photosWaiting: 1, newestPhotoAt: 10 });
    // Someone adds one while the agent is looking at the first: the tick covers only what they saw.
    const second = await photo(id, 20, "two");
    await admin.mutation(api.websiteSettings.confirmPhotos, { propertyId: id, upTo: 10 });
    expect(await see()).toEqual({ urls: [first], photosConfirmed: 1, photosWaiting: 1, newestPhotoAt: 20 });
    expect((await t.run((ctx) => ctx.db.get(id)))?.websitePhotosOk).toEqual({ at: 10, clerkUserId: "user_admin" });
    await admin.mutation(api.websiteSettings.confirmPhotos, { propertyId: id, upTo: 20 });
    expect((await see()).urls).toEqual([first, second]);
    // Never for photos still to come.
    await admin.mutation(api.websiteSettings.confirmPhotos, { propertyId: id, upTo: Date.now() + 1e9 });
    expect((await t.run((ctx) => ctx.db.get(id)))!.websitePhotosOk!.at).toBeLessThanOrEqual(Date.now());
    await admin.mutation(api.websiteSettings.confirmPhotos, { propertyId: id });
    expect((await see()).urls).toEqual([]);
  });

  it(`shows the first ${HOME_PHOTOS_MAX} photos of a home`, async () => {
    const { home, photo, owner } = await setup();
    const id = await home();
    const urls: (string | null)[] = [];
    for (let i = 1; i <= HOME_PHOTOS_MAX + 2; i++) urls.push(await photo(id, i, `${i}`));
    await owner.mutation(api.websiteSettings.showHome, { propertyId: id, show: true });
    await owner.mutation(api.websiteSettings.confirmPhotos, { propertyId: id, upTo: 100 });
    const website = await owner.query(api.websiteSettings.preview, {});
    expect(website.page.homes[0].photoUrls).toEqual(urls.slice(0, HOME_PHOTOS_MAX));
    expect(website.homes[0]).toMatchObject({ photosConfirmed: HOME_PHOTOS_MAX + 2, photosWaiting: 0 });
  });
});

describe("who may change the website, and its words", () => {
  it("the owner and admins; an agent may look and is told so, another workspace's owner and a stranger may not", async () => {
    const { t, home, admin, agent, other } = await setup();
    const id = await home();
    await admin.mutation(api.websiteSettings.saveWords, { bio: "Hello", quotes: [] });
    expect(await agent.query(api.websiteSettings.preview, {})).toMatchObject({ canChange: false, page: { bio: "Hello" } });
    const tries = (as: typeof agent) => [
      as.mutation(api.websiteSettings.saveWords, { bio: "Changed", quotes: [] }),
      as.mutation(api.websiteSettings.showHome, { propertyId: id, show: true }),
      as.mutation(api.websiteSettings.confirmPhotos, { propertyId: id, upTo: 5 }),
    ];
    for (const attempt of tries(agent)) await expect(attempt).rejects.toThrow("Only the owner or an admin can change the website.");
    for (const attempt of tries(t as unknown as typeof agent)) await expect(attempt).rejects.toThrow("Not authenticated");
    await other.mutation(api.websiteSettings.saveWords, { bio: "Theirs", quotes: [] });
    expect(await admin.query(api.websiteSettings.preview, {})).toMatchObject({ canChange: true, page: { bio: "Hello", homes: [] } });
  });

  it("the older website saves, which no screen uses now, still refuse everyone else and stay in their own workspace", async () => {
    const { t, orgA, orgB, agent, other } = await setup();
    await t.run((ctx) =>
      ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_viewer", role: "assistant", name: "Viewer", email: "v@example.test", createdAt: 1 }),
    );
    const viewer = t.withIdentity(makeIdentity("org_a", "user_viewer"));
    const saves = (as: typeof agent) => [
      () => as.mutation(api.websiteSettings.updateBranding, { agentBio: "Changed" }),
      () => as.mutation(api.websiteSettings.updateHomepage, { heroHeadline: "Changed" }),
      () => as.mutation(api.websiteSettings.toggleBlog, { enabled: true }),
    ];
    const before = await t.run((ctx) => ctx.db.get(orgA));
    for (const who of [viewer, agent, t as unknown as typeof agent]) for (const save of saves(who)) await expect(save()).rejects.toThrow();
    for (const save of saves(other)) await save();
    expect(await t.run((ctx) => ctx.db.get(orgA))).toEqual(before);
    expect(await t.run((ctx) => ctx.db.get(orgB))).toMatchObject({ agentBio: "Changed", heroHeadline: "Changed", blogEnabled: true });
  });

  it("nothing the website's saves write reaches someone who is not signed in", async () => {
    const { t, orgA, home, photo, style, owner } = await setup();
    await style({ brokerageName: "Sam's Workspace" });
    const id = await home();
    await photo(id, 10, "one");
    await owner.mutation(api.websiteSettings.saveWords, { bio: "Secret bio", quotes: [{ name: "Secret Dana", text: "Secret words" }] });
    await owner.mutation(api.websiteSettings.showHome, { propertyId: id, show: true });
    await owner.mutation(api.websiteSettings.confirmPhotos, { propertyId: id, upTo: 10 });
    await owner.mutation(api.websiteSettings.confirmBrokerage, { name: "Sam's Workspace" });
    const answers = [
      await t.query(api.portalData.getWebsiteSettings, { organizationId: orgA }),
      await t.query(api.subdomains.getBySubdomain, { subdomain: "a" }),
      await t.query(api.consent.publicDisclosure, { organizationId: orgA }),
    ];
    expect(answers.every(Boolean)).toBe(true);
    expect(JSON.stringify(answers)).not.toMatch(/Secret|agentBio|testimonials|websiteBrokerageOk|onWebsiteAt|websitePhotosOk|Palm Ave/);
  });

  it("every save of the same words has the same limits, and the page never holds more than fits whatever is stored", async () => {
    const { t, orgA, owner } = await setup();
    const long = "x".repeat(BIO_MAX + 1);
    const quotes = Array.from({ length: QUOTES_MAX + 1 }, () => ({ name: "D", text: "t" }));
    for (const save of [
      () => owner.mutation(api.websiteSettings.updateBranding, { agentBio: long }),
      () => owner.mutation(api.organizations.saveWebsiteContent, { bio: long }),
    ]) await expect(save()).rejects.toThrow("Keep the words about you");
    await expect(owner.mutation(api.websiteSettings.updateHomepage, { testimonials: quotes })).rejects.toThrow(`Keep it to ${QUOTES_MAX} quotes`);
    await expect(owner.mutation(api.websiteSettings.updateHomepage, { testimonials: [{ name: "", text: "t" }] })).rejects.toThrow("Add who said it");
    // Room round the words is not kept, however much of it there is.
    await owner.mutation(api.organizations.saveWebsiteContent, { bio: `Hello${" ".repeat(50_000)}` });
    expect((await t.run((ctx) => ctx.db.get(orgA)))?.agentBio).toBe("Hello");
    // Stored before there were limits: the last character that fits is half of one, so it is left out.
    await t.run((ctx) =>
      ctx.db.patch(orgA, { agentBio: `${"x".repeat(BIO_MAX - 1)}😀`, testimonials: quotes.map(() => ({ name: "n".repeat(5000), text: "t".repeat(20_000) })) }),
    );
    const { page } = await owner.query(api.websiteSettings.preview, {});
    expect(page.bio).toBe("x".repeat(BIO_MAX - 1));
    expect(page.quotes).toEqual(Array.from({ length: QUOTES_MAX }, () => ({ name: "n".repeat(QUOTE_NAME_MAX), text: "t".repeat(QUOTE_TEXT_MAX) })));
  });

  it("emptied boxes are saved as empty, and what does not fit is refused in plain words", async () => {
    const { owner } = await setup();
    const words = async () => {
      const { page } = await owner.query(api.websiteSettings.preview, {});
      return { bio: page.bio, quotes: page.quotes };
    };
    const save = (bio: string, quotes: { name: string; text: string }[]) => owner.mutation(api.websiteSettings.saveWords, { bio, quotes });
    await save("Hello", [{ name: "Dana", text: "Honest." }]);
    for (const [bio, quotes, why] of [
      ["x".repeat(BIO_MAX + 1), [], "Keep the words about you"],
      ["", [{ name: "Dana", text: "" }], "Add what they said"],
      ["", [{ name: "", text: "Honest." }], "Add who said it"],
      ["", Array.from({ length: QUOTES_MAX + 1 }, () => ({ name: "D", text: "t" })), `Keep it to ${QUOTES_MAX} quotes`],
    ] as const) {
      await expect(save(bio, [...quotes])).rejects.toThrow(why);
    }
    expect(await words()).toEqual({ bio: "Hello", quotes: [{ name: "Dana", text: "Honest." }] });
    await save(" ", []);
    expect(await words()).toEqual({ bio: null, quotes: [] });
  });
});

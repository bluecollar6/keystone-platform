
import { describe, it, expect } from "vitest";
import { api } from "../_generated/api";
import {
  createTestConvex,
  createTestOrg,
  createTestContact,
  makeIdentity,
} from "./helpers.test";

async function twoOrgs() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  return {
    t,
    orgA,
    orgB,
    asA: t.withIdentity(makeIdentity("org_a")),
    asB: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}

async function storeFile(t: ReturnType<typeof createTestConvex>, type: string, bytes = 10) {
  return await t.run(async (ctx) => {
    const storageId = await ctx.storage.store(new Blob([new Uint8Array(bytes)], { type }));
    // The real backend records the upload's Content-Type; convex-test does not,
    // so write it onto the stored file's row the way production would have.
    await (ctx.db as unknown as {
      patch: (id: string, value: { contentType: string }) => Promise<void>;
    }).patch(storageId, { contentType: type });
    return storageId;
  });
}

describe("properties: create, edit and list", () => {
  it("creates a property in the first stage and lists it with its next step", async () => {
    const { asA } = await twoOrgs();
    const id = await asA.mutation(api.properties.create, { address: "  12 Palm Way  ", city: "Cape Coral" });
    const list = await asA.query(api.properties.list, {});
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ _id: id, address: "12 Palm Way", stage: "prospect", photoCount: 0 });
    expect(list[0].nextStep?.key).toBe("seller_linked");
  });

  it("rejects a blank address and negative numbers", async () => {
    const { asA } = await twoOrgs();
    await expect(asA.mutation(api.properties.create, { address: "   " })).rejects.toThrow("address");
    await expect(
      asA.mutation(api.properties.create, { address: "https://www.zillow.com/homedetails/1-A-St/1_zpid/" }),
    ).rejects.toThrow("link");
    await expect(
      asA.mutation(api.properties.create, { address: "1 A St", listPrice: -5 }),
    ).rejects.toThrow("Price");
  });

  it("keeps the agent's word that copied listing photos are theirs: when, who and from where", async () => {
    const { t, orgA, asA, asB } = await twoOrgs();
    const before = Date.now();
    // A second agent in workspace A, not its owner.
    await t.run((ctx) => ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_sam", role: "agent", name: "Sam Carter", email: "sam@example.test", createdAt: Date.now(),
    }));
    const asSam = t.withIdentity(makeIdentity("org_a", "user_sam"));
    const link = "https://www.zillow.com/homedetails/1-A-St/1_zpid/#photos";
    const id = await asSam.mutation(api.properties.create, { address: "1 A St", photoRights: { source: ` ${link} ` } });

    // Stored with the id from the sign-in, never from what the browser sent.
    const stored = await t.run((ctx) => ctx.db.get(id));
    expect(stored?.photoRights).toEqual({
      at: expect.any(Number), clerkUserId: "user_sam", source: "https://www.zillow.com/homedetails/1-A-St/1_zpid/",
    });
    expect(stored!.photoRights!.at).toBeGreaterThanOrEqual(before);

    // The one who confirmed sees "you"; a teammate sees their name. The sign-in id never leaves the server.
    const mine = await asSam.query(api.properties.get, { id });
    expect(mine?.photoRights).toEqual({
      at: stored!.photoRights!.at, source: "https://www.zillow.com/homedetails/1-A-St/1_zpid/", byYou: true, by: "You",
    });
    const theirs = await asA.query(api.properties.get, { id });
    expect(theirs?.photoRights).toMatchObject({ byYou: false, by: "Sam Carter" });
    expect(JSON.stringify(mine)).not.toContain("user_sam");
    expect(JSON.stringify(theirs)).not.toContain("user_sam");

    // Confirmed by someone with no name on file (here the owner): "A teammate".
    for (const source of ["pasted page", "saved page"]) {
      const other = await asA.mutation(api.properties.create, { address: "2 B St", photoRights: { source } });
      expect((await asA.query(api.properties.get, { id: other }))?.photoRights).toMatchObject({ source, byYou: true, by: "You" });
      expect((await asSam.query(api.properties.get, { id: other }))?.photoRights).toMatchObject({ source, byYou: false, by: "A teammate" });
    }

    // Another workspace cannot read it.
    expect(await asB.query(api.properties.get, { id })).toBeNull();
    // Who confirmed cannot be sent in from the browser.
    await expect(asA.mutation(api.properties.create, {
      address: "3 C St", photoRights: { source: "pasted page", clerkUserId: "someone_else" } as never,
    })).rejects.toThrow();
  });

  it("keeps no record when the photos were not confirmed, and refuses a source that is not a page", async () => {
    const { t, asA } = await twoOrgs();
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    expect((await asA.query(api.properties.get, { id }))?.photoRights).toBeNull();
    expect((await t.run((ctx) => ctx.db.get(id)))?.photoRights).toBeUndefined();
    for (const source of ["javascript:alert(1)", "anything", "", `https://www.zillow.com/${"a".repeat(3000)}`, "https://user:pw@zillow.com/"]) {
      await expect(asA.mutation(api.properties.create, { address: "1 A St", photoRights: { source } })).rejects.toThrow(
        "Where the photos came from",
      );
    }
  });

  it("updates and clears fields, and refuses to set and clear the same one", async () => {
    const { asA } = await twoOrgs();
    const id = await asA.mutation(api.properties.create, { address: "1 A St", listPrice: 400000, beds: 3 });
    await asA.mutation(api.properties.update, { id, beds: 4, clearFields: ["listPrice"] });
    const got = await asA.query(api.properties.get, { id });
    expect(got?.property.beds).toBe(4);
    expect(got?.property.listPrice).toBeUndefined();
    await expect(
      asA.mutation(api.properties.update, { id, beds: 2, clearFields: ["beds"] }),
    ).rejects.toThrow("set and clear");
  });

  it("moves stage, and hides archived properties unless asked", async () => {
    const { asA } = await twoOrgs();
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    await asA.mutation(api.properties.setStage, { id, stage: "prep" });
    expect((await asA.query(api.properties.get, { id }))?.property.stage).toBe("prep");
    await asA.mutation(api.properties.setArchived, { id, archived: true });
    expect(await asA.query(api.properties.list, {})).toHaveLength(0);
    expect(await asA.query(api.properties.list, { includeArchived: true })).toHaveLength(1);
  });

  it("ticks manual steps only", async () => {
    const { asA } = await twoOrgs();
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    await asA.mutation(api.properties.setStepDone, { id, key: "agreement_signed", done: true });
    const got = await asA.query(api.properties.get, { id });
    expect(got?.steps.find((s) => s.key === "agreement_signed")?.done).toBe(true);
    await expect(
      asA.mutation(api.properties.setStepDone, { id, key: "seller_linked", done: true }),
    ).rejects.toThrow("on its own");
  });

  it("links a seller from the same organization and shows the name", async () => {
    const { t, asA, orgA } = await twoOrgs();
    const seller = await createTestContact(t, orgA, { primaryName: "Dana Seller" });
    const id = await asA.mutation(api.properties.create, { address: "1 A St", sellerContactId: seller });
    expect((await asA.query(api.properties.get, { id }))?.seller?.name).toBe("Dana Seller");
  });

  it("hands over the signed-in agent's own contact details for the flyer, never another workspace's", async () => {
    const { asA, asB } = await twoOrgs();
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    const mine = (await asA.query(api.properties.get, { id }))?.agent;
    // No saved profile yet: the sign-in's own name and email are used, and the workspace name as the brokerage.
    expect(mine).toMatchObject({ name: "Test User", email: "test@example.com", brokerageName: expect.any(String) });
    expect(await asB.query(api.properties.get, { id })).toBeNull();
  });
});

describe("properties: description", () => {
  it("saving a description clears any draft and completes the step", async () => {
    const { t, asA } = await twoOrgs();
    const id = await asA.mutation(api.properties.create, { address: "1 A St", stage: "prep" });
    await t.run(async (ctx) =>
      ctx.db.patch(id, {
        descriptionDraft: {
          headline: "Draft", description: "Draft body", sellingPoints: [], generatedAt: 1, model: "test",
        },
      }),
    );
    await asA.mutation(api.properties.saveDescription, {
      id, headline: "Light-filled ranch", description: "  Three bedrooms on a quiet street.  ",
      sellingPoints: ["  Pool ", "", "New roof"],
    });
    const got = await asA.query(api.properties.get, { id });
    expect(got?.property.description).toBe("Three bedrooms on a quiet street.");
    expect(got?.property.sellingPoints).toEqual(["Pool", "New roof"]);
    expect(got?.property.descriptionDraft).toBeUndefined();
    expect(got?.steps.find((s) => s.key === "description_approved")?.done).toBe(true);
  });
});

describe("properties: photos", () => {
  it("attaches images, rejects other files, and keeps counts right", async () => {
    const { t, asA } = await twoOrgs();
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    const image1 = await storeFile(t, "image/jpeg");
    const image2 = await storeFile(t, "image/png");
    const pdf = await storeFile(t, "application/pdf");
    const result = await asA.mutation(api.properties.addPhotos, {
      propertyId: id, storageIds: [image1, image2, pdf],
    });
    expect(result.added).toBe(2);
    expect(result.rejected).toEqual(["Only image files can be added"]);
    const got = await asA.query(api.properties.get, { id });
    expect(got?.photos.map((p) => p.position)).toEqual([0, 1]);
    expect(got?.property.photoCount).toBe(2);
    expect(got?.assistant.unreadPhotos).toBe(2);
    expect(got?.assistant.readEstimateUsd).toBe(0.08);
  });

  it("will not attach a file that is already attached to a property", async () => {
    const { t, asA, asB } = await twoOrgs();
    const a = await asA.mutation(api.properties.create, { address: "1 A St" });
    const b = await asB.mutation(api.properties.create, { address: "2 B St" });
    const image = await storeFile(t, "image/jpeg");
    await asA.mutation(api.properties.addPhotos, { propertyId: a, storageIds: [image] });
    const stolen = await asB.mutation(api.properties.addPhotos, { propertyId: b, storageIds: [image] });
    expect(stolen.added).toBe(0);
    // The original owner's photo is untouched.
    expect((await asA.query(api.properties.get, { id: a }))?.photos).toHaveLength(1);
  });

  it("will not take a file that belongs to anything else as a photo or its copy, and deletes none of them", async () => {
    const { t, orgA, orgB, asA, asB } = await twoOrgs();
    const mine = await asA.mutation(api.properties.create, { address: "1 A St" });
    const exists = async (id: string) =>
      (await t.run((ctx) => ctx.db.system.get("_storage", id as never))) !== null;

    // Workspace B's logo, its property's film and poster, and a deal document; workspace A's own logo.
    const theirLogo = await storeFile(t, "image/png");
    const myLogo = await storeFile(t, "image/png");
    const film = await storeFile(t, "video/mp4");
    const poster = await storeFile(t, "image/jpeg");
    const deal = await storeFile(t, "image/jpeg");
    const theirHouse = await asB.mutation(api.properties.create, { address: "2 B St" });
    const contactId = await createTestContact(t, orgB);
    await t.run(async (ctx) => {
      await ctx.db.insert("agentStyles", { organizationId: orgB, clerkUserId: "user_b", logoStorageId: theirLogo, updatedAt: 1 });
      await ctx.db.insert("agentStyles", { organizationId: orgA, clerkUserId: "user_test_default", logoStorageId: myLogo, updatedAt: 1 });
      await ctx.db.patch(theirHouse, {
        video: {
          slug: "b", state: "ready", phase: "making", run: 1, photosTotal: 1, photosSent: 1, photosAdded: 1, updatedAt: 1,
          filmStorageId: film, posterStorageId: poster,
        },
      } as never);
      const transactionId = await ctx.db.insert("transactions", {
        organizationId: orgB, contactId, propertyAddress: "2 B St", type: "seller", status: "active", createdAt: 1,
      } as never);
      await ctx.db.insert("transactionDocuments", {
        organizationId: orgB, transactionId, name: "Contract", url: "https://files.test/c", storageId: deal, category: "contract", uploadedAt: 1,
      });
    });

    const taken = [theirLogo, myLogo, film, poster, deal];
    const result = await asA.mutation(api.properties.addPhotos, { propertyId: mine, storageIds: taken });
    expect(result).toEqual({ added: 0, rejected: taken.map(() => "A file is already in use") });
    for (const id of taken) expect(await exists(id)).toBe(true);

    // Offered as the reduced copies of genuine new photos: the photos go in, the copies are left out and kept.
    const fresh = await Promise.all(taken.map(() => storeFile(t, "image/jpeg")));
    const withCopies = await asA.mutation(api.properties.addPhotos, { propertyId: mine, storageIds: fresh, smallStorageIds: taken });
    expect(withCopies).toEqual({ added: 5, rejected: [] });
    for (const id of taken) expect(await exists(id)).toBe(true);
    const photos = await t.run((ctx) =>
      ctx.db.query("propertyPhotos").withIndex("by_propertyId_and_position", (q) => q.eq("propertyId", mine)).collect(),
    );
    expect(photos.map((photo) => photo.smallStorageId)).toEqual(taken.map(() => undefined));
    // Nor can one photo of a call be another's reduced copy.
    const [one, two] = [await storeFile(t, "image/jpeg"), await storeFile(t, "image/jpeg")];
    await asA.mutation(api.properties.addPhotos, { propertyId: mine, storageIds: [one, two], smallStorageIds: [two, null] });
    expect(await exists(two)).toBe(true);
    const latest = await t.run((ctx) =>
      ctx.db.query("propertyPhotos").withIndex("by_storageId", (q) => q.eq("storageId", one)).unique(),
    );
    expect(latest?.smallStorageId).toBeUndefined();

    // A loose video (a phone reel cannot be looked up) is refused but never deleted; a genuine photo still goes in.
    const video = await storeFile(t, "video/mp4");
    const normal = await storeFile(t, "image/jpeg");
    const last = await asA.mutation(api.properties.addPhotos, { propertyId: mine, storageIds: [video, normal] });
    expect(last).toEqual({ added: 1, rejected: ["Only image files can be added"] });
    expect(await exists(video)).toBe(true);
    expect((await asA.query(api.properties.get, { id: mine }))?.property.photoCount).toBe(8);
  });

  it("reorders and removes photos", async () => {
    const { t, asA } = await twoOrgs();
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    const files = [await storeFile(t, "image/jpeg"), await storeFile(t, "image/jpeg")];
    await asA.mutation(api.properties.addPhotos, { propertyId: id, storageIds: files });
    const before = (await asA.query(api.properties.get, { id }))!.photos;
    await asA.mutation(api.properties.reorderPhotos, {
      propertyId: id, orderedIds: [before[1]._id, before[0]._id],
    });
    const after = (await asA.query(api.properties.get, { id }))!.photos;
    expect(after.map((p) => p._id)).toEqual([before[1]._id, before[0]._id]);
    await expect(
      asA.mutation(api.properties.reorderPhotos, { propertyId: id, orderedIds: [before[0]._id] }),
    ).rejects.toThrow("out of date");
    await asA.mutation(api.properties.removePhoto, { id: before[0]._id });
    const final = await asA.query(api.properties.get, { id });
    expect(final?.photos).toHaveLength(1);
    expect(final?.property.photoCount).toBe(1);
  });

  it("lets the agent correct a reading, but only once one exists", async () => {
    const { t, asA } = await twoOrgs();
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    await asA.mutation(api.properties.addPhotos, { propertyId: id, storageIds: [await storeFile(t, "image/jpeg")] });
    const photo = (await asA.query(api.properties.get, { id }))!.photos[0];
    await expect(
      asA.mutation(api.properties.editPhotoReading, { id: photo._id, roomType: "Kitchen" }),
    ).rejects.toThrow("not been read");
    await t.run(async (ctx) =>
      ctx.db.patch(photo._id, {
        reading: {
          roomType: "kitchn", isExterior: false, fixedFeatures: ["three windows"], materials: [],
          furniture: [], palette: [], light: "", exits: [], appeal: "hero",
          sceneDescription: "A kitchen.", model: "test", readAt: 1, costUsd: 0.04,
        },
      }),
    );
    await asA.mutation(api.properties.editPhotoReading, {
      id: photo._id, roomType: "Kitchen", fixedFeatures: ["two windows", " "],
    });
    const edited = (await asA.query(api.properties.get, { id }))!.photos[0];
    expect(edited.reading?.roomType).toBe("Kitchen");
    expect(edited.reading?.fixedFeatures).toEqual(["two windows"]);
    expect(edited.reading?.sceneDescription).toBe("A kitchen.");
    expect(edited.readingEditedAt).toBeDefined();
  });
});

describe("properties: Today list", () => {
  it("returns tasks due within a week and one next step per open property", async () => {
    const { t, asA, orgA } = await twoOrgs();
    const now = 1_800_000_000_000;
    const day = 24 * 60 * 60 * 1000;
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    await asA.mutation(api.properties.create, { address: "9 Archived Ct" }).then((archived) =>
      asA.mutation(api.properties.setArchived, { id: archived, archived: true }),
    );
    await t.run(async (ctx) => {
      const base = { organizationId: orgA, status: "pending" as const, createdAt: now };
      await ctx.db.insert("tasks", { ...base, title: "Late", dueDate: now - day, linkedPropertyId: id });
      await ctx.db.insert("tasks", { ...base, title: "Soon", dueDate: now + 2 * day });
      await ctx.db.insert("tasks", { ...base, title: "Far", dueDate: now + 30 * day });
      await ctx.db.insert("tasks", { ...base, title: "Done", dueDate: now, status: "completed" });
      await ctx.db.insert("tasks", { ...base, title: "No date" });
    });
    const today = await asA.query(api.properties.today, { now });
    expect(today.tasks.map((task) => task.title)).toEqual(["Late", "Soon"]);
    expect(today.tasks[0]).toMatchObject({ overdue: true, propertyAddress: "1 A St" });
    expect(today.propertySteps).toHaveLength(1);
    expect(today.propertySteps[0]).toMatchObject({ address: "1 A St", stageLabel: "Win the listing" });
    expect(today.propertyCount).toBe(1);
  });

  const NOW = 1_800_000_000_000;
  const DAY = 24 * 60 * 60 * 1000;
  type Setup = Awaited<ReturnType<typeof twoOrgs>>;
  /** The tasks as Today chose them before it read by due date: the first 1,000 added, then filtered and sorted. */
  const asBefore = ({ t, orgA }: Setup) =>
    t.run(async (ctx) => {
      const rows = await ctx.db.query("tasks").withIndex("by_organizationId", (q) => q.eq("organizationId", orgA)).take(1000);
      return rows
        .filter((row) => row.status !== "completed" && row.dueDate !== undefined && row.dueDate <= NOW + 7 * DAY)
        .sort((a, b) => (a.dueDate ?? 0) - (b.dueDate ?? 0))
        .slice(0, 25)
        .map((row) => row._id);
    });
  const asNow = async ({ asA }: Setup) => (await asA.query(api.properties.today, { now: NOW })).tasks.map((task) => task._id);

  it("chooses the same tasks in the same order as before it read by due date", async () => {
    const s = await twoOrgs();
    expect(await asNow(s)).toEqual(await asBefore(s));
    const statuses = ["pending", "in_progress", "completed"] as const;
    // Many share a due date, across both unfinished statuses; some are undated, right on the week's edge, or another
    // workspace's. Read again as the list grows, below and above the 25 shown.
    for (const [from, to] of [[0, 30], [30, 400]]) {
      await s.t.run(async (ctx) => {
        for (let n = from; n < to; n++) {
          const days = ((n * 7) % 23) - 10;
          await ctx.db.insert("tasks", {
            organizationId: n % 11 === 0 ? s.orgB : s.orgA,
            title: `${n}`,
            status: statuses[(n * 5) % 3],
            createdAt: NOW,
            ...(n % 6 === 0 ? {} : { dueDate: NOW + days * DAY + (n % 13 === 0 ? 1 : 0) }),
          });
        }
      });
      const chosen = await asNow(s);
      expect(chosen).toEqual(await asBefore(s));
      // Some, then more than can be shown: both the order and the cut are compared.
      if (from === 0) expect(chosen.length).toBeGreaterThan(5);
      else expect(chosen).toHaveLength(25);
    }
  });

  it("still finds what is due when more than 1,000 tasks were added before it", async () => {
    const s = await twoOrgs();
    await s.t.run(async (ctx) => {
      const base = { organizationId: s.orgA, createdAt: NOW };
      for (let n = 0; n < 1001; n++) {
        await ctx.db.insert("tasks", { ...base, title: `Old ${n}`, status: n % 2 ? "completed" : "pending", dueDate: n % 2 ? NOW - DAY : NOW + 60 * DAY });
      }
      await ctx.db.insert("tasks", { ...base, title: "Call Dana", status: "in_progress", dueDate: NOW });
    });
    expect(await asBefore(s)).toEqual([]);
    expect((await s.asA.query(api.properties.today, { now: NOW })).tasks.map((task) => task.title)).toEqual(["Call Dana"]);
  });
});

describe("properties: organization isolation", () => {
  it("Org B cannot read, change, or attach to Org A's property", async () => {
    const { t, asA, asB, orgB } = await twoOrgs();
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    await asA.mutation(api.properties.addPhotos, { propertyId: id, storageIds: [await storeFile(t, "image/jpeg")] });
    const photo = (await asA.query(api.properties.get, { id }))!.photos[0];

    expect(await asB.query(api.properties.get, { id })).toBeNull();
    expect(await asB.query(api.properties.list, {})).toHaveLength(0);
    expect((await asB.query(api.properties.today, { now: 0 })).propertySteps).toHaveLength(0);

    const denied = "Property not found";
    await expect(asB.mutation(api.properties.update, { id, beds: 9 })).rejects.toThrow(denied);
    await expect(asB.mutation(api.properties.setStage, { id, stage: "closed" })).rejects.toThrow(denied);
    await expect(asB.mutation(api.properties.setStepDone, { id, key: "agreement_signed", done: true })).rejects.toThrow(denied);
    await expect(asB.mutation(api.properties.setArchived, { id, archived: true })).rejects.toThrow(denied);
    await expect(asB.mutation(api.properties.saveDescription, { id, description: "x" })).rejects.toThrow(denied);
    await expect(asB.mutation(api.properties.discardDescriptionDraft, { id })).rejects.toThrow(denied);
    await expect(asB.mutation(api.properties.generatePhotoUploadUrl, { propertyId: id })).rejects.toThrow(denied);
    await expect(asB.mutation(api.properties.addPhotos, { propertyId: id, storageIds: [] })).rejects.toThrow(denied);
    await expect(asB.mutation(api.properties.reorderPhotos, { propertyId: id, orderedIds: [] })).rejects.toThrow(denied);
    await expect(asB.mutation(api.properties.removePhoto, { id: photo._id })).rejects.toThrow("Photo not found");
    await expect(asB.mutation(api.properties.editPhotoReading, { id: photo._id, caption: "x" })).rejects.toThrow("Photo not found");

    // Org A cannot link Org B's contact as its seller, and tasks cannot link across either.
    const foreign = await createTestContact(t, orgB, { primaryName: "Other Org" });
    await expect(asA.mutation(api.properties.update, { id, sellerContactId: foreign })).rejects.toThrow("Contact not found");
    await expect(
      asB.mutation(api.tasksCrud.create, { title: "Sneaky", linkedPropertyId: id }),
    ).rejects.toThrow("Linked record not found");
  });

  it("a read-only assistant cannot create or change properties", async () => {
    const { t, orgA, asA } = await twoOrgs();
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    await t.run(async (ctx) =>
      ctx.db.insert("users", {
        organizationId: orgA, clerkUserId: "user_assistant", role: "assistant",
        email: "assistant@example.com", name: "Assistant", createdAt: Date.now(),
      } as never),
    );
    const asAssistant = t.withIdentity(makeIdentity("org_a", "user_assistant"));
    expect(await asAssistant.query(api.properties.get, { id })).not.toBeNull();
    await expect(asAssistant.mutation(api.properties.create, { address: "2 B St" })).rejects.toThrow("but not change it");
    await expect(asAssistant.mutation(api.properties.setStage, { id, stage: "prep" })).rejects.toThrow("but not change it");
  });
});

describe("properties.list: the offers still standing on a Live house", () => {
  it("counts only offers not withdrawn, only on Live houses, and never another workspace's", async () => {
    const { t, orgA, orgB, asA, asB } = await twoOrgs();
    const theirs = await asB.mutation(api.properties.create, { address: "9 Their St" });
    const live = await asA.mutation(api.properties.create, { address: "1 Live St" });
    const prep = await asA.mutation(api.properties.create, { address: "2 Prep St" });
    const quiet = await asA.mutation(api.properties.create, { address: "3 Quiet St" });
    await t.run(async (ctx) => {
      await ctx.db.patch(live, { stage: "live" });
      await ctx.db.patch(quiet, { stage: "live" });
      await ctx.db.patch(prep, { stage: "prep" });
      const offer = (propertyId: typeof live, position: number, withdrawnAt?: number) =>
        ctx.db.insert("propertyOffers", {
          organizationId: orgA, propertyId, position, label: `Offer ${position}`, priceCents: 40_000_000,
          contingencies: { inspection: true, financing: true, appraisal: true, saleOfBuyersHome: false },
          createdAt: 1, updatedAt: 1, updatedBy: "user_test_default",
          ...(withdrawnAt ? { withdrawnAt } : {}),
        });
      await offer(live, 0);
      await offer(live, 1);
      await offer(live, 2, 5);
      // On a house that is not Live, offers are not shown.
      await offer(prep, 0);
      // Another workspace's house, Live with an offer, is not in this list at all.
      await ctx.db.patch(theirs, { stage: "live" });
      await ctx.db.insert("propertyOffers", {
        organizationId: orgB, propertyId: theirs, position: 0, label: "Theirs", priceCents: 1,
        contingencies: { inspection: false, financing: false, appraisal: false, saleOfBuyersHome: false },
        createdAt: 1, updatedAt: 1, updatedBy: "user_b",
      });
    });
    const rows = await asA.query(api.properties.list, {});
    const counts = Object.fromEntries(rows.map((row) => [row.address, row.openOffers]));
    expect(counts).toEqual({ "1 Live St": 2, "2 Prep St": null, "3 Quiet St": 0 });
  });
});

describe("properties.get: the small copies for the photo strip", () => {
  it("gives the small copy's address for the first 6 photos only, and none where a photo has no small copy", async () => {
    const { t, asA } = await twoOrgs();
    const id = await asA.mutation(api.properties.create, { address: "12 Palm Way" });
    const originals = [];
    const smalls = [];
    for (let at = 0; at < 8; at++) {
      originals.push(await storeFile(t, "image/jpeg"));
      // The third photo came in without a small copy.
      smalls.push(at === 2 ? null : await storeFile(t, "image/jpeg"));
    }
    expect(await asA.mutation(api.properties.addPhotos, { propertyId: id, storageIds: originals, smallStorageIds: smalls })).toEqual({
      added: 8,
      rejected: [],
    });
    const photos = (await asA.query(api.properties.get, { id }))!.photos;
    expect(photos.map((photo) => photo.smallUrl !== null)).toEqual([true, true, false, true, true, true, false, false]);
    expect(photos.every((photo) => photo.url !== null)).toBe(true);
  });
});

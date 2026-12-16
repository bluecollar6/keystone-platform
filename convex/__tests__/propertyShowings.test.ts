import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  FUTURE_DATE,
  SELLER_UPDATE_NOT_ADVICE,
  SHOWINGS_MAX,
  cleanShowing,
  dayAfter,
  formatShowingTime,
  sameShowing,
  sellerUpdate,
  sellerUpdateText,
  showingWords,
  sellerWords,
  type ShowingTerms,
} from "../lib/showings";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const now = Date.now();
  const [house, other] = await t.run(async (ctx) => {
    await ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_helper", role: "assistant", name: "Helper", email: "h@example.test", createdAt: 1,
    });
    const property = { address: "12 Palm Way", stage: "live", stageChangedAt: now, photoCount: 0, photosReadCount: 0, createdAt: now };
    return [
      await ctx.db.insert("properties", { organizationId: orgA, ...property } as never),
      await ctx.db.insert("properties", { organizationId: orgB, ...property, address: "9 Bay St" } as never),
    ] as Id<"properties">[];
  });
  return {
    t,
    house,
    other,
    owner: t.withIdentity(makeIdentity("org_a")),
    helper: t.withIdentity(makeIdentity("org_a", "user_helper")),
    stranger: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}

const showing = (date: string, time: string, extra: Partial<ShowingTerms> = {}): ShowingTerms => ({
  date,
  time,
  priceCameUp: false,
  conditionCameUp: false,
  followUp: false,
  ...extra,
});

describe("showings: the words", () => {
  it("say the agent's own choices plainly; the seller's line leaves off an interest nobody said", () => {
    expect(showingWords(showing("2026-12-02", "10:30"))).toBe("Interest not said");
    expect(showingWords(showing("2026-12-02", "10:30", { priceCameUp: true }))).toBe("Interest not said · Price came up");
    expect(sellerWords(showing("2026-12-02", "10:30"))).toBe("");
    expect(sellerWords(showing("2026-12-02", "10:30", { priceCameUp: true }))).toBe("Price came up");
    expect(sellerWords(showing("2026-12-02", "10:30", { interest: "interested", conditionCameUp: true }))).toBe("Interested · Condition came up");
    expect(showingWords(showing("2026-12-02", "10:30", { interest: "notInterested", priceCameUp: true }))).toBe("Not interested · Price came up");
    expect(showingWords(showing("2026-12-02", "10:30", { interest: "interested", conditionCameUp: true }))).toBe("Interested · Condition came up");
    expect(formatShowingTime("00:05")).toBe("12:05 AM");
    expect(formatShowingTime("12:00")).toBe("12:00 PM");
    expect(formatShowingTime("17:45")).toBe("5:45 PM");
    expect(dayAfter("2026-12-31")).toBe("2027-01-01");
  });

  it("the seller update: the number of showings, then each one oldest first, as written; nothing about who showed it", () => {
    const update = sellerUpdate("7 Egret Court", "2026-12-01", "2026-12-07", [
      showing("2026-12-05", "14:00", { interest: "interested", feedback: "Loved the lanai.", showingAgent: "Pat Jones", brokerage: "Gulf Realty", followUp: true }),
      showing("2026-12-02", "10:30", { interest: "notInterested", priceCameUp: true, feedback: "Felt priced above the street." }),
      showing("2026-12-03", "09:00"),
    ]);
    expect(update).toEqual({
      title: "Showings at 7 Egret Court, December 1, 2026 to December 7, 2026",
      count: "3 showings.",
      showings: [
        { when: "December 2, 2026, 10:30 AM", words: "Not interested · Price came up", feedback: "Felt priced above the street." },
        { when: "December 3, 2026, 9:00 AM", words: "", feedback: "No feedback written." },
        { when: "December 5, 2026, 2:00 PM", words: "Interested", feedback: "Loved the lanai." },
      ],
      notAdvice: SELLER_UPDATE_NOT_ADVICE,
    });
    const text = sellerUpdateText(update, "Prepared December 8, 2026, 1:33:07 PM", ["Sam Agent · Sample Realty", "239-555-0100"]);
    expect(text).toBe(
      [
        "Showings at 7 Egret Court, December 1, 2026 to December 7, 2026\nPrepared December 8, 2026, 1:33:07 PM",
        "3 showings.",
        "December 2, 2026, 10:30 AM\nNot interested · Price came up\nFelt priced above the street.",
        "December 3, 2026, 9:00 AM\nNo feedback written.",
        "December 5, 2026, 2:00 PM\nInterested\nLoved the lanai.",
        "This lists what showing agents told your agent, as written. It is not advice and does not value the house.",
        "Sam Agent · Sample Realty\n239-555-0100",
      ].join("\n\n"),
    );
    // No showing agent, brokerage, follow-up, tally or verdict.
    expect(text).not.toMatch(/Pat Jones|Gulf Realty|follow|Interested 1|came up in/i);
    expect(sellerUpdate("x", "2026-12-01", "2026-12-07", [showing("2026-12-02", "10:30")]).count).toBe("1 showing.");
    expect(sellerUpdate("x", "2026-12-01", "2026-12-07", []).count).toBe("No showings were logged from December 1, 2026 to December 7, 2026.");
    // Some left off: the count is still every showing in the dates, and says how many are listed.
    const one = [showing("2026-12-02", "10:30")];
    expect(sellerUpdate("x", "2026-12-01", "2026-12-07", [...one, ...one, ...one], 4).count).toBe("4 showings. 3 are listed below.");
    expect(sellerUpdate("x", "2026-12-01", "2026-12-07", one, 4).count).toBe("4 showings. 1 is listed below.");
    expect(sellerUpdate("x", "2026-12-01", "2026-12-07", [], 4).count).toBe("4 showings. None are listed below.");
    expect(sellerUpdate("x", "2026-12-01", "2026-12-07", [], 1).count).toBe("1 showing. None are listed below.");
    expect(sellerUpdate("x", "2026-12-01", "2026-12-07", [...one, ...one, ...one, ...one], 4).count).toBe("4 showings.");
  });

  it("keeps only what applies, trimmed, and compares field by field whatever the order", () => {
    expect(cleanShowing(showing("2026-12-02", "10:30", { feedback: "  Nice  ", showingAgent: " ", interest: undefined }))).toEqual(
      showing("2026-12-02", "10:30", { feedback: "Nice" }),
    );
    const typed = showing("2026-12-02", "10:30", { feedback: "Nice", interest: "interested" });
    const backend = { conditionCameUp: false, date: "2026-12-02", feedback: "Nice", followUp: false, interest: "interested" as const, priceCameUp: false, time: "10:30" };
    expect(sameShowing(typed, backend)).toBe(true);
    expect(sameShowing(typed, { ...backend, followUp: true })).toBe(false);
    expect(sameShowing(typed, { ...backend, interest: undefined })).toBe(false);
  });
});

describe("showings: saving and reading", () => {
  it("lists newest first by the date and time picked; same date and time, the one logged later first", async () => {
    const { owner, house } = await setup();
    for (const [date, time, feedback] of [
      ["2026-12-02", "10:30", "a"],
      ["2026-12-05", "09:00", "b"],
      ["2026-12-02", "16:00", "c"],
      ["2026-12-05", "09:00", "d"],
    ] as const) {
      await owner.mutation(api.propertyShowings.add, { propertyId: house, terms: showing(date, time, { feedback }) });
    }
    const list = await owner.query(api.propertyShowings.list, { propertyId: house });
    expect(list.map((row) => row.feedback)).toEqual(["d", "b", "c", "a"]);
  });

  it("an update replaces every detail (a cleared one is gone), and one made from an older copy is refused", async () => {
    const { owner, house } = await setup();
    const id = await owner.mutation(api.propertyShowings.add, {
      propertyId: house,
      terms: showing("2026-12-02", "10:30", { feedback: "Nice", showingAgent: "Pat", interest: "interested" }),
    });
    const [before] = await owner.query(api.propertyShowings.list, { propertyId: house });
    await owner.mutation(api.propertyShowings.update, { id, terms: showing("2026-12-02", "11:00"), basedOn: before.updatedAt });
    const [after] = await owner.query(api.propertyShowings.list, { propertyId: house });
    expect(after.time).toBe("11:00");
    expect(after.feedback).toBeUndefined();
    expect(after.showingAgent).toBeUndefined();
    expect(after.interest).toBeUndefined();
    expect(after.updatedAt).toBeGreaterThan(before.updatedAt);
    await expect(
      owner.mutation(api.propertyShowings.update, { id, terms: showing("2026-12-02", "12:00"), basedOn: before.updatedAt }),
    ).rejects.toThrow("This showing was just saved somewhere else. Your details are still on the screen: check them and save again.");
    // A change is checked as a new showing is.
    await expect(
      owner.mutation(api.propertyShowings.update, { id, terms: showing("2026-02-30", "11:00"), basedOn: after.updatedAt }),
    ).rejects.toThrow("Pick a real date.");
  });

  it("another workspace can do nothing with them", async () => {
    const { owner, stranger, house, other } = await setup();
    const id = await owner.mutation(api.propertyShowings.add, { propertyId: house, terms: showing("2026-12-02", "10:30") });
    await expect(stranger.query(api.propertyShowings.list, { propertyId: house })).rejects.toThrow("Property not found");
    await expect(stranger.query(api.propertyShowings.ids, { propertyId: house })).rejects.toThrow("Property not found");
    expect(await owner.query(api.propertyShowings.ids, { propertyId: house })).toEqual([id]);
    await expect(stranger.mutation(api.propertyShowings.add, { propertyId: house, terms: showing("2026-12-02", "10:30") })).rejects.toThrow(
      "Property not found",
    );
    await expect(stranger.mutation(api.propertyShowings.update, { id, terms: showing("2026-12-02", "10:30"), basedOn: 0 })).rejects.toThrow(
      "Showing not found",
    );
    await expect(stranger.mutation(api.propertyShowings.remove, { id })).rejects.toThrow("Showing not found");
    await expect(owner.query(api.propertyShowings.list, { propertyId: other })).rejects.toThrow("Property not found");
    expect(await owner.query(api.propertyShowings.list, { propertyId: house })).toHaveLength(1);
  });

  it("a member who may only view can read them but change nothing", async () => {
    const { owner, helper, house } = await setup();
    const id = await owner.mutation(api.propertyShowings.add, { propertyId: house, terms: showing("2026-12-02", "10:30") });
    expect(await helper.query(api.propertyShowings.list, { propertyId: house })).toHaveLength(1);
    await expect(helper.mutation(api.propertyShowings.add, { propertyId: house, terms: showing("2026-12-02", "10:30") })).rejects.toThrow(
      "but not change it",
    );
    await expect(helper.mutation(api.propertyShowings.update, { id, terms: showing("2026-12-02", "10:30"), basedOn: 0 })).rejects.toThrow(
      "but not change it",
    );
    await expect(helper.mutation(api.propertyShowings.remove, { id })).rejects.toThrow("but not change it");
  });

  it("refuses an unreal date or time, a date after tomorrow, long text, and the 301st showing", async () => {
    const { owner, house, t } = await setup();
    const add = (terms: ShowingTerms) => owner.mutation(api.propertyShowings.add, { propertyId: house, terms });
    await expect(add(showing("2026-02-30", "10:30"))).rejects.toThrow("Pick a real date.");
    await expect(add(showing("2026-12-02", "24:00"))).rejects.toThrow("Pick a real time.");
    await expect(add(showing("2026-12-02", "9:30"))).rejects.toThrow("Pick a real time.");
    const today = new Date().toISOString().slice(0, 10);
    // The server does not know the agent's time zone: tomorrow (its own) is allowed, the day after is not.
    await add(showing(dayAfter(today), "10:30"));
    await expect(add(showing(dayAfter(dayAfter(today)), "10:30"))).rejects.toThrow(FUTURE_DATE);
    await expect(add(showing("2026-12-02", "10:30", { feedback: "x".repeat(1001) }))).rejects.toThrow("at most 1000");
    await expect(add(showing("2026-12-02", "10:30", { showingAgent: "x".repeat(61) }))).rejects.toThrow("at most 60");
    await t.run(async (ctx) => {
      const property = (await ctx.db.get(house))!;
      for (let n = 1; n < SHOWINGS_MAX; n++) {
        await ctx.db.insert("propertyShowings", {
          organizationId: property.organizationId,
          propertyId: house,
          ...showing("2026-11-01", "10:00"),
          createdAt: n,
          updatedAt: n,
          updatedBy: "x",
        });
      }
    });
    await expect(add(showing("2026-12-02", "10:30"))).rejects.toThrow("A property holds up to 300 showings. Remove an old one to log another.");
  });

  it("leaving one off the seller update is saved on it, kept through an edit, refused from an older copy, a viewer or another workspace", async () => {
    const { owner, helper, stranger, house } = await setup();
    const id = await owner.mutation(api.propertyShowings.add, { propertyId: house, terms: showing("2026-12-02", "10:30", { feedback: "Nice" }) });
    const read = async () => (await owner.query(api.propertyShowings.list, { propertyId: house }))[0];
    const first = await read();
    expect(first.offSellerUpdate).toBeUndefined();
    await owner.mutation(api.propertyShowings.setOffSellerUpdate, { id, off: true, basedOn: first.updatedAt });
    const off = await read();
    expect(off.offSellerUpdate).toBe(true);
    expect(off.updatedAt).toBeGreaterThan(first.updatedAt);
    expect(off.feedback).toBe("Nice");
    // Seen by a teammate who may only view.
    expect((await helper.query(api.propertyShowings.list, { propertyId: house }))[0].offSellerUpdate).toBe(true);
    // An edit replaces the details, not this.
    await owner.mutation(api.propertyShowings.update, { id, terms: showing("2026-12-02", "11:00"), basedOn: off.updatedAt });
    const edited = await read();
    expect(edited.offSellerUpdate).toBe(true);
    expect(edited.feedback).toBeUndefined();
    await expect(owner.mutation(api.propertyShowings.setOffSellerUpdate, { id, off: false, basedOn: off.updatedAt })).rejects.toThrow(
      "This showing was just saved somewhere else.",
    );
    await expect(helper.mutation(api.propertyShowings.setOffSellerUpdate, { id, off: false, basedOn: edited.updatedAt })).rejects.toThrow("but not change it");
    await expect(stranger.mutation(api.propertyShowings.setOffSellerUpdate, { id, off: false, basedOn: edited.updatedAt })).rejects.toThrow(
      "Showing not found",
    );
    await owner.mutation(api.propertyShowings.setOffSellerUpdate, { id, off: false, basedOn: edited.updatedAt });
    expect((await read()).offSellerUpdate).toBeUndefined();
  });

  it("keep their property from being deleted until they are removed one by one; other properties keep theirs", async () => {
    const { owner, house, t } = await setup();
    const second = await t.run(async (ctx) => {
      const { _id, _creationTime, ...rest } = (await ctx.db.get(house))!;
      void [_id, _creationTime];
      return await ctx.db.insert("properties", { ...rest, address: "14 Palm Way" });
    });
    const first = await owner.mutation(api.propertyShowings.add, { propertyId: house, terms: showing("2026-12-02", "10:30") });
    const next = await owner.mutation(api.propertyShowings.add, { propertyId: house, terms: showing("2026-12-03", "10:30") });
    await owner.mutation(api.propertyShowings.add, { propertyId: second, terms: showing("2026-12-02", "10:30") });
    await expect(owner.mutation(api.propertyRemove.remove, { id: house })).rejects.toThrow("This house has 2 showings, so it is kept");
    expect((await t.run((ctx) => ctx.db.query("propertyShowings").collect())).length).toBe(3);
    await owner.mutation(api.propertyShowings.remove, { id: first });
    await owner.mutation(api.propertyShowings.remove, { id: next });
    expect(await owner.mutation(api.propertyRemove.remove, { id: house })).toEqual({ ok: true });
    const left = await t.run((ctx) => ctx.db.query("propertyShowings").collect());
    expect(left.map((row) => row.propertyId)).toEqual([second]);
  });
});

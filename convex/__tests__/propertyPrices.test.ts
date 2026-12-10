import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  PRICE_CHANGES_MAX,
  bigChangeQuestion,
  centsOf,
  netSheetEarlier,
  raiseQuestion,
  changeProblem,
  changeWords,
  earlierPricesIn,
  formatPriceCents,
  parseNewPrice,
  reminderWords,
  remindersFor,
  showingsPriceLine,
  stillShowsWords,
  whatStillShows,
} from "../lib/priceChange";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

const D = (dollars: number) => dollars * 100;

async function setup(extra: Record<string, unknown> = {}) {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const now = Date.now();
  const [house, other] = await t.run(async (ctx) => {
    await ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_test_default", role: "owner", name: "Sam Agent", email: "s@example.test", createdAt: 1,
    });
    await ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_helper", role: "assistant", name: "Helper", email: "h@example.test", createdAt: 1,
    });
    const property = { address: "31 Sandpiper Ln", stage: "live", stageChangedAt: now, photoCount: 0, photosReadCount: 0, createdAt: now, listPrice: 489000 };
    return [
      await ctx.db.insert("properties", { organizationId: orgA, ...property, ...extra } as never),
      await ctx.db.insert("properties", { organizationId: orgB, ...property, address: "9 Bay St" } as never),
    ] as Id<"properties">[];
  });
  return {
    t,
    orgA,
    house,
    other,
    owner: t.withIdentity(makeIdentity("org_a")),
    helper: t.withIdentity(makeIdentity("org_a", "user_helper")),
    stranger: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}

describe("price change: typing it", () => {
  it("reads whole dollars as typed, and says plainly what it cannot take", () => {
    expect(parseNewPrice("475000")).toEqual({ cents: D(475_000) });
    expect(parseNewPrice(" $475,000 ")).toEqual({ cents: D(475_000) });
    expect(parseNewPrice("475000.00")).toEqual({ cents: D(475_000) });
    expect(parseNewPrice("")).toEqual({ problem: "Type the new price." });
    expect(parseNewPrice("475k")).toEqual({ problem: "Type the whole number, for example 475000, not 475k." });
    expect(parseNewPrice("$1.2m")).toEqual({ problem: "Type the whole number, for example 475000, not 475k." });
    expect(parseNewPrice("475000.50")).toEqual({ problem: "Type whole dollars only, without cents." });
    expect(parseNewPrice("about 475000")).toEqual({ problem: "Type the price in numbers only, for example 475000 or $475,000." });
    expect(parseNewPrice("47,50,00")).toEqual({ problem: "Type the price in numbers only, for example 475000 or $475,000." });
    expect(parseNewPrice("0")).toEqual({ problem: "The price must be at least $1." });
    expect(parseNewPrice("1000000000")).toEqual({ problem: "The price can be at most $999,999,999." });
    expect(parseNewPrice("999999999")).toEqual({ cents: D(999_999_999) });
  });

  it("M2: 475.000 is refused, not read as $475; full-width digits and one closing point are fine", () => {
    const point = { problem: "Use a comma or nothing between thousands: 475,000 or 475000." };
    expect(parseNewPrice("475.000")).toEqual(point);
    expect(parseNewPrice("1.250.000")).toEqual(point);
    expect(parseNewPrice("$475.000")).toEqual(point);
    expect(parseNewPrice("475.00")).toEqual({ cents: D(475) });
    expect(parseNewPrice("４７５０００")).toEqual({ cents: D(475_000) });
    expect(parseNewPrice("475000.")).toEqual({ cents: D(475_000) });
    expect(parseNewPrice("475,000.")).toEqual({ cents: D(475_000) });
    expect(parseNewPrice("475000..")).toEqual({ problem: "Type the price in numbers only, for example 475000 or $475,000." });
  });

  it("M2: a change of more than a quarter either way is asked about first", () => {
    expect(bigChangeQuestion(D(489_000), D(475))).toBe("That is 99.9% less than the price now ($489,000). Change it to $475?");
    expect(bigChangeQuestion(D(489_000), D(4_750_000))).toBe("That is 871.4% more than the price now ($489,000). Change it to $4,750,000?");
    expect(bigChangeQuestion(D(400_000), D(300_000))).toBeNull();
    // W4: any raise is asked about, in its own words; a cut within a quarter is not.
    expect(raiseQuestion(D(465_000), D(475_000))).toBe("That is higher than the price now ($465,000). Raise it to $475,000?");
    expect(raiseQuestion(D(465_000), D(465_000) + 1)).toBe("That is higher than the price now ($465,000). Raise it to $465,000.01?");
    expect(raiseQuestion(D(475_000), D(465_000))).toBeNull();
    expect(bigChangeQuestion(D(400_000), D(299_000))).toBe("That is 25.3% less than the price now ($400,000). Change it to $299,000?");
    expect(bigChangeQuestion(D(489_000), D(475_000))).toBeNull();
    // Always one decimal, as agreed: just over a quarter reads "25.0%".
    expect(bigChangeQuestion(D(400_000), D(500_000) + 1_600)).toBe("That is 25.0% more than the price now ($400,000). Change it to $500,016?");
    expect(bigChangeQuestion(D(400_000), D(200_000))).toBe("That is 50.0% less than the price now ($400,000). Change it to $200,000?");
  });

  it("refuses the same price and a first price; a higher price is a change too", () => {
    expect(changeProblem(D(489_000), D(489_000))).toBe("That is already the price.");
    expect(changeProblem(null, D(475_000))).toBe("Add the price in Property info first. A first price is not a change.");
    expect(changeProblem(D(489_000), 47_500_050)).toBe("Type whole dollars only, without cents.");
    expect(changeProblem(D(489_000), 0)).toBe("Type a price from $1 to $999,999,999.");
    expect(changeProblem(D(489_000), D(499_000))).toBeNull();
    expect(changeWords(D(489_000), D(475_000))).toBe("$475,000, down from $489,000");
    expect(changeWords(D(475_000), D(499_000))).toBe("$499,000, up from $475,000");
  });

  it("nit: a price typed with cents in Property info is shown with its cents", () => {
    expect(formatPriceCents(centsOf(489000.5))).toBe("$489,000.50");
    expect(changeWords(centsOf(489000.5), D(475_000))).toBe("$475,000, down from $489,000.50");
  });

  it("the showings line is factual, and absent with no showings", () => {
    expect(showingsPriceLine(0, 0)).toBeNull();
    expect(showingsPriceLine(9, 4)).toBe("Price came up in 4 of the 9 showings logged.");
    expect(showingsPriceLine(9, 0)).toBe("Price came up in 0 of the 9 showings logged.");
    expect(showingsPriceLine(1, 1)).toBe("Price came up in the 1 showing logged.");
    expect(showingsPriceLine(1, 0)).toBe("Price did not come up in the 1 showing logged.");
  });
});

describe("price change: what counts as an earlier price", () => {
  const found = (now: number, recorded: number[], text: string) => earlierPricesIn([text], recorded.map(D), D(now));

  it("M1: a small cut is still found: only a recorded price counts, never a tolerance", () => {
    expect(found(487_000, [489_000, 487_000], "Offered at $489,000.")).toEqual(["$489,000"]);
    expect(found(1_245_000, [1_250_000, 1_245_000], "Offered at $1,250,000.")).toEqual(["$1,250,000"]);
    expect(found(497_500, [500_000, 497_500], "Offered at $500,000.")).toEqual(["$500,000"]);
    expect(found(497_000, [500_000, 497_000], "Offered at $500,000.")).toEqual(["$500,000"]);
  });

  it("M1: the forms it is written in, each at its own precision", () => {
    const was = [489_000, 475_000];
    expect(found(475_000, was, "Just $489k!")).toEqual(["$489k"]);
    expect(found(475_000, was, "Just $489K!")).toEqual(["$489K"]);
    expect(found(475_000, was, "Offered at 489,000.")).toEqual(["489,000"]);
    expect(found(475_000, was, "Only 489k")).toEqual(["489k"]);
    expect(found(475_000, was, "four eighty-nine")).toEqual([]);
    // "$1.2M" is a recorded 1,200,000 or one that rounds to it, unless the price now rounds to it too.
    expect(found(1_100_000, [1_195_000, 1_100_000], "Offered at $1.2 million")).toEqual(["$1.2 million"]);
    expect(found(1_195_000, [1_250_000, 1_195_000], "Offered at $1.2 million")).toEqual([]);
    // $1,150,000 is "$1.2M" when written to the hundred thousand, so the words say the price now.
    expect(found(1_150_000, [1_200_000, 1_150_000], "Offered at $1.2M")).toEqual([]);
    expect(found(1_100_000, [1_200_000, 1_100_000], "Offered at $1.2M")).toEqual(["$1.2M"]);
    expect(found(1_100_000, [1_260_000, 1_100_000], "Offered at $1.2M")).toEqual([]);
  });

  it("S1(b): figures that were never a price of this property are left alone", () => {
    const was = [489_000, 475_000];
    for (const text of [
      "Over $75,000 in upgrades.",
      "$20,000 in upgrades.",
      "Last sold for $350,000 in 2019.",
      "HOA $450/month, taxes $6,512.",
      "Call 239-555-0100.",
      "2,150 sq ft, built in 2004.",
      "Now $475,000.00",
      "Now $475,000.50",
    ]) {
      expect(found(475_000, was, text), text).toEqual([]);
    }
  });

  it("S1(a): a figure the words give as the old price is not called out", () => {
    const was = [489_000, 475_000];
    expect(found(475_000, was, "Price improved! Now $475,000, down from $489,000.")).toEqual([]);
    for (const lead of ["from", "was", "up from", "reduced from", "originally", "previously", "Was:"]) {
      expect(found(475_000, was, `Now $475,000, ${lead} $489,000.`), lead).toEqual([]);
    }
    expect(found(475_000, was, "Was $489,000. Still $489,000 on the sign.")).toEqual(["$489,000"]);
  });

  it("nit: a pasted figure with non-breaking spaces or a line break after the $ is read, and quoted tidily", () => {
    const was = [489_000, 475_000];
    expect(found(475_000, was, "Offered at $489\u00a0000.")).toEqual(["$489,000"]);
    expect(found(475_000, was, "Offered at $489\u202f000.")).toEqual(["$489,000"]);
    expect(found(475_000, was, "Offered at 489\u00a0000.")).toEqual(["489,000"]);
    expect(found(475_000, was, "Offered at $\n489,000.")).toEqual(["$489,000"]);
    expect(found(475_000, was, "Offered at $ \n489,000.")).toEqual(["$489,000"]);
    expect(found(475_000, was, "Offered at $ 489,000.")).toEqual(["$489,000"]);
    // An ordinary space is not a thousands mark: "489 000" stays two numbers, neither of them a price.
    expect(found(475_000, was, "Offered at 489 000.")).toEqual([]);
    // Accepted limit: written the European way, "$489.000" is not read as a price.
    expect(found(475_000, was, "Offered at $489.000.")).toEqual([]);
  });

  it("every price on record counts, not only the last one; with nothing on record nothing does", () => {
    expect(found(469_000, [489_000, 475_000, 475_000, 469_000], "First $489,000, then $475k.")).toEqual(["$489,000", "$475k"]);
    expect(found(475_000, [], "Offered at $489,000.")).toEqual([]);
  });

  it("nit: a price now with cents (489000.12) is compared in whole dollars", () => {
    expect(earlierPricesIn(["Offered at $499,000."], [D(499_000), centsOf(489000.12)], centsOf(489000.12))).toEqual(["$499,000"]);
    expect(earlierPricesIn(["Offered at $489,000."], [D(499_000), centsOf(489000.12)], centsOf(489000.12))).toEqual([]);
  });
});

describe("price change: the lines", () => {
  const recorded = [D(489_000), D(475_000)];

  it("names each piece reachable on Live that still says an earlier price; others are a reminder instead", () => {
    const lines = whatStillShows({
      currentCents: D(475_000),
      recordedCents: recorded,
      listing: { headline: "Canal home", description: "Offered at $489,000.", sellingPoints: ["Pool", "Was $489,000, now less"] },
      flyerWords: { description: "Our own flyer words, no price." },
      posts: [
        { occasion: "just_listed", platform: "facebook", text: "Just listed at $489,000!" },
        { occasion: "price_change", platform: "instagram", text: "Now $475,000, was $489,000." },
        { occasion: "open_house", platform: "short", text: "Open Saturday. $489k" },
      ],
      priceNotes: [{ note: "Now $489,000", where: ["social", "pictures"] }],
    });
    expect(lines).toEqual([
      { kind: "description", found: ["$489,000"], parts: [{ part: "description", found: ["$489,000"] }] },
      { kind: "post", occasion: "open_house", platform: "short", found: ["$489k"] },
      { kind: "priceNote", found: ["$489,000"], where: ["social", "pictures"] },
    ]);
    expect(stillShowsWords(lines[0], D(475_000)).text).toBe("Your listing description says $489,000. The price is now $475,000.");
    expect(stillShowsWords(lines[0], D(475_000), true).text).toBe(
      "Your listing description says $489,000. The price is now $475,000. The flyer prints these words too.",
    );
    expect(stillShowsWords(lines[1], D(475_000))).toEqual({
      text: "Your Open house short post says $489k. The price is now $475,000. To write a new Price change post there, type “Now $475,000” as the new price: writing it costs about 4 cents, shown on its button.",
      link: "Open Social posts",
      tool: "social",
    });
    expect(stillShowsWords(lines[2], D(475_000)).text).toBe(
      "The new price typed for your Price change posts says $489,000, and Social posts and Picture posts fill in their new-price boxes from it. Change it to $475,000 before you write or make a new one.",
    );
    expect(stillShowsWords({ kind: "priceNote", found: ["$489,000"], where: ["pictures"] }, D(475_000)).text).toMatch(
      /, and Picture posts fills in its new-price line from it\./,
    );
    expect(stillShowsWords({ kind: "flyerWords", found: ["$489,000", "$499k"] }, D(475_000)).text).toBe(
      "The flyer's own words say $489,000 and $499k. The price is now $475,000.",
    );
  });

  it("reminders: the flyer and the MLS always, pictures, reels and older posts only where they could show a price", () => {
    expect(remindersFor({ picturesShowPrice: false, photoCount: 3, reelCount: 0, otherOccasions: [] })).toEqual(["flyer", "mls"]);
    expect(remindersFor({ picturesShowPrice: true, photoCount: 0, reelCount: 0, otherOccasions: [] })).toEqual(["flyer", "mls"]);
    expect(remindersFor({ picturesShowPrice: true, photoCount: 3, reelCount: 1, otherOccasions: ["just_listed"] })).toEqual([
      "flyer", "pictures", "reels", "otherPosts", "mls",
    ]);
    const input = { currentCents: D(475_000), flyerShowsPrice: true, otherPosts: [{ occasion: "just_listed" as const, found: ["$489,000"] }] };
    expect(reminderWords("flyer", input).text).toBe(
      "A flyer with the price on it, downloaded or printed before the price changed to $475,000, shows an older price. The flyer here shows $475,000: download it again for anything you hand out.",
    );
    expect(reminderWords("flyer", { ...input, flyerShowsPrice: false }).text).toBe(
      "A flyer downloaded or printed before the price changed may show an older price. The flyer here does not show the price now.",
    );
    expect(reminderWords("pictures", input).text).toBe(
      "A picture post with the price on it, made before the price changed, shows an older price. Make it again in Picture posts: choose Price change and type the new price.",
    );
    expect(reminderWords("otherPosts", input)).toEqual({
      text: "Posts written before the change (Just listed) say $489,000. They are not shown on Live: if you post one again, change the price in it first.",
      link: null,
      tool: null,
    });
    expect(reminderWords("otherPosts", { ...input, otherPosts: [{ occasion: "just_listed", found: ["$489,000", "$475k"] }] }).text).toMatch(/^Posts written before the change \(Just listed\) say \$489,000 and \$475k\. /);
    expect(reminderWords("otherPosts", { ...input, otherPosts: [{ occasion: "just_listed", found: [] }] }).text).toBe(
      "Posts written before the change (Just listed) may show an earlier price. They are not shown on Live: if you post one again, check the price in it first.",
    );
    // W7: with several occasions, a figure is named only for the occasion whose posts hold it.
    expect(
      reminderWords("otherPosts", {
        ...input,
        otherPosts: [
          { occasion: "just_listed", found: ["$489,000"] },
          { occasion: "under_contract", found: [] },
          { occasion: "sold", found: [] },
        ],
      }).text,
    ).toBe(
      "Posts written before the change are not shown on Live. The Just listed posts say $489,000; the Under contract and Sold posts may show an earlier price. If you post one again, check the price in it first.",
    );
    expect(
      reminderWords("otherPosts", {
        ...input,
        otherPosts: [
          { occasion: "just_listed", found: ["$489,000"] },
          { occasion: "under_contract", found: ["$475k"] },
        ],
      }).text,
    ).toBe(
      "Posts written before the change are not shown on Live. The Just listed posts say $489,000; the Under contract posts say $475k. If you post one again, change the price in it first.",
    );
    expect(reminderWords("mls", input)).toEqual({
      text: "Change the price to $475,000 in the MLS yourself. The sites that show your listing take it from there.",
      link: null,
      tool: null,
    });
  });
});

describe("price change: the seller net sheet", () => {
  it("W3: only an exact earlier recorded price, to the cent, quoted as the sheet has it, and never the price now", () => {
    const recorded = [D(489_000), D(475_000), D(465_000), D(479_000) + 50];
    expect(netSheetEarlier(D(475_000), recorded, D(465_000))).toBe("$475,000");
    // Nit (c): a different amount is not rounded into a match.
    expect(netSheetEarlier(D(475_000) + 40, recorded, D(465_000))).toBeNull();
    expect(netSheetEarlier(D(479_000) + 50, recorded, D(465_000))).toBe("$479,000.50");
    expect(netSheetEarlier(D(474_999), recorded, D(465_000))).toBeNull();
    expect(netSheetEarlier(D(465_000), recorded, D(465_000))).toBeNull();
    expect(netSheetEarlier(null, recorded, D(465_000))).toBeNull();
    expect(netSheetEarlier(undefined, recorded, D(465_000))).toBeNull();
    expect(stillShowsWords({ kind: "netSheet", found: ["$475,000"] }, D(465_000))).toEqual({
      text: "Your seller net sheet is worked out at $475,000. The price is now $465,000. If you gave the seller a net sheet PDF, it shows the old figure too.",
      link: "Open the net sheet",
      tool: "netSheet",
    });
  });
});

describe("price change: on a property", () => {
  it("changes the price and keeps the old one with when and who, newest first", async () => {
    const { t, owner, helper, house } = await setup();
    await owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(475_000), basedOn: 489000 });
    expect((await t.run((ctx) => ctx.db.get(house)))?.listPrice).toBe(475000);
    await owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(479_000), basedOn: 475000 });
    const seen = await helper.query(api.propertyPrices.history, { propertyId: house });
    expect(seen.priceCents).toBe(D(479_000));
    expect(seen.untracked).toBe(false);
    expect(seen.cleared).toBe(false);
    expect(seen.changes.map((row) => [row.fromCents, row.toCents, row.byName, row.recordedAfterwards, row.doneItems])).toEqual([
      [D(475_000), D(479_000), "Sam Agent", false, []],
      [D(489_000), D(475_000), "Sam Agent", false, []],
    ]);
    expect(seen.changes[0].at).toBeGreaterThan(seen.changes[1].at);
  });

  it("refuses the same price, a stale price on screen, a stage other than Live, a viewer and another workspace", async () => {
    const { t, owner, helper, stranger, house } = await setup();
    await expect(owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(489_000), basedOn: 489000 })).rejects.toThrow(
      "That is already the price.",
    );
    await expect(owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: 47_500_050, basedOn: 489000 })).rejects.toThrow(
      "Type whole dollars only",
    );
    await expect(owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(475_000), basedOn: 499000 })).rejects.toThrow(
      "The price was changed somewhere else to $489,000 while you were typing. Look at it, then try again.",
    );
    await expect(helper.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(475_000), basedOn: 489000 })).rejects.toThrow("but not change it");
    await expect(stranger.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(475_000), basedOn: 489000 })).rejects.toThrow(
      "Property not found",
    );
    for (const name of ["history", "remake", "showingsFact"] as const) {
      await expect(stranger.query(api.propertyPrices[name], { propertyId: house })).rejects.toThrow("Property not found");
    }
    await t.run((ctx) => ctx.db.patch(house, { stage: "marketing" }));
    await expect(owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(475_000), basedOn: 489000 })).rejects.toThrow(
      "A new price is recorded on a Live property only.",
    );
    await t.run((ctx) => ctx.db.patch(house, { stage: "live", listPrice: undefined }));
    await expect(owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(475_000), basedOn: 489000 })).rejects.toThrow(
      "The price was cleared somewhere else",
    );
    expect(await t.run((ctx) => ctx.db.query("propertyPriceChanges").collect())).toEqual([]);
  });

  it("a price changed in Property info shows as not recorded; adding it writes a row marked as recorded afterwards", async () => {
    const { t, owner, helper, house } = await setup();
    await owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(475_000), basedOn: 489000 });
    await t.run((ctx) => ctx.db.patch(house, { listPrice: 469000 }));
    expect((await owner.query(api.propertyPrices.history, { propertyId: house })).untracked).toBe(true);
    await expect(helper.mutation(api.propertyPrices.addToHistory, { propertyId: house, basedOn: 469000 })).rejects.toThrow("but not change it");
    await expect(owner.mutation(api.propertyPrices.addToHistory, { propertyId: house, basedOn: 475000 })).rejects.toThrow(
      "The price was changed somewhere else to $469,000",
    );
    await owner.mutation(api.propertyPrices.addToHistory, { propertyId: house, basedOn: 469000 });
    const after = await owner.query(api.propertyPrices.history, { propertyId: house });
    expect(after.untracked).toBe(false);
    expect(after.changes[0]).toMatchObject({ fromCents: D(475_000), toCents: D(469_000), recordedAfterwards: true, byName: "Sam Agent" });
    await expect(owner.mutation(api.propertyPrices.addToHistory, { propertyId: house, basedOn: 469000 })).rejects.toThrow(
      "This price is already in the history.",
    );
  });

  it("nit: a price removed in Property info after a change is said so; with no change on record there is nothing to add to", async () => {
    const { t, owner, house } = await setup();
    expect(await owner.query(api.propertyPrices.history, { propertyId: house })).toMatchObject({ untracked: false, cleared: false });
    await expect(owner.mutation(api.propertyPrices.addToHistory, { propertyId: house, basedOn: 489000 })).rejects.toThrow(
      "There is no earlier price on record to start from.",
    );
    await owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(475_000), basedOn: 489000 });
    await t.run((ctx) => ctx.db.patch(house, { listPrice: undefined }));
    expect(await owner.query(api.propertyPrices.history, { propertyId: house })).toMatchObject({ priceCents: null, untracked: false, cleared: true });
  });

  it("E-d: a new price saved in Property info on Live goes in the history as the New price tool writes it", async () => {
    const { owner, helper, house } = await setup();
    await owner.mutation(api.properties.update, { id: house, listPrice: 475000 });
    let seen = await helper.query(api.propertyPrices.history, { propertyId: house });
    expect(seen).toMatchObject({ priceCents: D(475_000), untracked: false, cleared: false });
    expect(seen.changes.map((row) => [row.fromCents, row.toCents, row.byName, row.recordedAfterwards])).toEqual([[D(489_000), D(475_000), "Sam Agent", false]]);
    // After a change from the New price tool too, newest first; a price with cents is kept to the cent.
    await owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(470_000), basedOn: 475000 });
    await owner.mutation(api.properties.update, { id: house, listPrice: 469999.5 });
    seen = await owner.query(api.propertyPrices.history, { propertyId: house });
    expect(seen.changes.map((row) => [row.fromCents, row.toCents])).toEqual([
      [D(470_000), 46_999_950],
      [D(475_000), D(470_000)],
      [D(489_000), D(475_000)],
    ]);
    expect(seen.changes[0].at).toBeGreaterThan(seen.changes[1].at);
    expect(seen.untracked).toBe(false);
  });

  it("E-d: Property info writes no row for other details, the same price, a cleared price, a first price, another stage, or at the most rows", async () => {
    const { t, owner, house } = await setup();
    const rows = () => t.run((ctx) => ctx.db.query("propertyPriceChanges").collect());
    await owner.mutation(api.properties.update, { id: house, beds: 3 });
    await owner.mutation(api.properties.update, { id: house, listPrice: 489000 });
    await owner.mutation(api.properties.update, { id: house, clearFields: ["listPrice"] });
    expect(await rows()).toEqual([]);
    // A first price is not a change.
    await owner.mutation(api.properties.update, { id: house, listPrice: 489000 });
    expect(await rows()).toEqual([]);
    await t.run((ctx) => ctx.db.patch(house, { stage: "marketing" }));
    await owner.mutation(api.properties.update, { id: house, listPrice: 479000 });
    expect(await rows()).toEqual([]);
    // At the most rows the save still goes through; the history then says it was changed in Property info.
    await t.run(async (ctx) => {
      await ctx.db.patch(house, { stage: "live" });
      const property = (await ctx.db.get(house))!;
      for (let at = 1; at <= PRICE_CHANGES_MAX; at++) {
        await ctx.db.insert("propertyPriceChanges", {
          organizationId: property.organizationId, propertyId: house, fromCents: D(479_000), toCents: D(479_000), at, by: "user_test_default",
        });
      }
    });
    await owner.mutation(api.properties.update, { id: house, listPrice: 469000 });
    expect(await rows()).toHaveLength(PRICE_CHANGES_MAX);
    expect((await t.run((ctx) => ctx.db.get(house)))?.listPrice).toBe(469000);
    expect((await owner.query(api.propertyPrices.history, { propertyId: house })).untracked).toBe(true);
  });

  it("S1(c): nothing to remake until a change is on record, and only on Live", async () => {
    const { t, owner, house } = await setup({ description: "Offered at $489,000." });
    expect(await owner.query(api.propertyPrices.remake, { propertyId: house })).toBeNull();
    await t.run((ctx) => ctx.db.patch(house, { listPrice: 475000 }));
    expect(await owner.query(api.propertyPrices.remake, { propertyId: house })).toBeNull();
    await t.run((ctx) => ctx.db.patch(house, { listPrice: 489000 }));
    await owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(475_000), basedOn: 489000 });
    expect((await owner.query(api.propertyPrices.remake, { propertyId: house }))?.stillShows).toHaveLength(1);
    await t.run((ctx) => ctx.db.patch(house, { stage: "under_contract" }));
    expect(await owner.query(api.propertyPrices.remake, { propertyId: house })).toBeNull();
  });

  it("S1(d): names the saved words reachable on Live; posts Live does not show become one reminder", async () => {
    const { t, owner, orgA, house } = await setup({
      description: "Offered at $489,000.",
      flyer: { headline: "Canal pool home at $489,000", updatedAt: 1, show: { price: false } },
      photoCount: 4,
      socialPosts: { occasion: "price_change", note: "Now $489,000", facebook: "New price $489,000", instagram: "x", short: "y", generatedAt: 1 },
    });
    await t.run(async (ctx) => {
      await ctx.db.insert("propertySocialPosts", {
        organizationId: orgA, propertyId: house, occasion: "just_listed", platform: "facebook", text: "Just listed at $489,000.", generatedAt: 1, updatedAt: 1,
      });
      await ctx.db.insert("agentStyles", { organizationId: orgA, clerkUserId: "user_test_default", flyerShowPrice: true, updatedAt: 1 } as never);
    });
    await owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(475_000), basedOn: 489000 });
    const seen = await owner.query(api.propertyPrices.remake, { propertyId: house });
    expect(seen?.stillShows.map((line) => (line.kind === "post" ? `${line.kind}:${line.occasion}:${line.platform}` : line.kind))).toEqual([
      "description",
      "flyerWords",
      // The older copy of the Price change posts is what Social posts shows for that occasion on Live.
      "post:price_change:facebook",
      "priceNote",
    ]);
    const note = seen?.stillShows.find((line) => line.kind === "priceNote");
    expect(note).toMatchObject({ where: ["social", "pictures"] });
    expect(seen?.otherPosts.map((one) => one.occasion)).toEqual(["just_listed"]);
    expect(seen?.look).toEqual({ flyerShow: false, flyerShowDefault: null, flyerShowPrice: true, photoCount: 4, reelCount: 0 });
    // Once Social posts has its own rows for the occasion, the older copy is no longer shown there.
    await t.run((ctx) =>
      ctx.db.insert("propertySocialPosts", {
        organizationId: orgA, propertyId: house, occasion: "price_change", platform: "facebook", text: "Now $475,000.", note: "Now $475,000", generatedAt: 2, updatedAt: 2,
      }),
    );
    const later = await owner.query(api.propertyPrices.remake, { propertyId: house });
    expect(later?.stillShows.filter((line) => line.kind === "post")).toEqual([]);
    expect(later?.stillShows.find((line) => line.kind === "priceNote")).toMatchObject({ where: ["pictures"] });
  });

  it("S4: after two changes the older posts are said to say what they really say", async () => {
    const { t, owner, orgA, house } = await setup();
    await t.run((ctx) =>
      ctx.db.insert("propertySocialPosts", {
        organizationId: orgA, propertyId: house, occasion: "just_listed", platform: "facebook", text: "Just listed at $489,000!", generatedAt: 1, updatedAt: 1,
      }),
    );
    await owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(475_000), basedOn: 489000 });
    await owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(465_000), basedOn: 475000 });
    expect(await owner.query(api.propertyPrices.remake, { propertyId: house })).toMatchObject({ otherPosts: [{ occasion: "just_listed", found: ["$489,000"] }] });
    // Words with no earlier price in them: the occasion is named, no figure is claimed.
    await t.run(async (ctx) => {
      const [post] = await ctx.db.query("propertySocialPosts").collect();
      await ctx.db.patch(post._id, { text: "Just listed. Call me." });
    });
    expect(await owner.query(api.propertyPrices.remake, { propertyId: house })).toMatchObject({ otherPosts: [{ occasion: "just_listed", found: [] }] });
  });

  it("W7: with older posts for several occasions, each occasion names only the figures its own posts hold", async () => {
    const { t, owner, orgA, house } = await setup();
    await t.run(async (ctx) => {
      const post = { organizationId: orgA, propertyId: house, platform: "facebook" as const, generatedAt: 1, updatedAt: 1 };
      await ctx.db.insert("propertySocialPosts", { ...post, occasion: "just_listed", text: "Just listed at $489,000!" });
      await ctx.db.insert("propertySocialPosts", { ...post, occasion: "under_contract", text: "Under contract. Call me." });
    });
    await owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(475_000), basedOn: 489000 });
    const seen = await owner.query(api.propertyPrices.remake, { propertyId: house });
    expect([...(seen?.otherPosts ?? [])].sort((a, b) => a.occasion.localeCompare(b.occasion))).toEqual([
      { occasion: "just_listed", found: ["$489,000"] },
      { occasion: "under_contract", found: [] },
    ]);
  });

  it("posts written after the change for an occasion Live does not show are not in the reminder", async () => {
    const { t, owner, orgA, house } = await setup();
    await owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(475_000), basedOn: 489000 });
    await t.run((ctx) =>
      ctx.db.insert("propertySocialPosts", {
        organizationId: orgA, propertyId: house, occasion: "just_listed", platform: "facebook", text: "x", generatedAt: Date.now() + 60_000, updatedAt: Date.now() + 60_000,
      }),
    );
    expect((await owner.query(api.propertyPrices.remake, { propertyId: house }))?.otherPosts).toEqual([]);
  });

  it("W3: a saved net sheet at an earlier recorded price is named, read through its own saved value; an offer's price is not", async () => {
    const { t, owner, orgA, house } = await setup();
    const sheet = (salePriceCents: number) =>
      t.run(async (ctx) => {
        const old = await ctx.db.query("sellerNetSheets").withIndex("by_propertyId", (q) => q.eq("propertyId", house)).unique();
        if (old) await ctx.db.patch(old._id, { salePriceCents });
        else await ctx.db.insert("sellerNetSheets", { organizationId: orgA, propertyId: house, salePriceCents, lines: [], updatedAt: 1, updatedBy: "x" });
      });
    const lines = async () => (await owner.query(api.propertyPrices.remake, { propertyId: house }))?.stillShows.filter((line) => line.kind === "netSheet");
    await sheet(D(475_000));
    // Nothing on record yet: no list at all.
    expect(await owner.query(api.propertyPrices.remake, { propertyId: house })).toBeNull();
    await owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(475_000), basedOn: 489000 });
    // At the price now: nothing to say.
    expect(await lines()).toEqual([]);
    await owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(465_000), basedOn: 475000 });
    expect(await lines()).toEqual([{ kind: "netSheet", found: ["$475,000"] }]);
    // An offer's price, never a price of this property: not named.
    await sheet(D(470_000));
    expect(await lines()).toEqual([]);
    // Changed in the net sheet to the price now: it goes by itself.
    await sheet(D(489_000));
    expect(await lines()).toEqual([{ kind: "netSheet", found: ["$489,000"] }]);
    await sheet(D(465_000));
    expect(await lines()).toEqual([]);
  });

  it("W3: another workspace's net sheet row is never read for this property", async () => {
    const { t, owner, house } = await setup();
    const orgC = await createTestOrg(t, { clerkOrgId: "org_c", subdomain: "c", ownerId: "user_c" });
    await t.run((ctx) =>
      ctx.db.insert("sellerNetSheets", { organizationId: orgC, propertyId: house, salePriceCents: D(489_000), lines: [], updatedAt: 1, updatedBy: "x" }),
    );
    await owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(475_000), basedOn: 489000 });
    expect((await owner.query(api.propertyPrices.remake, { propertyId: house }))?.stillShows).toEqual([]);
  });

  it("S3: the showings fact is its own small query", async () => {
    const { t, owner, orgA, house } = await setup();
    await t.run(async (ctx) => {
      for (const [index, priceCameUp] of [true, false, true].entries()) {
        await ctx.db.insert("propertyShowings", {
          organizationId: orgA, propertyId: house, date: `2026-12-0${index + 1}`, time: "10:00", priceCameUp, conditionCameUp: false, followUp: false,
          createdAt: 1, updatedAt: 1, updatedBy: "x",
        });
      }
    });
    expect(await owner.query(api.propertyPrices.showingsFact, { propertyId: house })).toEqual({ logged: 3, priceCameUp: 2 });
  });

  it("reminders are ticked by people who can edit, only on the latest change and only for what applies", async () => {
    const { owner, helper, stranger, house } = await setup();
    await owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(475_000), basedOn: 489000 });
    const [first] = (await owner.query(api.propertyPrices.history, { propertyId: house })).changes;
    await owner.mutation(api.propertyPrices.setDone, { changeId: first._id, item: "mls", done: true });
    await owner.mutation(api.propertyPrices.setDone, { changeId: first._id, item: "flyer", done: true });
    await owner.mutation(api.propertyPrices.setDone, { changeId: first._id, item: "mls", done: true });
    expect((await helper.query(api.propertyPrices.history, { propertyId: house })).changes[0].doneItems).toEqual(["flyer", "mls"]);
    await owner.mutation(api.propertyPrices.setDone, { changeId: first._id, item: "flyer", done: false });
    expect((await owner.query(api.propertyPrices.history, { propertyId: house })).changes[0].doneItems).toEqual(["mls"]);
    // No photos, no reels and no older posts: those are not on this property's list.
    for (const item of ["pictures", "reels", "otherPosts"] as const) {
      await expect(owner.mutation(api.propertyPrices.setDone, { changeId: first._id, item, done: true })).rejects.toThrow(
        "That is not on the list for this property.",
      );
    }
    await expect(helper.mutation(api.propertyPrices.setDone, { changeId: first._id, item: "mls", done: false })).rejects.toThrow("but not change it");
    await expect(stranger.mutation(api.propertyPrices.setDone, { changeId: first._id, item: "mls", done: false })).rejects.toThrow("Price change not found");
    await owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(469_000), basedOn: 475000 });
    await expect(owner.mutation(api.propertyPrices.setDone, { changeId: first._id, item: "mls", done: true })).rejects.toThrow(
      "Only the latest price change has a list to tick.",
    );
  });

  it(`keeps at most ${PRICE_CHANGES_MAX} changes on a property`, async () => {
    const { t, owner, orgA, house } = await setup();
    await t.run(async (ctx) => {
      for (let index = 0; index < PRICE_CHANGES_MAX; index++) {
        await ctx.db.insert("propertyPriceChanges", { organizationId: orgA, propertyId: house, fromCents: 1, toCents: D(489_000), at: index + 1, by: "x" });
      }
    });
    await expect(owner.mutation(api.propertyPrices.change, { propertyId: house, newCents: D(475_000), basedOn: 489000 })).rejects.toThrow(
      `This property already has ${PRICE_CHANGES_MAX} price changes on record.`,
    );
  });
});

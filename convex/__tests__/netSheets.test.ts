import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  NET_SHEET_MAX_LINES,
  formatCents,
  lineAmount,
  netSheetTotals,
  parseDollars,
  parsePercent,
  percentOf,
  sameNetSheet,
  shortfallText,
  type NetSheetLine,
} from "../lib/netSheet";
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
    const property = { address: "12 Palm Way", stage: "prospect", stageChangedAt: now, photoCount: 0, photosReadCount: 0, createdAt: now };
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

const line = (key: string, extra: Partial<NetSheetLine> = {}): NetSheetLine => ({ key, label: key, credit: false, ...extra });

describe("seller net sheet: the arithmetic", () => {
  it("takes a percent of the price in whole cents, rounding half up, and adds exactly", () => {
    expect(percentOf(41_234_567, 600)).toBe(2_474_074); // 6% of $412,345.67 = $24,740.74
    expect(formatCents(percentOf(41_234_567, 600))).toBe("$24,740.74");
    expect(percentOf(35_000_000, 70)).toBe(245_000); // 0.70% of $350,000 = $2,450.00
    expect(percentOf(1_001, 5_000)).toBe(501); // half a cent rounds up
    expect(percentOf(999, 5_000)).toBe(500);
    const totals = netSheetTotals(41_234_567, [
      line("commission", { percentHundredths: 600 }),
      line("payoff", { amountCents: 18_000_012 }),
      line("hoa", { amountCents: 25_050, credit: true }),
      line("repairs"),
    ]);
    expect(totals.costsCents).toBe(2_474_074 + 18_000_012);
    expect(totals.creditsCents).toBe(25_050);
    expect(totals.netCents).toBe(41_234_567 - 2_474_074 - 18_000_012 + 25_050);
    expect(totals.blank).toBe(1);
  });

  it("an empty sheet has no net until there is a price; a percent with no price is not counted", () => {
    expect(netSheetTotals(null, [])).toMatchObject({ netCents: null, costsCents: 0, creditsCents: 0, blank: 0 });
    expect(netSheetTotals(null, [line("commission", { percentHundredths: 600 })])).toMatchObject({ netCents: null, blank: 1 });
    expect(netSheetTotals(50_000_000, [])).toMatchObject({ netCents: 50_000_000 });
    // Costs above the price: a negative net, said as it is.
    expect(netSheetTotals(10_000, [line("payoff", { amountCents: 25_000 })]).netCents).toBe(-15_000);
    expect(formatCents(-15_000)).toBe("-$150.00");
  });

  it("reads dollars and percents the way people type them, and refuses the rest", () => {
    expect(parseDollars("412,345.67")).toEqual({ cents: 41_234_567 });
    expect(parseDollars("$412,345.67")).toEqual({ cents: 41_234_567 });
    expect(parseDollars(" 412345 ")).toEqual({ cents: 41_234_500 });
    expect(parseDollars("0.5")).toEqual({ cents: 50 });
    for (const bad of ["", "-5", "1.234", "abc", "1e5", "100000000.01"]) expect(parseDollars(bad)).toHaveProperty("error");
    expect(parseDollars("100,000,000")).toEqual({ cents: 10_000_000_000 });
    expect(parsePercent("6")).toEqual({ hundredths: 600 });
    expect(parsePercent("0.70")).toEqual({ hundredths: 70 });
    expect(parsePercent("6%")).toEqual({ hundredths: 600 });
    for (const bad of ["100.01", "-1", "six"]) expect(parsePercent(bad)).toHaveProperty("error");
  });

  it("takes commas only as thousands groups, and never rounds a percent", () => {
    expect(parseDollars("1,234,567.89")).toEqual({ cents: 123_456_789 });
    expect(parseDollars("$1,000")).toEqual({ cents: 100_000 });
    for (const slip of ["1,23", "412,34", "1,2345", ",123", "123,", "1,,234", "12,345,67"]) {
      expect(parseDollars(slip)).toEqual({ error: "Enter an amount in dollars, like 412,345.67." });
    }
    expect(parsePercent("2.875")).toEqual({ error: "Enter a percent from 0 to 100 with at most two decimals, like 6 or 0.70." });
    expect(parsePercent("6.125%")).toEqual({ error: "Enter a percent from 0 to 100 with at most two decimals, like 6 or 0.70." });
  });

  it("says what is true below zero, with and without credits, and shows nothing as $0.00", () => {
    // Price 100,000, costs 150,000, credit 20,000: the costs are 30,000 more than price and credits together.
    const totals = netSheetTotals(10_000_000, [line("payoff", { amountCents: 15_000_000 }), line("hoa", { amountCents: 2_000_000, credit: true })]);
    expect(shortfallText(totals.netCents!, totals.creditsCents)).toBe(
      "The costs entered are $30,000.00 more than the sale price and credits together.",
    );
    expect(shortfallText(-15_000, 0)).toBe("The costs entered are $150.00 more than the sale price.");
    expect(lineAmount(0, false)).toBe("$0.00");
    expect(lineAmount(0, true)).toBe("$0.00");
    expect(lineAmount(125_050, false)).toBe("-$1,250.50");
    expect(lineAmount(25_050, true)).toBe("+$250.50");
  });

  it("two sheets are the same whatever order a line's fields arrive in", () => {
    const typed = { salePriceCents: 100, lines: [{ key: "a", label: "Repairs", credit: false, amountCents: 5 }] };
    const fromBackend = { salePriceCents: 100, lines: [{ amountCents: 5, credit: false, key: "a", label: "Repairs" }] };
    expect(sameNetSheet(typed, fromBackend)).toBe(true);
    expect(sameNetSheet(typed, { ...fromBackend, lines: [{ ...fromBackend.lines[0], amountCents: 6 }] })).toBe(false);
    expect(sameNetSheet(typed, { salePriceCents: 100, lines: [{ key: "a", label: "Repairs", credit: false, percentHundredths: 5 }] })).toBe(false);
    expect(sameNetSheet(typed, { salePriceCents: 101, lines: typed.lines })).toBe(false);
    expect(sameNetSheet({ salePriceCents: null, lines: [] }, { salePriceCents: null, lines: [] })).toBe(true);
  });
});

describe("seller net sheet: saving and reading", () => {
  it("saves the agent's figures on the property and reads them back; saving again replaces them", async () => {
    const { owner, house, t } = await setup();
    expect(await owner.query(api.netSheets.get, { propertyId: house })).toBeNull();
    await owner.mutation(api.netSheets.save, {
      propertyId: house,
      salePriceCents: 42_500_000,
      lines: [line("a", { label: "  Commission ", percentHundredths: 600 }), line("b", { label: "Repairs" })],
      basedOn: null,
    });
    expect(await owner.query(api.netSheets.get, { propertyId: house })).toMatchObject({
      salePriceCents: 42_500_000,
      lines: [{ key: "a", label: "Commission", credit: false, percentHundredths: 600 }, { key: "b", label: "Repairs", credit: false }],
    });
    // An empty sheet is allowed: no price, no lines.
    const first = await owner.query(api.netSheets.get, { propertyId: house });
    await owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents: null, lines: [], basedOn: first!.updatedAt });
    expect(await owner.query(api.netSheets.get, { propertyId: house })).toMatchObject({ salePriceCents: null, lines: [] });
    expect(await t.run((ctx) => ctx.db.query("sellerNetSheets").collect())).toHaveLength(1);
  });

  it("another workspace can neither read nor change it, nor reach its own sheet through someone else's property", async () => {
    const { owner, stranger, house, other } = await setup();
    await owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 42_500_000, lines: [], basedOn: null });
    await expect(stranger.query(api.netSheets.get, { propertyId: house })).rejects.toThrow("Property not found");
    await expect(stranger.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 1, lines: [], basedOn: null })).rejects.toThrow(
      "Property not found",
    );
    await expect(owner.query(api.netSheets.get, { propertyId: other })).rejects.toThrow("Property not found");
    expect(await owner.query(api.netSheets.get, { propertyId: house })).toMatchObject({ salePriceCents: 42_500_000 });
  });

  it("a member who may only view can read it but not change it; someone signed out gets nothing", async () => {
    const { owner, helper, house, t } = await setup();
    await owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 42_500_000, lines: [], basedOn: null });
    expect(await helper.query(api.netSheets.get, { propertyId: house })).toMatchObject({ salePriceCents: 42_500_000 });
    await expect(helper.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 1, lines: [], basedOn: null })).rejects.toThrow(
      "insufficient",
    );
    await expect(t.query(api.netSheets.get, { propertyId: house })).rejects.toThrow("Not authenticated");
  });

  it("refuses what the screen refuses: bad prices, too many lines, long or empty labels, both kinds on one line", async () => {
    const { owner, house } = await setup();
    const save = (salePriceCents: number | null, lines: NetSheetLine[]) =>
      owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents, lines, basedOn: null });
    await expect(save(0, [])).rejects.toThrow("sale price");
    await expect(save(-100, [])).rejects.toThrow("sale price");
    await expect(save(12.5, [])).rejects.toThrow("sale price");
    await expect(save(10_000_000_001, [])).rejects.toThrow("sale price");
    await expect(save(100, Array.from({ length: NET_SHEET_MAX_LINES + 1 }, (_, i) => line(`k${i}`)))).rejects.toThrow("30 lines");
    await expect(save(100, [line("a", { label: "   " })])).rejects.toThrow("description");
    await expect(save(100, [line("a", { label: "x".repeat(61) })])).rejects.toThrow("description");
    await expect(save(100, [line("a"), line("a")])).rejects.toThrow("told apart");
    await expect(save(100, [line("a", { amountCents: 5, percentHundredths: 5 })])).rejects.toThrow("not both");
    await expect(save(100, [line("a", { amountCents: -5 })])).rejects.toThrow("at most");
    await expect(save(100, [line("a", { percentHundredths: 10_001 })])).rejects.toThrow("0 to 100");
    await expect(save(100, [line("a", { percentHundredths: 6.5 })])).rejects.toThrow("0 to 100");
    // Exactly at the limits is fine.
    await save(10_000_000_000, [...Array.from({ length: NET_SHEET_MAX_LINES - 1 }, (_, i) => line(`k${i}`)), line("last", { label: "x".repeat(60), percentHundredths: 10_000 })]);
  });

  it("refuses a save made from an older copy, so nobody's figures are written over unseen", async () => {
    const { owner, house } = await setup();
    await owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 42_500_000, lines: [], basedOn: null });
    const started = (await owner.query(api.netSheets.get, { propertyId: house }))!.updatedAt;
    // A teammate saves $450,000 from the copy they had.
    await new Promise((resolve) => setTimeout(resolve, 2));
    await owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 45_000_000, lines: [], basedOn: started });
    const newer = (await owner.query(api.netSheets.get, { propertyId: house }))!.updatedAt;
    expect(newer).not.toBe(started);
    // This screen still had the first copy: refused, in plain words, and the newer figures stay.
    await expect(
      owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 42_500_000, lines: [], basedOn: started }),
    ).rejects.toThrow("This net sheet was just saved somewhere else. Your figures are still on the screen: check them and save again.");
    // A screen that never saw a sheet cannot write over one either.
    await expect(
      owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 1, lines: [], basedOn: null }),
    ).rejects.toThrow("saved somewhere else");
    expect(await owner.query(api.netSheets.get, { propertyId: house })).toMatchObject({ salePriceCents: 45_000_000 });
    // Once the screen has the newer copy, saving goes through.
    await owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 43_000_000, lines: [], basedOn: newer });
    expect(await owner.query(api.netSheets.get, { propertyId: house })).toMatchObject({ salePriceCents: 43_000_000 });
  });

  it("goes when its property is deleted, and other properties keep theirs", async () => {
    const { owner, house, t } = await setup();
    const second = await t.run(async (ctx) => {
      const property = (await ctx.db.get(house))!;
      const { _id, _creationTime, ...rest } = property;
      void _id;
      void _creationTime;
      return await ctx.db.insert("properties", { ...rest, address: "14 Palm Way" });
    });
    await owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 42_500_000, lines: [], basedOn: null });
    await owner.mutation(api.netSheets.save, { propertyId: second, salePriceCents: 30_000_000, lines: [], basedOn: null });
    expect(await owner.mutation(api.propertyRemove.remove, { id: house })).toEqual({ ok: true });
    const left = await t.run((ctx) => ctx.db.query("sellerNetSheets").collect());
    expect(left.map((sheet) => sheet.propertyId)).toEqual([second]);
  });

  it("keeps 'not yet known' only on a blank line that asks for it, and compares it like any other field", async () => {
    const { owner, house } = await setup();
    await owner.mutation(api.netSheets.save, {
      propertyId: house,
      salePriceCents: 42_500_000,
      lines: [
        line("repairs", { showUnknown: true }),
        line("payoff", { amountCents: 100, showUnknown: true }),
        line("commission", { percentHundredths: 600, showUnknown: true }),
        line("concessions", { showUnknown: false }),
      ],
      basedOn: null,
    });
    const sheet = (await owner.query(api.netSheets.get, { propertyId: house }))!;
    expect(sheet.lines.map((entry) => entry.showUnknown)).toEqual([true, undefined, undefined, undefined]);
    expect(sameNetSheet({ salePriceCents: 1, lines: [line("a", { showUnknown: true })] }, { salePriceCents: 1, lines: [line("a")] })).toBe(false);
    expect(sameNetSheet({ salePriceCents: 1, lines: [line("a", { showUnknown: false })] }, { salePriceCents: 1, lines: [line("a")] })).toBe(true);
  });
});


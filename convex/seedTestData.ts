import { mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg } from "./auth";

// TODO: Remove seedTestData.ts (and the Debug > Reset & Seed UI) before go-to-market launch.

/**
 * Comprehensive seed for development — populates ALL UI-visible tables.
 *
 * Run via:
 *   npx convex run --push seedTestData:seed '{"organizationId":"<org_id>"}'
 *
 * TODO: Convert to internalMutation before production launch.
 */

// All org-scoped tables that the seed populates (used by reset)
const SEEDED_TABLES = [
  "contacts",
  "contactActivity",
  "communications",
  "listings",
  "savedSearches",
  "favorites",
  "showingRequests",
  "transactions",
  "transactionChecklistItems",
  "transactionTimelineEvents",
  "transactionDocuments",
  "emailTemplates",
  "dripCampaigns",
  "dripEnrollments",
  "alerts",
  "usageLedger",
  "qrCodes",
  "blogPosts",
  "newsletters",
  "tasks",
  "verificationResults",
  "propertyRecords",
  "socialPosts",
  "audienceSegments",
] as const;

/**
 * Wipe all org-scoped seed data then re-seed fresh.
 * Callable from the Debug page UI.
 */
export const resetAndSeed = mutation({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const orgId = org._id;

    // Delete all rows in each seeded table for this org
    let totalDeleted = 0;
    for (const table of SEEDED_TABLES) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rows = await (ctx.db as any)
        .query(table)
        .withIndex("by_organizationId", (q: any) => q.eq("organizationId", orgId))
        .collect();
      for (const row of rows) {
        await ctx.db.delete(row._id);
        totalDeleted++;
      }
    }

    // Also delete featureFlags that have no org scope (global rows)
    const globalFlags = await ctx.db.query("featureFlags").collect();
    for (const flag of globalFlags) {
      await ctx.db.delete(flag._id);
      totalDeleted++;
    }

    // Now re-seed by calling the seed handler logic directly
    // We inline the call to avoid circular references
    const seedResult = await seedHandler(ctx, { organizationId: orgId });

    return {
      deleted: totalDeleted,
      seeded: seedResult.seeded,
    };
  },
});
/**
 * Clear all org-scoped data without re-seeding.
 * Used by the demo mode "Clear Data" button.
 */
export const clearOrgData = mutation({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const orgId = org._id;

    let totalDeleted = 0;
    for (const table of SEEDED_TABLES) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rows = await (ctx.db as any)
        .query(table)
        .withIndex("by_organizationId", (q: any) => q.eq("organizationId", orgId))
        .collect();
      for (const row of rows) {
        await ctx.db.delete(row._id);
        totalDeleted++;
      }
    }

    return { deleted: totalDeleted };
  },
});

export const seed = mutation({
  args: {
    organizationId: v.id("organizations"),
  },
  handler: (ctx, args) => seedHandler(ctx, args),
});

// Shared seed logic used by both `seed` and `resetAndSeed`
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function seedHandler(ctx: any, args: { organizationId: any }) {
    const orgId = args.organizationId;
    const now = Date.now();
    const day = 86400000;
    const hour = 3600000;

    // ═══════════════════════════════════════════════════════
    // 1. CONTACTS — 15 realistic leads/clients
    // ═══════════════════════════════════════════════════════
    const contactsData = [
      {
        primaryName: "Eleanor Vance",
        primaryEmail: "eleanor.vance@luxuryhomes.com",
        primaryPhone: "(239) 555-0101",
        source: "referral" as const,
        tags: ["VIP Buyer", "Pre-Approved"],
        notes: "Looking for 4BR+ in Pelican Bay. Budget $2-3.5M. Prefers modern finishes.",
        lastContactedAt: now - 2 * hour,
        mailingAddress: { street: "1200 Fifth Ave S", city: "Naples", state: "FL", zip: "34102" },
      },
      {
        primaryName: "Julian Thorne",
        spouseName: "Rebecca Thorne",
        primaryEmail: "julian.thorne@investcorp.com",
        primaryPhone: "(239) 555-0202",
        spouseEmail: "rebecca.t@gmail.com",
        spousePhone: "(239) 555-0203",
        source: "website" as const,
        tags: ["Investor", "High Value"],
        notes: "Interested in multi-family investment properties. Cash buyer.",
        lastContactedAt: now - day,
        mailingAddress: { street: "8800 Tamiami Trail N", city: "Naples", state: "FL", zip: "34108" },
      },
      {
        primaryName: "Sophia Moretti",
        primaryEmail: "sophia.m@gmail.com",
        primaryPhone: "(239) 555-0303",
        source: "openHouse" as const,
        tags: ["First-time Buyer"],
        notes: "Attended open house at Ridge Crest. Very interested in the community.",
        lastContactedAt: now - 3 * day,
      },
      {
        primaryName: "David Goggins",
        primaryEmail: "david.goggins@outlook.com",
        primaryPhone: "(239) 555-0404",
        source: "website" as const,
        tags: ["Luxury", "Pre-Approved"],
        notes: "Requested private tour. Extremely motivated buyer. Pre-approved $5M.",
        lastContactedAt: now - 4 * hour,
      },
      {
        primaryName: "Elena Lopez",
        primaryEmail: "elena.lopez@yahoo.com",
        primaryPhone: "(239) 555-0505",
        source: "socialMedia" as const,
        tags: ["Follow-up"],
        notes: "Connected via Instagram. Early-stage interest in Fort Myers area.",
        lastContactedAt: now - 14 * day,
      },
      {
        primaryName: "Robert King",
        spouseName: "Patricia King",
        primaryEmail: "rking@businessmail.com",
        primaryPhone: "(239) 555-0606",
        spouseEmail: "pat.king@gmail.com",
        source: "referral" as const,
        tags: ["Seller", "High Value"],
        notes: "Considering listing their Bonita Springs home. Wants CMA before deciding.",
        lastContactedAt: now - 2 * day,
        mailingAddress: { street: "26180 Woodlyn Dr", city: "Bonita Springs", state: "FL", zip: "34134" },
      },
      {
        primaryName: "Sarah Jenkins",
        primaryEmail: "sarah.j@outlook.com",
        primaryPhone: "(239) 555-0707",
        source: "website" as const,
        tags: ["First-time Buyer"],
        notes: "Browsing portal regularly. Needs follow-up on her saved searches.",
        lastContactedAt: now - 7 * day,
        portalLinked: true,
      },
      {
        primaryName: "Marcus Webb",
        primaryEmail: "marcus.webb@proton.me",
        primaryPhone: "(239) 555-0808",
        source: "website" as const,
        tags: ["Relocation"],
        notes: "Relocating from Chicago. Timeline: 3-6 months. Interested in Naples.",
        lastContactedAt: now - 5 * day,
      },
      {
        primaryName: "Christina Alvarez",
        spouseName: "Miguel Alvarez",
        primaryEmail: "calvarez@gmail.com",
        primaryPhone: "(239) 555-0909",
        spousePhone: "(239) 555-0910",
        source: "openHouse" as const,
        tags: ["Pre-Approved", "Luxury"],
        notes: "Looking for waterfront in Marco Island. Budget $3-5M.",
        lastContactedAt: now - 3 * day,
      },
      {
        primaryName: "Thomas Brighton",
        primaryEmail: "tom.brighton@corp.com",
        primaryPhone: "(239) 555-1010",
        source: "referral" as const,
        tags: ["Investor", "Repeat Client"],
        notes: "Previous client. Closed 3 deals together. Looking for 4th investment property.",
        lastContactedAt: now - day,
        mailingAddress: { street: "4001 Gulf Shore Blvd N", city: "Naples", state: "FL", zip: "34103" },
      },
      {
        primaryName: "Amanda Foster",
        primaryEmail: "amanda.f@icloud.com",
        primaryPhone: "(239) 555-1111",
        source: "manual" as const,
        tags: ["Seller"],
        notes: "Cold lead from networking event. May list in spring.",
        lastContactedAt: now - 30 * day,
        unsubscribed: true,
      },
      {
        primaryName: "James Whitfield",
        primaryEmail: "jwhitfield@email.com",
        primaryPhone: "(239) 555-1212",
        source: "website" as const,
        tags: ["Pre-Approved"],
        lastContactedAt: now - 6 * day,
      },
      {
        primaryName: "Victoria Chen",
        primaryEmail: "v.chen@techstartup.io",
        primaryPhone: "(239) 555-1313",
        source: "referral" as const,
        tags: ["Luxury", "Relocation", "VIP Buyer"],
        notes: "CEO relocating from SF. Wants gated community, pool, home office. Budget $4M+.",
        lastContactedAt: now - 8 * hour,
        mailingAddress: { street: "200 Market St", city: "San Francisco", state: "CA", zip: "94105" },
      },
      {
        primaryName: "Daniel Ortiz",
        primaryEmail: "daniel.ortiz@realemail.com",
        primaryPhone: "(239) 555-1414",
        source: "openHouse" as const,
        tags: ["First-time Buyer", "Follow-up"],
        notes: "Young professional, looking for condo under $400K in downtown Fort Myers.",
        lastContactedAt: now - 10 * day,
      },
      {
        primaryName: "Katherine Blackwell",
        spouseName: "Richard Blackwell",
        primaryEmail: "k.blackwell@attorney.com",
        primaryPhone: "(239) 555-1515",
        spouseEmail: "r.blackwell@attorney.com",
        source: "referral" as const,
        tags: ["Seller", "Repeat Client", "High Value"],
        notes: "Attorneys. Listing their Bay Colony estate. Second transaction with us.",
        lastContactedAt: now - day,
        mailingAddress: { street: "8751 Bay Colony Dr", city: "Naples", state: "FL", zip: "34108" },
      },
    ];

    const contactIds = [];
    for (let i = 0; i < contactsData.length; i++) {
      const c = contactsData[i];
      const id = await ctx.db.insert("contacts", {
        organizationId: orgId,
        ...c,
        createdAt: now - (90 - i * 5) * day,
      });
      contactIds.push(id);
    }

    // ═══════════════════════════════════════════════════════
    // 2. LISTINGS — 8 SW Florida properties
    // ═══════════════════════════════════════════════════════
    const listingsData = [
      { mlsId: "FGCMLS-24001", address: "742 Pelican Bay Blvd", city: "Naples", zip: "34108", price: 4250000, beds: 5, baths: 4, sqft: 4800, propertyType: "singleFamily" as const, mlsStatus: "active" as const, description: "Stunning modern estate in prestigious Pelican Bay. Open floor plan, chef's kitchen, resort-style pool.", yearBuilt: 2021, lotSize: 0.45, communityName: "Pelican Bay" },
      { mlsId: "FGCMLS-24002", address: "48 Oakwood Drive", city: "Bonita Springs", zip: "34134", price: 1890000, beds: 4, baths: 3, sqft: 3200, propertyType: "singleFamily" as const, mlsStatus: "pending" as const, description: "Elegant colonial with manicured grounds. Updated kitchen, spacious master suite.", yearBuilt: 2015, lotSize: 0.35, communityName: "Spanish Wells" },
      { mlsId: "FGCMLS-24003", address: "909 Sunset Terrace", city: "Fort Myers", zip: "33901", price: 2400000, beds: 4, baths: 3, sqft: 3600, propertyType: "singleFamily" as const, mlsStatus: "active" as const, description: "Contemporary waterfront villa with private dock. Panoramic river views.", yearBuilt: 2019, lotSize: 0.5, communityName: "McGregor Isles" },
      { mlsId: "FGCMLS-24004", address: "12 Morris Street", city: "Estero", zip: "33928", price: 845000, beds: 3, baths: 2, sqft: 2100, propertyType: "singleFamily" as const, mlsStatus: "active" as const, description: "Move-in ready home in desirable Estero. Close to Coconut Point.", yearBuilt: 2017, lotSize: 0.25, communityName: "Rapallo" },
      { mlsId: "FGCMLS-24005", address: "200 S Collier Blvd #1802", city: "Marco Island", zip: "34145", price: 3100000, beds: 3, baths: 3, sqft: 2900, propertyType: "condo" as const, mlsStatus: "active" as const, description: "18th floor penthouse with 270° Gulf views. Floor-to-ceiling windows, private elevator.", yearBuilt: 2020, communityName: "Marco Beach Ocean Resort" },
      { mlsId: "FGCMLS-24006", address: "124 Willow Lane", city: "Naples", zip: "34105", price: 1250000, beds: 3, baths: 2, sqft: 2400, propertyType: "singleFamily" as const, mlsStatus: "active" as const, description: "Charming modern farmhouse with white siding and black windows.", yearBuilt: 2022, lotSize: 0.3, communityName: "Park Shore", openHouses: [{ date: "2026-04-12", startTime: "11:00", endTime: "14:00" }] },
      { mlsId: "FGCMLS-24007", address: "882 Ridge Crest Drive", city: "Naples", zip: "34110", price: 2890000, beds: 4, baths: 4, sqft: 3800, propertyType: "singleFamily" as const, mlsStatus: "active" as const, description: "Sprawling contemporary villa with pool and manicured lawn.", yearBuilt: 2018, lotSize: 0.55, communityName: "Talis Park" },
      { mlsId: "FGCMLS-24008", address: "450 Waterfront Ave", city: "Marco Island", zip: "34145", price: 4200000, beds: 5, baths: 5, sqft: 4500, propertyType: "singleFamily" as const, mlsStatus: "active" as const, description: "Direct waterfront estate with infinity pool, boat lift, and private beach access.", yearBuilt: 2023, lotSize: 0.6, communityName: "Hideaway Beach", isNewConstruction: true },
    ];

    const listingIds = [];
    for (const l of listingsData) {
      const id = await ctx.db.insert("listings", {
        organizationId: orgId,
        ...l,
        state: "FL",
        lastSyncedAt: now,
      });
      listingIds.push(id);
    }

    // ═══════════════════════════════════════════════════════
    // 3. TRANSACTIONS — 5 deals at various stages
    // ═══════════════════════════════════════════════════════
    const txnsData = [
      { contactIdx: 0, propertyAddress: "742 Pelican Bay Blvd, Naples, FL 34108", price: 4250000, closingDate: now + 14 * day, type: "buyer" as const, status: "active" as const, progressPercent: 85, overdueCount: 0, notes: "Smooth transaction. Final walkthrough next week." },
      { contactIdx: 5, propertyAddress: "48 Oakwood Drive, Bonita Springs, FL 34134", price: 1890000, closingDate: now + 28 * day, type: "seller" as const, status: "pending" as const, progressPercent: 80, overdueCount: 0, notes: "Buyer financing in process." },
      { contactIdx: 1, propertyAddress: "909 Sunset Terrace, Fort Myers, FL 33901", price: 2400000, closingDate: now + 45 * day, type: "buyer" as const, status: "active" as const, progressPercent: 45, overdueCount: 0, notes: "Inspection scheduled for next Tuesday." },
      { contactIdx: 9, propertyAddress: "12 Morris Street, Estero, FL 33928", price: 845000, closingDate: now + 7 * day, type: "buyer" as const, status: "active" as const, progressPercent: 60, overdueCount: 1, notes: "Inspection report overdue — follow up with inspector." },
      { contactIdx: 8, propertyAddress: "200 S Collier Blvd #1802, Marco Island, FL 34145", price: 3100000, closingDate: now + 60 * day, type: "buyer" as const, status: "active" as const, progressPercent: 25, overdueCount: 0, notes: "Just opened escrow. Awaiting initial deposit." },
    ];

    const txnIds = [];
    for (const t of txnsData) {
      const id = await ctx.db.insert("transactions", {
        organizationId: orgId,
        contactId: contactIds[t.contactIdx],
        propertyAddress: t.propertyAddress,
        price: t.price,
        closingDate: t.closingDate,
        type: t.type,
        status: t.status,
        progressPercent: t.progressPercent,
        overdueCount: t.overdueCount,
        notes: t.notes,
        createdAt: now - 30 * day,
      });
      txnIds.push(id);

      // Checklist items
      const items = [
        "Execute Purchase Agreement", "Open Escrow", "Submit Earnest Money Deposit",
        "Order Home Inspection", "Review Inspection Report", "Negotiate Repairs",
        "Order Appraisal", "Review Appraisal Report", "Loan Approval",
        "Title Search Complete", "Review HOA Documents", "Final Walkthrough",
        "Clear to Close", "Closing Day",
      ];
      for (let i = 0; i < items.length; i++) {
        const completed = (i / items.length) * 100 < t.progressPercent;
        await ctx.db.insert("transactionChecklistItems", {
          organizationId: orgId, transactionId: id, itemId: `item-${i}`,
          title: items[i], dueDate: t.closingDate - (items.length - i) * 3 * day,
          completed, completedAt: completed ? now - (items.length - i) * day : undefined, order: i,
        });
      }

      // Timeline events
      const events = [
        { action: "Transaction created", offset: 30 * day },
        { action: "Purchase agreement executed", offset: 28 * day },
        { action: "Escrow opened with First Title Co.", offset: 26 * day },
        { action: "Earnest money deposit received ($" + Math.round(t.price * 0.03).toLocaleString() + ")", offset: 25 * day },
      ];
      if (t.progressPercent > 40) events.push({ action: "Home inspection completed", offset: 20 * day });
      if (t.progressPercent > 60) events.push({ action: "Appraisal ordered", offset: 15 * day });
      if (t.progressPercent > 75) events.push({ action: "Loan conditionally approved", offset: 10 * day });

      for (const e of events) {
        await ctx.db.insert("transactionTimelineEvents", {
          organizationId: orgId, transactionId: id,
          action: e.action, timestamp: now - e.offset,
        });
      }
    }

    // Transaction documents (for first 2 transactions)
    const docTemplates = [
      { name: "Purchase Agreement.pdf", category: "contract" as const },
      { name: "Seller Disclosure.pdf", category: "disclosure" as const },
      { name: "HOA Covenants.pdf", category: "hoa" as const },
      { name: "Pre-Approval Letter.pdf", category: "financing" as const },
      { name: "Title Commitment.pdf", category: "title" as const },
      { name: "Homeowner Insurance Quote.pdf", category: "insurance" as const },
    ];
    for (let ti = 0; ti < 2; ti++) {
      for (const doc of docTemplates) {
        await ctx.db.insert("transactionDocuments", {
          organizationId: orgId, transactionId: txnIds[ti],
          name: doc.name, url: `https://docs.example.com/${doc.name.replace(/ /g, "-").toLowerCase()}`,
          category: doc.category, uploadedAt: now - (20 - ti * 5) * day,
        });
      }
    }

    // ═══════════════════════════════════════════════════════
    // 4. SHOWINGS
    // ═══════════════════════════════════════════════════════
    const showings = [
      { contactIdx: 0, listingIdx: 5, time: 2 * hour, status: "confirmed" as const },
      { contactIdx: 1, listingIdx: 6, time: 5 * hour, status: "pending" as const },
      { contactIdx: 6, listingIdx: 2, time: 8 * hour, status: "confirmed" as const },
      { contactIdx: 3, listingIdx: 7, time: day + 3 * hour, status: "pending" as const },
      { contactIdx: 12, listingIdx: 0, time: day + 6 * hour, status: "pending" as const },
      { contactIdx: 8, listingIdx: 4, time: 2 * day + 2 * hour, status: "pending" as const },
    ];
    for (const s of showings) {
      await ctx.db.insert("showingRequests", {
        organizationId: orgId, contactId: contactIds[s.contactIdx],
        listingId: listingIds[s.listingIdx],
        preferredDateTime: now + s.time, status: s.status,
        notes: `Showing at ${listingsData[s.listingIdx].address}, ${listingsData[s.listingIdx].city}`,
        createdAt: now - day,
      });
    }

    // ═══════════════════════════════════════════════════════
    // 5. TASKS — 10 varied tasks
    // ═══════════════════════════════════════════════════════
    const tasksData = [
      { title: "Call Eleanor about Pelican Bay offer", priority: "high" as const, status: "pending" as const, dueDate: now + day, contactIdx: 0, description: "Discuss final offer price and closing timeline." },
      { title: "Send market report to Julian", priority: "medium" as const, status: "pending" as const, dueDate: now + 2 * day, contactIdx: 1, description: "Include multi-family comps for Fort Myers." },
      { title: "Follow up with Sophia from open house", priority: "high" as const, status: "in_progress" as const, dueDate: now, contactIdx: 2, description: "She loved Ridge Crest — send comparable listings." },
      { title: "Prepare CMA for Robert King listing", priority: "high" as const, status: "pending" as const, dueDate: now + 3 * day, contactIdx: 5, description: "Pull recent sales in Spanish Wells for past 6 months." },
      { title: "Schedule walkthrough for 12 Morris St", priority: "medium" as const, status: "pending" as const, dueDate: now + 5 * day, txnIdx: 3 },
      { title: "Review HOA docs for Marco Island condo", priority: "low" as const, status: "pending" as const, dueDate: now + 7 * day, txnIdx: 4 },
      { title: "Update MLS listing photos for Ridge Crest", priority: "medium" as const, status: "completed" as const, dueDate: now - day },
      { title: "Send weekly newsletter", priority: "low" as const, status: "pending" as const, dueDate: now + 4 * day, description: "Include new listings and open house schedule." },
      { title: "Respond to Victoria Chen inquiry", priority: "high" as const, status: "pending" as const, dueDate: now + day, contactIdx: 12, description: "CEO from SF. Send Pelican Bay and Bay Colony options." },
      { title: "Order inspection for Sunset Terrace", priority: "medium" as const, status: "in_progress" as const, dueDate: now + 2 * day, txnIdx: 2, description: "Contact HomeTeam Inspections — (239) 555-9999." },
    ];
    for (const t of tasksData) {
      await ctx.db.insert("tasks", {
        organizationId: orgId, title: t.title, description: t.description,
        priority: t.priority, status: t.status, dueDate: t.dueDate,
        linkedContactId: "contactIdx" in t ? contactIds[t.contactIdx as number] : undefined,
        linkedTransactionId: "txnIdx" in t ? txnIds[t.txnIdx as number] : undefined,
        createdAt: now - 3 * day,
      });
    }

    // ═══════════════════════════════════════════════════════
    // 6. COMMUNICATIONS — email/SMS/call/note history
    // ═══════════════════════════════════════════════════════
    const comms = [
      { contactIdx: 0, channel: "email" as const, direction: "outbound" as const, subject: "Pelican Bay — New Listing Alert", body: "Hi Eleanor, I wanted to share an exciting new listing at 742 Pelican Bay Blvd...", status: "opened" as const, offset: 2 * day },
      { contactIdx: 0, channel: "sms" as const, direction: "inbound" as const, body: "Hi! Yes I saw it, can we schedule a showing this week?", status: "delivered" as const, offset: 2 * day - 2 * hour },
      { contactIdx: 0, channel: "sms" as const, direction: "outbound" as const, body: "Absolutely! How about Tuesday at 10:30 AM?", status: "delivered" as const, offset: 2 * day - hour },
      { contactIdx: 1, channel: "email" as const, direction: "outbound" as const, subject: "Multi-Family Investment Opportunities", body: "Julian, here are the latest multi-family properties matching your criteria...", status: "delivered" as const, offset: 3 * day },
      { contactIdx: 2, channel: "email" as const, direction: "outbound" as const, subject: "Great Meeting You at the Open House!", body: "Hi Sophia, It was wonderful meeting you at the Ridge Crest open house...", status: "opened" as const, offset: 4 * day },
      { contactIdx: 2, channel: "email" as const, direction: "inbound" as const, subject: "Re: Great Meeting You!", body: "Thank you! I really loved the property. Can you send me more details?", status: "delivered" as const, offset: 3 * day },
      { contactIdx: 3, channel: "call" as const, direction: "outbound" as const, subject: "Showing discussion", body: "Discussed waterfront properties on Marco Island. Very interested in 450 Waterfront Ave.", offset: 4 * hour },
      { contactIdx: 5, channel: "email" as const, direction: "outbound" as const, subject: "Your Home Valuation — Oakwood Drive", body: "Robert, based on recent comparable sales in your area...", status: "clicked" as const, offset: 5 * day },
      { contactIdx: 6, channel: "email" as const, direction: "outbound" as const, subject: "New Listings Matching Your Search", body: "Hi Sarah, we found 3 new properties matching your saved search...", status: "opened" as const, offset: 7 * day },
      { contactIdx: 9, channel: "note" as const, direction: "outbound" as const, subject: "Investment strategy call", body: "Tom wants to focus on properties with 6%+ cap rate. Prefers Estero/Bonita Springs area. Follow up with 3 options by Friday.", offset: 2 * day },
      { contactIdx: 12, channel: "email" as const, direction: "inbound" as const, subject: "Relocating to Naples — Need Agent", body: "Hi, I'm Victoria Chen. I'm relocating from San Francisco and looking for a luxury home in a gated community...", status: "delivered" as const, offset: 8 * hour },
      { contactIdx: 14, channel: "email" as const, direction: "outbound" as const, subject: "Bay Colony Listing Consultation", body: "Katherine, I've prepared a comprehensive market analysis for your Bay Colony estate...", status: "opened" as const, offset: day },
    ];
    for (const c of comms) {
      await ctx.db.insert("communications", {
        organizationId: orgId, contactId: contactIds[c.contactIdx],
        channel: c.channel, direction: c.direction,
        subject: c.subject, body: c.body, status: c.status,
        createdAt: now - c.offset,
      });
    }

    // ═══════════════════════════════════════════════════════
    // 7. CONTACT ACTIVITY — behavioral events
    // ═══════════════════════════════════════════════════════
    const activities = [
      { contactIdx: 0, type: "listing_view" as const, metadata: { listingAddress: "742 Pelican Bay Blvd", mlsId: "FGCMLS-24001" }, offset: 12 * 60000 },
      { contactIdx: 0, type: "listing_view" as const, metadata: { listingAddress: "742 Pelican Bay Blvd", mlsId: "FGCMLS-24001" }, offset: 2 * day },
      { contactIdx: 2, type: "listing_view" as const, metadata: { listingAddress: "882 Ridge Crest Drive", mlsId: "FGCMLS-24007" }, offset: 30 * 60000 },
      { contactIdx: 2, type: "favorite" as const, metadata: { listingAddress: "882 Ridge Crest Drive" }, offset: 32 * 60000 },
      { contactIdx: 3, type: "showing_request" as const, metadata: { listingAddress: "450 Waterfront Ave" }, offset: 2 * hour },
      { contactIdx: 3, type: "listing_view" as const, metadata: { listingAddress: "200 S Collier Blvd" }, offset: day + hour },
      { contactIdx: 3, type: "listing_view" as const, metadata: { listingAddress: "450 Waterfront Ave" }, offset: day + 2 * hour },
      { contactIdx: 3, type: "listing_view" as const, metadata: { listingAddress: "742 Pelican Bay Blvd" }, offset: day + 3 * hour },
      { contactIdx: 1, type: "email_open" as const, metadata: { subject: "Multi-Family Investment Opportunities" }, offset: hour },
      { contactIdx: 6, type: "search" as const, metadata: { criteria: "3BR+ Naples under $1M" }, offset: 4 * hour },
      { contactIdx: 6, type: "search" as const, metadata: { criteria: "Condos Fort Myers downtown" }, offset: 3 * day },
      { contactIdx: 6, type: "favorite" as const, metadata: { listingAddress: "124 Willow Lane" }, offset: 3 * day + hour },
      { contactIdx: 0, type: "page_view" as const, metadata: { page: "/portal/listings/742-pelican-bay" }, offset: 6 * hour },
      { contactIdx: 9, type: "email_click" as const, metadata: { subject: "New Listings This Week", link: "/portal/search" }, offset: day },
      { contactIdx: 7, type: "page_view" as const, metadata: { page: "/portal" }, offset: 2 * day },
      { contactIdx: 12, type: "listing_view" as const, metadata: { listingAddress: "742 Pelican Bay Blvd" }, offset: 8 * hour },
      { contactIdx: 12, type: "listing_view" as const, metadata: { listingAddress: "450 Waterfront Ave" }, offset: 7 * hour },
      { contactIdx: 12, type: "favorite" as const, metadata: { listingAddress: "742 Pelican Bay Blvd" }, offset: 6 * hour },
    ];
    for (const a of activities) {
      await ctx.db.insert("contactActivity", {
        organizationId: orgId, contactId: contactIds[a.contactIdx],
        activityType: a.type, timestamp: now - a.offset, metadata: a.metadata,
      });
    }

    // ═══════════════════════════════════════════════════════
    // 8. SAVED SEARCHES & FAVORITES
    // ═══════════════════════════════════════════════════════
    await ctx.db.insert("savedSearches", {
      organizationId: orgId, contactId: contactIds[6], name: "Naples under $1M",
      criteria: { maxPrice: 1000000, minBeds: 3, propertyTypes: ["singleFamily", "condo"], communities: ["Park Shore", "Pelican Bay"] },
      alertFrequency: "daily", createdAt: now - 14 * day,
    });
    await ctx.db.insert("savedSearches", {
      organizationId: orgId, contactId: contactIds[0], name: "Pelican Bay Luxury",
      criteria: { minPrice: 2000000, maxPrice: 5000000, minBeds: 4, communities: ["Pelican Bay"] },
      alertFrequency: "instant", createdAt: now - 20 * day,
    });
    await ctx.db.insert("savedSearches", {
      organizationId: orgId, contactId: contactIds[13], name: "Downtown Fort Myers Condos",
      criteria: { maxPrice: 400000, propertyTypes: ["condo"], communities: [] },
      alertFrequency: "weekly", createdAt: now - 10 * day,
    });

    // Favorites
    await ctx.db.insert("favorites", { organizationId: orgId, contactId: contactIds[2], listingId: listingIds[6], createdAt: now - 3 * day });
    await ctx.db.insert("favorites", { organizationId: orgId, contactId: contactIds[6], listingId: listingIds[5], createdAt: now - 5 * day });
    await ctx.db.insert("favorites", { organizationId: orgId, contactId: contactIds[12], listingId: listingIds[0], createdAt: now - 6 * hour });
    await ctx.db.insert("favorites", { organizationId: orgId, contactId: contactIds[0], listingId: listingIds[0], createdAt: now - 10 * day });

    // ═══════════════════════════════════════════════════════
    // 9. EMAIL TEMPLATES
    // ═══════════════════════════════════════════════════════
    const templateIds = [];
    const templates = [
      { name: "Welcome — New Lead", subject: "Welcome to {{agentName}}'s Real Estate Portal", body: "<h2>Welcome, {{firstName}}!</h2><p>Thank you for signing up. I'm here to help you find your perfect home in Southwest Florida.</p><p>Browse properties, save your favorites, and I'll send you updates on new listings that match your criteria.</p><p>Best regards,<br/>{{agentName}}</p>", category: "general" as const, variables: ["firstName", "agentName"] },
      { name: "Property Alert", subject: "{{count}} New Properties Match Your Search", body: "<h2>New Listings for You</h2><p>Hi {{firstName}}, we found {{count}} new properties matching your saved search &ldquo;{{searchName}}&rdquo;.</p><p>{{listings}}</p><p>Happy house hunting!<br/>{{agentName}}</p>", category: "alert" as const, variables: ["firstName", "count", "searchName", "listings", "agentName"] },
      { name: "Open House Follow-up", subject: "Great Meeting You at {{propertyAddress}}!", body: "<h2>Thank You for Visiting!</h2><p>Hi {{firstName}}, it was wonderful meeting you at the open house for {{propertyAddress}}.</p><p>I'd love to help you explore more options or answer any questions about this property.</p><p>Would you like to schedule a private showing?</p><p>Best,<br/>{{agentName}}</p>", category: "drip" as const, variables: ["firstName", "propertyAddress", "agentName"] },
      { name: "Market Update — Monthly", subject: "{{month}} Market Update for Southwest Florida", body: "<h2>Southwest Florida Market Update</h2><p>Hi {{firstName}}, here's your monthly snapshot of the real estate market in our area.</p><p>{{marketStats}}</p><p>Thinking of buying or selling? Let's chat about how these trends affect your plans.</p><p>{{agentName}}</p>", category: "newsletter" as const, variables: ["firstName", "month", "marketStats", "agentName"] },
      { name: "Just Listed", subject: "Just Listed: {{propertyAddress}}", body: "<h2>Just Listed!</h2><p>{{propertyAddress}}</p><p>{{price}} | {{beds}} BD | {{baths}} BA | {{sqft}} SF</p><p>{{description}}</p><p>Schedule a showing today!<br/>{{agentName}}</p>", category: "general" as const, variables: ["propertyAddress", "price", "beds", "baths", "sqft", "description", "agentName"] },
    ];
    for (const t of templates) {
      const id = await ctx.db.insert("emailTemplates", { organizationId: orgId, ...t, createdAt: now - 60 * day });
      templateIds.push(id);
    }

    // ═══════════════════════════════════════════════════════
    // 10. DRIP CAMPAIGNS & ENROLLMENTS
    // ═══════════════════════════════════════════════════════
    const campaign1 = await ctx.db.insert("dripCampaigns", {
      organizationId: orgId, name: "New Lead Welcome Series", triggerTag: "First-time Buyer",
      steps: [
        { delayDays: 0, templateId: templateIds[0], channel: "email" as const },
        { delayDays: 3, templateId: templateIds[2], channel: "email" as const },
        { delayDays: 7, templateId: templateIds[3], channel: "email" as const },
      ],
      isActive: true, createdAt: now - 45 * day,
    });
    const campaign2 = await ctx.db.insert("dripCampaigns", {
      organizationId: orgId, name: "Open House Follow-up", triggerTag: "Open House",
      steps: [
        { delayDays: 1, templateId: templateIds[2], channel: "email" as const },
        { delayDays: 5, templateId: templateIds[1], channel: "email" as const },
      ],
      isActive: true, createdAt: now - 30 * day,
    });

    // Enrollments
    await ctx.db.insert("dripEnrollments", { organizationId: orgId, campaignId: campaign1, contactId: contactIds[2], status: "active", currentStep: 1, nextActionAt: now + 2 * day, enrolledAt: now - 4 * day });
    await ctx.db.insert("dripEnrollments", { organizationId: orgId, campaignId: campaign1, contactId: contactIds[6], status: "active", currentStep: 2, nextActionAt: now + 5 * day, enrolledAt: now - 10 * day });
    await ctx.db.insert("dripEnrollments", { organizationId: orgId, campaignId: campaign2, contactId: contactIds[13], status: "active", currentStep: 0, nextActionAt: now + day, enrolledAt: now - day });
    await ctx.db.insert("dripEnrollments", { organizationId: orgId, campaignId: campaign1, contactId: contactIds[11], status: "completed", currentStep: 3, enrolledAt: now - 30 * day });

    // ═══════════════════════════════════════════════════════
    // 11. ALERTS
    // ═══════════════════════════════════════════════════════
    const alertsData = [
      { type: "behavioral" as const, contactIdx: 3, message: "David Goggins viewed 3 properties in the last hour. High purchase intent detected." },
      { type: "activity" as const, contactIdx: 2, message: "Sophia Moretti favorited 'Ridge Crest Dr' — consider sending a follow-up." },
      { type: "system" as const, message: "Your email domain has been verified. You can now send from your custom domain." },
      { type: "behavioral" as const, contactIdx: 0, message: "Eleanor Vance's engagement score increased to 94. Recommend scheduling a showing." },
      { type: "system" as const, message: "Monthly usage: 342/5,000 emails sent, 89/500 SMS sent." },
      { type: "activity" as const, contactIdx: 12, message: "Victoria Chen (new lead) favorited 742 Pelican Bay Blvd and viewed 3 listings." },
      { type: "behavioral" as const, contactIdx: 9, message: "Thomas Brighton opened your investment newsletter and clicked 2 property links." },
    ];
    for (let i = 0; i < alertsData.length; i++) {
      const a = alertsData[i];
      await ctx.db.insert("alerts", {
        organizationId: orgId,
        contactId: "contactIdx" in a && a.contactIdx !== undefined ? contactIds[a.contactIdx] : undefined,
        type: a.type, message: a.message, isRead: i >= 4,
        createdAt: now - i * 4 * hour,
      });
    }

    // ═══════════════════════════════════════════════════════
    // 12. USAGE LEDGER
    // ═══════════════════════════════════════════════════════
    const periodStart = new Date();
    periodStart.setDate(1); periodStart.setHours(0, 0, 0, 0);
    await ctx.db.insert("usageLedger", {
      organizationId: orgId,
      billingPeriodStart: periodStart.getTime(),
      billingPeriodEnd: periodStart.getTime() + 30 * day,
      emailsSent: 342, emailsLimit: 5000,
      smsSent: 89, smsLimit: 500,
    });

    // ═══════════════════════════════════════════════════════
    // 13. QR CODES
    // ═══════════════════════════════════════════════════════
    await ctx.db.insert("qrCodes", { organizationId: orgId, code: "OH-WIL124", type: "openHouse", destinationUrl: "https://demo.realplatform.com/portal/open-house/willow-lane", scanCount: 47, associatedListingId: listingIds[5], createdAt: now - 7 * day });
    await ctx.db.insert("qrCodes", { organizationId: orgId, code: "NC-WATER450", type: "newConstruction", destinationUrl: "https://demo.realplatform.com/portal/listings/waterfront-ave", scanCount: 23, associatedListingId: listingIds[7], createdAt: now - 14 * day });
    await ctx.db.insert("qrCodes", { organizationId: orgId, code: "CT-ELEANOR", type: "contact", destinationUrl: "https://demo.realplatform.com/portal/contact", scanCount: 12, associatedContactId: contactIds[0], createdAt: now - 30 * day });

    // ═══════════════════════════════════════════════════════
    // 14. BLOG POSTS
    // ═══════════════════════════════════════════════════════
    await ctx.db.insert("blogPosts", { organizationId: orgId, title: "5 Things to Know Before Buying in Naples", slug: "5-things-buying-naples", content: "<h2>Your Guide to Naples Real Estate</h2><p>Naples, Florida is one of the most sought-after real estate markets in the country. Here are five essential things every buyer should know before making an offer...</p><h3>1. Understand the Seasonal Market</h3><p>Naples sees significant price fluctuations between season (January-April) and off-season. Savvy buyers can find better deals in the summer months.</p><h3>2. HOA Fees Matter</h3><p>Many Naples communities have HOAs with fees ranging from $500 to $5,000+ per month. Factor these into your budget.</p><h3>3. Flood Insurance</h3><p>Being in a coastal area, many properties require flood insurance. Check FEMA flood maps for your target areas.</p><h3>4. New Construction vs. Resale</h3><p>Naples has a booming new construction market, but resale homes often come with established landscaping and lower per-sqft costs.</p><h3>5. Work with a Local Expert</h3><p>The Naples market moves fast. Having a local agent who knows the neighborhoods, school districts, and hidden gem communities is invaluable.</p>", isPublished: true, publishedAt: now - 7 * day, createdAt: now - 10 * day });
    await ctx.db.insert("blogPosts", { organizationId: orgId, title: "Q4 2025 Southwest Florida Market Report", slug: "q4-2025-swfl-market-report", content: "<h2>Market Overview</h2><p>The Southwest Florida real estate market continues to show strength heading into 2026...</p><p><strong>Median Sale Price:</strong> $485,000 (+8% YoY)</p><p><strong>Average Days on Market:</strong> 42 days</p><p><strong>Active Listings:</strong> 3,247</p><p>Demand for 4-bedroom family homes in Naples has risen by 12% this quarter, driven by continued relocation from the Northeast and Midwest.</p>", isPublished: true, publishedAt: now - 30 * day, createdAt: now - 35 * day });
    await ctx.db.insert("blogPosts", { organizationId: orgId, title: "Open House Tips for Sellers", slug: "open-house-tips-sellers", content: "<h2>Make Your Open House a Success</h2><p>Draft in progress...</p>", isPublished: false, createdAt: now - 3 * day });

    // ═══════════════════════════════════════════════════════
    // 15. NEWSLETTERS
    // ═══════════════════════════════════════════════════════
    await ctx.db.insert("newsletters", { organizationId: orgId, name: "March 2026 Newsletter", subject: "March Market Update & New Listings", body: "<h1>Your March Real Estate Update</h1><p>Spring is here and so are exciting new listings!</p>", recipientFilter: "all", recipientCount: 284, status: "sent", sentAt: now - 5 * day, stats: { sent: 284, opens: 167, clicks: 43, bounces: 2 }, createdAt: now - 7 * day });
    await ctx.db.insert("newsletters", { organizationId: orgId, name: "April Open House Digest", subject: "This Weekend's Open Houses", body: "<h1>Open Houses This Weekend</h1><p>Don't miss these showings!</p>", recipientFilter: "tags", recipientTags: ["Pre-Approved", "First-time Buyer"], recipientCount: 45, status: "scheduled", scheduledAt: now + 2 * day, createdAt: now - day });

    // ═══════════════════════════════════════════════════════
    // 16. VERIFICATION RESULTS
    // ═══════════════════════════════════════════════════════
    for (let i = 0; i < Math.min(8, contactIds.length); i++) {
      const c = contactsData[i];
      if (c.primaryEmail) {
        await ctx.db.insert("verificationResults", {
          organizationId: orgId, contactId: contactIds[i],
          field: "primaryEmail", value: c.primaryEmail,
          provider: "mock", status: i < 6 ? "valid" : "unknown",
          verifiedAt: now - 15 * day,
        });
      }
      if (c.primaryPhone) {
        await ctx.db.insert("verificationResults", {
          organizationId: orgId, contactId: contactIds[i],
          field: "primaryPhone", value: c.primaryPhone,
          provider: "mock", status: "valid", lineType: "mobile",
          verifiedAt: now - 15 * day,
        });
      }
    }

    // ═══════════════════════════════════════════════════════
    // 17. PROPERTY RECORDS (LEEPA)
    // ═══════════════════════════════════════════════════════
    await ctx.db.insert("propertyRecords", { organizationId: orgId, parcelId: "00420640009", ownerName: "Robert & Patricia King", mailingAddress: "26180 Woodlyn Dr, Bonita Springs, FL 34134", propertyAddress: "26180 Woodlyn Dr, Bonita Springs, FL 34134", subdivision: "Spanish Wells", assessedValue: 1450000, marketValue: 1890000, yearBuilt: 2015, landUse: "Single Family", acreage: 0.35, lastFetchedAt: now - 5 * day });
    await ctx.db.insert("propertyRecords", { organizationId: orgId, parcelId: "62841240008", ownerName: "Katherine & Richard Blackwell", mailingAddress: "8751 Bay Colony Dr, Naples, FL 34108", propertyAddress: "8751 Bay Colony Dr, Naples, FL 34108", subdivision: "Bay Colony", assessedValue: 3800000, marketValue: 5200000, yearBuilt: 2010, landUse: "Single Family", acreage: 0.48, lastFetchedAt: now - 3 * day });

    // ═══════════════════════════════════════════════════════
    // 18. SOCIAL POSTS
    // ═══════════════════════════════════════════════════════
    await ctx.db.insert("socialPosts", { organizationId: orgId, content: "Just listed! Stunning 5BR estate in Pelican Bay. $4.25M. DM for a private tour! 🏠✨ #NaplesRealEstate #LuxuryLiving", platforms: ["facebook", "instagram"], status: "published", publishedAt: now - 3 * day, engagement: { likes: 47, comments: 8, shares: 12, clicks: 23 }, createdAt: now - 3 * day });
    await ctx.db.insert("socialPosts", { organizationId: orgId, content: "Open House this Saturday! 124 Willow Lane, Naples. 11AM-2PM. Modern farmhouse charm meets coastal living. See you there! 🏡", platforms: ["facebook", "instagram", "linkedin"], status: "scheduled", scheduledAt: now + 2 * day, createdAt: now - day });
    await ctx.db.insert("socialPosts", { organizationId: orgId, content: "Q4 market update: Naples median home price up 8% YoY. Demand for 4BR family homes surging. Is it time to make your move?", platforms: ["linkedin"], status: "published", publishedAt: now - 10 * day, engagement: { likes: 31, comments: 5, shares: 8, clicks: 15 }, createdAt: now - 10 * day });

    // ═══════════════════════════════════════════════════════
    // 19. AUDIENCE SEGMENTS
    // ═══════════════════════════════════════════════════════
    await ctx.db.insert("audienceSegments", { organizationId: orgId, name: "Hot Leads", description: "Contacts with high engagement scores who are actively browsing", filters: { minScore: 75, hasEmail: true, lastActivityDays: 14 }, matchCount: 6, createdAt: now - 20 * day });
    await ctx.db.insert("audienceSegments", { organizationId: orgId, name: "Luxury Buyers", description: "Pre-approved buyers in the luxury segment", filters: { tags: ["Luxury", "Pre-Approved"], minScore: 50 }, matchCount: 4, createdAt: now - 15 * day });
    await ctx.db.insert("audienceSegments", { organizationId: orgId, name: "Cold Leads — Re-engagement", description: "Contacts who haven't been active in 30+ days", filters: { lastActivityDays: 30, hasEmail: true }, matchCount: 3, lastExportedAt: now - 7 * day, createdAt: now - 10 * day });

    // ═══════════════════════════════════════════════════════
    // 20. FEATURE FLAGS
    // ═══════════════════════════════════════════════════════
    await ctx.db.insert("featureFlags", { name: "ai_lead_scoring", description: "AI-powered behavioral lead scoring", isEnabled: false, scope: "global" });
    await ctx.db.insert("featureFlags", { name: "social_posting", description: "Social media post scheduling", isEnabled: true, scope: "tier", tiers: ["team", "brokerage"] });
    await ctx.db.insert("featureFlags", { name: "custom_domain", description: "Custom domain support", isEnabled: true, scope: "tier", tiers: ["team", "brokerage"] });
    await ctx.db.insert("featureFlags", { name: "newsletter_builder", description: "Drag-and-drop newsletter builder", isEnabled: true, scope: "global" });
    await ctx.db.insert("featureFlags", { name: "beta_ai_insights", description: "AI-generated market insights (beta)", isEnabled: true, scope: "percentage", percentage: 25 });

    // ═══════════════════════════════════════════════════════
    // 21. RECALCULATE BEHAVIORAL SCORES FROM SEEDED ACTIVITY
    // ═══════════════════════════════════════════════════════
    const scoreWeights: Record<string, number> = {
      listing_view: 1, search: 1, favorite: 3, showing_request: 10,
      saved_search_created: 5, return_visit: 2, email_open: 1,
      email_click: 2, page_view: 0, open_house_visit: 5, qr_scan: 1,
    };
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    const since = now - thirtyDaysMs;
    for (const contactId of contactIds) {
      const contactActivities = await ctx.db
        .query("contactActivity")
        .withIndex("by_contactId_timestamp", (q: any) =>
          q.eq("contactId", contactId).gte("timestamp", since)
        )
        .collect();

      let score = 0;
      for (const activity of contactActivities) {
        score += scoreWeights[activity.activityType] ?? 0;
      }
      if (score > 0) {
        await ctx.db.patch(contactId, { behavioralScore: score });
      }
    }

    // ═══════════════════════════════════════════════════════
    // Summary
    // ═══════════════════════════════════════════════════════
    return {
      seeded: {
        contacts: contactIds.length,
        listings: listingIds.length,
        transactions: txnIds.length,
        transactionChecklistItems: txnsData.length * 14,
        transactionTimelineEvents: "varies",
        transactionDocuments: 12,
        showings: showings.length,
        tasks: tasksData.length,
        communications: comms.length,
        contactActivity: activities.length,
        savedSearches: 3,
        favorites: 4,
        emailTemplates: templates.length,
        dripCampaigns: 2,
        dripEnrollments: 4,
        alerts: alertsData.length,
        usageLedger: 1,
        qrCodes: 3,
        blogPosts: 3,
        newsletters: 2,
        verificationResults: "up to 16",
        propertyRecords: 2,
        socialPosts: 3,
        audienceSegments: 3,
        featureFlags: 5,
      },
      skipped: {
        organizations: "already exists (passed as arg)",
        users: "created by Clerk webhooks",
        socialAccounts: "requires OAuth tokens",
        emailSyncAccounts: "requires OAuth tokens",
        rateLimits: "runtime-only",
      },
    };
}

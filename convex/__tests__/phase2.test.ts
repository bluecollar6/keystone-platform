import { describe, it, expect } from "vitest";
import { api, internal } from "../_generated/api";
import {
  createTestConvex,
  createTestOrg,
  createTestContact,
  makeIdentity,
} from "./helpers.test";

// ─── Communications ──────────────────────────────────────────────────────────

describe("Phase 2: communications.createRecord", () => {
  it("should create a communication record with correct fields", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_a" });
    const contactId = await createTestContact(t, orgId, {
      primaryName: "Alice",
      primaryEmail: "alice@example.com",
    });

    const commId = await t.mutation(internal.communications.createRecord, {
      contactId,
      channel: "email",
      direction: "outbound",
      subject: "Welcome!",
      body: "<p>Hello Alice</p>",
      status: "sent",
      externalId: "resend_msg_123",
    });

    expect(commId).toBeDefined();

    // Verify the record via a direct DB read
    await t.run(async (ctx) => {
      const comm = await ctx.db.get(commId);
      expect(comm).not.toBeNull();
      expect(comm!.organizationId).toEqual(orgId);
      expect(comm!.contactId).toEqual(contactId);
      expect(comm!.channel).toBe("email");
      expect(comm!.direction).toBe("outbound");
      expect(comm!.subject).toBe("Welcome!");
      expect(comm!.body).toBe("<p>Hello Alice</p>");
      expect(comm!.status).toBe("sent");
      expect(comm!.externalId).toBe("resend_msg_123");
      expect(comm!.createdAt).toBeGreaterThan(0);
    });
  });
});

describe("Phase 2: communications.updateStatus", () => {
  it("should change status and create activity for opens", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_a" });
    const contactId = await createTestContact(t, orgId, {
      primaryName: "Alice",
    });

    await t.mutation(internal.communications.createRecord, {
      contactId,
      channel: "email",
      direction: "outbound",
      status: "sent",
      externalId: "resend_open_test",
    });

    const updatedId = await t.mutation(internal.communications.updateStatus, {
      externalId: "resend_open_test",
      status: "opened",
    });

    expect(updatedId).toBeDefined();

    // Verify status was updated
    await t.run(async (ctx) => {
      const comm = await ctx.db.get(updatedId!);
      expect(comm!.status).toBe("opened");
    });

    // Verify contactActivity was created for the open event
    await t.run(async (ctx) => {
      const activities = await ctx.db
        .query("contactActivity")
        .withIndex("by_contactId", (q) => q.eq("contactId", contactId))
        .collect();
      expect(activities).toHaveLength(1);
      expect(activities[0].activityType).toBe("email_open");
    });
  });

  it("should create activity for clicks", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_a" });
    const contactId = await createTestContact(t, orgId, {
      primaryName: "Bob",
    });

    await t.mutation(internal.communications.createRecord, {
      contactId,
      channel: "email",
      direction: "outbound",
      status: "sent",
      externalId: "resend_click_test",
    });

    await t.mutation(internal.communications.updateStatus, {
      externalId: "resend_click_test",
      status: "clicked",
    });

    await t.run(async (ctx) => {
      const activities = await ctx.db
        .query("contactActivity")
        .withIndex("by_contactId", (q) => q.eq("contactId", contactId))
        .collect();
      expect(activities).toHaveLength(1);
      expect(activities[0].activityType).toBe("email_click");
    });
  });

  it("should not create activity for non-engagement status updates", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_a" });
    const contactId = await createTestContact(t, orgId, {
      primaryName: "Carol",
    });

    await t.mutation(internal.communications.createRecord, {
      contactId,
      channel: "email",
      direction: "outbound",
      status: "sent",
      externalId: "resend_bounce_test",
    });

    await t.mutation(internal.communications.updateStatus, {
      externalId: "resend_bounce_test",
      status: "bounced",
    });

    await t.run(async (ctx) => {
      const activities = await ctx.db
        .query("contactActivity")
        .withIndex("by_contactId", (q) => q.eq("contactId", contactId))
        .collect();
      expect(activities).toHaveLength(0);
    });
  });
});

// ─── Communication Log ───────────────────────────────────────────────────────

describe("Phase 2: communicationLog.logCall", () => {
  it("should create a call record", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const contactId = await asOrgA.mutation(api.contacts.create, {
      primaryName: "Alice",
    });

    const callId = await asOrgA.mutation(api.communicationLog.logCall, {
      contactId,
      direction: "outbound",
      body: "Discussed listing options",
    });

    expect(callId).toBeDefined();

    await t.run(async (ctx) => {
      const call = await ctx.db.get(callId);
      expect(call!.channel).toBe("call");
      expect(call!.direction).toBe("outbound");
      expect(call!.body).toBe("Discussed listing options");
      expect(call!.status).toBe("delivered");
    });
  });
});

describe("Phase 2: communicationLog.addNote", () => {
  it("should create a note record", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const contactId = await asOrgA.mutation(api.contacts.create, {
      primaryName: "Bob",
    });

    const noteId = await asOrgA.mutation(api.communicationLog.addNote, {
      contactId,
      body: "Client prefers morning showings",
    });

    expect(noteId).toBeDefined();

    await t.run(async (ctx) => {
      const note = await ctx.db.get(noteId);
      expect(note!.channel).toBe("note");
      expect(note!.direction).toBe("outbound");
      expect(note!.body).toBe("Client prefers morning showings");
    });
  });
});

describe("Phase 2: communicationLog.listFiltered", () => {
  it("should filter by channel", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const contactId = await asOrgA.mutation(api.contacts.create, {
      primaryName: "Alice",
    });

    await asOrgA.mutation(api.communicationLog.logCall, {
      contactId,
      direction: "outbound",
      body: "Phone call",
    });
    await asOrgA.mutation(api.communicationLog.addNote, {
      contactId,
      body: "A note",
    });

    const calls = await asOrgA.query(api.communicationLog.listFiltered, {
      contactId,
      channel: "call",
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].channel).toBe("call");

    const notes = await asOrgA.query(api.communicationLog.listFiltered, {
      contactId,
      channel: "note",
    });
    expect(notes).toHaveLength(1);
    expect(notes[0].channel).toBe("note");
  });

  it("should filter by direction", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const contactId = await asOrgA.mutation(api.contacts.create, {
      primaryName: "Bob",
    });

    await asOrgA.mutation(api.communicationLog.logCall, {
      contactId,
      direction: "outbound",
    });
    await asOrgA.mutation(api.communicationLog.logCall, {
      contactId,
      direction: "inbound",
    });

    const outbound = await asOrgA.query(api.communicationLog.listFiltered, {
      contactId,
      direction: "outbound",
    });
    expect(outbound).toHaveLength(1);
    expect(outbound[0].direction).toBe("outbound");
  });

  it("should filter by search term in body", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const contactId = await asOrgA.mutation(api.contacts.create, {
      primaryName: "Carol",
    });

    await asOrgA.mutation(api.communicationLog.addNote, {
      contactId,
      body: "Discussed waterfront properties",
    });
    await asOrgA.mutation(api.communicationLog.addNote, {
      contactId,
      body: "Follow up next week",
    });

    const results = await asOrgA.query(api.communicationLog.listFiltered, {
      contactId,
      search: "waterfront",
    });
    expect(results).toHaveLength(1);
    expect(results[0].body).toContain("waterfront");
  });
});

// ─── Templates CRUD ──────────────────────────────────────────────────────────

describe("Phase 2: templates CRUD", () => {
  it("should create, update, and list templates", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const templateId = await asOrgA.mutation(api.templates.create, {
      name: "Welcome Email",
      subject: "Welcome {{firstName}}!",
      body: "<p>Hello {{firstName}}, welcome aboard.</p>",
      category: "drip",
      variables: ["{{firstName}}"],
    });

    expect(templateId).toBeDefined();

    // Get
    const template = await asOrgA.query(api.templates.get, { id: templateId });
    expect(template!.name).toBe("Welcome Email");
    expect(template!.subject).toBe("Welcome {{firstName}}!");
    expect(template!.category).toBe("drip");

    // Update
    await asOrgA.mutation(api.templates.update, {
      id: templateId,
      name: "Updated Welcome",
      subject: "Hi {{firstName}}!",
    });

    const updated = await asOrgA.query(api.templates.get, { id: templateId });
    expect(updated!.name).toBe("Updated Welcome");
    expect(updated!.subject).toBe("Hi {{firstName}}!");
    // Body should remain unchanged
    expect(updated!.body).toBe("<p>Hello {{firstName}}, welcome aboard.</p>");

    // List
    const { templates } = await asOrgA.query(api.templates.list, {});
    expect(templates).toHaveLength(1);
  });

  it("should delete a template not used in active campaigns", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const templateId = await asOrgA.mutation(api.templates.create, {
      name: "Deletable",
      subject: "Test",
      body: "Test",
    });

    await asOrgA.mutation(api.templates.remove, { id: templateId });

    const { templates } = await asOrgA.query(api.templates.list, {});
    expect(templates).toHaveLength(0);
  });

  it("should block deletion if template is used in active campaign", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const templateId = await asOrgA.mutation(api.templates.create, {
      name: "Campaign Template",
      subject: "Step 1",
      body: "Content",
    });

    // Create a campaign using this template
    const campaignId = await asOrgA.mutation(api.campaigns.create, {
      name: "Buyer Drip",
      steps: [{ delayDays: 1, templateId, channel: "email" }],
    });

    // Activate the campaign
    await asOrgA.mutation(api.campaigns.toggleActive, { id: campaignId });

    // Should block deletion
    await expect(
      asOrgA.mutation(api.templates.remove, { id: templateId })
    ).rejects.toThrow('This template is used in the campaign "Buyer Drip". Choose another template there first, then delete it.');
  });
});

// ─── Campaigns ───────────────────────────────────────────────────────────────

describe("Phase 2: campaigns.create and toggleActive", () => {
  it("should create a campaign as inactive and toggle it active", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const templateId = await asOrgA.mutation(api.templates.create, {
      name: "Template",
      subject: "Hello",
      body: "World",
    });

    const campaignId = await asOrgA.mutation(api.campaigns.create, {
      name: "New Buyer Campaign",
      triggerTag: "Buyer",
      steps: [
        { delayDays: 0, templateId, channel: "email" },
        { delayDays: 3, templateId, channel: "email" },
      ],
    });

    // Should start inactive
    const campaign = await asOrgA.query(api.campaigns.get, { id: campaignId });
    expect(campaign!.isActive).toBe(false);
    expect(campaign!.name).toBe("New Buyer Campaign");
    expect(campaign!.steps).toHaveLength(2);

    // Toggle active
    const result = await asOrgA.mutation(api.campaigns.toggleActive, {
      id: campaignId,
    });
    expect(result.isActive).toBe(true);

    // Toggle back to inactive
    const result2 = await asOrgA.mutation(api.campaigns.toggleActive, {
      id: campaignId,
    });
    expect(result2.isActive).toBe(false);
  });
});

// ─── Enrollments ─────────────────────────────────────────────────────────────

describe("Phase 2: enrollments", () => {
  it("should enroll a contact and prevent duplicate enrollment", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const templateId = await asOrgA.mutation(api.templates.create, {
      name: "Template",
      subject: "Hello",
      body: "World",
    });

    const campaignId = await asOrgA.mutation(api.campaigns.create, {
      name: "Drip",
      steps: [{ delayDays: 1, templateId, channel: "email" }],
    });

    const contactId = await asOrgA.mutation(api.contacts.create, {
      primaryName: "Alice",
      primaryEmail: "alice@example.test",
    });

    const enrollmentId = await asOrgA.mutation(api.enrollments.enroll, {
      campaignId,
      contactId,
    });

    expect(enrollmentId).toBeDefined();

    // Verify enrollment
    const enrollments = await asOrgA.query(api.enrollments.listByContact, {
      contactId,
    });
    expect(enrollments).toHaveLength(1);
    expect(enrollments[0].status).toBe("active");
    expect(enrollments[0].currentStep).toBe(0);

    // Duplicate enrollment should throw
    await expect(
      asOrgA.mutation(api.enrollments.enroll, { campaignId, contactId })
    ).rejects.toThrow("Alice is already in this campaign.");
  });

  it("should support pause, resume, and cancel state transitions", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const templateId = await asOrgA.mutation(api.templates.create, {
      name: "T",
      subject: "S",
      body: "B",
    });

    const campaignId = await asOrgA.mutation(api.campaigns.create, {
      name: "Drip",
      steps: [{ delayDays: 1, templateId, channel: "email" }],
    });

    const contactId = await asOrgA.mutation(api.contacts.create, {
      primaryName: "Bob",
      primaryEmail: "bob@example.test",
    });

    const enrollmentId = await asOrgA.mutation(api.enrollments.enroll, {
      campaignId,
      contactId,
    });

    // Pause
    await asOrgA.mutation(api.enrollments.pause, { id: enrollmentId });
    let enrollments = await asOrgA.query(api.enrollments.listByContact, {
      contactId,
    });
    expect(enrollments[0].status).toBe("paused");

    // Cannot pause again
    await expect(
      asOrgA.mutation(api.enrollments.pause, { id: enrollmentId })
    ).rejects.toThrow("This person is not getting the emails now, so there is nothing to pause.");

    // Resume
    await asOrgA.mutation(api.enrollments.resume, { id: enrollmentId });
    enrollments = await asOrgA.query(api.enrollments.listByContact, {
      contactId,
    });
    expect(enrollments[0].status).toBe("active");

    // Cannot resume an active enrollment
    await expect(
      asOrgA.mutation(api.enrollments.resume, { id: enrollmentId })
    ).rejects.toThrow("This person is not paused.");

    // Cancel
    await asOrgA.mutation(api.enrollments.cancel, { id: enrollmentId });
    enrollments = await asOrgA.query(api.enrollments.listByContact, {
      contactId,
    });
    expect(enrollments[0].status).toBe("completed");
  });
});

// ─── Multi-tenant isolation ──────────────────────────────────────────────────

describe("Phase 2: Multi-tenant isolation", () => {
  it("Org A cannot see Org B communication logs", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "org-a" });
    await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "org-b" });

    const asOrgA = t.withIdentity(makeIdentity("org_a"));
    const asOrgB = t.withIdentity(makeIdentity("org_b"));

    const contactA = await asOrgA.mutation(api.contacts.create, {
      primaryName: "A Contact",
    });
    const contactB = await asOrgB.mutation(api.contacts.create, {
      primaryName: "B Contact",
    });

    await asOrgA.mutation(api.communicationLog.addNote, {
      contactId: contactA,
      body: "Org A note",
    });
    await asOrgB.mutation(api.communicationLog.addNote, {
      contactId: contactB,
      body: "Org B note",
    });

    // Org A should not see Org B's notes
    const aComms = await asOrgA.query(api.communicationLog.listFiltered, {
      contactId: contactB,
    });
    expect(aComms).toHaveLength(0);
  });

  it("Org A cannot see Org B templates", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "org-a" });
    await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "org-b" });

    const asOrgA = t.withIdentity(makeIdentity("org_a"));
    const asOrgB = t.withIdentity(makeIdentity("org_b"));

    await asOrgA.mutation(api.templates.create, {
      name: "A Template",
      subject: "A",
      body: "A",
    });
    await asOrgB.mutation(api.templates.create, {
      name: "B Template",
      subject: "B",
      body: "B",
    });

    const aTemplates = (await asOrgA.query(api.templates.list, {})).templates;
    expect(aTemplates).toHaveLength(1);
    expect(aTemplates[0].name).toBe("A Template");

    const bTemplates = (await asOrgB.query(api.templates.list, {})).templates;
    expect(bTemplates).toHaveLength(1);
    expect(bTemplates[0].name).toBe("B Template");
  });

  it("Org A cannot see Org B campaigns", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "org-a" });
    await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "org-b" });

    const asOrgA = t.withIdentity(makeIdentity("org_a"));
    const asOrgB = t.withIdentity(makeIdentity("org_b"));

    const tplA = await asOrgA.mutation(api.templates.create, {
      name: "T",
      subject: "S",
      body: "B",
    });
    const tplB = await asOrgB.mutation(api.templates.create, {
      name: "T",
      subject: "S",
      body: "B",
    });

    await asOrgA.mutation(api.campaigns.create, {
      name: "A Campaign",
      steps: [{ delayDays: 1, templateId: tplA, channel: "email" }],
    });
    await asOrgB.mutation(api.campaigns.create, {
      name: "B Campaign",
      steps: [{ delayDays: 1, templateId: tplB, channel: "email" }],
    });

    const aCampaigns = await asOrgA.query(api.campaigns.list, {});
    expect(aCampaigns).toHaveLength(1);
    expect(aCampaigns[0].name).toBe("A Campaign");
  });

  it("Org A cannot see Org B enrollments", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "org-a" });
    await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "org-b" });

    const asOrgA = t.withIdentity(makeIdentity("org_a"));
    const asOrgB = t.withIdentity(makeIdentity("org_b"));

    const tplB = await asOrgB.mutation(api.templates.create, {
      name: "T",
      subject: "S",
      body: "B",
    });
    const campaignB = await asOrgB.mutation(api.campaigns.create, {
      name: "B Campaign",
      steps: [{ delayDays: 1, templateId: tplB, channel: "email" }],
    });
    const contactB = await asOrgB.mutation(api.contacts.create, {
      primaryName: "B Contact",
      primaryEmail: "b@example.test",
    });

    await asOrgB.mutation(api.enrollments.enroll, {
      campaignId: campaignB,
      contactId: contactB,
    });

    // Org A trying to list enrollments for Org B's contact
    const enrollments = await asOrgA.query(api.enrollments.listByContact, {
      contactId: contactB,
    });
    expect(enrollments).toHaveLength(0);
  });
});

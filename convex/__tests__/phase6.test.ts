import { describe, it, expect } from "vitest";
import { api } from "../_generated/api";
import {
  createTestConvex,
  createTestOrg,
  createTestContact,
  makeIdentity,
} from "./helpers.test";
import { Id } from "../_generated/dataModel";

// ─── transactions.create ───────────────────────────────────────────────────

describe("transactions:create", () => {
  it("creates a transaction with all fields and generates a checklist", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_tc", subdomain: "txn-create" });
    const contactId = await createTestContact(t, orgId, {
      primaryName: "Buyer Bob",
      primaryEmail: "bob@txn.com",
    });
    const asOrg = t.withIdentity(makeIdentity("org_tc"));

    const closingDate = Date.now() + 30 * 24 * 60 * 60 * 1000;
    const txnId = await asOrg.mutation(api.transactions.create, {
      contactId,
      propertyAddress: "100 Palm Ave, Naples FL",
      price: 450000,
      closingDate,
      type: "buyer",
      notes: "First-time buyer",
    });
    expect(txnId).toBeDefined();

    const txn = await asOrg.query(api.transactions.get, { id: txnId });
    expect(txn).not.toBeNull();
    expect(txn!.propertyAddress).toBe("100 Palm Ave, Naples FL");
    expect(txn!.price).toBe(450000);
    expect(txn!.type).toBe("buyer");
    expect(txn!.status).toBe("active");
    expect(txn!.notes).toBe("First-time buyer");
    expect(txn!.checklist).toBeDefined();
    expect(txn!.checklist!.length).toBeGreaterThan(0);
    expect(txn!.progressPercent).toBe(0);
    expect(txn!.timeline).toBeDefined();
    expect(txn!.timeline!.length).toBe(1);
    expect(txn!.timeline![0].action).toBe("created");
  });

  it("creates seller and dual transactions", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_tsd", subdomain: "txn-types" });
    const contactId = await createTestContact(t, orgId, { primaryName: "Seller Sam" });
    const asOrg = t.withIdentity(makeIdentity("org_tsd"));

    const sellerId = await asOrg.mutation(api.transactions.create, {
      contactId,
      propertyAddress: "200 Elm St",
      type: "seller",
    });
    const dualId = await asOrg.mutation(api.transactions.create, {
      contactId,
      propertyAddress: "300 Oak Ln",
      type: "dual",
    });

    const seller = await asOrg.query(api.transactions.get, { id: sellerId });
    expect(seller!.type).toBe("seller");
    expect(seller!.checklist!.length).toBeGreaterThan(0);

    const dual = await asOrg.query(api.transactions.get, { id: dualId });
    expect(dual!.type).toBe("dual");
    expect(dual!.checklist!.length).toBeGreaterThan(0);
  });

  it("rejects creating a transaction with a contact from another org", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_txa", subdomain: "txn-cross-a" });
    const orgBId = await createTestOrg(t, { clerkOrgId: "org_txb", subdomain: "txn-cross-b" });

    const contactB = await createTestContact(t, orgBId, { primaryName: "Other Contact" });
    const asOrgA = t.withIdentity(makeIdentity("org_txa"));

    await expect(
      asOrgA.mutation(api.transactions.create, {
        contactId: contactB,
        propertyAddress: "Hacked",
        type: "buyer",
      })
    ).rejects.toThrow("Contact not found");
  });
});

// ─── transactions.updateStatus ─────────────────────────────────────────────

describe("transactions:updateStatus", () => {
  async function createActiveTxn(
    t: ReturnType<typeof createTestConvex>,
    clerkOrgId: string,
    subdomain: string
  ) {
    const orgId = await createTestOrg(t, { clerkOrgId, subdomain });
    const contactId = await createTestContact(t, orgId, { primaryName: "Status Tester" });
    const asOrg = t.withIdentity(makeIdentity(clerkOrgId));
    const txnId = await asOrg.mutation(api.transactions.create, {
      contactId,
      propertyAddress: "123 Status St",
      type: "buyer",
    });
    return { orgId, contactId, txnId, asOrg };
  }

  it("allows active -> pending -> closed", async () => {
    const t = createTestConvex();
    const { txnId, asOrg } = await createActiveTxn(t, "org_us1", "status-1");

    await asOrg.mutation(api.transactions.updateStatus, {
      id: txnId,
      status: "pending",
    });
    let txn = await asOrg.query(api.transactions.get, { id: txnId });
    expect(txn!.status).toBe("pending");

    await asOrg.mutation(api.transactions.updateStatus, {
      id: txnId,
      status: "closed",
    });
    txn = await asOrg.query(api.transactions.get, { id: txnId });
    expect(txn!.status).toBe("closed");
  });

  it("allows active -> canceled", async () => {
    const t = createTestConvex();
    const { txnId, asOrg } = await createActiveTxn(t, "org_us2", "status-2");

    await asOrg.mutation(api.transactions.updateStatus, {
      id: txnId,
      status: "canceled",
    });
    const txn = await asOrg.query(api.transactions.get, { id: txnId });
    expect(txn!.status).toBe("canceled");
  });

  it("allows going back: pending -> active", async () => {
    const t = createTestConvex();
    const { txnId, asOrg } = await createActiveTxn(t, "org_us3", "status-3");

    await asOrg.mutation(api.transactions.updateStatus, {
      id: txnId,
      status: "pending",
    });

    await asOrg.mutation(api.transactions.updateStatus, { id: txnId, status: "active" });
    expect((await asOrg.query(api.transactions.get, { id: txnId }))!.status).toBe("active");
  });

  it("reopens a closed deal, and keeps it in the timeline", async () => {
    const t = createTestConvex();
    const { txnId, asOrg } = await createActiveTxn(t, "org_us4", "status-4");

    await asOrg.mutation(api.transactions.updateStatus, { id: txnId, status: "pending" });
    await asOrg.mutation(api.transactions.updateStatus, { id: txnId, status: "closed" });

    await asOrg.mutation(api.transactions.updateStatus, { id: txnId, status: "pending" });
    const txn = await asOrg.query(api.transactions.get, { id: txnId });
    expect(txn!.status).toBe("pending");
    expect(txn!.timeline.at(-1)!.details).toBe("Reopened: changed from closed to under contract");
  });

  it("reopens a canceled deal, and will not close one that is not pending", async () => {
    const t = createTestConvex();
    const { txnId, asOrg } = await createActiveTxn(t, "org_us5", "status-5");

    await asOrg.mutation(api.transactions.updateStatus, { id: txnId, status: "canceled" });

    const close = () => asOrg.mutation(api.transactions.updateStatus, { id: txnId, status: "closed" });
    await expect(close()).rejects.toThrow("Mark this deal as under contract before you close it.");
    await asOrg.mutation(api.transactions.updateStatus, { id: txnId, status: "active" });
    await expect(close()).rejects.toThrow("Mark this deal as under contract before you close it.");
    expect((await asOrg.query(api.transactions.get, { id: txnId }))!.status).toBe("active");
  });

  it("records status changes in the timeline", async () => {
    const t = createTestConvex();
    const { txnId, asOrg } = await createActiveTxn(t, "org_us6", "status-6");

    await asOrg.mutation(api.transactions.updateStatus, { id: txnId, status: "pending" });

    const txn = await asOrg.query(api.transactions.get, { id: txnId });
    expect(txn!.timeline!.length).toBeGreaterThanOrEqual(2);
    const statusChange = txn!.timeline!.find((e: any) => e.action === "status_change");
    expect(statusChange).toBeDefined();
    expect(statusChange!.details).toContain("active");
    expect(statusChange!.details).toContain("under contract");
  });
});

// ─── transactions.toggleChecklistItem ──────────────────────────────────────

describe("transactions:toggleChecklistItem", () => {
  it("toggles a checklist item to completed and back", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_cl", subdomain: "checklist-org" });
    const contactId = await createTestContact(t, orgId, { primaryName: "Checklist User" });
    const asOrg = t.withIdentity(makeIdentity("org_cl"));

    const txnId = await asOrg.mutation(api.transactions.create, {
      contactId,
      propertyAddress: "123 Check St",
      type: "buyer",
    });

    let txn = await asOrg.query(api.transactions.get, { id: txnId });
    const firstItemId = txn!.checklist![0].id;

    // Toggle on
    await asOrg.mutation(api.transactions.toggleChecklistItem, {
      transactionId: txnId,
      itemId: firstItemId,
    });

    txn = await asOrg.query(api.transactions.get, { id: txnId });
    const item = txn!.checklist!.find((i) => i.id === firstItemId);
    expect(item!.completed).toBe(true);
    expect(item!.completedAt).toBeDefined();
    expect(txn!.progressPercent).toBeGreaterThan(0);

    // Toggle off
    await asOrg.mutation(api.transactions.toggleChecklistItem, {
      transactionId: txnId,
      itemId: firstItemId,
    });

    txn = await asOrg.query(api.transactions.get, { id: txnId });
    const itemOff = txn!.checklist!.find((i) => i.id === firstItemId);
    expect(itemOff!.completed).toBe(false);
    expect(itemOff!.completedAt).toBeUndefined();
  });
});

// ─── transactions.addChecklistItem ─────────────────────────────────────────

describe("transactions:addChecklistItem", () => {
  it("adds a custom item to the checklist", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_aci", subdomain: "add-item-org" });
    const contactId = await createTestContact(t, orgId, { primaryName: "Add Item User" });
    const asOrg = t.withIdentity(makeIdentity("org_aci"));

    const txnId = await asOrg.mutation(api.transactions.create, {
      contactId,
      propertyAddress: "456 Custom St",
      type: "seller",
    });

    let txn = await asOrg.query(api.transactions.get, { id: txnId });
    const originalLength = txn!.checklist!.length;

    await asOrg.mutation(api.transactions.addChecklistItem, {
      transactionId: txnId,
      title: "Custom follow-up task",
      dueDate: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });

    txn = await asOrg.query(api.transactions.get, { id: txnId });
    expect(txn!.checklist!.length).toBe(originalLength + 1);

    const newItem = txn!.checklist!.find((i) => i.title === "Custom follow-up task");
    expect(newItem).toBeDefined();
    expect(newItem!.completed).toBe(false);
  });
});

// ─── documents.create and listByTransaction ────────────────────────────────

describe("documents:create and listByTransaction", () => {
  it("creates a document linked to a transaction and lists it", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_doc", subdomain: "doc-org" });
    const contactId = await createTestContact(t, orgId, { primaryName: "Doc User" });
    const asOrg = t.withIdentity(makeIdentity("org_doc"));

    const txnId = await asOrg.mutation(api.transactions.create, {
      contactId,
      propertyAddress: "789 Document Dr",
      type: "buyer",
    });

    const docId = await asOrg.mutation(api.documents.create, {
      transactionId: txnId,
      name: "Purchase Agreement.pdf",
      url: "https://storage.example.com/purchase-agreement.pdf",
      category: "contract",
    });
    expect(docId).toBeDefined();

    await asOrg.mutation(api.documents.create, {
      transactionId: txnId,
      name: "Inspection Report.pdf",
      url: "https://storage.example.com/inspection.pdf",
      category: "inspection",
    });

    const docs = await asOrg.query(api.documents.listByTransaction, {
      transactionId: txnId,
    });
    expect(docs).toHaveLength(2);
    const names = docs.map((d: any) => d.name).sort();
    expect(names).toEqual(["Inspection Report.pdf", "Purchase Agreement.pdf"]);
  });

  it("rejects creating a document for another org's transaction", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_doca", subdomain: "doc-a" });
    const orgBId = await createTestOrg(t, { clerkOrgId: "org_docb", subdomain: "doc-b" });
    const contactB = await createTestContact(t, orgBId, { primaryName: "Org B Contact" });

    const asOrgB = t.withIdentity(makeIdentity("org_docb"));
    const txnId = await asOrgB.mutation(api.transactions.create, {
      contactId: contactB,
      propertyAddress: "Org B Property",
      type: "seller",
    });

    const asOrgA = t.withIdentity(makeIdentity("org_doca"));
    await expect(
      asOrgA.mutation(api.documents.create, {
        transactionId: txnId,
        name: "Hacked.pdf",
        url: "https://evil.com/file.pdf",
        category: "other",
      })
    ).rejects.toThrow("Deal not found");
  });
});

// ─── tasksCrud CRUD ────────────────────────────────────────────────────────

describe("tasksCrud:create, update, complete", () => {
  it("creates a task with all fields", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_task", subdomain: "task-org" });
    const contactId = await createTestContact(t, orgId, { primaryName: "Task Contact" });
    const asOrg = t.withIdentity(makeIdentity("org_task"));

    const txnId = await asOrg.mutation(api.transactions.create, {
      contactId,
      propertyAddress: "Task Property",
      type: "buyer",
    });

    const taskId = await asOrg.mutation(api.tasksCrud.create, {
      title: "Follow up on inspection",
      description: "Call inspector for report",
      dueDate: Date.now() + 3 * 24 * 60 * 60 * 1000,
      linkedContactId: contactId,
      linkedTransactionId: txnId,
      priority: "high",
    });
    expect(taskId).toBeDefined();

    const task = await asOrg.query(api.tasksCrud.get, { id: taskId });
    expect(task).not.toBeNull();
    expect(task!.title).toBe("Follow up on inspection");
    expect(task!.priority).toBe("high");
    expect(task!.status).toBe("pending");
    expect(task!.linkedContactId).toBe(contactId);
    expect(task!.linkedTransactionId).toBe(txnId);
  });

  it("updates a task", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_tu", subdomain: "task-update" });
    const asOrg = t.withIdentity(makeIdentity("org_tu"));

    const taskId = await asOrg.mutation(api.tasksCrud.create, {
      title: "Original title",
      priority: "low",
    });

    await asOrg.mutation(api.tasksCrud.update, {
      id: taskId,
      title: "Updated title",
      priority: "high",
      status: "in_progress",
    });

    const task = await asOrg.query(api.tasksCrud.get, { id: taskId });
    expect(task!.title).toBe("Updated title");
    expect(task!.priority).toBe("high");
    expect(task!.status).toBe("in_progress");
  });

  it("completes a task via status update", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_tcomp", subdomain: "task-complete" });
    const asOrg = t.withIdentity(makeIdentity("org_tcomp"));

    const taskId = await asOrg.mutation(api.tasksCrud.create, {
      title: "Task to complete",
    });

    await asOrg.mutation(api.tasksCrud.update, {
      id: taskId,
      status: "completed",
    });

    const task = await asOrg.query(api.tasksCrud.get, { id: taskId });
    expect(task!.status).toBe("completed");
  });

  it("deletes a task", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_tdel", subdomain: "task-delete" });
    const asOrg = t.withIdentity(makeIdentity("org_tdel"));

    const taskId = await asOrg.mutation(api.tasksCrud.create, {
      title: "Delete me",
    });

    await asOrg.mutation(api.tasksCrud.remove, { id: taskId });

    const task = await asOrg.query(api.tasksCrud.get, { id: taskId });
    expect(task).toBeNull();
  });
});

// ─── tasksCrud.listUpcoming ────────────────────────────────────────────────

describe("tasksCrud:listUpcoming", () => {
  it("returns upcoming and overdue tasks, excludes completed", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_tup", subdomain: "task-upcoming" });
    const asOrg = t.withIdentity(makeIdentity("org_tup"));

    const now = Date.now();

    // Overdue task (due yesterday)
    await asOrg.mutation(api.tasksCrud.create, {
      title: "Overdue task",
      dueDate: now - 24 * 60 * 60 * 1000,
    });

    // Due in 3 days (upcoming)
    await asOrg.mutation(api.tasksCrud.create, {
      title: "Soon task",
      dueDate: now + 3 * 24 * 60 * 60 * 1000,
    });

    // Due in 14 days (beyond 7-day window, should not appear)
    await asOrg.mutation(api.tasksCrud.create, {
      title: "Far future task",
      dueDate: now + 14 * 24 * 60 * 60 * 1000,
    });

    // Completed task (should not appear)
    const completedId = await asOrg.mutation(api.tasksCrud.create, {
      title: "Done task",
      dueDate: now + 1 * 24 * 60 * 60 * 1000,
    });
    await asOrg.mutation(api.tasksCrud.update, {
      id: completedId,
      status: "completed",
    });

    // No due date (should not appear in upcoming)
    await asOrg.mutation(api.tasksCrud.create, {
      title: "No date task",
    });

    const upcoming = await asOrg.query(api.tasksCrud.listUpcoming, {});
    expect(upcoming).toHaveLength(2);
    // Overdue first (sorted by dueDate ascending)
    expect(upcoming[0].title).toBe("Overdue task");
    expect(upcoming[1].title).toBe("Soon task");
  });
});

// ─── Multi-tenant isolation ────────────────────────────────────────────────

describe("phase6:multi-tenant isolation", () => {
  it("Org A cannot see Org B's transactions", async () => {
    const t = createTestConvex();
    const orgAId = await createTestOrg(t, { clerkOrgId: "org_tia", subdomain: "txn-iso-a" });
    const orgBId = await createTestOrg(t, { clerkOrgId: "org_tib", subdomain: "txn-iso-b" });

    const contactA = await createTestContact(t, orgAId, { primaryName: "Contact A" });
    const contactB = await createTestContact(t, orgBId, { primaryName: "Contact B" });

    const asOrgA = t.withIdentity(makeIdentity("org_tia"));
    const asOrgB = t.withIdentity(makeIdentity("org_tib"));

    await asOrgA.mutation(api.transactions.create, {
      contactId: contactA,
      propertyAddress: "Org A Property",
      type: "buyer",
    });
    const txnB = await asOrgB.mutation(api.transactions.create, {
      contactId: contactB,
      propertyAddress: "Org B Property",
      type: "seller",
    });

    const aList = await asOrgA.query(api.transactions.listPage, {
      today: "2026-12-10", status: "active", paginationOpts: { numItems: 25, cursor: null },
    });
    expect(aList.page.map((deal) => deal.propertyAddress)).toEqual(["Org A Property"]);

    // Org A cannot get Org B's transaction
    const result = await asOrgA.query(api.transactions.get, { id: txnB });
    expect(result).toBeNull();
  });

  it("Org A cannot update status on Org B's transaction", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_tusa", subdomain: "txn-us-a" });
    const orgBId = await createTestOrg(t, { clerkOrgId: "org_tusb", subdomain: "txn-us-b" });
    const contactB = await createTestContact(t, orgBId, { primaryName: "Contact B" });

    const asOrgB = t.withIdentity(makeIdentity("org_tusb"));
    const txnB = await asOrgB.mutation(api.transactions.create, {
      contactId: contactB,
      propertyAddress: "B Property",
      type: "buyer",
    });

    const asOrgA = t.withIdentity(makeIdentity("org_tusa"));
    await expect(
      asOrgA.mutation(api.transactions.updateStatus, {
        id: txnB,
        status: "pending",
      })
    ).rejects.toThrow("Deal not found");
  });

  it("Org A cannot see Org B's documents", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_dia", subdomain: "doc-iso-a" });
    const orgBId = await createTestOrg(t, { clerkOrgId: "org_dib", subdomain: "doc-iso-b" });
    const contactB = await createTestContact(t, orgBId, { primaryName: "Doc Contact B" });

    const asOrgB = t.withIdentity(makeIdentity("org_dib"));
    const txnB = await asOrgB.mutation(api.transactions.create, {
      contactId: contactB,
      propertyAddress: "B Doc Property",
      type: "buyer",
    });
    await asOrgB.mutation(api.documents.create, {
      transactionId: txnB,
      name: "Secret Doc.pdf",
      url: "https://example.com/secret.pdf",
      category: "contract",
    });

    const asOrgA = t.withIdentity(makeIdentity("org_dia"));
    const docs = await asOrgA.query(api.documents.listByTransaction, {
      transactionId: txnB,
    });
    expect(docs).toHaveLength(0);
  });

  it("Org A cannot see or modify Org B's tasks", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_tka", subdomain: "task-iso-a" });
    await createTestOrg(t, { clerkOrgId: "org_tkb", subdomain: "task-iso-b" });

    const asOrgA = t.withIdentity(makeIdentity("org_tka"));
    const asOrgB = t.withIdentity(makeIdentity("org_tkb"));

    const taskB = await asOrgB.mutation(api.tasksCrud.create, {
      title: "Org B Task",
    });

    // Org A cannot see it
    const task = await asOrgA.query(api.tasksCrud.get, { id: taskB });
    expect(task).toBeNull();

    // Org A cannot update it
    await expect(
      asOrgA.mutation(api.tasksCrud.update, { id: taskB, title: "Hacked" })
    ).rejects.toThrow("Task not found");

    // Org A cannot delete it
    await expect(
      asOrgA.mutation(api.tasksCrud.remove, { id: taskB })
    ).rejects.toThrow("Task not found");
  });
});

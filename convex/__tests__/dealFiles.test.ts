import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import { documentDisposition, documentFileName, safeFileName } from "../lib/deals";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/** A deal of workspace A with one uploaded file on it, and people to open it. */
async function setup(type = "application/pdf", name = "Signed contract") {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run((ctx) => ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_looks", role: "assistant", name: "L", email: "l@example.test", createdAt: 1 }));
  const a = t.withIdentity(makeIdentity("org_a"));
  const contactId = await createTestContact(t, orgA, { primaryName: "Dana Buyer" });
  const deal = await a.mutation(api.transactions.create, { contactId, propertyAddress: "1 A St", type: "buyer" });
  const { file, id } = await t.run(async (ctx) => {
    const storageId = await ctx.storage.store(new Blob(["the contract"], { type }));
    // convex-test does not record the upload's Content-Type; write it the way production would have.
    await (ctx.db as unknown as { patch: (id: string, value: { contentType: string }) => Promise<void> }).patch(storageId, { contentType: type });
    const document = { organizationId: orgA, transactionId: deal, name, url: "", storageId, category: "contract" as const, uploadedAt: 1 };
    return { file: storageId, id: await ctx.db.insert("transactionDocuments", document) };
  });
  return {
    t, a, deal, file, id, orgB,
    looks: t.withIdentity(makeIdentity("org_a", "user_looks")),
    b: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}
const open = (who: { fetch: (path: string) => Promise<Response> }, id: string, more = "") => who.fetch(`/deal-file?id=${encodeURIComponent(id)}${more}`);

describe("opening a file uploaded to a deal", () => {
  it("sends it to the workspace's people, also one who may only look, under its saved name and never to be kept or guessed at", async () => {
    const { a, looks, id } = await setup();
    for (const who of [a, looks]) {
      const answer = await open(who, id);
      expect(answer.status).toBe(200);
      expect(await answer.text()).toBe("the contract");
      expect(Object.fromEntries(answer.headers)).toMatchObject({
        "content-type": "application/pdf",
        "content-disposition": `inline; filename="Signed contract.pdf"; filename*=UTF-8''Signed%20contract.pdf`,
        "x-content-type-options": "nosniff",
        "cache-control": "private, no-store",
      });
      expect(answer.headers.get("access-control-allow-origin")).toBeNull();
    }
  });

  it("needs a token, and takes the workspace from it alone, whatever the address says", async () => {
    const { t, b, id } = await setup();
    expect((await open(t, id)).status).toBe(401);
    expect((await open(b, id, "&organizationId=org_a&orgId=org_a&userId=user_a")).status).toBe(404);
  });

  it("goes by the document's own workspace too, should a row ever point at another workspace's deal", async () => {
    const { t, a, b, id, orgB } = await setup();
    await t.run((ctx) => ctx.db.patch(id, { organizationId: orgB }));
    for (const who of [a, b]) expect((await open(who, id)).status).toBe(404);
  });

  it("says the same of one that is not there, another workspace's, only a link, one whose file is gone, and one on a deleted deal", async () => {
    const { t, a, b, deal, file, id } = await setup();
    const link = await a.mutation(api.documents.create, { transactionId: deal, name: "Link", url: "https://a.com", category: "other" });
    const answers = [await open(b, id), await open(a, link), await open(a, "nothing"), await open(a, ""), await open(a, file)];
    await t.run((ctx) => ctx.db.patch(deal, { deletingAt: 1 }));
    answers.push(await open(a, id));
    await t.run(async (ctx) => {
      await ctx.db.patch(deal, { deletingAt: undefined });
      await ctx.storage.delete(file);
    });
    answers.push(await open(a, id));
    await a.mutation(api.documents.remove, { id });
    answers.push(await open(a, id));
    // And of any file, for someone signed in who has no workspace, or one not set up here.
    answers.push(await open(t.withIdentity({ subject: "user_new", issuer: "https://clerk.test" }), id), await open(t.withIdentity(makeIdentity("org_unknown")), id));
    for (const answer of answers) expect([answer.status, await answer.text()]).toEqual([404, "Not found"]);
  });

  it("stops one person after 60 in a minute, and nobody else", async () => {
    const { a, looks, id } = await setup();
    for (let n = 0; n < 60; n++) expect((await open(a, id)).status).toBe(200);
    expect((await open(a, id)).status).toBe(429);
    expect((await open(looks, id)).status).toBe(200);
  });

  it("a kind from before kinds were checked is saved, never shown as a page", async () => {
    const { a, id } = await setup("text/html", "page.html");
    const answer = await open(a, id);
    expect(answer.headers.get("content-type")).toBe("application/octet-stream");
    expect(answer.headers.get("content-disposition")).toMatch(/^attachment; /);
  });
});

describe("the name a file is saved under", () => {
  const named = (name: string, type = "application/pdf") => documentDisposition(name, type);
  it("keeps the saved name, with the ending of its kind", () => {
    expect(named("Offer.PDF")).toBe(`inline; filename="Offer.PDF"; filename*=UTF-8''Offer.PDF`);
    expect(named("Photo.jpeg", "image/jpeg")).toContain('filename="Photo.jpeg"');
    for (const type of ["constructor", "__proto__", "hasOwnProperty", ""]) expect(named("a.pdf", type)).toMatch(/^attachment; filename="a\.pdf";/);
    expect(named("offer.exe")).toContain('filename="offer.exe.pdf"');
    expect(named("Contrat d'été")).toBe(`inline; filename="Contrat d'_t_.pdf"; filename*=UTF-8''Contrat%20d%27%C3%A9t%C3%A9.pdf`);
  });

  it("fits on a disk, cut by whole characters and never in its ending, and is no name Windows keeps for itself", () => {
    const bytes = (text: string) => new TextEncoder().encode(text).length;
    const long = documentFileName("🏡".repeat(200), "application/pdf");
    expect(long).toBe(`${"🏡".repeat(59)}.pdf`);
    expect(bytes(documentFileName("é".repeat(200), "image/png"))).toBeLessThanOrEqual(240);
    expect(documentFileName(`${"a".repeat(235)} b.PDF`, "application/pdf")).toBe(`${"a".repeat(235)}.PDF`);
    for (const name of ["CON", "nul.pdf", "Com1", "LPT9.x", "aux"]) expect(documentFileName(name, "application/pdf")).toMatch(/^_.+\.pdf$/i);
    expect(documentFileName("con", "")).toBe("_con");
    expect(["Contract", "Console", "COM10"].map((name) => documentFileName(name, "application/pdf"))).toEqual(["Contract.pdf", "Console.pdf", "COM10.pdf"]);
    // The words are cut, not what comes after them.
    const zip = safeFileName("x".repeat(300), " documents, part 1 of 2.zip");
    expect([bytes(zip), zip.endsWith("x documents, part 1 of 2.zip")]).toEqual([240, true]);
  });

  it("takes out what could end the header, name a folder or hide the kind", () => {
    const header = named('..\\../etc/"pass\r\nSet-Cookie: a=b;‮fdp\uD800');
    expect(header).not.toMatch(/[\r\n\\/‮]/);
    expect(header.match(/"/g)).toHaveLength(2);
    expect(header).toContain("Set-Cookie a=b fdp.pdf");
    expect(named('"/\\')).toContain('filename="document.pdf"');
    // It is a header a browser takes.
    expect(() => new Headers({ "Content-Disposition": header })).not.toThrow();
  });
});

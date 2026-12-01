import { expect, it, vi } from "vitest";
import { verifyContactImportBackend, IMPORT_BACKEND_UPDATE_MESSAGE, contactImportFailureMessage } from "@/lib/contact-import-readiness";

it("rejects an older or unreachable backend before importing contacts", async () => {
  for (const status of [null, {}, { contactAddressImport: false }]) {
    await expect(verifyContactImportBackend(async () => status)).rejects.toThrow(IMPORT_BACKEND_UPDATE_MESSAGE);
  }
  const read = vi.fn().mockRejectedValue(new Error("Function not found / private diagnostics"));
  await expect(verifyContactImportBackend(read)).rejects.toThrow(IMPORT_BACKEND_UPDATE_MESSAGE);
  await expect(verifyContactImportBackend(async () => ({ version: "0.2.0", contactAddressImport: true }))).resolves.toBeUndefined();
});

it("describes saved batches accurately without exposing backend payloads", () => {
  expect(contactImportFailureMessage(0)).toContain("before any saves were confirmed");
  expect(contactImportFailureMessage(25)).toContain("after saving 25 contacts");
  expect(contactImportFailureMessage(25)).toContain("Skip duplicates");
});

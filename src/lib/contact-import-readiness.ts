export const IMPORT_BACKEND_UPDATE_MESSAGE = "Contact import needs a workspace update before it can save addresses. No contacts were imported. Reload this page and try again. If this continues, contact support.";

/** Check the backend used by this browser, before the first data mutation. */
export async function verifyContactImportBackend(readStatus: () => Promise<unknown>): Promise<void> {
  let status: unknown;
  try { status = await readStatus(); } catch { throw new Error(IMPORT_BACKEND_UPDATE_MESSAGE); }
  if (!status || typeof status !== "object" || !("contactAddressImport" in status) || status.contactAddressImport !== true) {
    throw new Error(IMPORT_BACKEND_UPDATE_MESSAGE);
  }
}

export function contactImportFailureMessage(saved: number): string {
  return saved > 0
    ? `Import paused after saving ${saved} contacts. The remaining contacts were not imported. Retry with Skip duplicates to keep the saved contacts.`
    : "Import paused before any saves were confirmed. Retry with Skip duplicates to avoid adding contacts twice. If this continues, contact support.";
}

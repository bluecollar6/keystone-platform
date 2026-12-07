/**
 * The agent's word that a listing and its photos are theirs: where the copied
 * photos came from, as kept on the property. Plain values only, so the add
 * form, the backend and the property page all read it the same way.
 */

/** Where copied photos came from when the page's own link is not known. */
export const PHOTO_SOURCE_PASTED = "pasted page";
export const PHOTO_SOURCE_SAVED = "saved page";

const MAX_SOURCE_LINK = 2048;

/** The source tidied for keeping: a plain web link, or one of the two kinds of page. Null for anything else. */
export function cleanPhotoSource(raw: string): string | null {
  const text = raw.trim();
  if (text === PHOTO_SOURCE_PASTED || text === PHOTO_SOURCE_SAVED) return text;
  if (text.length > MAX_SOURCE_LINK) return null;
  let url: URL;
  try { url = new URL(text); } catch { return null; }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) return null;
  url.hash = "";
  const tidy = url.toString();
  return tidy.length > MAX_SOURCE_LINK ? null : tidy;
}

/** The source as the agent reads it: "zillow.com", or "a pasted page" / "a saved page". */
export function photoSourceLabel(source: string): string {
  if (source === PHOTO_SOURCE_PASTED || source === PHOTO_SOURCE_SAVED) return `a ${source}`;
  try {
    return new URL(source).hostname.replace(/^www\./i, "");
  } catch {
    return "a listing page";
  }
}

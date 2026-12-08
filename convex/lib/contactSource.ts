/**
 * How you met someone, as a contact stores it, and the words a person might
 * write for it in a spreadsheet. Shared by the import screen (its preview and
 * what it sends) and importBatch, so what the preview promises is what is saved.
 */
export type ContactSource = "website" | "openHouse" | "referral" | "socialMedia" | "manual" | "other";

/** The wording the product itself shows for each. */
export const CONTACT_SOURCE_LABELS: Record<ContactSource, string> = {
  website: "Website",
  openHouse: "Open house",
  referral: "Referral",
  socialMedia: "Social media",
  manual: "I already knew them",
  other: "Other",
};

const squeeze = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "");

// Each stored value and each label the product has shown, with case, spaces and punctuation ignored:
// "Referral", "REFERRAL", "Open House", "open-house", "openHouse", "Social_Media", "I already knew them".
const KNOWN = new Map<string, ContactSource>(
  (Object.entries(CONTACT_SOURCE_LABELS) as [ContactSource, string][]).flatMap(([value, label]) => [
    [squeeze(value), value],
    [squeeze(label), value],
  ]),
);

/** The stored source a person's wording means, or undefined when it is not one the product knows. */
export function contactSourceFromText(text: string | undefined): ContactSource | undefined {
  return text ? KNOWN.get(squeeze(text)) : undefined;
}

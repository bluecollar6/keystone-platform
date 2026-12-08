/**
 * The keys a contact is found by when someone new arrives: an imported row, a
 * text message, a form. Stored on every contact (like nameKey) and indexed, so
 * finding a match reads only the people who share the key, never the whole
 * workspace. A key only narrows the search: whoever reads by it checks the
 * real values on each person found, as before.
 */
import { normalizeUsPhone } from "../../src/lib/sms-consent";

type Address = { street: string; city: string; state: string; zip: string };

type Keyed = {
  primaryName: string;
  primaryPhone?: string;
  spousePhone?: string;
  mailingAddress?: Address;
};

/** The longest mailing key stored, in characters: room for any real name and address, and a small index entry. */
export const MAILING_KEY_MAX = 300;

/**
 * A phone number as it is compared: digits only, without a leading US 1
 * (the rule texting and the import have always used). No key when no digits.
 */
export function contactPhoneKey(phone?: string): string | undefined {
  if (!phone) return undefined;
  return normalizeUsPhone(phone) || undefined;
}

/**
 * The name and mailing address as the import compares them, each trimmed,
 * lower-cased and with runs of spaces made one. Only when the street and ZIP
 * are filled in: a name alone is not enough to call two people the same.
 */
export function contactMailingIdentity(contact: { primaryName: string; mailingAddress?: Address }): string | undefined {
  const address = contact.mailingAddress;
  if (!address?.street.trim() || !address.zip.trim()) return undefined;
  return JSON.stringify(
    [contact.primaryName, address.street, address.city, address.state, address.zip].map((value) =>
      value.trim().toLowerCase().replace(/\s+/g, " "),
    ),
  );
}

/** The mailing identity as stored for the index, cut by whole characters to MAILING_KEY_MAX. */
export function contactMailingKey(contact: { primaryName: string; mailingAddress?: Address }): string | undefined {
  const identity = contactMailingIdentity(contact);
  return identity === undefined ? undefined : Array.from(identity).slice(0, MAILING_KEY_MAX).join("");
}

/** The three match keys stored on every contact. Recompute them whenever a name, phone or mailing address changes. */
export function contactMatchKeys(contact: Keyed) {
  return {
    phoneKey: contactPhoneKey(contact.primaryPhone),
    spousePhoneKey: contactPhoneKey(contact.spousePhone),
    mailingKey: contactMailingKey(contact),
  };
}

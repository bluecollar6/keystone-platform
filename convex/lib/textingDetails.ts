import { normalizeUsPhone } from "../../src/lib/sms-consent";
import { isStandInAddress } from "./platformDomain";

/**
 * The details the phone carriers will ask for before a workspace may text, and what is still missing from them.
 * Shared by the server and the Texting page, so it must not import server code.
 */
export type TextingDetails = {
  businessType: "sole_proprietor" | "business";
  legalName: string;
  ein?: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  website?: string;
  contactFirstName: string;
  contactLastName: string;
  contactEmail: string;
  contactPhone: string;
};

const US_STATES = new Set(
  "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" "),
);

/** The details as they are kept: trimmed, at most 200 characters each, the tax ID as digits. */
export function cleanDetails(details: TextingDetails): TextingDetails {
  const text = (value: string) => value.trim().slice(0, 200);
  const optional = (value: string | undefined) => (value?.trim() ? text(value) : undefined);
  return {
    businessType: details.businessType,
    legalName: text(details.legalName),
    ein: details.businessType === "business" ? optional(details.ein?.replace(/[^0-9]/g, "")) : undefined,
    street: text(details.street),
    city: text(details.city),
    state: text(details.state).toUpperCase(),
    zip: text(details.zip),
    website: optional(details.website),
    contactFirstName: text(details.contactFirstName),
    contactLastName: text(details.contactLastName),
    contactEmail: text(details.contactEmail).toLowerCase(),
    contactPhone: text(details.contactPhone),
  };
}

export type DetailNeeds = Partial<Record<keyof TextingDetails, string>>;

/**
 * Numbers typed only to get past the box. Two kinds can never be real: no tax ID starts with 00, and no US phone
 * number has an area code, or the three digits after it, starting with 0 or 1. One digit repeated is refused too: such
 * a number could be somebody's (11-1111111 to 99-9999999 start as real tax IDs do), but is far likelier made up.
 */
const oneDigit = (digits: string) => /^(.)\1*$/.test(digits);
const neverATaxId = (digits: string) => digits.startsWith("00") || oneDigit(digits);
const neverAPhone = (digits: string) => !/^[2-9][0-9]{2}[2-9]/.test(digits) || oneDigit(digits);

/** What each box still needs, in plain words, by box. Empty when the details are complete. */
export function detailNeeds(given: TextingDetails): DetailNeeds {
  const details = cleanDetails(given);
  const needs: DetailNeeds = {};
  if (!details.legalName) {
    needs.legalName =
      details.businessType === "business"
        ? "Add the legal business name, exactly as it appears on your tax paperwork."
        : "Add your full legal name.";
  }
  if (details.businessType === "business") {
    const ein = details.ein ?? "";
    if (!/^[0-9]{9}$/.test(ein)) needs.ein = "Add the 9-digit business tax ID (EIN).";
    else if (neverATaxId(ein)) needs.ein = "This is not a real tax ID. Copy the 9 digits from your IRS paperwork.";
  }
  if (!details.street) needs.street = "Add the street address.";
  if (!details.city) needs.city = "Add the city.";
  if (!US_STATES.has(details.state)) needs.state = "Add the state as two letters, for example FL.";
  if (!/^[0-9]{5}(-[0-9]{4})?$/.test(details.zip)) needs.zip = "Add a 5-digit ZIP code.";
  if (details.website && !/^https:\/\/[^\s.]+\.[^\s]+$/i.test(details.website)) needs.website = "The website should start with https://";
  else if (details.website && isStandInAddress(details.website)) {
    needs.website = "This address does not work yet. Enter your own website, or leave the box empty.";
  }
  if (!details.contactFirstName) needs.contactFirstName = "Add the first name of the person to contact.";
  if (!details.contactLastName) needs.contactLastName = "Add the last name of the person to contact.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.contactEmail)) needs.contactEmail = "Add a working email address for the contact person.";
  const mobile = normalizeUsPhone(details.contactPhone);
  if (mobile.length !== 10) needs.contactPhone = "Add a 10-digit mobile number for the contact person.";
  else if (neverAPhone(mobile)) needs.contactPhone = "This is not a real US phone number. Check the digits.";
  return needs;
}

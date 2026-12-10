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
  if (details.businessType === "business" && !/^[0-9]{9}$/.test(details.ein ?? "")) needs.ein = "Add the 9-digit business tax ID (EIN).";
  if (!details.street) needs.street = "Add the street address.";
  if (!details.city) needs.city = "Add the city.";
  if (!US_STATES.has(details.state)) needs.state = "Add the state as two letters, for example FL.";
  if (!/^[0-9]{5}(-[0-9]{4})?$/.test(details.zip)) needs.zip = "Add a 5-digit ZIP code.";
  if (details.website && !/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(details.website)) needs.website = "The website should start with https://";
  else if (details.website && isStandInAddress(details.website)) {
    needs.website = "This address does not work yet. Enter your own website, or leave the box empty.";
  }
  if (!details.contactFirstName) needs.contactFirstName = "Add the first name of the person to contact.";
  if (!details.contactLastName) needs.contactLastName = "Add the last name of the person to contact.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.contactEmail)) needs.contactEmail = "Add a working email address for the contact person.";
  if (normalizeUsPhone(details.contactPhone).length !== 10) needs.contactPhone = "Add a 10-digit mobile number for the contact person.";
  return needs;
}

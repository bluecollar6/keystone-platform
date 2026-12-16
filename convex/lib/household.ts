import { ConvexError, v } from "convex/values";
import { cleanPersonEmail, cleanPersonName, cleanPersonPhone } from "./deals";

/**
 * A household of more than two. The first household member stays in the contact's spouse fields, which texting,
 * copies of emails, bounces, verification and merge fields read; the others are kept here, as contact details only:
 * nothing is sent to them and nothing is matched by them.
 */

/** How many more household members a contact can have, after the first. */
export const HOUSEHOLD_MORE_MAX = 5;

export const householdMemberValidator = v.object({
  name: v.string(),
  phone: v.optional(v.string()),
  email: v.optional(v.string()),
});

export type HouseholdMember = { name: string; phone?: string; email?: string };

/**
 * The members as they are stored: each name trimmed, on one line, at most 120 characters; a phone and an email that are
 * ones (the email in small letters), each left out when empty. Refused with words for the person, as a deal's people.
 */
export function cleanHousehold(members: HouseholdMember[]): HouseholdMember[] {
  if (members.length > HOUSEHOLD_MORE_MAX) throw new ConvexError(`Add up to ${HOUSEHOLD_MORE_MAX} more household members.`);
  return members.map((member) => {
    const phone = cleanPersonPhone(member.phone ?? "");
    const email = cleanPersonEmail(member.email ?? "")?.toLowerCase();
    return { name: cleanPersonName(member.name), ...(phone ? { phone } : {}), ...(email ? { email } : {}) };
  });
}

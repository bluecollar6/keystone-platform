/**
 * The platform's own web address: workspaces get `{subdomain}.` this, and email goes out from `mail.` this. A stand-in
 * until the product has its real name; changing it here changes it everywhere (the app imports it through
 * src/lib/constants.ts). Links already printed on QR codes or sent in emails keep the address they were made with.
 */
export const PLATFORM_DOMAIN: string = "realplatform.com";

/** The stand-in itself, which is nobody's working website. Stays as it is when PLATFORM_DOMAIN gets the real name. */
const STAND_IN = "realplatform.com";

/** Whether a web address is on the stand-in, so it must never be given to anyone as an agent's real site. */
export function isStandInAddress(address: string): boolean {
  const host = address.trim().toLowerCase().replace(/^https?:\/\//, "").split(/[/:?#]/)[0];
  return host === STAND_IN || host.endsWith(`.${STAND_IN}`);
}

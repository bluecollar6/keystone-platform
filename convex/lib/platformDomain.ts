/**
 * The platform's own web address: workspaces get `{subdomain}.` this, and email goes out from `mail.` this. A stand-in
 * until the product has its real name; changing it here changes it everywhere (the app imports it through
 * src/lib/constants.ts). Links already printed on QR codes or sent in emails keep the address they were made with.
 */
export const PLATFORM_DOMAIN = "realplatform.com";

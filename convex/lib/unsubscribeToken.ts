/**
 * The signed links in marketing emails: the unsubscribe link (one per contact
 * and address, no expiry) and the "email me again" confirmation link (one per
 * stop, with an expiry). Web Crypto only, so the same code signs in "use node"
 * actions and verifies in the default runtime. Verification needs no database
 * read: a token that does not verify is refused before anything is looked up.
 *
 * Secrets: UNSUBSCRIBE_LINK_SECRET (and, while rotating, the old one in
 * UNSUBSCRIBE_LINK_SECRET_PREVIOUS), each base64 of at least 32 random bytes,
 * set on the Convex deployment only (docs/deployment-guide.md). Tokens carry a
 * key id, so links signed with the previous secret keep working after rotation.
 */

/** The fewest random bytes a secret must decode to. */
export const MIN_SECRET_BYTES = 32;
/** Bytes of the address check kept in the token. */
const ADDRESS_BYTES = 16;
/** How long an "email me again" link the person asked for works. */
export const AGAIN_PERSON_MS = 24 * 60 * 60 * 1000;
/** How long an "email me again" link the agent asked for works. */
export const AGAIN_AGENT_MS = 7 * 24 * 60 * 60 * 1000;

const encoder = new TextEncoder();

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecode(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  try {
    const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4));
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch {
    return null;
  }
}

/** The secret's bytes, or null when it is missing, not base64, or shorter than MIN_SECRET_BYTES. */
export function secretBytes(value: string | undefined): Uint8Array<ArrayBuffer> | null {
  const text = value?.trim();
  if (!text) return null;
  try {
    const binary = atob(text);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return bytes.length >= MIN_SECRET_BYTES ? bytes : null;
  } catch {
    return null;
  }
}

type Key = { id: string; key: CryptoKey };

async function importKey(bytes: Uint8Array<ArrayBuffer>): Promise<Key> {
  // The key id is a short fingerprint of the secret: it names the key without revealing it.
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const key = await crypto.subtle.importKey("raw", bytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  return { id: base64UrlEncode(digest.slice(0, 6)), key };
}

/** The signing key (the current secret) and every key that may verify (current, then previous). */
export type LinkKeys = { signing: Key; verifying: Key[] };

/** The keys from the environment, or null when the current secret is not set up (nothing may then be sent). */
export async function linkKeysFromEnv(env: Record<string, string | undefined> = process.env): Promise<LinkKeys | null> {
  const current = secretBytes(env.UNSUBSCRIBE_LINK_SECRET);
  if (!current) return null;
  const signing = await importKey(current);
  const previousBytes = secretBytes(env.UNSUBSCRIBE_LINK_SECRET_PREVIOUS);
  const previous = previousBytes ? await importKey(previousBytes) : null;
  return { signing, verifying: previous && previous.id !== signing.id ? [signing, previous] : [signing] };
}

/** Whether the unsubscribe link can be made: the current secret is set and long enough. */
export function linkSecretReady(env: Record<string, string | undefined> = process.env): boolean {
  return secretBytes(env.UNSUBSCRIBE_LINK_SECRET) !== null;
}

async function sign(key: CryptoKey, message: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
}

/** The address, keyed: so a token names an address without containing it. */
async function addressCheck(key: CryptoKey, address: string): Promise<string> {
  const mac = await sign(key, `address:v1|${address.trim().toLowerCase()}`);
  return base64UrlEncode(mac.slice(0, ADDRESS_BYTES));
}

async function verifyMac(key: CryptoKey, message: string, mac: string): Promise<boolean> {
  const bytes = base64UrlDecode(mac);
  if (!bytes || bytes.length !== 32) return false;
  // crypto.subtle.verify compares in constant time.
  return await crypto.subtle.verify("HMAC", key, bytes, encoder.encode(message));
}

const ID_PATTERN = /^[A-Za-z0-9]{10,64}$/;
const PART_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** The unsubscribe token for one contact at one address. */
export async function signUnsubscribe(keys: LinkKeys, contactId: string, address: string): Promise<string> {
  const { id, key } = keys.signing;
  const check = await addressCheck(key, address);
  const mac = await sign(key, `unsubscribe:v1|${id}|${contactId}|${check}`);
  return `${id}.${contactId}.${check}.${base64UrlEncode(mac)}`;
}

/** A verified unsubscribe token: the contact it names, and a check of the address it was sent to. */
export type UnsubscribeClaim = { contactId: string; matchesAddress: (address: string | undefined) => Promise<boolean> };

/** The claim in a token that verifies, or null. No database read happens before this. */
export async function verifyUnsubscribe(keys: LinkKeys | null, token: string): Promise<UnsubscribeClaim | null> {
  if (!keys || token.length > 300) return null;
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  const [id, contactId, check, mac] = parts;
  if (!PART_PATTERN.test(id) || !ID_PATTERN.test(contactId) || !PART_PATTERN.test(check)) return null;
  const key = keys.verifying.find((candidate) => candidate.id === id);
  if (!key || !(await verifyMac(key.key, `unsubscribe:v1|${id}|${contactId}|${check}`, mac))) return null;
  return {
    contactId,
    matchesAddress: async (address) => Boolean(address?.trim()) && (await addressCheck(key.key, address as string)) === check,
  };
}

/**
 * Who asked for an "email me again" link. "person": from the unsubscribe page; it can only lift a stop the
 * person made. "agent": the agent's "Ask them to confirm"; the agent asking is the agent lifting their own stop,
 * so it also lifts an agent's stop standing with the person's. Each kind has its own MAC prefix, so one can
 * never be passed off as the other.
 */
export type AgainKind = "person" | "agent";
const AGAIN_PREFIX: Record<AgainKind, string> = { person: "again:v1", agent: "again-agent:v1" };

/** The "email me again" token: restarts the contact only while `stopId` is still its newest record, until `expiresAt`. */
export async function signAgain(
  keys: LinkKeys,
  fields: { kind?: AgainKind; contactId: string; stopId: string; address: string; expiresAt: number },
): Promise<string> {
  const { id, key } = keys.signing;
  const check = await addressCheck(key, fields.address);
  const expires = Math.floor(fields.expiresAt).toString(36);
  const prefix = AGAIN_PREFIX[fields.kind ?? "person"];
  const mac = await sign(key, `${prefix}|${id}|${fields.contactId}|${fields.stopId}|${check}|${expires}`);
  return `${id}.${fields.contactId}.${fields.stopId}.${check}.${expires}.${base64UrlEncode(mac)}`;
}

export type AgainClaim = {
  kind: AgainKind;
  contactId: string;
  stopId: string;
  expiresAt: number;
  matchesAddress: (address: string | undefined) => Promise<boolean>;
};

/** The claim in an "email me again" token that verifies (expiry is checked by the caller), or null. */
export async function verifyAgain(keys: LinkKeys | null, token: string): Promise<AgainClaim | null> {
  if (!keys || token.length > 400) return null;
  const parts = token.split(".");
  if (parts.length !== 6) return null;
  const [id, contactId, stopId, check, expires, mac] = parts;
  if (!PART_PATTERN.test(id) || !ID_PATTERN.test(contactId) || !ID_PATTERN.test(stopId) || !PART_PATTERN.test(check)) return null;
  if (!/^[0-9a-z]{1,12}$/.test(expires)) return null;
  const key = keys.verifying.find((candidate) => candidate.id === id);
  if (!key) return null;
  let kind: AgainKind | null = null;
  for (const candidate of ["person", "agent"] as const) {
    if (await verifyMac(key.key, `${AGAIN_PREFIX[candidate]}|${id}|${contactId}|${stopId}|${check}|${expires}`, mac)) kind = candidate;
  }
  if (!kind) return null;
  return {
    kind,
    contactId,
    stopId,
    expiresAt: parseInt(expires, 36),
    matchesAddress: async (address) => Boolean(address?.trim()) && (await addressCheck(key.key, address as string)) === check,
  };
}

/** "d•••@gmail.com": enough for the person to recognise their address, not enough to read it off a forwarded page. */
export function maskAddress(address: string): string {
  const [name, domain] = address.trim().toLowerCase().split("@");
  if (!domain) return "•••";
  return `${name.slice(0, 1)}•••@${domain}`;
}

import { describe, expect, it } from "vitest";
import {
  linkKeysFromEnv,
  linkSecretReady,
  maskAddress,
  signAgain,
  signUnsubscribe,
  verifyAgain,
  verifyUnsubscribe,
} from "../lib/unsubscribeToken";

const SECRET = btoa("a".repeat(32));
const OTHER = btoa("b".repeat(32));
const CONTACT = "k57abcdefghijklmnopqrstuvw";
const STOP = "j98abcdefghijklmnopqrstuvw";

async function keys(current = SECRET, previous?: string) {
  const found = await linkKeysFromEnv({ UNSUBSCRIBE_LINK_SECRET: current, UNSUBSCRIBE_LINK_SECRET_PREVIOUS: previous });
  if (!found) throw new Error("no keys");
  return found;
}

describe("unsubscribe link token", () => {
  it("round-trips: names the contact, and checks the address without containing it", async () => {
    const k = await keys();
    const token = await signUnsubscribe(k, CONTACT, "Dana@Example.com");
    expect(token).not.toContain("dana");
    expect(token).not.toContain("example");
    expect(token.split(".")).toHaveLength(4);
    const claim = await verifyUnsubscribe(k, token);
    expect(claim?.contactId).toBe(CONTACT);
    expect(await claim?.matchesAddress(" dana@example.com ")).toBe(true);
    expect(await claim?.matchesAddress("other@example.com")).toBe(false);
    expect(await claim?.matchesAddress(undefined)).toBe(false);
  });

  it("refuses a forged or altered token, and one signed with another secret", async () => {
    const k = await keys();
    const token = await signUnsubscribe(k, CONTACT, "dana@example.com");
    const [id, , check, mac] = token.split(".");
    // Another contact's id with this token's signature.
    expect(await verifyUnsubscribe(k, [id, "k57zzzzzzzzzzzzzzzzzzzzzzz", check, mac].join("."))).toBeNull();
    // Another address check.
    expect(await verifyUnsubscribe(k, [id, CONTACT, "A".repeat(check.length), mac].join("."))).toBeNull();
    // A flipped signature character.
    const flipped = mac.slice(0, -1) + (mac.endsWith("A") ? "B" : "A");
    expect(await verifyUnsubscribe(k, [id, CONTACT, check, flipped].join("."))).toBeNull();
    // Signed with a different secret.
    const other = await signUnsubscribe(await keys(OTHER), CONTACT, "dana@example.com");
    expect(await verifyUnsubscribe(k, other)).toBeNull();
    // An again-token is not an unsubscribe token, and the other way round (each MAC has its own prefix).
    const again = await signAgain(k, { contactId: CONTACT, stopId: STOP, address: "dana@example.com", expiresAt: 1 });
    expect(await verifyUnsubscribe(k, again)).toBeNull();
    expect(await verifyAgain(k, token)).toBeNull();
  });

  it("refuses malformed tokens without throwing", async () => {
    const k = await keys();
    for (const bad of ["", "...", "a.b.c.d", "x".repeat(400), `${"a".repeat(8)}.bad id!.c.d`, "a.b.c.d.e", "%%%.%%%.%%%.%%%"]) {
      expect(await verifyUnsubscribe(k, bad)).toBeNull();
      expect(await verifyAgain(k, bad)).toBeNull();
    }
    expect(await verifyUnsubscribe(null, await signUnsubscribe(k, CONTACT, "dana@example.com"))).toBeNull();
  });

  it("keeps links signed with the previous secret working after rotation, and signs new ones with the current", async () => {
    const before = await keys(SECRET);
    const old = await signUnsubscribe(before, CONTACT, "dana@example.com");
    const rotated = await keys(OTHER, SECRET);
    expect((await verifyUnsubscribe(rotated, old))?.contactId).toBe(CONTACT);
    const fresh = await signUnsubscribe(rotated, CONTACT, "dana@example.com");
    expect(fresh.split(".")[0]).not.toBe(old.split(".")[0]);
    // Once the previous secret is removed, old links stop verifying.
    expect(await verifyUnsubscribe(await keys(OTHER), old)).toBeNull();
  });

  it("needs a secret of at least 32 random bytes", async () => {
    expect(await linkKeysFromEnv({})).toBeNull();
    expect(await linkKeysFromEnv({ UNSUBSCRIBE_LINK_SECRET: btoa("short") })).toBeNull();
    expect(await linkKeysFromEnv({ UNSUBSCRIBE_LINK_SECRET: "not base64 !!" })).toBeNull();
    expect(linkSecretReady({ UNSUBSCRIBE_LINK_SECRET: btoa("x".repeat(31)) })).toBe(false);
    expect(linkSecretReady({ UNSUBSCRIBE_LINK_SECRET: SECRET })).toBe(true);
  });

  it("round-trips the email-me-again token with its stop and expiry", async () => {
    const k = await keys();
    const token = await signAgain(k, { contactId: CONTACT, stopId: STOP, address: "dana@example.com", expiresAt: 1_900_000_000_000 });
    const claim = await verifyAgain(k, token);
    expect(claim).toMatchObject({ contactId: CONTACT, stopId: STOP, expiresAt: 1_900_000_000_000 });
    expect(await claim?.matchesAddress("dana@example.com")).toBe(true);
    // A later expiry cannot be written in.
    const parts = token.split(".");
    parts[4] = (2_000_000_000_000).toString(36);
    expect(await verifyAgain(k, parts.join("."))).toBeNull();
  });

  it("tells the person's link from the agent's, and neither can be made into the other", async () => {
    const k = await keys();
    const fields = { contactId: CONTACT, stopId: STOP, address: "dana@example.com", expiresAt: 1_900_000_000_000 };
    expect((await verifyAgain(k, await signAgain(k, fields)))?.kind).toBe("person");
    const agent = await signAgain(k, { ...fields, kind: "agent" });
    expect((await verifyAgain(k, agent))?.kind).toBe("agent");
    // Same fields, different kind: a different signature.
    expect(agent).not.toBe(await signAgain(k, { ...fields, kind: "person" }));
  });

  it("masks the address for the page", () => {
    expect(maskAddress("Dana@Example.com")).toBe("d•••@example.com");
    expect(maskAddress("not-an-address")).toBe("•••");
  });
});

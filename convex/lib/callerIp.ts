/**
 * The caller's IP address, for per-IP limits in HTTP actions (CLAUDE.md rule 5). Checked once on the development
 * deployment on 2026-12-08: Convex's edge replaces any X-Forwarded-For the caller sends with one entry, the
 * address the request came from, so a forged value never arrives. The last entry is used all the same (were a
 * proxy ever to append instead, the last entry is the one it added). Never logged or stored except as part of a
 * rate-limit key.
 */
export function callerIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").map((entry) => entry.trim()).filter(Boolean);
  return limitKeyAddress(forwarded?.[forwarded.length - 1] || request.headers.get("x-real-ip")?.trim() || "unknown");
}

/**
 * The address as a rate-limit key. IPv4 as it is. IPv6 by its /64 network (the first four groups), because
 * one home or phone connection is usually handed a whole /64 and could take a fresh address for every
 * request; an IPv4 address written in IPv6 form (::ffff:a.b.c.d) is its IPv4 address. Anything that does not
 * read as an address is used as it is.
 */
export function limitKeyAddress(address: string): string {
  // A port never makes a fresh key: "1.2.3.4:5678" is 1.2.3.4, "[2001:db8::1]:443" is 2001:db8::1.
  const trimmed = address.trim();
  const unported = trimmed.startsWith("[")
    ? trimmed.replace(/^\[([^\]]*)\](?::\d+)?$/, "$1")
    : trimmed.replace(/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/, "$1");
  const raw = unported.replace(/%.*$/, "").toLowerCase();
  if (!raw.includes(":")) return raw;
  const groups = ipv6Groups(raw);
  if (!groups) return raw;
  if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) {
    return [groups[6] >> 8, groups[6] & 0xff, groups[7] >> 8, groups[7] & 0xff].join(".");
  }
  return `${groups.slice(0, 4).map((group) => group.toString(16)).join(":")}::/64`;
}

/** The eight 16-bit groups of an IPv6 address ("::" and a trailing dotted IPv4 part allowed), or null. */
function ipv6Groups(text: string): number[] | null {
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const parse = (half: string, last: boolean): number[] | null => {
    if (!half) return [];
    const parts = half.split(":");
    const out: number[] = [];
    for (const [index, part] of parts.entries()) {
      if (last && index === parts.length - 1 && part.includes(".")) {
        const bytes = part.split(".");
        if (bytes.length !== 4 || !bytes.every((b) => /^\d{1,3}$/.test(b) && Number(b) <= 255)) return null;
        const [a, b, c, d] = bytes.map(Number);
        out.push((a << 8) | b, (c << 8) | d);
      } else if (/^[0-9a-f]{1,4}$/.test(part)) {
        out.push(parseInt(part, 16));
      } else {
        return null;
      }
    }
    return out;
  };
  const head = parse(halves[0], halves.length === 1);
  const tail = halves.length === 2 ? parse(halves[1], true) : [];
  if (!head || !tail) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;
  const missing = 8 - head.length - tail.length;
  return missing >= 1 ? [...head, ...new Array<number>(missing).fill(0), ...tail] : null;
}

// @vitest-environment node
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { getBaseUrl } from "@/lib/utils";
import { getBaseUrl as qrBaseUrl } from "@/lib/qr";
import { getFromAddress } from "@/lib/resend";
import { linkBaseUrl } from "../../convex/lib/marketingReady";
import { PLATFORM_DOMAIN } from "@/lib/constants";
import { PLATFORM_DOMAIN as BACKEND_DOMAIN } from "../../convex/lib/platformDomain";

const org = { name: "Sunrise Realty", subdomain: "a" };

describe("H0 (b): the platform's web address, written the same everywhere", () => {
  it("web addresses and email senders read exactly as before", () => {
    expect(getBaseUrl(org)).toBe("https://a.realplatform.com");
    expect(qrBaseUrl(org)).toBe("https://a.realplatform.com");
    expect(getBaseUrl({ ...org, customDomain: "sunrise.com", customDomainVerified: true })).toBe("https://sunrise.com");
    expect(getFromAddress(org)).toBe("Sunrise Realty <a@mail.realplatform.com>");
    expect(linkBaseUrl(org)).toBe("https://a.realplatform.com");
  });

  it("one value, the same for the app and the backend, and unchanged", () => {
    expect(PLATFORM_DOMAIN).toBe("realplatform.com");
    expect(BACKEND_DOMAIN).toBe(PLATFORM_DOMAIN);
  });

  it("is written out in one place only: no app or backend file spells it again", () => {
    const root = join(__dirname, "..", "..");
    const spelled = [...sourceFiles(join(root, "src")), ...sourceFiles(join(root, "convex"))]
      .filter((path) => readFileSync(path, "utf8").includes("realplatform.com"))
      .map((path) => relative(root, path));
    expect(spelled).toEqual(["convex/lib/platformDomain.ts"]);
  });
});

/** Every source file under these folders, tests and generated code left out. */
function sourceFiles(root: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(root)) {
    const path = join(root, name);
    if (statSync(path).isDirectory()) {
      if (!["_generated", "__tests__", "node_modules"].includes(name)) found.push(...sourceFiles(path));
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) {
      found.push(path);
    }
  }
  return found;
}

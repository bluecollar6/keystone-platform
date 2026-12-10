import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { OPEN_HOUSE_EMAIL_WORDING } from "../../convex/lib/emailConsent";

// Each agreement made on the open house page stores the words beside its box: the page must show exactly those.
describe("the open house page's marketing email box", () => {
  it("shows exactly the words stored with each agreement", () => {
    const page = readFileSync(join(process.cwd(), "src/app/(portal)/portal/open-house/[code]/page.tsx"), "utf8");
    expect(page).toContain(`/>${OPEN_HOUSE_EMAIL_WORDING}</label>`);
  });
});

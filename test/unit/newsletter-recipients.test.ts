import { describe, expect, it } from "vitest";
import { peopleLabel, sharingLine, whenLabel } from "@/lib/newsletter-recipients";

describe("newsletter counts and times in words", () => {
  it("counts people, and says at least when there were more than could be counted", () => {
    expect(peopleLabel({ count: 1, more: false })).toBe("1 person");
    expect(peopleLabel({ count: 1200, more: false })).toBe("1,200 people");
    expect(peopleLabel({ count: 4000, more: true })).toBe("4,000+ people");
  });

  it("says when some share an address, and nothing when none do", () => {
    expect(sharingLine(undefined)).toBe("");
    expect(sharingLine(1)).toBe("1 more shares an address with someone already counted, so that address gets one copy.");
    expect(sharingLine(1200)).toBe("1,200 more share an address with someone already counted, so each address gets one copy.");
  });

  it("shows a day and time as this device has them", () => {
    expect(whenLabel(new Date(2026, 11, 10, 9, 5).getTime())).toBe("Thu, Dec 10, 2026, 9:05 AM");
  });
});

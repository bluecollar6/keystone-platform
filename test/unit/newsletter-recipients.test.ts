import { describe, it, expect } from "vitest";
import { newsletterRecipientsLabel } from "@/lib/newsletter-recipients";

describe("newsletterRecipientsLabel", () => {
  it("shows the full count before sending and when every recipient got it", () => {
    expect(newsletterRecipientsLabel({ recipientCount: 60 })).toBe("60 recipients");
    expect(newsletterRecipientsLabel({ recipientCount: 60, stats: { sent: 60 } })).toBe("60 recipients");
  });

  it("shows how many it went to out of how many when only part went out", () => {
    expect(newsletterRecipientsLabel({ recipientCount: 60, stats: { sent: 50 } })).toBe("50 of 60 recipients");
    expect(newsletterRecipientsLabel({ recipientCount: 3, stats: { sent: 0 } })).toBe("0 of 3 recipients");
  });
});

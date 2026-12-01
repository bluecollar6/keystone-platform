import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readNotificationPreference, writeNotificationPreference } from "@/lib/notification-preferences";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

it("migrates existing dismissal choices to versioned keys", () => {
  localStorage.setItem("rp_notification_prompt_dismissed", "true");
  expect(readNotificationPreference("dismissed")).toBe(true);
  expect(localStorage.getItem("rp:notifications:v1:dismissed")).toBe("true");
});

it("keeps notification flows working when storage reads and writes are blocked", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new DOMException("Blocked", "SecurityError"); });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("Blocked", "SecurityError"); });
  expect(readNotificationPreference("registered")).toBe(false);
  expect(() => writeNotificationPreference("dismissed")).not.toThrow();
});

it("preserves a legacy preference when migration writes fail", () => {
  localStorage.setItem("rp_sw_registered", "true");
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("Full", "QuotaExceededError"); });
  expect(readNotificationPreference("registered")).toBe(true);
});

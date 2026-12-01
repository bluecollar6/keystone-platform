import { expect, it } from "vitest";
import { safeHtml } from "@/lib/safe-html";

it("removes stored scripts, event handlers, unsafe URLs, and tracking images", () => {
  const html = safeHtml('<p onclick="alert(1)">Hello <strong>world</strong></p><script>alert(1)</script><a href="javascript:alert(1)">click</a><img src="https://tracker.test/pixel"><iframe srcdoc="bad"></iframe>');
  expect(html).toContain("<strong>world</strong>");
  expect(html).not.toMatch(/script|onclick|javascript|<img|iframe/);
});

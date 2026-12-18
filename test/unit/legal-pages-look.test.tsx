import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import PrivacyPolicyPage from "@/app/(marketing)/privacy/page";
import TermsOfServicePage from "@/app/(marketing)/terms/page";

afterEach(cleanup);

/**
 * Privacy and Terms may change how they read, never what they say. Each page's whole text, its headings with their
 * levels, and its links are recorded below from the pages as they were before the reading typography; any change to
 * a word, a heading level or a link fails here.
 */
const PAGES = [
  ["Privacy", PrivacyPolicyPage],
  ["Terms", TermsOfServicePage],
] as const;

describe.each(PAGES)("%s", (name, Page) => {
  it("says exactly what it said, word for word", () => {
    render(<Page />);
    expect(document.body.textContent).toMatchSnapshot();
  });

  it("keeps every heading at its level, and its links", () => {
    render(<Page />);
    expect(screen.getAllByRole("heading").map((one) => `${one.tagName} ${one.textContent}`)).toMatchSnapshot();
    expect(screen.queryAllByRole("link").map((one) => [one.textContent, one.getAttribute("href")])).toMatchSnapshot();
  });

  it("sets its text at a reading measure, beside a heading that stays in view on a wide screen", () => {
    render(<Page />);
    expect(document.querySelector("[data-legal-text]")?.className).toContain("max-w-[68ch]");
    expect(document.querySelector("[data-legal-head]")?.className).toContain("lg:sticky");
    expect(document.querySelector("[data-legal-head]")).toContainElement(screen.getByRole("heading", { level: 1 }));
    expect(name).toBeTruthy();
  });
});

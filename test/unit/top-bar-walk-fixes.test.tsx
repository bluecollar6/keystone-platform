import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DashboardTopBar } from "@/components/dashboard/top-bar";
import { BRAND_WIDTH } from "@/components/shared/brand";

// What the top menu walk found: the diagonal trap, a peek that outlived keyboard focus, and a clipped focus ring.
const route = vi.hoisted(() => ({ pathname: "/dashboard" }));
vi.mock("next/navigation", () => ({
  usePathname: () => route.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
  default: ({ priority: _priority, unoptimized: _unoptimized, ...props }: Record<string, unknown>) => <img {...props} />,
}));

beforeEach(() => {
  route.pathname = "/dashboard";
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const bar = (pathname: string) => {
  route.pathname = pathname;
  return render(<DashboardTopBar tools={<button type="button">Account</button>} />);
};
const main = () => screen.getByRole("navigation", { name: "Main navigation" });
const word = (label: string) => within(main()).getByRole("link", { name: label });
const shownRows = () =>
  screen
    .queryAllByRole("navigation", { hidden: true })
    .filter((nav) => /screens$/.test(nav.getAttribute("aria-label") ?? "") && !nav.closest("[inert]"))
    .map((nav) => nav.getAttribute("aria-label"));
const row = (name: string) => screen.getByRole("navigation", { name });
const hover = (element: Element) => fireEvent.pointerOver(element, { pointerType: "mouse" });
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("the diagonal trap: hover intent", () => {
  it("the first peek from rest is immediate", () => {
    bar("/dashboard/transactions/abc");
    hover(word("Marketing"));
    expect(shownRows()).toEqual(["Marketing screens"]);
  });

  it("with a peek showing, another word must stay hovered about 150 ms before the row switches", () => {
    bar("/dashboard/transactions/abc");
    hover(word("Marketing"));
    hover(word("People"));
    expect(shownRows()).toEqual(["Marketing screens"]);
    wait(100);
    expect(shownRows()).toEqual(["Marketing screens"]);
    wait(60);
    expect(shownRows()).toEqual(["People screens"]);
  });

  it("crossing other words on the way down to the row does not switch it, so the click lands on Blog", () => {
    bar("/dashboard/transactions/abc");
    hover(word("Marketing"));
    hover(word("Properties"));
    wait(60);
    hover(word("People"));
    wait(60);
    const blog = within(row("Marketing screens")).getByRole("link", { name: "Blog" });
    hover(blog);
    wait(500);
    expect(shownRows()).toEqual(["Marketing screens"]);
    expect(blog).toHaveAttribute("href", "/dashboard/blog");
  });

  it("leaving the bar cancels a switch that was waiting", () => {
    bar("/dashboard/transactions/abc");
    hover(word("Marketing"));
    hover(word("People"));
    fireEvent.pointerOut(word("People"), { pointerType: "mouse", relatedTarget: document.body });
    expect(shownRows()).toEqual(["Properties screens"]);
    wait(500);
    expect(shownRows()).toEqual(["Properties screens"]);
  });

  it("keyboard focus switches at once, and cancels a switch that was waiting", () => {
    bar("/dashboard/transactions/abc");
    hover(word("Marketing"));
    hover(word("People"));
    act(() => word("Marketing").focus());
    expect(shownRows()).toEqual(["Marketing screens"]);
    wait(500);
    expect(shownRows()).toEqual(["Marketing screens"]);
    act(() => word("People").focus());
    expect(shownRows()).toEqual(["People screens"]);
  });
});

describe("the diagonal trap: the rows start under the first word", () => {
  it("row 2 and the peek use row 1's container and gap, with a space the logo's fixed width where the logo is", () => {
    bar("/dashboard/transactions/abc");
    hover(word("Marketing"));
    const logoSlot = screen.getByRole("link", { name: /home$/ }).parentElement!;
    const firstRow = logoSlot.parentElement!;
    const topContainer = firstRow.parentElement!;
    for (const name of ["Marketing screens", "Properties screens"]) {
      const nav = screen.getByRole("navigation", { name, hidden: true });
      // The tabs sit after the copies of the words before their own word (top-bar-aim.test.tsx pins those).
      const container = nav.parentElement!.parentElement!;
      const spacer = nav.parentElement!.previousElementSibling as HTMLElement;
      expect(spacer).toHaveAttribute("aria-hidden", "true");
      expect(spacer.style.width).toBe(`${BRAND_WIDTH}px`);
      for (const shared of ["mx-auto", "max-w-[1600px]", "px-4", "sm:px-8"]) {
        expect(container).toHaveClass(shared);
        expect(topContainer).toHaveClass(shared);
      }
      expect(container).toHaveClass("gap-10");
      expect(firstRow).toHaveClass("gap-10");
    }
  });
});

describe("keyboard: the peek ends where focus goes elsewhere in the bar", () => {
  it.each(["Personalize", "Settings"])("focus on %s puts the page's own row back", (label) => {
    bar("/dashboard/transactions/abc");
    act(() => word("Marketing").focus());
    expect(shownRows()).toEqual(["Marketing screens"]);
    act(() => screen.getByRole("navigation", { name: "Account" }).querySelector<HTMLElement>(`a[href="/dashboard/${label.toLowerCase()}"]`)!.focus());
    expect(shownRows()).toEqual(["Properties screens"]);
  });

  it("focus on the account button puts the page's own row back", () => {
    bar("/dashboard/transactions/abc");
    act(() => word("Marketing").focus());
    act(() => screen.getByRole("button", { name: "Account" }).focus());
    expect(shownRows()).toEqual(["Properties screens"]);
  });

  it("focus on the logo puts the page's own row back", () => {
    bar("/dashboard/transactions/abc");
    act(() => word("Marketing").focus());
    act(() => screen.getByRole("link", { name: /home$/ }).focus());
    expect(shownRows()).toEqual(["Properties screens"]);
  });

  it("focus moving into the peek's own tabs keeps it", () => {
    bar("/dashboard/transactions/abc");
    act(() => word("Marketing").focus());
    act(() => within(row("Marketing screens")).getByRole("link", { name: "Blog" }).focus());
    expect(shownRows()).toEqual(["Marketing screens"]);
  });
});

describe("the focus ring on the four words", () => {
  it("is drawn inside the word, so the bar does not cut off its top and bottom", () => {
    bar("/dashboard");
    for (const label of ["Today", "People", "Properties", "Marketing"]) {
      expect(word(label)).toHaveClass("focus-visible:-outline-offset-2");
    }
  });
});

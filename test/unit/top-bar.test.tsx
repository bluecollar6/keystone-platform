import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DashboardTopBar } from "@/components/dashboard/top-bar";

// The dashboard's top bar: four words, a second row with the chosen area's screens, and a peek with no dropdown menus.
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
});

const bar = (pathname: string) => {
  route.pathname = pathname;
  return render(<DashboardTopBar tools={<span>bell and account</span>} />);
};
const main = () => screen.getByRole("navigation", { name: "Main navigation" });
const word = (label: string) => within(main()).getByRole("link", { name: label });
// The rows a person can see and reach: a row inside an inert box is out of reach.
const shownRows = () =>
  screen
    .queryAllByRole("navigation", { hidden: true })
    .filter((nav) => /screens$/.test(nav.getAttribute("aria-label") ?? "") && !nav.closest("[inert]"))
    .map((nav) => nav.getAttribute("aria-label"));
const row = (name: string) => screen.getByRole("navigation", { name });
const tabs = (name: string) => within(row(name)).getAllByRole("link").map((link) => link.textContent);
const hover = (element: Element, pointerType = "mouse") => fireEvent.pointerOver(element, { pointerType });
const leave = (element: Element) => fireEvent.pointerOut(element, { pointerType: "mouse", relatedTarget: document.body });

describe("the top row", () => {
  it("has the logo, four words and no dropdown menus", () => {
    const { container } = bar("/dashboard/contacts/abc");
    expect(within(main()).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Today", "/dashboard"],
      ["People", "/dashboard/contacts"],
      ["Properties", "/dashboard/properties"],
      ["Marketing", "/dashboard/social"],
    ]);
    // The one <details> left is the phone menu, hidden at desktop width.
    expect([...container.querySelectorAll("details")].map((menu) => menu.querySelector("summary")?.getAttribute("aria-label"))).toEqual(["Open navigation"]);
    expect(within(main()).queryAllByRole("button")).toEqual([]);
    expect(screen.getByRole("link", { name: /home$/ })).toHaveAttribute("href", "/dashboard");
  });

  it("keeps the logo from being squeezed under the words", () => {
    bar("/dashboard");
    expect(screen.getByRole("link", { name: /home$/ }).parentElement).toHaveClass("shrink-0");
  });

  it("marks the area of the page: a contact page is People, a deal page is Properties", () => {
    const first = bar("/dashboard/contacts/abc");
    expect(word("People")).toHaveAttribute("aria-current", "page");
    expect(word("Today")).not.toHaveAttribute("aria-current");
    first.unmount();
    bar("/dashboard/transactions/abc");
    expect(word("Properties")).toHaveAttribute("aria-current", "page");
    expect(word("People")).not.toHaveAttribute("aria-current");
  });

  it("puts Personalize and Settings small at the right, with the bell and account button passed in untouched", () => {
    bar("/dashboard/settings/team");
    const account = screen.getByRole("navigation", { name: "Account" });
    expect(within(account).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Personalize", "/dashboard/personalize"],
      ["Settings", "/dashboard/settings"],
    ]);
    expect(within(account).getByRole("link", { name: "Settings" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("bell and account")).toBeInTheDocument();
    expect(shownRows()).toEqual([]);
    for (const label of ["Today", "People", "Properties", "Marketing"]) expect(word(label)).not.toHaveAttribute("aria-current");
  });
});

describe("the second row", () => {
  it("shows the area's screens with the current one marked", () => {
    bar("/dashboard/transactions/abc");
    expect(shownRows()).toEqual(["Properties screens"]);
    expect(tabs("Properties screens")).toEqual(["Properties", "Showings", "Deals", "Content"]);
    expect(within(row("Properties screens")).getByRole("link", { name: "Deals" })).toHaveAttribute("aria-current", "page");
    expect(within(row("Properties screens")).getByRole("link", { name: "Properties" })).not.toHaveAttribute("aria-current");
  });

  it("is not there on Today, where Today is marked", () => {
    bar("/dashboard");
    expect(shownRows()).toEqual([]);
    expect(word("Today")).toHaveAttribute("aria-current", "page");
  });

  it("is not there on a page that is in no area, and no word is marked", () => {
    bar("/dashboard/not-a-screen");
    expect(shownRows()).toEqual([]);
    for (const label of ["Today", "People", "Properties", "Marketing"]) expect(word(label)).not.toHaveAttribute("aria-current");
  });
});

describe("the peek", () => {
  it("hovering a word shows that area's row in place of the current one; leaving puts it back", () => {
    bar("/dashboard/contacts/abc");
    hover(word("Marketing"));
    expect(shownRows()).toEqual(["Marketing screens"]);
    expect(tabs("Marketing screens")).toEqual(["Planned posts", "Blog"]);
    expect(word("Marketing")).toHaveAttribute("href", "/dashboard/social");
    expect(word("People")).toHaveAttribute("aria-current", "page");
    leave(word("Marketing"));
    expect(shownRows()).toEqual(["People screens"]);
  });

  it("lies over the page from the bar, so nothing below moves", () => {
    bar("/dashboard");
    hover(word("People"));
    const peek = row("People screens");
    expect(peek.closest("header")).not.toBeNull();
    expect(peek.closest(".absolute")).toHaveClass("absolute", "top-full");
  });

  it("moving from the word into the peeked row keeps it, so its screens can be clicked", () => {
    bar("/dashboard");
    hover(word("Properties"));
    const showings = within(row("Properties screens")).getByRole("link", { name: "Showings" });
    fireEvent.pointerOut(word("Properties"), { pointerType: "mouse", relatedTarget: showings });
    hover(showings);
    expect(shownRows()).toEqual(["Properties screens"]);
    expect(showings).toHaveAttribute("href", "/dashboard/showings");
  });

  it("hovering the current area's word shows just its one row", () => {
    bar("/dashboard/contacts");
    hover(word("People"));
    expect(shownRows()).toEqual(["People screens"]);
  });

  it("a touch does not peek; the tap goes to the area's first screen", () => {
    bar("/dashboard/contacts");
    hover(word("Marketing"), "touch");
    fireEvent.pointerDown(word("Marketing"), { pointerType: "touch" });
    fireEvent.focus(word("Marketing"));
    expect(shownRows()).toEqual(["People screens"]);
  });

  it("by keyboard: focus peeks, the down arrow goes into the row, Escape comes back to the word", () => {
    bar("/dashboard/contacts");
    act(() => word("Properties").focus());
    expect(shownRows()).toEqual(["Properties screens"]);
    fireEvent.keyDown(word("Properties"), { key: "ArrowDown" });
    const first = within(row("Properties screens")).getByRole("link", { name: "Properties" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "Escape" });
    expect(word("Properties")).toHaveFocus();
    expect(shownRows()).toEqual(["People screens"]);
  });

  it("Escape on a word ends its peek; focus leaving the bar ends it too", () => {
    const { container } = bar("/dashboard/contacts");
    act(() => word("Marketing").focus());
    expect(shownRows()).toEqual(["Marketing screens"]);
    fireEvent.keyDown(word("Marketing"), { key: "Escape" });
    expect(shownRows()).toEqual(["People screens"]);
    act(() => word("Properties").focus());
    expect(shownRows()).toEqual(["Properties screens"]);
    const outside = document.createElement("button");
    container.appendChild(outside);
    act(() => outside.focus());
    expect(shownRows()).toEqual(["People screens"]);
  });

  it("the down arrow on the current area's word goes into its own row", () => {
    bar("/dashboard/transactions/abc");
    act(() => word("Properties").focus());
    fireEvent.keyDown(word("Properties"), { key: "ArrowDown" });
    expect(within(row("Properties screens")).getByRole("link", { name: "Properties" })).toHaveFocus();
  });

  it("ends when the page changes", () => {
    const view = bar("/dashboard/contacts");
    hover(word("Marketing"));
    expect(shownRows()).toEqual(["Marketing screens"]);
    route.pathname = "/dashboard/tasks";
    view.rerender(<DashboardTopBar tools={<span>bell and account</span>} />);
    expect(shownRows()).toEqual(["People screens"]);
    expect(within(row("People screens")).getByRole("link", { name: "Tasks" })).toHaveAttribute("aria-current", "page");
  });
});

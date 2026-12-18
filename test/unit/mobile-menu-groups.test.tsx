import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MobileNavigation } from "@/components/dashboard/mobile-navigation";

// The phone menu: the same areas as the top bar, one group open at a time.
const route = vi.hoisted(() => ({ pathname: "/dashboard" }));
vi.mock("next/navigation", () => ({
  usePathname: () => route.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

beforeEach(() => {
  route.pathname = "/dashboard";
});

const open = (pathname: string) => {
  route.pathname = pathname;
  const view = render(<MobileNavigation />);
  fireEvent.click(screen.getByText("", { selector: "summary" }));
  return view;
};
const menu = () => screen.getByRole("navigation", { name: "Mobile navigation", hidden: true });
const group = (label: string) => within(menu()).getByRole("button", { name: label, hidden: true });
const links = () => within(menu()).getAllByRole("link", { hidden: true }).map((link) => link.textContent);

describe("the phone menu", () => {
  it("has a 44px button to open it", () => {
    render(<MobileNavigation />);
    expect(screen.getByLabelText("Open navigation")).toHaveClass("h-11", "w-11");
  });

  it("opens with the current area's group open and the others closed", () => {
    open("/dashboard/transactions/abc");
    expect(group("Properties")).toHaveAttribute("aria-expanded", "true");
    expect(group("People")).toHaveAttribute("aria-expanded", "false");
    expect(group("Marketing")).toHaveAttribute("aria-expanded", "false");
    expect(links()).toEqual(["Today", "Properties", "Showings", "Deals", "Content", "Personalize", "Settings"]);
    expect(within(menu()).getByRole("link", { name: "Deals", hidden: true })).toHaveAttribute("aria-current", "page");
  });

  it("opens one group at a time; pressing the open one closes it", () => {
    open("/dashboard/transactions/abc");
    fireEvent.click(group("People"));
    expect(group("People")).toHaveAttribute("aria-expanded", "true");
    expect(group("Properties")).toHaveAttribute("aria-expanded", "false");
    expect(links()).toEqual(["Today", "Contacts", "Tasks", "Campaigns", "Email templates", "Personalize", "Settings"]);
    expect(group("People")).toHaveAttribute("aria-controls", document.getElementById(group("People").getAttribute("aria-controls")!)!.id);
    fireEvent.click(group("People"));
    expect(group("People")).toHaveAttribute("aria-expanded", "false");
    expect(links()).toEqual(["Today", "Personalize", "Settings"]);
  });

  it("on Today, no group is open and Today is marked", () => {
    open("/dashboard");
    for (const label of ["People", "Properties", "Marketing"]) expect(group(label)).toHaveAttribute("aria-expanded", "false");
    expect(within(menu()).getByRole("link", { name: "Today", hidden: true })).toHaveAttribute("aria-current", "page");
  });

  it("marks Settings on a settings page", () => {
    open("/dashboard/settings/tags");
    expect(within(menu()).getByRole("link", { name: "Settings", hidden: true })).toHaveAttribute("aria-current", "page");
  });

  it("a link closes the menu", () => {
    const { container } = open("/dashboard/contacts");
    const details = container.querySelector("details")!;
    expect(details.open).toBe(true);
    fireEvent.click(within(menu()).getByRole("link", { name: "Tasks", hidden: true }));
    expect(details.open).toBe(false);
  });

  it("Escape closes the menu and puts focus back on its button", () => {
    const { container } = open("/dashboard/contacts");
    const details = container.querySelector("details")!;
    const tasks = within(menu()).getByRole("link", { name: "Tasks", hidden: true });
    act(() => tasks.focus());
    fireEvent.keyDown(tasks, { key: "Escape" });
    expect(details.open).toBe(false);
    expect(screen.getByLabelText("Open navigation")).toHaveFocus();
  });

  it("opens the new page's group after moving to another area", () => {
    const view = open("/dashboard/contacts");
    expect(group("People")).toHaveAttribute("aria-expanded", "true");
    route.pathname = "/dashboard/blog";
    view.rerender(<MobileNavigation />);
    expect(group("Marketing")).toHaveAttribute("aria-expanded", "true");
    expect(group("People")).toHaveAttribute("aria-expanded", "false");
  });
});

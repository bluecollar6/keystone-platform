import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DashboardTopBar, tabsStartUnderWord } from "@/components/dashboard/top-bar";
import { WORD_CLASS } from "@/components/dashboard/workspace-navigation";

// The second browser look: the diagonal still flipped the row. A different word takes the row only when the pointer
// is not heading down to it; each area's tabs start under its own word; and a scrolled-away row can be peeked.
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
  vi.unstubAllGlobals();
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
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

// The bar as the tester measured it: words in row 1 (y 0–72), the peek strip below (y 73–117).
const WORDS: [string, number, number][] = [
  ["Today", 208, 246],
  ["People", 278, 324],
  ["Properties", 356, 426],
  ["Marketing", 458, 526],
];
const under = (x: number, y: number): Element => {
  if (y >= 73) return screen.getAllByRole("navigation", { hidden: true }).find((nav) => nav.id === "area-tabs-peek")!.querySelector("a")!;
  const hit = WORDS.find(([, left, right]) => x >= left && x <= right);
  return hit ? word(hit[0]) : main();
};
/** A straight mouse line, `steps` moves spread over `ms`, entering each element it crosses. Gives the time spent over each word. */
function glide(from: [number, number], to: [number, number], steps: number, ms: number) {
  let last: Element | null = null;
  const dwell: Record<string, number> = {};
  for (let i = 1; i <= steps; i++) {
    const x = from[0] + ((to[0] - from[0]) * i) / steps;
    const y = from[1] + ((to[1] - from[1]) * i) / steps;
    const target = under(x, y);
    const point = { pointerType: "mouse", clientX: x, clientY: y };
    if (target !== last) fireEvent.pointerOver(target, point);
    fireEvent.pointerMove(target, point);
    last = target;
    if (target.id.startsWith("top-word-")) dwell[target.textContent!] = (dwell[target.textContent!] ?? 0) + ms / steps;
    wait(ms / steps);
  }
  return dwell;
}
const startOn = (label: string) => {
  const [, left, right] = WORDS.find(([name]) => name === label)!;
  const point = { pointerType: "mouse", clientX: (left + right) / 2, clientY: 36 };
  fireEvent.pointerOver(word(label), point);
  fireEvent.pointerMove(word(label), point);
};

describe("menu aim: heading down to the row keeps it", () => {
  // Each path stays over the word it crosses for longer than 150 ms, as the tester's did: a time delay alone flips them.
  it("Marketing to Blog, 25 moves over 500 ms across Properties, keeps Marketing's row", () => {
    bar("/dashboard");
    startOn("Marketing");
    expect(shownRows()).toEqual(["Marketing screens"]);
    const dwell = glide([470, 5], [300, 100], 25, 500);
    expect(dwell.Properties).toBeGreaterThan(150);
    wait(500);
    expect(shownRows()).toEqual(["Marketing screens"]);
  });

  it("People to Email templates, across Properties, keeps People's row", () => {
    bar("/dashboard");
    startOn("People");
    const dwell = glide([300, 5], [470, 100], 25, 500);
    expect(dwell.Properties).toBeGreaterThan(150);
    wait(500);
    expect(shownRows()).toEqual(["People screens"]);
  });

  it("Properties to Deals, across People, keeps Properties' row", () => {
    bar("/dashboard");
    startOn("Properties");
    const dwell = glide([400, 2], [250, 110], 25, 1200);
    expect(dwell.People).toBeGreaterThan(150);
    wait(500);
    expect(shownRows()).toEqual(["Properties screens"]);
  });

  it("a slow diagonal (800 ms) keeps the row too", () => {
    bar("/dashboard");
    startOn("Marketing");
    const dwell = glide([470, 5], [300, 100], 25, 800);
    expect(dwell.Properties).toBeGreaterThan(300);
    wait(500);
    expect(shownRows()).toEqual(["Marketing screens"]);
  });
});

describe("menu aim: a level or upward move still switches", () => {
  it("a level sweep from Marketing to People switches to People after 150 ms", () => {
    bar("/dashboard");
    startOn("Marketing");
    glide([492, 36], [300, 36], 12, 200);
    expect(shownRows()).toEqual(["Marketing screens"]);
    wait(160);
    expect(shownRows()).toEqual(["People screens"]);
  });

  it("moving up onto another word lets the switch run", () => {
    bar("/dashboard");
    startOn("Marketing");
    glide([492, 60], [390, 20], 8, 80);
    wait(160);
    expect(shownRows()).toEqual(["Properties screens"]);
  });

  it("resting on another word, with no moves, switches after 150 ms", () => {
    bar("/dashboard");
    startOn("Marketing");
    fireEvent.pointerOver(word("Properties"), { pointerType: "mouse", clientX: 390, clientY: 36 });
    wait(100);
    expect(shownRows()).toEqual(["Marketing screens"]);
    wait(60);
    expect(shownRows()).toEqual(["Properties screens"]);
  });

  it("a move down while resting restarts the wait; then stillness switches", () => {
    bar("/dashboard");
    startOn("Marketing");
    fireEvent.pointerOver(word("Properties"), { pointerType: "mouse", clientX: 390, clientY: 30 });
    wait(120);
    fireEvent.pointerMove(word("Properties"), { pointerType: "mouse", clientX: 389, clientY: 33 });
    wait(120);
    expect(shownRows()).toEqual(["Marketing screens"]);
    wait(40);
    expect(shownRows()).toEqual(["Properties screens"]);
  });
});

describe("each area's tabs start under its own word", () => {
  const before = (name: string) => {
    const nav = screen.getByRole("navigation", { name, hidden: true });
    const line = nav.parentElement!;
    const copies = [...line.children].filter((child) => child !== nav) as HTMLElement[];
    return { nav, line, copies };
  };

  it("the rows repeat row 1: invisible, hidden, inert copies of the words before the area's own word", () => {
    bar("/dashboard/transactions/abc");
    const { line, copies } = before("Properties screens");
    expect(copies.map((copy) => copy.textContent)).toEqual(["Today", "People"]);
    for (const copy of copies) {
      expect(copy).toHaveAttribute("aria-hidden", "true");
      expect(copy).toHaveAttribute("inert");
      expect(copy.tagName).toBe("SPAN");
      expect(copy.className).toBe(`${WORD_CLASS} invisible`);
    }
    expect(word("Today").className).toBe(WORD_CLASS);
    expect(line).toHaveClass("gap-8");
    expect(main()).toHaveClass("gap-8");
    expect(line.previousElementSibling).toHaveAttribute("aria-hidden", "true");
  });

  it("the peek does the same for its area", () => {
    bar("/dashboard");
    startOn("Marketing");
    expect(before("Marketing screens").copies.map((copy) => copy.textContent)).toEqual(["Today", "People", "Properties"]);
    startOn("People");
    wait(160);
    expect(before("People screens").copies.map((copy) => copy.textContent)).toEqual(["Today"]);
  });

  it("the copies are not links and add nothing a screen reader or the keyboard can reach", () => {
    bar("/dashboard/social");
    const { copies } = before("Marketing screens");
    for (const copy of copies) expect(within(copy).queryAllByRole("link", { hidden: true })).toEqual([]);
  });

  it("decides without measuring: every area fits from its word at 1024, even with everything on", () => {
    const areas = [
      { key: "today", label: "Today", screens: [] },
      { key: "people", label: "People", screens: ["Contacts", "Tasks", "Campaigns", "Email templates", "Newsletters", "Notifications"] },
      { key: "properties", label: "Properties", screens: ["Properties", "Showings", "Deals", "Content"] },
      { key: "marketing", label: "Marketing", screens: ["Planned posts", "Blog", "QR codes", "Audiences"] },
    ].map((area) => ({ ...area, href: "/x", screens: area.screens.map((label) => ({ href: "/x", label })) })) as Parameters<typeof tabsStartUnderWord>[1];
    for (const area of areas.slice(1)) expect(tabsStartUnderWord(area.key, areas)).toBe(true);
  });

  it("an area whose tabs would run past the row falls back to starting under Today", () => {
    const long = Array.from({ length: 9 }, (_, i) => ({ href: "/x", label: `A rather long screen name ${i}` }));
    const areas = [
      { key: "today", label: "Today", href: "/x", screens: [] },
      { key: "people", label: "People", href: "/x", screens: long },
    ] as Parameters<typeof tabsStartUnderWord>[1];
    expect(tabsStartUnderWord("people", areas)).toBe(false);
  });
});

describe("a scrolled page: the area you are in can be peeked when its row is out of view", () => {
  const observers: { callback: IntersectionObserverCallback; target: Element | null }[] = [];
  beforeEach(() => {
    observers.length = 0;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        entry: { callback: IntersectionObserverCallback; target: Element | null };
        constructor(callback: IntersectionObserverCallback) {
          this.entry = { callback, target: null };
          observers.push(this.entry);
        }
        observe(target: Element) {
          this.entry.target = target;
        }
        unobserve() {}
        disconnect() {}
      },
    );
  });
  const scroll = (inView: boolean) =>
    act(() => {
      for (const observer of observers.filter((each) => each.target))
        observer.callback([{ isIntersecting: inView, target: observer.target } as IntersectionObserverEntry], {} as IntersectionObserver);
    });

  it("watches the page's own row", () => {
    bar("/dashboard/transactions/abc");
    expect(observers.some((observer) => observer.target?.querySelector("#area-tabs"))).toBe(true);
  });

  it("with the row in view, hovering the area's own word adds nothing", () => {
    bar("/dashboard/transactions/abc");
    scroll(true);
    startOn("Properties");
    expect(screen.queryAllByRole("navigation", { hidden: true }).some((nav) => nav.id === "area-tabs-peek")).toBe(false);
    expect(shownRows()).toEqual(["Properties screens"]);
  });

  it("with the row scrolled away, hovering or focusing the area's own word draws its row under the bar", () => {
    bar("/dashboard/transactions/abc");
    scroll(false);
    startOn("Properties");
    const peek = screen.getAllByRole("navigation", { hidden: true }).find((nav) => nav.id === "area-tabs-peek");
    expect(peek).toHaveAttribute("aria-label", "Properties screens");
    expect(shownRows()).toEqual(["Properties screens"]);
    fireEvent.pointerOut(word("Properties"), { pointerType: "mouse", relatedTarget: document.body });
    expect(screen.queryAllByRole("navigation", { hidden: true }).some((nav) => nav.id === "area-tabs-peek")).toBe(false);
    act(() => word("Properties").focus());
    expect(screen.getAllByRole("navigation", { hidden: true }).find((nav) => nav.id === "area-tabs-peek")).toHaveAttribute("aria-label", "Properties screens");
    fireEvent.keyDown(word("Properties"), { key: "ArrowDown" });
    expect(within(document.getElementById("area-tabs-peek")!).getByRole("link", { name: "Properties" })).toHaveFocus();
  });

  it("scrolling back to the top puts the row back in its place, with no second row", () => {
    bar("/dashboard/transactions/abc");
    scroll(false);
    startOn("Properties");
    scroll(true);
    expect(screen.queryAllByRole("navigation", { hidden: true }).some((nav) => nav.id === "area-tabs-peek")).toBe(false);
    expect(shownRows()).toEqual(["Properties screens"]);
  });
});

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DashboardTopBar } from "@/components/dashboard/top-bar";

// The third browser look: on the Contacts page nothing is peeking (People is the page's own area), so the first
// peek fired at once when the pointer crossed Properties on its way down to "Email templates". The aim rule now
// covers the first peek too.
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
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const peekShown = () => document.getElementById("area-tabs-peek")?.getAttribute("aria-label") ?? null;
const shownRows = () =>
  screen
    .queryAllByRole("navigation", { hidden: true })
    .filter((nav) => /screens$/.test(nav.getAttribute("aria-label") ?? "") && !nav.closest("[inert]"))
    .map((nav) => nav.getAttribute("aria-label"));

// The tester's geometry: the words in row 1 (y 0–72), the rows below (y 73–117).
const WORDS: [string, number, number][] = [
  ["Today", 208, 246],
  ["People", 280, 330],
  ["Properties", 356, 430],
  ["Marketing", 462, 530],
];
const under = (x: number, y: number): Element => {
  if (y >= 73) {
    const row = document.getElementById("area-tabs-peek") ?? document.getElementById("area-tabs");
    return row ? row.querySelector("a")! : document.body;
  }
  const hit = WORDS.find(([, left, right]) => x >= left && x <= right);
  return hit ? word(hit[0]) : main();
};
let last: Element | null = null;
/** Moves the pointer to (x, y) the way a browser does: out of the old element and over the new one, then a move. */
const pointTo = (x: number, y: number) => {
  const target = under(x, y);
  const point = { pointerType: "mouse", clientX: x, clientY: y };
  if (target !== last) {
    if (last) fireEvent.pointerOut(last, { ...point, relatedTarget: target });
    fireEvent.pointerOver(target, { ...point, relatedTarget: last });
  }
  fireEvent.pointerMove(target, point);
  last = target;
};
/** A straight line in `steps` moves over `ms`; gives the time spent over each word. */
function glide(from: [number, number], to: [number, number], steps: number, ms: number) {
  const dwell: Record<string, number> = {};
  for (let i = 1; i <= steps; i++) {
    pointTo(from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps);
    if (last?.id.startsWith("top-word-")) dwell[last.textContent!] = (dwell[last.textContent!] ?? 0) + ms / steps;
    wait(ms / steps);
  }
  return dwell;
}
beforeEach(() => {
  last = null;
});

describe("the first peek waits while the pointer heads down", () => {
  it.each([
    [25, 430],
    [40, 1350],
  ])("Contacts page: People to Email templates (%i moves over %i ms) crosses Properties and lands on People's own row", (steps, ms) => {
    bar("/dashboard/contacts");
    pointTo(305, 36);
    const dwell = glide([305, 36], [605, 95], steps, ms);
    expect(dwell.Properties).toBeGreaterThan(0);
    expect(peekShown()).toBeNull();
    expect(last?.closest("#area-tabs")).not.toBeNull();
    wait(500);
    expect(peekShown()).toBeNull();
    expect(shownRows()).toEqual(["People screens"]);
  });

  it("Contacts page: People to Campaigns keeps People's own row", () => {
    bar("/dashboard/contacts");
    pointTo(305, 36);
    const dwell = glide([305, 36], [470, 95], 30, 600);
    expect(dwell.Properties).toBeGreaterThan(0);
    wait(500);
    expect(peekShown()).toBeNull();
    expect(shownRows()).toEqual(["People screens"]);
  });

  it("a house page: Properties to Content keeps Properties' own row", () => {
    bar("/dashboard/properties/abc");
    pointTo(393, 36);
    const dwell = glide([393, 36], [640, 95], 30, 800);
    expect(dwell.Marketing).toBeGreaterThan(0);
    wait(500);
    expect(peekShown()).toBeNull();
    expect(shownRows()).toEqual(["Properties screens"]);
  });

  it("leaving the bar into the page's own row cancels a peek that was waiting", () => {
    bar("/dashboard/contacts");
    pointTo(305, 36);
    pointTo(360, 50);
    pointTo(380, 60);
    expect(peekShown()).toBeNull();
    pointTo(420, 95);
    expect(last?.closest("#area-tabs")).not.toBeNull();
    wait(500);
    expect(peekShown()).toBeNull();
  });

  it("heading down and then stopping on a word peeks it after 150 ms", () => {
    bar("/dashboard/contacts");
    pointTo(305, 30);
    pointTo(360, 40);
    pointTo(380, 50);
    wait(100);
    expect(peekShown()).toBeNull();
    wait(60);
    expect(peekShown()).toBe("Properties screens");
  });
});

describe("otherwise the first peek is still at once", () => {
  it("coming down from the browser's top edge onto Marketing counts as at rest: it peeks at once", () => {
    bar("/dashboard/contacts");
    pointTo(495, 2);
    expect(peekShown()).toBe("Marketing screens");
    pointTo(495, 20);
    pointTo(495, 40);
    expect(peekShown()).toBe("Marketing screens");
  });

  it("entering a word level along the bar peeks at once", () => {
    bar("/dashboard/contacts");
    pointTo(305, 36);
    pointTo(340, 36);
    pointTo(370, 36);
    expect(peekShown()).toBe("Properties screens");
  });

  it("entering a word moving up peeks at once", () => {
    bar("/dashboard/contacts");
    pointTo(305, 60);
    pointTo(340, 50);
    pointTo(370, 40);
    expect(peekShown()).toBe("Properties screens");
  });
});

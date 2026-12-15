import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { Suspense, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";

/**
 * The agent website and portal pages (switched off) keep no grey example text inside a box: testers read it as a value
 * already saved. Where the example helped, it is a short line under the box, read out with it (aria-describedby).
 */

const server = vi.hoisted(() => ({ answers: {} as Record<string, unknown> }));
vi.mock("convex/react", () => ({
  useQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => (args === "skip" ? undefined : server.answers[getFunctionName(ref)]),
  useMutation: () => vi.fn(async () => null),
  useAction: () => vi.fn(async () => null),
}));
vi.mock("@/components/providers/portal-tenant-provider", () => ({ usePortalOrganizationId: () => "org1" }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: "five-things", id: "l1", code: "c1" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/portal",
}));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
  default: ({ fill: _fill, priority: _priority, sizes: _sizes, unoptimized: _unoptimized, ...props }: Record<string, unknown>) => <img {...props} />,
}));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ isSignedIn: false, isLoaded: true, getToken: async () => null }) }));
vi.mock("@/lib/public-endpoint", () => ({ callPublic: vi.fn(async () => []) }));
vi.mock("@/components/shared/bot-challenge", () => ({ BotChallenge: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const LISTING = {
  _id: "l1", mlsId: "M1", mlsStatus: "active", address: "12 Palm Way", city: "Naples", state: "FL", zip: "34102", price: 650000,
  beds: 3, baths: 2, sqft: 1800, yearBuilt: 1999, propertyType: "Single Family", lotSize: 0.25, communityName: "Palm Shores",
  description: "Bright and open.", photoUrls: ["https://img.test/1.jpg"], openHouses: [], isNewConstruction: false,
};
beforeEach(() => {
  server.answers = {
    "portalData:getWebsiteSettings": { name: "Sam Lee Homes", primaryColor: "#173e38" },
    "listings:portalGet": LISTING,
    "favorites:isFavorited": false,
    "openHouse:getRegistrationContext": { organizationId: "org1", address: "12 Palm Way", agentName: "Sam Lee" },
  };
});
afterEach(cleanup);

const pageAt = async (path: string) => {
  const Page = (await import(`@/app/(portal)/portal/${path}page`)).default as (props: { params: Promise<Record<string, string>> }) => ReactNode;
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(
      <Suspense>
        <Page params={Promise.resolve({ id: "l1", slug: "five-things", code: "c1" })} />
      </Suspense>,
    );
  });
  return view.container;
};

/** The words a box is read out with after its name: the lines its aria-describedby points to. */
const describedBy = (box: Element) =>
  (box.getAttribute("aria-describedby") ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
    .join(" ");

describe("no example text inside a box on the agent website's forms", () => {
  it.each([
    ["contact", "contact/"],
    ["sign up", "register/"],
    ["search", "search/"],
    ["open house sign-in", "open-house/[code]/"],
  ])("%s: no box has a placeholder", async (_name, path) => {
    const page = await pageAt(path);
    expect(page.querySelectorAll("input, textarea, select, [role=combobox]").length).toBeGreaterThan(0);
    expect([...page.querySelectorAll("[placeholder], [data-placeholder]")].map((box) => box.outerHTML.slice(0, 100))).toEqual([]);
  });

  it("a listing's showing request, once opened: no placeholder, and its notes box says what to write under it", async () => {
    const page = await pageAt("listings/[id]/");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Request a Showing" }));
    });
    expect(page.querySelectorAll("[placeholder], [data-placeholder]")).toHaveLength(0);
    const notes = page.querySelector("textarea")!;
    expect(describedBy(notes)).toBe("Anything the agent should know before the showing.");
  });

  it("search: the price, size and keyword boxes say under them what to type, read out with each box", async () => {
    await pageAt("search/");
    for (const name of ["Lowest price", "Highest price"]) {
      expect(describedBy(screen.getByRole("spinbutton", { name }))).toBe("Lowest, then highest, in dollars. Leave one empty for no limit.");
    }
    for (const name of ["Smallest, in square feet", "Largest, in square feet"]) {
      expect(describedBy(screen.getByRole("spinbutton", { name }))).toBe("Smallest, then largest. Leave one empty for no limit.");
    }
    expect(describedBy(screen.getByRole("textbox", { name: "Keywords" }))).toBe("Words to look for in the home’s description, such as pool or lanai.");
  });

  it("the help lines use the pages' own muted small text, under their boxes", async () => {
    const page = await pageAt("search/");
    for (const id of ["search-price-help", "search-sqft-help", "search-keywords-help"]) {
      expect(page.querySelector(`#${id}`)?.className).toBe("mt-1.5 text-xs text-muted-foreground");
    }
  });
});

describe("each box on those forms is tied to the label above it", () => {
  it("a listing's showing request: Preferred Date, Preferred Time and Notes each name their own box", async () => {
    await pageAt("listings/[id]/");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Request a Showing" }));
    });
    expect(screen.getByLabelText("Preferred Date")).toHaveAttribute("type", "date");
    expect(screen.getByLabelText("Preferred Time")).toHaveAttribute("type", "time");
    expect(screen.getByLabelText("Notes (optional)").tagName).toBe("TEXTAREA");
  });

  it("open house sign-in: Buying Timeline names its drop-down", async () => {
    await pageAt("open-house/[code]/");
    expect(screen.getByLabelText("Buying Timeline")).toHaveAttribute("role", "combobox");
  });
});

describe("source pin: no placeholder written into any portal page or website component", () => {
  const ROOTS = ["src/app/(portal)", "src/components/website", "src/components/portal"];
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
    });
  it("not one placeholder= in them", () => {
    const found = ROOTS.flatMap((root) => files(join(process.cwd(), root)))
      .flatMap((file) => readFileSync(file, "utf8").split("\n").map((line, at) => ({ file, at: at + 1, line })))
      .filter(({ line }) => /\bplaceholder=/.test(line))
      .map(({ file, at }) => `${file.slice(process.cwd().length + 1)}:${at}`);
    expect(found).toEqual([]);
  });
});

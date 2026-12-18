import { cleanup, render, screen, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import NotificationsPage from "@/app/(dashboard)/dashboard/alerts/page";
import AudiencesPage from "@/app/(dashboard)/dashboard/audiences/page";
import NewslettersPage from "@/app/(dashboard)/dashboard/newsletters/page";
import QRCodesPage from "@/app/(dashboard)/dashboard/qrcodes/page";

/** The sweep, fourth batch: Notifications, Audiences, Newsletters and QR codes in the page shell, empty states on paper. */
const state = vi.hoisted(() => ({ unread: { count: 0, more: false } as unknown }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("convex/react", () => ({
  useConvexAuth: () => ({ isAuthenticated: true }),
  useMutation: () => vi.fn(),
  useAction: () => vi.fn(),
  useQuery: (_ref: unknown, args: unknown) => (args === "skip" ? undefined : []),
}));
vi.mock("@/hooks/use-edit-access", () => ({ useEditAccess: () => true }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(ref);
    if (name === "alerts:unreadCount") return state.unread;
    if (name === "organizations:getCurrent") return { _id: "o1", ownerId: "owner", subdomain: "sam" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "newsletters:sender") return null;
    if (name === "personalize:get") return null;
    return [];
  },
}));

afterEach(() => {
  cleanup();
  state.unread = { count: 0, more: false };
});

function inShell(eyebrow: string, title: string | RegExp, line: string) {
  const h1 = screen.getByRole("heading", { level: 1, name: title });
  const header = h1.closest("header")!;
  expect(header.querySelector(".eyebrow")).toHaveTextContent(eyebrow);
  expect(within(header).getByText(line)).toBeInTheDocument();
  const shell = header.parentElement!;
  expect(shell).toHaveClass("max-w-[1280px]");
  expect(shell.className).not.toMatch(/mx-auto/);
  return header;
}

function onSheetWithMedallion(heading: string) {
  const sheet = screen.getByRole("heading", { name: heading }).closest(".bg-card");
  expect(sheet).not.toBeNull();
  expect(sheet!.querySelector(".bg-gold-wash")).not.toBeNull();
}

describe("Notifications", () => {
  it("sits in the shell under People, its unread count still in the h1's name and its quiet status line in the header", () => {
    state.unread = { count: 3, more: false };
    render(<NotificationsPage />);
    const header = inShell(
      "People",
      "Notifications, 3 unread",
      "Things that need you, newest first, such as a campaign email that could not be sent. Ones you have read stay in this list. Ones you remove can be brought back with Undo for a few seconds; after that they are gone for good.",
    );
    expect(within(header).getByRole("status")).toBeInTheDocument();
    // Said as the bell says it; what is shown is unchanged.
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Notifications3 unread$/);
    expect(header.querySelector("p p")).toBeNull();
    expect(within(header).getByRole("button", { name: "Mark all as read" })).toBeInTheDocument();
    onSheetWithMedallion("Nothing new");
  });
});

describe("Newsletters", () => {
  it("sits in the shell under People, with New newsletter at the right", () => {
    render(<NewslettersPage />);
    const header = inShell("People", "Newsletters", "One email to many of your contacts, sent when you say.");
    expect(within(header).getByRole("link", { name: "New newsletter" })).toHaveAttribute("href", "/dashboard/newsletters/new");
    onSheetWithMedallion("No newsletters yet");
  });
});

describe("Audiences", () => {
  it("sits in the shell under Marketing, with New Segment at the right", () => {
    render(<AudiencesPage />);
    const header = inShell("Marketing", "Audiences", "Build audience segments and export for ad retargeting.");
    expect(within(header).getByRole("button", { name: "New Segment" })).toBeInTheDocument();
    onSheetWithMedallion("No Segments Yet");
  });
});

describe("QR codes", () => {
  it("sits in the shell under Marketing, with Generate QR Code at the right", () => {
    render(<QRCodesPage />);
    const header = inShell("Marketing", "QR Codes", "Generate trackable QR codes for signs, flyers, and open houses.");
    expect(within(header).getByRole("button", { name: "Generate QR Code" })).toBeInTheDocument();
    onSheetWithMedallion("No QR Codes Yet");
  });
});

it("names the Notifications heading plainly when nothing is unread", () => {
  render(<NotificationsPage />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleName("Notifications");
});

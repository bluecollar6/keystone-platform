import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { ContactWorkspace } from "@/components/dashboard/contact-workspace";

const state = vi.hoisted(() => ({ replace: vi.fn() }));
// The list now comes from the server page by page; this stands in for the server, filters included.
const pages = vi.hoisted(() => ({ calls: [] as Record<string, unknown>[], rows: [] as Record<string, unknown>[] }));
vi.mock("@/hooks/use-contact-pages", () => ({
  useContactPages: (args: Record<string, unknown>) => {
    pages.calls.push(args);
    const results = pages.rows.filter((row) => !args.unsubscribedOnly || row.unsubscribed);
    return { results, status: "Exhausted", exhausted: true, overCeiling: false, stillLooking: false };
  },
}));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("new=true&search=Sample&source=manual"),
  useRouter: () => ({ replace: state.replace }),
}));
vi.mock("@/components/dashboard/contact-details", () => ({ ContactDetails: () => null }));
vi.mock("next/dynamic", () => ({
  default: () => function Form({ onSave, onCancel }: { onSave: () => void; onCancel: () => void }) {
    return <div><button onClick={onSave}>Save</button><button onClick={onCancel}>Cancel</button></div>;
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    return [];
  },
}));
afterEach(() => { cleanup(); vi.clearAllMocks(); pages.calls = []; pages.rows = []; });
it.each(["Save", "Cancel"])("clears creation intent after %s so the global shortcut can reopen", (action) => {
  render(<ContactWorkspace />);
  fireEvent.click(screen.getByRole("button", { name: action }));
  expect(state.replace).toHaveBeenCalledWith("/dashboard/contacts?search=Sample&source=manual", { scroll: false });
  expect(screen.queryByRole("heading", { name: "New Contact" })).not.toBeInTheDocument();
});

it("filters by tag and by unsubscribed, and keeps both in the contact links", async () => {
  const authed = await import("@/hooks/use-authed-query");
  const calls = pages.calls;
  const contact = (id: string, name: string, extra: object) => ({ _id: id, primaryName: name, tags: [], ...extra });
  pages.rows = [contact("c1", "Ann Reachable", { tags: ["Buyer"] }), contact("c2", "Bob Stopped", { unsubscribed: true })];
  vi.spyOn(authed, "useAuthedQuery").mockImplementation(((ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "tags:list") return { tags: [{ name: "Buyer", count: 2 }], complete: true };
    return undefined;
  }) as never);
  render(<ContactWorkspace />);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

  fireEvent.change(screen.getByLabelText("Contact tag"), { target: { value: "Buyer" } });
  expect(calls.at(-1)).toMatchObject({ tag: "Buyer" });

  expect(screen.getByRole("link", { name: /Ann Reachable/ })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Email status"), { target: { value: "unsubscribed" } });
  expect(screen.queryByRole("link", { name: /Ann Reachable/ })).not.toBeInTheDocument();
  const link = screen.getByRole("link", { name: /Bob Stopped/ });
  expect(link).toHaveTextContent("Unsubscribed");
  expect(link.getAttribute("href")).toContain("tag=Buyer");
  expect(link.getAttribute("href")).toContain("reach=unsubscribed");
});

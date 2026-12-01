import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { ContactWorkspace } from "@/components/dashboard/contact-workspace";

const state = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("new=true&search=Sample&source=manual"),
  useRouter: () => ({ replace: state.replace }),
}));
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
afterEach(() => { cleanup(); vi.clearAllMocks(); });
it.each(["Save", "Cancel"])("clears creation intent after %s so the global shortcut can reopen", (action) => {
  render(<ContactWorkspace />);
  fireEvent.click(screen.getByRole("button", { name: action }));
  expect(state.replace).toHaveBeenCalledWith("/dashboard/contacts?search=Sample&source=manual", { scroll: false });
  expect(screen.queryByRole("heading", { name: "New Contact" })).not.toBeInTheDocument();
});

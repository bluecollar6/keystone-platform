import { act, cleanup, render, screen, fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import NewslettersPage from "@/app/(dashboard)/dashboard/newsletters/page";
import NewNewsletterPage from "@/app/(dashboard)/dashboard/newsletters/new/page";
import { NewsletterPreview } from "@/components/dashboard/newsletter-preview";

/** What the newsletter walk graded B- found (2026-12-15): words that were not true, and paragraphs with no gap. */
const READY = {
  problems: [] as string[],
  repliesTo: "sam@example.test" as string | null,
  nameMissing: false,
  agent: { agentName: "Sam Agent", agentPhone: "", agentEmail: "sam@example.test", companyName: "Sam & Co" },
  mailingAddress: "1 Main St" as string | null,
};
const state = vi.hoisted(() => ({
  sender: undefined as unknown,
  tags: [] as Array<{ name: string; count: number }>,
  editor: [] as Array<Record<string, unknown>>,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => {
  const router = { push: vi.fn() };
  return { useRouter: () => router };
});
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "member" } }) }));
vi.mock("convex/react", () => ({
  useMutation: () => async () => null,
  useConvex: () => ({ query: async () => ({ count: 1, more: false }) }),
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args?: unknown) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { _id: "o1", ownerId: "someone else" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "newsletters:list") return [];
    if (name === "newsletters:sender") return state.sender;
    if (name === "newsletters:getRecipientCount") return { count: 1, more: false };
    if (name === "tags:list") return { tags: state.tags, complete: true };
    return undefined;
  },
}));
// The writing box stands in as a plain box, and keeps what it was given.
vi.mock("@/components/shared/rich-text-editor", () => ({
  RichTextEditor: (props: Record<string, unknown> & { content: string; ariaLabelledBy?: string }) => {
    state.editor.push(props);
    return <textarea defaultValue={props.content} aria-labelledby={props.ariaLabelledBy} />;
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  Object.assign(state, { sender: READY, tags: [], editor: [] });
});

describe("the newsletter walk's findings", () => {
  it("with no address for replies yet, it says what to do in Personalize: check the address and press Save", () => {
    state.sender = { ...READY, repliesTo: null };
    render(<NewslettersPage />);
    expect(
      screen.getByText((_, node) => node?.tagName === "LI" && node.textContent === "Open Personalize, check your email address and press Save, so their replies reach you. Open Personalize"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Add your email address in Personalize/)).toBeNull();
  });

  it("the writing box shows the gaps between paragraphs, and so does the preview", () => {
    state.sender = READY;
    render(<NewNewsletterPage />);
    expect(state.editor.at(-1)).toMatchObject({ formattingShown: true });
    cleanup();
    render(<NewsletterPreview subject="March" body="<p>One</p><p>Two</p>" sender={READY as never} />);
    const body = screen.getByText("One").parentElement!;
    expect(body.className).toContain("[&_p+p]:mt-3");
    expect(body.className).not.toContain("prose");
  });

  it("a new newsletter is saved with Save draft", () => {
    state.sender = READY;
    render(<NewNewsletterPage />);
    expect(screen.getByRole("button", { name: "Save draft" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save and go on" })).toBeNull();
  });

  it("a tag says how many contacts have it, not how many can get it", async () => {
    state.sender = READY;
    state.tags = [{ name: "Past Client", count: 2 }, { name: "Seller", count: 1 }];
    render(<NewNewsletterPage />);
    await act(async () => {
      fireEvent.click(screen.getByRole("radio", { name: "People with a tag" }));
    });
    expect(screen.getByRole("checkbox", { name: "Past Client (2 contacts)" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Seller (1 contact)" })).toBeInTheDocument();
  });
});

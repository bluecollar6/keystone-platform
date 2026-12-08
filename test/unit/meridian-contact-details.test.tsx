import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { ContactDetails } from "@/components/dashboard/contact-details";
import type { Id } from "../../convex/_generated/dataModel";
const state = vi.hoisted(() => ({
  role: "agent",
  development: false,
  save: vi.fn().mockResolvedValue("note"),
  push: vi.fn(),
  contact: {} as Record<string, unknown>,
}));
vi.mock("@/lib/feature-readiness", () => ({ get developmentFeaturesEnabled() { return state.development; } }));
vi.mock("@clerk/nextjs", () => ({
  useUser: () => ({ user: { id: "member" } }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock("convex/react", () => ({ useMutation: () => state.save }));
vi.mock("@/components/dashboard/verification-badges", () => ({
  VerificationBadges: () => <p>Verification controls</p>,
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "contacts:get")
      return {
        _id: "contact",
        primaryName: "Morgan Example",
        spouseName: "Alex Example",
        primaryEmail: "morgan@example.test",
        spouseEmail: "alex@example.test",
        mailingAddress: {
          street: "1 Main Street",
          city: "Sampletown",
          state: "NY",
          zip: "10001",
        },
        secondaryAddress: {
          street: "2 Oak Street",
          city: "Sampletown",
          state: "NY",
          zip: "10002",
        },
        createdAt: 1,
        notes: "Additional family details",
        tags: ["SOI"],
        ...state.contact,
      };
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: state.role };
    if (name === "emailOptOut:forContact") return { unsubscribed: false, since: null, records: [] };
    if (name === "consent:forContact")
      return {
        status: "none",
        since: null,
        blockedReason: "This contact has not agreed to receive texts yet.",
        records: [],
      };
    return [];
  },
}));
afterEach(() => {
  cleanup();
  state.role = "agent";
  state.development = false;
  state.contact = {};
  vi.clearAllMocks();
});
it("shows both people and both addresses without inventing communication consent", () => {
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  expect(screen.getByText("Alex Example")).toBeInTheDocument();
  expect(screen.getByText(/1 Main Street/)).toBeInTheDocument();
  expect(screen.getByText(/2 Oak Street/)).toBeInTheDocument();
  expect(screen.getByText("Additional family details")).toBeInTheDocument();
  expect(
    screen.queryByText("Included in household communications"),
  ).not.toBeInTheDocument();
});
it("submits a real contact-linked note through its form", async () => {
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  fireEvent.click(screen.getByRole("button", { name: "Add note" }));
  fireEvent.change(screen.getByLabelText("Note"), {
    target: { value: "Follow up next week" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save note" }));
  await waitFor(() =>
    expect(state.save).toHaveBeenCalledWith({
      contactId: "contact",
      body: "Follow up next week",
    }),
  );
});
it("keeps assistants read-only in the household workspace", () => {
  state.role = "assistant";
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  expect(screen.getByText("Read-only access")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Add note" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Create task" })).toBeDisabled();
  expect(
    screen.queryByRole("button", { name: "Delete contact" }),
  ).not.toBeInTheDocument();
});

it("reveals the task composer and saves a contact-linked follow-up", async () => {
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  fireEvent.click(screen.getByRole("button", { name: "Create task" }));
  const title = screen.getByLabelText("Task title");
  expect(title).toHaveFocus();
  expect(state.save).not.toHaveBeenCalled();
  fireEvent.change(title, { target: { value: "  Follow up next week  " } });
  fireEvent.click(screen.getByRole("button", { name: "Save task" }));
  await waitFor(() =>
    expect(state.save).toHaveBeenCalledWith({
      title: "Follow up next week",
      linkedContactId: "contact",
      dueDate: undefined,
    }),
  );
});

it("withholds unfinished actions from Jennifer's contact view", () => {
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  expect(screen.queryByRole("button", { name: "Compose email" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Compose SMS" })).not.toBeInTheDocument();
  expect(screen.queryByRole("tab", { name: "Transactions" })).not.toBeInTheDocument();
  expect(screen.queryByText("Behavioral score")).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Open showings" })).not.toBeInTheDocument();
});

it("restores development-only contact controls when the master switch is enabled", () => {
  state.development = true;
  render(<ContactDetails contactId={"contact" as Id<"contacts">}/>);
  expect(screen.getByRole("button", {name:"Compose email"})).toBeEnabled();
  expect(screen.getByRole("tab", {name:"Timeline"})).toBeInTheDocument();
  expect(screen.getByRole("tab", {name:"Transactions"})).toBeInTheDocument();
  expect(screen.getByText("Verification controls")).toBeInTheDocument();
});

it("records marketing emails in its own section after Tags, in place of the old development toggle", () => {
  state.development = true;
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  expect(screen.queryByRole("button", { name: "Resubscribe to marketing" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Unsubscribe from marketing" })).not.toBeInTheDocument();
  const heading = screen.getByRole("heading", { name: "Marketing emails" });
  const section = heading.closest("section") as HTMLElement;
  expect(section).toContainElement(screen.getByRole("button", { name: "Stop marketing emails" }));
  // After Tags, and before Delete.
  const tags = screen.getByRole("heading", { name: "Tags" }).closest("section") as HTMLElement;
  expect(tags.nextElementSibling).toBe(section);
  expect(section.nextElementSibling).toContainElement(screen.getByRole("button", { name: "Delete contact" }));
});

it("shows an assistant the marketing emails state with no button to change it", () => {
  state.role = "assistant";
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  expect(screen.getByRole("heading", { name: "Marketing emails" })).toBeInTheDocument();
  expect(screen.getByText("Can get your newsletters and follow-up emails.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Stop marketing emails" })).not.toBeInTheDocument();
});

const KEPT = "Their request to stop marketing emails is kept: if this email address is added again, emails to it stay stopped.";
const openDelete = () => {
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  fireEvent.click(screen.getByRole("button", { name: "Delete contact" }));
  expect(screen.getByRole("button", { name: "Yes, remove" })).toBeInTheDocument();
};

it("says, before deleting a contact who asked to stop, that the request is kept for their email address", () => {
  state.contact = { unsubscribed: true };
  openDelete();
  expect(screen.getByText(KEPT)).toBeInTheDocument();
});

it("says nothing about a kept request when they never asked to stop, or have no main email", () => {
  openDelete();
  expect(screen.queryByText(KEPT)).not.toBeInTheDocument();
  cleanup();
  state.contact = { unsubscribed: true, primaryEmail: undefined };
  openDelete();
  expect(screen.queryByText(KEPT)).not.toBeInTheDocument();
});

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { ContactDetails } from "@/components/dashboard/contact-details";
import type { Id } from "../../convex/_generated/dataModel";
const state = vi.hoisted(() => ({
  role: "agent",
  development: false,
  off: [] as string[],
  save: vi.fn().mockResolvedValue("note"),
  push: vi.fn(),
  contact: {} as Record<string, unknown>,
  tags: undefined as unknown,
  notes: [] as unknown[],
  asked: [] as string[],
  /** What the person did in the last 30 days, as the server words it. */
  did: [] as string[],
}));
vi.mock("@/lib/feature-readiness", () => ({
  get developmentFeaturesEnabled() { return state.development; },
  featureOn: (key: string) => state.development && !state.off.includes(key),
}));
vi.mock("@clerk/nextjs", () => ({
  useUser: () => ({ user: { id: "member" } }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({ useMutation: () => state.save }));
vi.mock("@/components/dashboard/verification-badges", () => ({
  VerificationBadges: () => <p>Verification controls</p>,
}));
vi.mock("@/components/dashboard/communication-timeline", () => ({
  CommunicationTimeline: ({ onNotes }: { onNotes: boolean }) => <p>{onNotes ? "Timeline on notes" : "Timeline on everything"}</p>,
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    state.asked.push(name);
    if (name === "transactions:forContact") return { deals: [], more: false };
    if (name === "dealPeople:forContact") return { rows: [], more: false };
    if (name === "scoring:recentFor") return state.did;
    if (name === "tags:list") return state.tags;
    if (name === "communicationLog:recentNotes") return state.notes;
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
    if (name === "communications:composeDetails")
      return { ready: true, from: { name: "Pat", address: "noreply@sunnyhomes.test" }, replyTo: "pat@example.test", signature: ["Pat"], copyStopped: false };
    if (name === "users:getCurrent") return { role: state.role };
    if (name === "emailOptOut:forContact") return { unsubscribed: false, since: null, records: [] };
    // No open house visits (A14): the block stays out of these tests.
    if (name === "openHouseVisits:forContact") return { visits: [], more: false };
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
  state.off = [];
  state.contact = {};
  state.tags = undefined;
  state.notes = [];
  state.asked = [];
  state.did = [];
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
it("A2: the new tag box has no grey text; its example is a line under it", () => {
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  const box = screen.getByLabelText("New tag");
  expect(box).not.toHaveAttribute("placeholder");
  expect(document.getElementById(box.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Separate tags with commas. For example: Buyer, Past Client");
});

it("E-f2: tags typed with commas on the contact's page are added as separate tags, each once", async () => {
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  fireEvent.change(screen.getByLabelText("New tag"), { target: { value: "soi, Buyer,  Past   Client" } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  await waitFor(() => expect(state.save).toHaveBeenCalledWith({ id: "contact", tags: ["SOI", "Buyer", "Past Client"] }));
});

it("E-f2 review: the contact's own tags go back byte for byte; only Seller is added and only Seller is said", async () => {
  state.contact = { tags: ["Buyer, VIP", "buyer", "Buyer"] };
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  fireEvent.change(screen.getByLabelText("New tag"), { target: { value: "Seller" } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  await waitFor(() => expect(state.save).toHaveBeenCalledWith({ id: "contact", tags: ["Buyer, VIP", "buyer", "Buyer", "Seller"] }));
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Tagged as Seller"));
});

it("E-f2 review: a tag the contact has is said in the contact's own spelling, and nothing is sent", () => {
  state.contact = { tags: ["Past client"] };
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  fireEvent.change(screen.getByLabelText("New tag"), { target: { value: "PAST  CLIENT" } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(toast.success).toHaveBeenCalledWith("Already tagged as Past client");
  expect(state.save).not.toHaveBeenCalled();
});

it("E-f2 review: only commas grey Add and say why under the box; so does a tag over 60 characters", () => {
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  const box = screen.getByLabelText("New tag");
  fireEvent.change(box, { target: { value: ",, ," } });
  expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
  expect(screen.getByText("Commas alone are not a tag: type a tag name.")).toBeInTheDocument();
  expect(box).toHaveAccessibleDescription(expect.stringContaining("Commas alone are not a tag"));
  fireEvent.change(box, { target: { value: "x".repeat(61) } });
  expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
  expect(screen.getByText("A tag can be at most 60 characters.")).toBeInTheDocument();
  fireEvent.change(box, { target: { value: "" } });
  expect(screen.queryByText(/Commas alone|at most 60/)).not.toBeInTheDocument();
});

it("E-f2 review: a contact at 50 tags is told before anything is sent", () => {
  state.contact = { tags: Array.from({ length: 50 }, (_, at) => `T${at}`) };
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  fireEvent.change(screen.getByLabelText("New tag"), { target: { value: "One more" } });
  expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
  expect(screen.getByText("A contact can have at most 50 tags. Remove some before adding another.")).toBeInTheDocument();
});

it("E-f3: the New tag box suggests the workspace's tags the contact has not got; a typed one is saved in its spelling", async () => {
  state.tags = { tags: [{ name: "Buyer", count: 4 }, { name: "Past Client", count: 2 }, { name: "SOI", count: 9 }], complete: true };
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  const box = screen.getByLabelText("New tag");
  const list = document.getElementById(box.getAttribute("list") ?? "");
  expect([...(list?.querySelectorAll("option") ?? [])].map((option) => option.getAttribute("value"))).toEqual(["Buyer", "Past Client"]);
  fireEvent.change(box, { target: { value: "BUYER,  past client" } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  await waitFor(() => expect(state.save).toHaveBeenCalledWith({ id: "contact", tags: ["SOI", "Buyer", "Past Client"] }));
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
it("shows the recent notes; See all notes, only with the tabs on, opens the Timeline on the notes", async () => {
  state.notes = [{ _id: "n1", body: "Likes blue", createdAt: 1 }, { _id: "n2", body: "Two dogs", createdAt: 0 }];
  const page = () => <ContactDetails contactId={"contact" as Id<"contacts">} />;
  const { unmount } = render(page());
  expect(screen.getByText("Likes blue")).toBeInTheDocument();
  expect(screen.getByText("Two dogs")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "See all notes" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Add note" }));
  expect(screen.getByLabelText("Note")).toHaveAccessibleDescription("Up to 5,000 characters.");
  expect(screen.getByLabelText("Note")).not.toHaveAttribute("placeholder");
  unmount();
  state.development = true;
  render(page());
  fireEvent.click(screen.getByRole("button", { name: "See all notes" }));
  expect(screen.getByRole("tab", { name: "Timeline" })).toHaveAttribute("aria-selected", "true");
  expect(await screen.findByText("Timeline on notes")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab", { name: "Household" }));
  fireEvent.click(screen.getByRole("tab", { name: "Timeline" }));
  expect(await screen.findByText("Timeline on everything")).toBeInTheDocument();
});

it("a paste longer than a note holds is never cut without a word", () => {
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  fireEvent.click(screen.getByRole("button", { name: "Add note" }));
  const box = screen.getByLabelText("Note") as HTMLTextAreaElement;
  expect(box.maxLength).toBe(5000);
  // What a browser leaves in the box after a paste of 6,000.
  fireEvent.change(box, { target: { value: "x".repeat(6000).slice(0, box.maxLength) } });
  const said = screen.getByText("That is the most this holds (5,000 characters).");
  expect(said).toHaveAttribute("aria-live", "polite");
  expect(box).toHaveAccessibleDescription("That is the most this holds (5,000 characters).");
  fireEvent.change(box, { target: { value: "x" } });
  expect(box).toHaveAccessibleDescription("Up to 5,000 characters.");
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
  expect(screen.queryByRole("button", { name: "Write an email" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Compose SMS" })).not.toBeInTheDocument();
  expect(screen.queryByRole("tab", { name: "Deals" })).not.toBeInTheDocument();
  expect(screen.queryByText("What they did in the last 30 days")).not.toBeInTheDocument();
  expect(state.asked).not.toContain("scoring:recentFor");
  expect(screen.queryByRole("link", { name: "Open showings" })).not.toBeInTheDocument();
});

it("restores development-only contact controls when the master switch is enabled", () => {
  state.development = true;
  render(<ContactDetails contactId={"contact" as Id<"contacts">}/>);
  expect(screen.getByRole("button", {name:"Write an email"})).toBeEnabled();
  expect(screen.getByRole("button", {name:"Compose SMS"})).toBeInTheDocument();
  expect(screen.getByRole("tab", {name:"Timeline"})).toBeInTheDocument();
  expect(screen.getByRole("tab", {name:"Deals"})).toBeInTheDocument();
  expect(screen.getByText("Verification controls")).toBeInTheDocument();
  // Logged showings name the other agent, not this contact: no link to them here.
  expect(document.querySelector('a[href="/dashboard/showings"]')).toBeNull();
});

it("says in words what the person did lately and what that does not mean, and never a score", () => {
  state.development = true;
  state.contact = { behavioralScore: 47 };
  const { container, unmount } = render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  const section = () => screen.getByRole("heading", { name: "What they did in the last 30 days" }).closest("section")!;
  expect(section()).toHaveTextContent("Nothing counted in the last 30 days.");
  expect(section()).toHaveTextContent(
    "This counts what they did on your website and in your emails, and an online open house sign-in that added them to your contacts. Other open house visits are not counted. It does not say whether they will buy or sell.",
  );
  expect(container).not.toHaveTextContent(/score|47/i);
  unmount();
  state.did = ["asked to see a home", "saved 2 homes"];
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  expect(within(section()).getAllByRole("listitem").map((one) => one.textContent)).toEqual(["Asked to see a home", "Saved 2 homes"]);
});

it("writing an email can be on while texting is off", () => {
  state.development = true;
  state.off = ["contactTexting"];
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  expect(screen.getByRole("button", { name: "Write an email" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Compose SMS" })).toBeNull();
  expect(screen.queryByRole("heading", { name: "Texting" })).toBeNull();
});

it("with the tabs on but transactions off, the Deals tab is left out; opened, it shows this person's deals", async () => {
  state.development = true;
  const names = () => screen.getAllByRole("tab").map((tab) => tab.textContent);
  const { unmount } = render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  expect(names()).toEqual(["Household", "Timeline", "Activity", "Deals"]);
  // Asked for only once the tab is opened.
  expect(state.asked).not.toContain("transactions:forContact");
  fireEvent.click(screen.getByRole("tab", { name: "Deals" }));
  expect(await screen.findByRole("link", { name: "Start a deal" })).toHaveAttribute("href", "/dashboard/transactions/new?contact=contact");
  unmount();
  // Back from starting a deal it opens there; without that tab, on the first.
  const back = render(<ContactDetails contactId={"contact" as Id<"contacts">} onDeals />);
  expect(screen.getByRole("tab", { name: "Deals" })).toHaveAttribute("aria-selected", "true");
  back.unmount();
  state.off = ["transactions"];
  render(<ContactDetails contactId={"contact" as Id<"contacts">} onDeals />);
  expect(screen.getByRole("tab", { name: "Household" })).toHaveAttribute("aria-selected", "true");
  expect(names()).toEqual(["Household", "Timeline", "Activity"]);
  expect(document.querySelector('a[href^="/dashboard/transactions"]')).toBeNull();
});

it.each([["both", []], ["only transactions on", ["contactTabs"]]])(
  "with the tabs off (%s) the page has no tab, no word of deals, and asks for none",
  (_, off) => {
    state.development = off.length > 0;
    state.off = off;
    const { container } = render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
    // The exact list of tab names, as it was before there was a Deals tab: none.
    expect(screen.queryAllByRole("tab").map((tab) => tab.textContent)).toEqual([]);
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByRole("heading", { name: "People & contact details" })).toBeInTheDocument();
    expect(container).not.toHaveTextContent(/deal|transaction/i);
    expect(container.querySelector('a[href^="/dashboard/transactions"]')).toBeNull();
    expect(state.asked.filter((name) => name.startsWith("transactions:"))).toEqual([]);
  },
);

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

const bounceAt = Date.UTC(2026, 11, 8, 2); // 02:00 UTC: still Dec 7 in New York

it("says under each address that hard-bounced when it did, in the viewer's own date, and nothing under one that did not", () => {
  const zone = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    state.contact = { emailBounces: [{ address: "alex@example.test", at: bounceAt, type: "permanent", subType: "General" }] };
    render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
    const line = screen.getByText("The last email to this address bounced on Dec 7, 2026. Check the address.");
    expect(line.closest("section")).toHaveTextContent("Household member");
    expect(screen.getAllByText(/bounced on/)).toHaveLength(1);
  } finally {
    process.env.TZ = zone;
  }
});

it("says nothing about a bounce once the address has been changed", () => {
  state.contact = { emailBounces: [{ address: "old@example.test", at: bounceAt, type: "permanent" }] };
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  expect(screen.queryByText(/bounced on/)).not.toBeInTheDocument();
});

it("lets an editor clear a bounce once the person confirmed the address, after saying when to", async () => {
  state.contact = { emailBounces: [{ address: "morgan@example.test", at: bounceAt, type: "permanent" }] };
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  fireEvent.click(screen.getByRole("button", { name: "The address is right: clear this" }));
  const yes = screen.getByRole("button", { name: "Yes, clear it" });
  expect(document.activeElement).toBe(yes);
  expect(yes).toHaveAccessibleDescription(
    "Only do this if Morgan Example confirmed this is their address. The email service may still refuse it until it delivers again.",
  );
  fireEvent.click(yes);
  await waitFor(() => expect(state.save).toHaveBeenCalledWith({ contactId: "contact", address: "morgan@example.test" }));
});

it("puts the cursor back on the clear button on Cancel, and calls nothing", async () => {
  state.contact = { emailBounces: [{ address: "morgan@example.test", at: bounceAt, type: "permanent" }] };
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  fireEvent.click(screen.getByRole("button", { name: "The address is right: clear this" }));
  fireEvent.click(screen.getAllByRole("button", { name: "Cancel" }).at(-1) as HTMLElement);
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "The address is right: clear this" })));
  expect(state.save).not.toHaveBeenCalled();
});

it("shows a read-only member the bounce with no way to clear it", () => {
  state.role = "assistant";
  state.contact = { emailBounces: [{ address: "morgan@example.test", at: bounceAt, type: "permanent" }] };
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  expect(screen.getByText(/bounced on/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "The address is right: clear this" })).not.toBeInTheDocument();
});

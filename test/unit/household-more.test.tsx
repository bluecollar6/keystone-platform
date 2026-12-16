import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";
import { ContactDetails } from "@/components/dashboard/contact-details";
import { ContactForm } from "@/components/dashboard/contact-form";
import { householdLine } from "@/components/dashboard/contact-workspace";
import type { Id } from "../../convex/_generated/dataModel";

/**
 * More than one household member: each shown on the contact's Details as their own block under the first, added and
 * removed in Edit contact (up to five more), and named on the contact list's line. The first member stays the one
 * texts and copies of emails can go to; the others are contact details only.
 */

const state = vi.hoisted(() => ({ on: [] as string[], contact: {} as Record<string, unknown>, save: vi.fn() }));
vi.mock("@/lib/feature-readiness", () => ({ developmentFeaturesEnabled: false, featureOn: (key: string) => state.on.includes(key) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "member" } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/dashboard/contacts", useSearchParams: () => new URLSearchParams() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({ useMutation: () => state.save, usePaginatedQuery: () => ({ results: [], status: "Exhausted", loadMore: vi.fn() }) }));
vi.mock("@/components/dashboard/verification-badges", () => ({ VerificationBadges: () => null }));
vi.mock("@/components/dashboard/communication-timeline", () => ({ CommunicationTimeline: () => <p>Timeline</p> }));
const BASE = { _id: "contact", primaryName: "Maria Alvarez", primaryEmail: "maria@example.test", createdAt: 1, tags: [] };
const FIRST = { spouseName: "Tom Alvarez", spouseEmail: "tom@example.test" };
const MORE = [{ name: "Ana Ruiz", phone: "(239) 555-0142", email: "ana@example.com" }, { name: "Luis Ortega" }];
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "contacts:get") return { ...BASE, ...state.contact };
    if (name === "transactions:forContact") return { deals: [], more: false };
    if (name === "dealPeople:forContact") return { rows: [], more: false };
    if (name === "communicationLog:recentNotes") return [];
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "agent" };
    if (name === "emailOptOut:forContact") return { unsubscribed: false, since: null, records: [] };
    if (name === "openHouseVisits:forContact") return { visits: [], more: false };
    if (name === "consent:forContact") return { status: "none", since: null, blockedReason: "Not yet.", records: [] };
    if (name === "tags:list") return { tags: [] };
    return [];
  },
}));
afterEach(() => {
  cleanup();
  state.on = [];
  state.contact = {};
  vi.clearAllMocks();
});

const id = "contact" as Id<"contacts">;
/** The blocks under "People & contact details". */
const people = () => screen.getByRole("heading", { name: "People & contact details" }).nextElementSibling as HTMLElement;
const form = (more: Record<string, unknown> = {}) => render(<ContactForm contact={{ ...BASE, _id: id, ...FIRST, ...more }} />);
const ADD = "Add another household member";
const fieldsOf = (number: number) => screen.getByRole("group", { name: `Household member ${number}` });
const save = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Update Contact" }));
  });
};

for (const tabs of [true, false]) {
  it(`Details shows each further member as their own block under the first, tabs ${tabs ? "on" : "off"}; the header counts everyone`, () => {
    state.on = tabs ? ["contactTabs"] : [];
    state.contact = { ...FIRST, moreHousehold: MORE };
    render(<ContactDetails contactId={id} />);
    expect(screen.getByText(/^Household · 4 people/)).toBeInTheDocument();
    const blocks = within(people()).getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);
    expect(blocks).toEqual(["Maria Alvarez", "Tom Alvarez", "Ana Ruiz", "Luis Ortega"]);
    const ana = screen.getByRole("heading", { name: "Ana Ruiz" }).closest("section")!;
    expect(ana).toHaveTextContent("Household member");
    expect(within(ana).getByRole("link", { name: "ana@example.com" })).toHaveAttribute("href", "mailto:ana@example.com");
    expect(within(ana).getByRole("link", { name: "(239) 555-0142" })).toHaveAttribute("href", "tel:(239) 555-0142");
    // Each further member says plainly that nothing goes to them; the first member's block does not.
    expect(ana).toHaveTextContent("Kept as contact details. Nothing is sent to them.");
    expect(screen.getByRole("heading", { name: "Tom Alvarez" }).closest("section")).not.toHaveTextContent("Nothing is sent to them.");
    const luis = screen.getByRole("heading", { name: "Luis Ortega" }).closest("section")!;
    expect(luis).toHaveTextContent("Kept as contact details. Nothing is sent to them.");
    expect(luis).toHaveTextContent("No email recorded");
    expect(luis).toHaveTextContent("No phone recorded");
  });
}

it("with further members but no first one, the header still counts everyone shown", () => {
  state.contact = { moreHousehold: [MORE[1]] };
  render(<ContactDetails contactId={id} />);
  expect(screen.getByText(/^Household · 2 people/)).toBeInTheDocument();
  expect(within(people()).getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual(["Maria Alvarez", "Luis Ortega"]);
});

it("Edit contact: Add opens a member's own boxes, named and tied to their labels, with no grey text; saved, trimmed, empty ones left out", async () => {
  const { container } = form();
  expect(screen.getByText("Only the first household member can be sent a text or a copy of an email. Anyone you add here is kept as contact details.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: ADD }));
  const two = fieldsOf(2);
  expect(within(two).getByLabelText("Household member 2 name")).toHaveFocus();
  fireEvent.change(within(two).getByLabelText("Household member 2 name"), { target: { value: "  Ana Ruiz " } });
  fireEvent.change(within(two).getByLabelText("Household member 2 phone"), { target: { value: "(239) 555-0142" } });
  fireEvent.change(within(two).getByLabelText("Household member 2 email"), { target: { value: " ana@example.com " } });
  // One opened and left empty is not sent.
  fireEvent.click(screen.getByRole("button", { name: ADD }));
  expect(container.querySelectorAll("input[placeholder], textarea[placeholder]")).toHaveLength(0);
  await save();
  expect(state.save).toHaveBeenCalledWith(expect.objectContaining({ moreHousehold: [{ name: "Ana Ruiz", phone: "(239) 555-0142", email: "ana@example.com" }] }));
});

it("Edit contact opens with the members there are; Remove takes one away; all removed, the list sent is empty", async () => {
  form({ moreHousehold: MORE });
  expect(within(fieldsOf(2)).getByLabelText("Household member 2 name")).toHaveValue("Ana Ruiz");
  expect(within(fieldsOf(3)).getByLabelText("Household member 3 name")).toHaveValue("Luis Ortega");
  fireEvent.click(screen.getByRole("button", { name: "Remove household member 2" }));
  expect(within(fieldsOf(2)).getByLabelText("Household member 2 name")).toHaveValue("Luis Ortega");
  fireEvent.click(screen.getByRole("button", { name: "Remove household member 2" }));
  expect(screen.queryByRole("group", { name: /Household member \d/ })).toBeNull();
  await save();
  expect(state.save).toHaveBeenCalledWith(expect.objectContaining({ moreHousehold: [] }));
});

it("at five more the Add button goes and a line says why", () => {
  form({ moreHousehold: Array.from({ length: 4 }, (_, at) => ({ name: `Person ${at}` })) });
  fireEvent.click(screen.getByRole("button", { name: ADD }));
  expect(screen.queryByRole("button", { name: ADD })).toBeNull();
  expect(screen.getByText("That is the most a contact holds: 5 more household members.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Remove household member 6" }));
  expect(screen.getByRole("button", { name: ADD })).toBeInTheDocument();
});

it("refused by the server, its words are said beside Save and what was typed stays", async () => {
  form();
  fireEvent.click(screen.getByRole("button", { name: ADD }));
  // What the form does not check itself (the name's length) the server says.
  fireEvent.change(screen.getByLabelText("Household member 2 name"), { target: { value: "x".repeat(121) } });
  state.save.mockRejectedValueOnce(new ConvexError("Keep the name to 120 characters."));
  await save();
  expect(screen.getByRole("alert")).toHaveTextContent("Keep the name to 120 characters.");
  expect(screen.getByLabelText("Household member 2 name")).toHaveValue("x".repeat(121));
});

it("an edit that does not touch the household sends nothing about further members, as before", async () => {
  form();
  fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "Likes blue" } });
  await save();
  await waitFor(() => expect(state.save).toHaveBeenCalled());
  expect(state.save.mock.calls[0][0]).not.toHaveProperty("moreHousehold");
});

it("a new contact: the household opened, members can be added; none added, nothing is sent about them", async () => {
  const view = render(<ContactForm />);
  expect(screen.queryByRole("button", { name: ADD })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "+ Add a spouse or household member" }));
  fireEvent.click(screen.getByRole("button", { name: ADD }));
  fireEvent.change(screen.getByLabelText(/Primary Name/), { target: { value: "Sam Lee" } });
  fireEvent.change(screen.getByLabelText("Household member 2 name"), { target: { value: "Kai Moss" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Create Contact" }));
  });
  expect(state.save).toHaveBeenCalledWith(expect.objectContaining({ primaryName: "Sam Lee", moreHousehold: [{ name: "Kai Moss" }] }));
  view.unmount();
  state.save.mockClear();
  render(<ContactForm />);
  fireEvent.change(screen.getByLabelText(/Primary Name/), { target: { value: "Sam Lee" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Create Contact" }));
  });
  expect(state.save.mock.calls[0][0]).not.toHaveProperty("moreHousehold");
});

it("the contact list's line: the first household member and how many more; with none or one, as before", () => {
  expect(householdLine({ spouseName: "Tom Alvarez", moreHouseholdNames: ["Ana Ruiz", "Luis Ortega"], primaryEmail: "m@example.test" })).toBe("Tom Alvarez and 2 more");
  expect(householdLine({ moreHouseholdNames: ["Ana Ruiz", "Luis Ortega"], primaryEmail: "m@example.test" })).toBe("Ana Ruiz and 1 more");
  expect(householdLine({ moreHouseholdNames: ["Kai Moss"], primaryEmail: "m@example.test" })).toBe("Kai Moss");
  expect(householdLine({ spouseName: "Tom Alvarez", primaryEmail: "m@example.test" })).toBe("Tom Alvarez");
  expect(householdLine({ primaryEmail: "m@example.test", primaryPhone: "1" })).toBe("m@example.test");
  expect(householdLine({ primaryPhone: "(239) 555-0100" })).toBe("(239) 555-0100");
  expect(householdLine({})).toBe("Contact details");
  // Found through a household member while searching: that person, named as household.
  expect(householdLine({ spouseName: "Tom Alvarez", moreHouseholdNames: ["Rosa Alvarez"], matchedHousehold: "Rosa Alvarez" })).toBe("Rosa Alvarez (household)");
  expect(householdLine({ spouseName: "Tom Alvarez", moreHouseholdNames: ["Rosa Alvarez"], matchedHousehold: "Tom Alvarez" })).toBe("Tom Alvarez (household)");
  // With one household member the line stays as it always was, searching or not.
  expect(householdLine({ spouseName: "Tom Alvarez", matchedHousehold: "Tom Alvarez" })).toBe("Tom Alvarez");
});

it("Remove on a middle member keeps everyone else's typing in their own boxes, and puts the reader on Add", () => {
  form({ moreHousehold: [{ name: "Ana Ruiz" }, { name: "Luis Ortega" }, { name: "Kai Moss" }] });
  fireEvent.change(screen.getByLabelText("Household member 4 phone"), { target: { value: "(239) 555-0177" } });
  fireEvent.change(screen.getByLabelText("Household member 2 email"), { target: { value: "ana@example.com" } });
  fireEvent.click(screen.getByRole("button", { name: "Remove household member 3" }));
  expect(screen.getByLabelText("Household member 2 name")).toHaveValue("Ana Ruiz");
  expect(screen.getByLabelText("Household member 2 email")).toHaveValue("ana@example.com");
  expect(screen.getByLabelText("Household member 3 name")).toHaveValue("Kai Moss");
  expect(screen.getByLabelText("Household member 3 phone")).toHaveValue("(239) 555-0177");
  expect(screen.queryByLabelText("Household member 4 name")).toBeNull();
  expect(screen.getByRole("button", { name: ADD })).toHaveFocus();
  // The last one removed: the reader is on Add still, not left on the page.
  fireEvent.click(screen.getByRole("button", { name: "Remove household member 3" }));
  fireEvent.click(screen.getByRole("button", { name: "Remove household member 2" }));
  expect(screen.getByRole("button", { name: ADD })).toHaveFocus();
});

it("a member with no name, or a phone or email that is not one, is said by number beside Save; nothing is sent, typing kept", async () => {
  form({ moreHousehold: [{ name: "Ana Ruiz" }] });
  fireEvent.click(screen.getByRole("button", { name: ADD }));
  fireEvent.change(screen.getByLabelText("Household member 3 phone"), { target: { value: "(239) 555-0142" } });
  await save();
  expect(screen.getByRole("alert")).toHaveTextContent("Enter a name for household member 3.");
  expect(screen.getByLabelText("Household member 3 phone")).toHaveValue("(239) 555-0142");
  fireEvent.change(screen.getByLabelText("Household member 3 name"), { target: { value: "Luis Ortega" } });
  fireEvent.change(screen.getByLabelText("Household member 2 phone"), { target: { value: "555" } });
  await save();
  expect(screen.getByRole("alert")).toHaveTextContent(/^Household member 2: Enter a phone number of 7 digits/);
  fireEvent.change(screen.getByLabelText("Household member 2 phone"), { target: { value: "" } });
  fireEvent.change(screen.getByLabelText("Household member 3 email"), { target: { value: "luis@" } });
  await save();
  expect(screen.getByRole("alert")).toHaveTextContent("Household member 3: Enter one email address like name@example.com, or leave it empty.");
  expect(state.save).not.toHaveBeenCalled();
});

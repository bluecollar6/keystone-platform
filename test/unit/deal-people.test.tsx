import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DealPeople, mailLink, telLink } from "@/components/dashboard/deal-people";
import { toast } from "sonner";
import { DEAL_MESSAGES } from "../../convex/lib/deals";

/**
 * "People on this deal": the co-buyer, lender, title company… each with a tap to call and a tap to write, added,
 * changed and removed by someone who can edit; picked from the contacts rather than typed twice. Nothing is sent.
 */

type Person = { _id: string; role: string; roleWords?: string; name: string; phone?: string; email?: string; contactId?: string };
const state = vi.hoisted(() => ({
  people: [] as unknown,
  calls: [] as { name: string; args: Record<string, unknown> }[],
  refuse: null as Error | null,
  pickMore: false,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => async (args: Record<string, unknown>) => {
    state.calls.push({ name: getFunctionName(ref), args });
    if (state.refuse) throw state.refuse;
    return null;
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "dealPeople:list") return state.people;
    if (name === "contacts:pickList") return { contacts: [{ _id: "c1", primaryName: "Lee Lender" }], more: state.pickMore };
    return undefined;
  },
}));
// The search through everyone, past the first 500 by name.
vi.mock("@/hooks/use-contact-pages", () => ({
  useContactPages: ({ search }: { search: string }) => ({
    results: [{ _id: "c700", primaryName: "Zed Zoning", primaryEmail: "zed@x.test" }],
    search: search.trim(),
    stillLooking: false,
    exhausted: true,
  }),
}));

const jo: Person = { _id: "p1", role: "lender", name: "Jo Smith", phone: "(239) 555-0199", email: "jo@bank.test", contactId: "c9" };
const al: Person = { _id: "p2", role: "other", roleWords: "Appraiser", name: "Al Price" };
const report = vi.fn();
const show = (canEdit = true) => render(<DealPeople dealId={"t1" as never} canEdit={canEdit} onUnsaved={report} />);
const last = (name: string) => state.calls.filter((call) => call.name === name).at(-1)?.args;
const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => Object.assign(state, { people: [jo, al], calls: [], refuse: null, pickMore: false }));
/** What the list says now, as a colleague's save or removal would make it. */
const arrive = (view: ReturnType<typeof show>, people: Person[]) => {
  state.people = people;
  view.rerender(<DealPeople dealId={"t1" as never} canEdit onUnsaved={report} />);
};
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("people on a deal", () => {
  it("shows each with what they are, a tap to call, a tap to write, and their contact while there is one", () => {
    show();
    const card = within(screen.getByRole("region", { name: "People on this deal" }));
    const first = within(card.getAllByRole("listitem")[0]);
    expect(first.getByText("Jo Smith")).toBeInTheDocument();
    expect(first.getByText("Lender")).toBeInTheDocument();
    expect(first.getByRole("link", { name: "(239) 555-0199" })).toHaveAttribute("href", "tel:2395550199");
    expect(first.getByRole("link", { name: "jo@bank.test" })).toHaveAttribute("href", "mailto:jo@bank.test");
    expect(first.getByRole("link", { name: "Open contact" })).toHaveAttribute("href", "/dashboard/contacts/c9");
    const second = within(card.getAllByRole("listitem")[1]);
    expect(second.getByText("Appraiser")).toBeInTheDocument();
    expect(second.queryByRole("link")).toBeNull();
  });

  it("calls the number only and writes to the address only, whatever else was saved", () => {
    expect(telLink("+1 (239) 555-0199 ext. 4")).toBe("tel:+123955501994");
    expect(telLink("239.555.0199")).toBe("tel:2395550199");
    expect(mailLink("jo smith?cc=x@bank.test")).toBe("mailto:jo%20smith%3Fcc%3Dx@bank.test");
    expect(mailLink("jo@bank.test&body=hi")).toBe("mailto:jo@bank.test%26body%3Dhi");
  });

  it("shows a company after the name, takes one when adding, and changes it like any box", async () => {
    state.people = [{ ...jo, company: "Gulf Shore Lending" }, al];
    show();
    expect(within(screen.getAllByRole("listitem")[0]).getByText("Jo Smith").closest("p")).toHaveTextContent(/^Jo Smith, Gulf Shore Lending$/);
    click("Add a person");
    expect(screen.getByLabelText("Company (optional)")).not.toHaveAttribute("placeholder");
    set("What they are", "title");
    set("Name", "Tia");
    set("Company (optional)", "Sunshine Title");
    await act(async () => click("Add"));
    expect(last("dealPeople:add")).toEqual({ transactionId: "t1", role: "title", name: "Tia", company: "Sunshine Title" });
    click("Change Jo Smith");
    expect(screen.getByLabelText("Company (optional)")).toHaveValue("Gulf Shore Lending");
    set("Company (optional)", "");
    await act(async () => click("Save changes"));
    expect(last("dealPeople:change")).toEqual({
      personId: "p1",
      expected: { role: "lender", roleWords: null, name: "Jo Smith", company: "Gulf Shore Lending", phone: "(239) 555-0199", email: "jo@bank.test" },
      company: "",
    });
  });

  it("says under the phone box which lengths are taken", () => {
    show();
    click("Add a person");
    expect(screen.getByText("Like (239) 555-0142: 7 digits, or 10 or more with the area code.")).toBeInTheDocument();
  });

  it("gives someone who can only look the same people and links, and no way to change them", () => {
    show(false);
    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(screen.getByRole("link", { name: "(239) 555-0199" })).toBeInTheDocument();
    cleanup();
    state.people = [];
    show(false);
    expect(screen.getByText("No one else is on this deal yet.")).toBeInTheDocument();
  });

  it("with no one yet, says what it is for, to someone who can add", () => {
    state.people = [];
    show();
    expect(screen.getByText("No one else yet. Add the co-buyer, lender, title company or other agent so their number is here when you need it.")).toBeInTheDocument();
  });

  it("adds a person from what was typed; nothing empty is sent, and no box has grey example text", async () => {
    show();
    click("Add a person");
    for (const box of [...screen.getAllByRole("textbox"), ...screen.getAllByRole("combobox")]) expect(box).not.toHaveAttribute("placeholder");
    set("What they are", "title");
    set("Name", "Tia Title");
    set("Phone (optional)", "239 555 0100");
    await act(async () => click("Add"));
    expect(last("dealPeople:add")).toEqual({ transactionId: "t1", role: "title", name: "Tia Title", phone: "239 555 0100" });
    expect(screen.queryByLabelText("Name")).toBeNull();
  });

  it("asks what they are, in the agent's words, only for Other", async () => {
    show();
    click("Add a person");
    expect(screen.queryByLabelText("What they are, in your words")).toBeNull();
    set("What they are", "other");
    set("What they are, in your words", "Surveyor");
    set("Name", "Sam Survey");
    await act(async () => click("Add"));
    expect(last("dealPeople:add")).toEqual({ transactionId: "t1", role: "other", roleWords: "Surveyor", name: "Sam Survey" });
  });

  it("picked from the contacts, sends the contact and lets the name come from it", async () => {
    show();
    click("Add a person");
    set("From your contacts (optional)", "c1");
    expect(screen.getByText(/Leave the boxes below empty to use Lee Lender’s name, phone and email/)).toBeInTheDocument();
    set("What they are", "lender");
    await act(async () => click("Add"));
    expect(last("dealPeople:add")).toEqual({ transactionId: "t1", role: "lender", contactId: "c1" });
  });

  it("a refusal says Not saved beside the button and at its box, and keeps what was typed", async () => {
    state.refuse = new ConvexError(DEAL_MESSAGES.personPhone);
    show();
    click("Add a person");
    set("What they are", "lender");
    set("Name", "Jo");
    set("Phone (optional)", "call me");
    await act(async () => click("Add"));
    const said = await screen.findByText(`Not saved: ${DEAL_MESSAGES.personPhone}`);
    expect(said).toHaveAttribute("role", "alert");
    expect(screen.getByLabelText("Phone (optional)")).toHaveAttribute("aria-invalid", "true");
    // The box it is about has the keys, to be put right at once.
    expect(screen.getByLabelText("Phone (optional)")).toHaveFocus();
    expect(screen.getByLabelText("Phone (optional)")).toHaveValue("call me");
    // Typed again, the box is no longer said to be wrong.
    set("Phone (optional)", "239 555 0100");
    expect(screen.getByLabelText("Phone (optional)")).not.toHaveAttribute("aria-invalid");
  });

  it("changes only what was changed, over what was shown when the form opened", async () => {
    show();
    click("Change Jo Smith");
    expect(screen.getByLabelText("Name")).toHaveValue("Jo Smith");
    set("Phone (optional)", "239-555-0111");
    set("Email (optional)", "");
    await act(async () => click("Save changes"));
    expect(last("dealPeople:change")).toEqual({
      personId: "p1",
      expected: { role: "lender", roleWords: null, name: "Jo Smith", company: null, phone: "(239) 555-0199", email: "jo@bank.test" },
      phone: "239-555-0111",
      email: "",
    });
  });

  it("asks what they are before anything is sent: no one is saved as a co-buyer by mistake", async () => {
    show();
    click("Add a person");
    expect(screen.getByLabelText("What they are")).toHaveValue("");
    set("Name", "Jo");
    await act(async () => click("Add"));
    expect(screen.getByText("Not saved: Choose what they are.")).toHaveAttribute("role", "alert");
    expect(screen.getByLabelText("What they are")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("What they are")).toHaveFocus();
    expect(last("dealPeople:add")).toBeUndefined();
  });

  it("asks before removing someone, by name, and removes nothing when kept", async () => {
    show();
    click("Remove Jo Smith");
    const ask = screen.getByRole("alertdialog");
    expect(within(ask).getByText("Remove Jo Smith (Lender) from this deal?")).toBeInTheDocument();
    fireEvent.click(within(ask).getByRole("button", { name: "Keep" }));
    expect(last("dealPeople:remove")).toBeUndefined();
    click("Remove Jo Smith");
    await act(async () => fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Remove" })));
    await waitFor(() => expect(last("dealPeople:remove")).toEqual({ personId: "p1" }));
  });

  it("a failed remove says so and keeps the question open; the person stays", async () => {
    state.refuse = new ConvexError(DEAL_MESSAGES.personNotFound);
    show();
    click("Remove Jo Smith");
    await act(async () => fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Remove" })));
    expect(toast.error).toHaveBeenCalledWith(`Not removed: ${DEAL_MESSAGES.personNotFound}`);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("changes someone to Other with their own words, and from Other without them", async () => {
    show();
    click("Change Jo Smith");
    set("What they are", "other");
    set("What they are, in your words", "Surveyor");
    await act(async () => click("Save changes"));
    expect(last("dealPeople:change")).toMatchObject({ personId: "p1", role: "other", roleWords: "Surveyor" });
    click("Change Al Price");
    expect(screen.getByLabelText("What they are, in your words")).toHaveValue("Appraiser");
    set("What they are", "title");
    expect(screen.queryByLabelText("What they are, in your words")).toBeNull();
    await act(async () => click("Save changes"));
    expect(last("dealPeople:change")).toEqual({
      personId: "p2",
      expected: { role: "other", roleWords: "Appraiser", name: "Al Price", company: null, phone: null, email: null },
      role: "title",
    });
  });

  it("past the first 500 contacts, finds anyone by a search and adds them", async () => {
    state.pickMore = true;
    show();
    click("Add a person");
    click("Not in the list? Search all your contacts");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search for the person" }), { target: { value: "Zed" } });
    click("Zed Zoning · zed@x.test");
    expect(screen.getByLabelText("From your contacts (optional)")).toHaveValue("c700");
    expect(screen.getByLabelText("From your contacts (optional)")).toHaveFocus();
    set("What they are", "attorney");
    await act(async () => click("Add"));
    expect(last("dealPeople:add")).toEqual({ transactionId: "t1", role: "attorney", contactId: "c700" });
  });

  it("a colleague's change to a box not touched is neither reported as typed nor sent", async () => {
    const view = show();
    click("Change Jo Smith");
    set("Name", "Jo Smith-Jones");
    arrive(view, [{ ...jo, phone: "239-555-0000" }, al]);
    expect(report).toHaveBeenLastCalledWith("people-p1", "Changes to Jo Smith", "Name: Jo Smith-Jones", false);
    await act(async () => click("Save changes"));
    // Sent over what was shown when the form opened: the server refuses it as changed meanwhile.
    expect(last("dealPeople:change")).toEqual({
      personId: "p1",
      expected: { role: "lender", roleWords: null, name: "Jo Smith", company: null, phone: "(239) 555-0199", email: "jo@bank.test" },
      name: "Jo Smith-Jones",
    });
  });

  it("refused as changed meanwhile: theirs comes in, mine stays where I typed, and saving again goes through", async () => {
    const view = show();
    click("Change Jo Smith");
    set("Name", "Jo Smith-Jones");
    set("Email (optional)", "jo@new.test");
    arrive(view, [{ ...jo, name: "Joanna Smith", phone: "239-555-0000" }, al]);
    state.refuse = new ConvexError(DEAL_MESSAGES.personCrossed);
    await act(async () => click("Save changes"));
    const said = screen.getByRole("alert");
    expect(said).toHaveTextContent(
      "Not saved: someone changed this person while you were. What they saved is in the boxes you did not change, and under the ones you did. Save again to keep yours.",
    );
    // Untouched: theirs. Typed: mine, with theirs under it where they changed it too.
    expect(screen.getByLabelText("Phone (optional)")).toHaveValue("239-555-0000");
    expect(screen.getByLabelText("Name")).toHaveValue("Jo Smith-Jones");
    expect(screen.getByText("Saved meanwhile: Joanna Smith")).toBeInTheDocument();
    expect(screen.getByLabelText("Email (optional)")).toHaveValue("jo@new.test");
    expect(screen.queryByText(/Saved meanwhile: jo@bank.test/)).toBeNull();
    expect(report).toHaveBeenLastCalledWith("people-p1", "Changes to Jo Smith", "Name: Jo Smith-Jones\nEmail: jo@new.test", false);
    state.refuse = null;
    await act(async () => click("Save changes"));
    expect(last("dealPeople:change")).toEqual({
      personId: "p1",
      expected: { role: "lender", roleWords: null, name: "Joanna Smith", company: null, phone: "239-555-0000", email: "jo@bank.test" },
      name: "Jo Smith-Jones",
      email: "jo@new.test",
    });
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(report).toHaveBeenLastCalledWith("people-p1", "Changes to Jo Smith", "", false);
  });

  it("the person being changed is removed elsewhere: the form goes, the card says so with what was typed, and nothing is left waiting", async () => {
    const view = show();
    click("Change Jo Smith");
    set("Name", "Jo Smith-Jones");
    arrive(view, [al]);
    expect(screen.queryByLabelText("Name")).toBeNull();
    const note = screen.getByRole("status");
    expect(note).toHaveTextContent(
      "Jo Smith (Lender) was removed from this deal somewhere else while you were changing them. You typed: Name: Jo Smith-Jones. To keep them, add them again.",
    );
    expect(report).toHaveBeenLastCalledWith("people-p1", "Changes to Jo Smith", "", false);
    // The card is free again.
    expect(screen.getByRole("button", { name: "Add a person" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change Al Price" })).toBeInTheDocument();
    expect(screen.queryByText(/Save or cancel the form above/)).toBeNull();
    // The note stays until closed, or until the next thing done here.
    arrive(view, [al]);
    expect(screen.getByRole("status")).toBeInTheDocument();
    click("Close the note about Jo Smith");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("the note about someone removed elsewhere goes with the next thing done here", () => {
    const view = show();
    click("Change Jo Smith");
    arrive(view, [al]);
    expect(screen.getByRole("status")).toHaveTextContent("Jo Smith (Lender) was removed from this deal somewhere else while you were changing them. To keep them, add them again.");
    click("Add a person");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("with no one yet and the add form open, shows no empty list", () => {
    state.people = [];
    show();
    click("Add a person");
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("tells the page what is typed and not saved, so leaving asks first", () => {
    show();
    click("Add a person");
    set("Name", "Jo Smith");
    expect(report).toHaveBeenLastCalledWith("people-new", "New person", "Name: Jo Smith", false);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(report).toHaveBeenLastCalledWith("people-new", "New person", "", false);
  });

  it("lets the typed words go once they are saved", async () => {
    show();
    click("Add a person");
    set("What they are", "lender");
    set("Name", "Jo Smith");
    expect(report).toHaveBeenLastCalledWith("people-new", "New person", "What they are: Lender\nName: Jo Smith", false);
    await act(async () => click("Add"));
    expect(report).toHaveBeenLastCalledWith("people-new", "New person", "", false);
  });
});

describe("people on a deal, when the right to edit it goes", () => {
  const rights = (view: ReturnType<typeof show>, canEdit: boolean) =>
    view.rerender(<DealPeople dealId={"t1" as never} canEdit={canEdit} onUnsaved={report} />);

  it("a person's changes being typed: the form goes, the card says so with what was typed, nothing waits, and it does not come back", () => {
    const view = show();
    click("Change Jo Smith");
    set("Name", "Jo Smith-Jones");
    rights(view, false);
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(
      "You can no longer change people on this deal, so your changes to Jo Smith (Lender) were not saved. You typed: Name: Jo Smith-Jones.",
    );
    expect(report).toHaveBeenLastCalledWith("people-p1", "Changes to Jo Smith", "", false);
    expect(screen.getByText("Only someone who can edit this deal can add or change people.")).toBeInTheDocument();
    rights(view, true);
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.getByRole("button", { name: "Change Jo Smith" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add a person" })).toBeInTheDocument();
    expect(screen.queryByText(/Save or cancel the form above/)).toBeNull();
  });

  it("a new person being typed: the same, said as a person not added", () => {
    const view = show();
    click("Add a person");
    set("Name", "Al Two");
    rights(view, false);
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(/^You can no longer change people on this deal, so the new person was not added\. You typed: Name: Al Two/);
    expect(report).toHaveBeenLastCalledWith("people-new", "New person", "", false);
    rights(view, true);
    expect(screen.queryByLabelText("Name")).toBeNull();
  });

  it("a form with nothing typed just goes, with no note; and an open question to remove someone goes too", () => {
    const view = show();
    click("Change Jo Smith");
    rights(view, false);
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    rights(view, true);
    click("Remove Al Price");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    rights(view, false);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

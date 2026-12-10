import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { ContactEmailChoice } from "@/components/dashboard/contact-email-choice";
import { PLATFORM_NAME } from "@/lib/constants";
import type { Id } from "../../convex/_generated/dataModel";

const state = vi.hoisted(() => ({
  choice: undefined as unknown,
  /** What the card loads after a change is saved, as Convex would send it. */
  after: undefined as unknown,
  calls: [] as { name: string; args: unknown }[],
  fail: null as string | null,
}));

// The development switch is OFF: the card is for every agent, not a hidden tool.
vi.mock("@/lib/feature-readiness", () => ({ developmentFeaturesEnabled: false, featureOn: () => false }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    const name = getFunctionName(ref);
    state.calls.push({ name, args });
    if (state.fail) throw new Error(state.fail);
    if (state.after !== undefined) state.choice = state.after;
    return name === "emailOptOut:stop" ? { already: false } : null;
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) =>
    getFunctionName(ref) === "emailOptOut:forContact" ? state.choice : undefined,
}));

const AT = Date.UTC(2026, 11, 8, 15, 30);
const ON = { unsubscribed: false, since: null, carried: false, records: [] };
const STOPPED = {
  unsubscribed: true,
  since: AT,
  carried: false,
  records: [{ _id: "r1", action: "stopped", source: "agent", byName: "Sam Agent", note: "On a call today", createdAt: AT }],
};

function show(props: Partial<{ spouseName: string; hasMainEmail: boolean; hasHouseholdEmail: boolean; canEdit: boolean }> = {}) {
  return render(
    <ContactEmailChoice
      contactId={"c1" as Id<"contacts">}
      name="Dana Seller"
      spouseName={props.spouseName}
      hasMainEmail={props.hasMainEmail ?? true}
      hasHouseholdEmail={props.hasHouseholdEmail}
      canEdit={props.canEdit ?? true}
    />,
  );
}
const card = () => within(screen.getByTestId("email-choice"));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.choice = undefined;
  state.after = undefined;
  state.calls = [];
  state.fail = null;
});

describe("Marketing emails, on a contact's page", () => {
  it("shows nothing while loading", () => {
    show();
    expect(screen.queryByTestId("email-choice")).toBeNull();
  });

  it("offers an editor the stop, with the development switch off", () => {
    state.choice = ON;
    show();
    expect(card().getByText("Can get your newsletters and follow-up emails.")).toBeInTheDocument();
    expect(card().getByRole("button", { name: "Stop marketing emails" })).toBeEnabled();
    expect(card().queryByRole("button", { name: "Show record" })).toBeNull();
  });

  it("names the whole household, says texts stop and nothing is sent, and stops with the note", async () => {
    state.choice = ON;
    show({ spouseName: "Alex Seller" });
    fireEvent.click(card().getByRole("button", { name: "Stop marketing emails" }));
    expect(card().getByText("Stop marketing emails to Dana Seller and Alex Seller?")).toBeInTheDocument();
    const explain = card().getByText(/will not send them newsletters/);
    expect(explain.textContent?.replace(/\s+/g, " ")).toBe(
      `${PLATFORM_NAME} will not send them newsletters, automatic follow-up emails or emails from this page, and texts from ${PLATFORM_NAME} stop too. Nothing is sent to them. You can still write to them from your own email, and their details and notes stay here.`,
    );
    const note = card().getByLabelText("How did they ask? (optional)");
    expect(document.activeElement).toBe(note);
    expect(note).toHaveAttribute("maxlength", "300");
    // No example inside the box, where it looks like an answer: it sits under it, read out with the box.
    expect(note).not.toHaveAttribute("placeholder");
    const example = card().getByText("For example: On a call today.");
    expect(note.getAttribute("aria-describedby")?.split(" ")).toContain(example.id);
    fireEvent.change(note, { target: { value: "On a call today" } });
    fireEvent.click(card().getByRole("button", { name: "Yes, stop emails" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Marketing emails stopped for Dana Seller."));
    expect(state.calls).toEqual([{ name: "emailOptOut:stop", args: { contactId: "c1", note: "On a call today" } }]);
  });

  it("calls nothing on Cancel, and puts the cursor back on the button", async () => {
    state.choice = ON;
    show();
    fireEvent.click(card().getByRole("button", { name: "Stop marketing emails" }));
    fireEvent.click(card().getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(document.activeElement).toBe(card().getByRole("button", { name: "Stop marketing emails" })));
    expect(state.calls).toEqual([]);
  });

  it("shows the date of the stop and, on Show record, who stopped emails and their note", () => {
    state.choice = STOPPED;
    show();
    // What is known: when it was recorded, not when the person asked.
    expect(card().getByText(`Marketing emails stopped on ${new Date(AT).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}.`)).toBeInTheDocument();
    expect(card().queryByText(/Asked not to get marketing emails/)).toBeNull();
    expect(card().queryByRole("button", { name: "Stop marketing emails" })).toBeNull();
    fireEvent.click(card().getByRole("button", { name: "Show record" }));
    expect(card().getByText(/Stopped by Sam Agent/)).toBeInTheDocument();
    expect(card().getByText("Note: On a call today")).toBeInTheDocument();
    expect(card().getByRole("button", { name: "Hide record" })).toHaveAttribute("aria-expanded", "true");
  });

  it("keeps Switch emails back on disabled until a reason of five letters, then switches back with it", async () => {
    state.choice = STOPPED;
    show();
    fireEvent.click(card().getByRole("button", { name: "Switch emails back on…" }));
    expect(card().getByText("Email Dana Seller again?")).toBeInTheDocument();
    expect(card().getByText(/A person's request to stop must be respected/)).toBeInTheDocument();
    const why = card().getByLabelText("Why?");
    expect(document.activeElement).toBe(why);
    expect(why).not.toHaveAttribute("placeholder");
    const example = card().getByText("For example: They asked on a call to get the newsletter again.");
    expect(why.getAttribute("aria-describedby")?.split(" ")).toContain(example.id);
    const button = card().getByRole("button", { name: "Switch emails back on" });
    expect(button).toBeDisabled();
    // Why it cannot be pressed is said in words, announced, and tied to the button.
    const hint = card().getByRole("status");
    expect(hint).toHaveTextContent("Type your reason first.");
    expect(button).toHaveAttribute("aria-describedby", hint.id);
    fireEvent.change(why, { target: { value: " oops " } });
    expect(button).toBeDisabled();
    expect(hint).toHaveTextContent("Type your reason first.");
    fireEvent.change(why, { target: { value: "I marked the wrong person" } });
    expect(button).toBeEnabled();
    expect(hint).toHaveTextContent("");
    fireEvent.click(button);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Marketing emails switched back on for Dana Seller."));
    expect(state.calls).toEqual([{ name: "emailOptOut:restart", args: { contactId: "c1", reason: "I marked the wrong person" } }]);
  });

  it("says when an older stop has no date", () => {
    state.choice = { unsubscribed: true, since: null, carried: false, records: [] };
    show();
    expect(card().getByText("Marketing emails stopped.")).toBeInTheDocument();
    expect(card().getByText("When this was set was not recorded.")).toBeInTheDocument();
    expect(card().getByRole("button", { name: "Switch emails back on…" })).toBeInTheDocument();
  });

  it("shows a read-only member the state and the record, with no buttons to change it", () => {
    state.choice = STOPPED;
    const view = show({ canEdit: false });
    expect(card().queryByRole("button", { name: "Switch emails back on…" })).toBeNull();
    fireEvent.click(card().getByRole("button", { name: "Show record" }));
    expect(card().getByText(/Stopped by Sam Agent/)).toBeInTheDocument();
    state.choice = ON;
    view.rerender(
      <ContactEmailChoice contactId={"c1" as Id<"contacts">} name="Dana Seller" hasMainEmail canEdit={false} />,
    );
    expect(card().queryByRole("button", { name: "Stop marketing emails" })).toBeNull();
  });

  it("still offers the stop when there is no email address on file", () => {
    state.choice = ON;
    show({ hasMainEmail: false });
    expect(card().getByText("No email address on file. You can still record that they asked not to get emails.")).toBeInTheDocument();
    expect(card().getByRole("button", { name: "Stop marketing emails" })).toBeInTheDocument();
  });

  it("shows the server's own refusal, and a plain line for anything else", async () => {
    state.choice = ON;
    show();
    state.fail = "[CONVEX M(emailOptOut:stop)] Uncaught Error: Contact not found";
    fireEvent.click(card().getByRole("button", { name: "Stop marketing emails" }));
    fireEvent.click(card().getByRole("button", { name: "Yes, stop emails" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Contact not found"));
    state.fail = "network down";
    fireEvent.click(card().getByRole("button", { name: "Yes, stop emails" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("The change could not be saved. Please try again."));
  });

  it("says newsletters do not reach a contact with only a household email", () => {
    state.choice = ON;
    show({ hasMainEmail: false, hasHouseholdEmail: true });
    expect(
      card().getByText(
        "No main email address on file, so newsletters and follow-up emails do not reach them. You can still record that they asked not to get emails.",
      ),
    ).toBeInTheDocument();
    expect(card().queryByText("Can get your newsletters and follow-up emails.")).toBeNull();
    expect(card().getByRole("button", { name: "Stop marketing emails" })).toBeInTheDocument();
  });

  it("lets a screen reader hear the question and the explanation from each box", () => {
    state.choice = ON;
    const view = show({ spouseName: "Alex Seller" });
    fireEvent.click(card().getByRole("button", { name: "Stop marketing emails" }));
    const note = card().getByLabelText("How did they ask? (optional)");
    expect(note).toHaveAccessibleDescription(
      expect.stringMatching(/^Stop marketing emails to Dana Seller and Alex Seller\? .* will not send them newsletters.*notes stay here\. For example: On a call today\.$/),
    );
    view.unmount();
    state.choice = STOPPED;
    show();
    fireEvent.click(card().getByRole("button", { name: "Switch emails back on…" }));
    expect(card().getByLabelText("Why?")).toHaveAccessibleDescription(
      expect.stringMatching(/^Email Dana Seller again\? Only do this if Dana Seller asked you to/),
    );
  });

  it("puts the cursor on the button that now shows after a stop, and after a switch back on", async () => {
    state.choice = ON;
    state.after = STOPPED;
    show();
    fireEvent.click(card().getByRole("button", { name: "Stop marketing emails" }));
    fireEvent.click(card().getByRole("button", { name: "Yes, stop emails" }));
    await waitFor(() => expect(document.activeElement).toBe(card().getByRole("button", { name: "Switch emails back on…" })));

    state.after = ON;
    fireEvent.click(card().getByRole("button", { name: "Switch emails back on…" }));
    fireEvent.change(card().getByLabelText("Why?"), { target: { value: "I marked the wrong person" } });
    fireEvent.click(card().getByRole("button", { name: "Switch emails back on" }));
    await waitFor(() => expect(document.activeElement).toBe(card().getByRole("button", { name: "Stop marketing emails" })));
  });

  it("shows a stop carried over from the same address as automatic, without repeating the note", () => {
    state.choice = {
      unsubscribed: true,
      since: AT,
      carried: true,
      records: [
        {
          _id: "r1", action: "stopped", source: "carried", byName: null,
          note: "Carried over: this email address had already asked to stop.", createdAt: AT,
        },
      ],
    };
    show();
    // Not worded as this person's own request: they may only share the address.
    expect(card().queryByText(/^Asked not to get marketing emails/)).toBeNull();
    expect(
      card().getByText(
        `Stopped automatically on ${new Date(AT).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}: an email address on this contact had already asked to stop.`,
      ),
    ).toBeInTheDocument();
    fireEvent.click(card().getByRole("button", { name: "Show record" }));
    expect(card().getByText(/Stopped automatically: this address had already asked to stop\./)).toBeInTheDocument();
    expect(card().queryByText(/^Note:/)).toBeNull();
    // Switching back on also allows for an address that is someone else's.
    fireEvent.click(card().getByRole("button", { name: "Switch emails back on…" }));
    expect(card().getByLabelText("Why?")).toHaveAccessibleDescription(
      expect.stringContaining(
        "Only do this if Dana Seller asked you to, or if you marked the wrong person, or if the address belongs to someone else. A person's request",
      ),
    );
  });

  it("leaves out the extra reason for the agent's own stop", () => {
    state.choice = STOPPED;
    show();
    fireEvent.click(card().getByRole("button", { name: "Switch emails back on…" }));
    expect(card().getByLabelText("Why?")).toHaveAccessibleDescription(
      expect.stringContaining("Only do this if Dana Seller asked you to, or if you marked the wrong person. A person's request"),
    );
  });

  it("tells only someone who can record it that they still can", () => {
    state.choice = ON;
    const view = show({ hasMainEmail: false, canEdit: false });
    expect(card().getByText("No email address on file.")).toBeInTheDocument();
    expect(card().queryByText(/You can still record/)).toBeNull();
    view.unmount();
    show({ hasMainEmail: false, hasHouseholdEmail: true, canEdit: false });
    expect(card().getByText("No main email address on file, so newsletters and follow-up emails do not reach them.")).toBeInTheDocument();
    expect(card().queryByText(/You can still record/)).toBeNull();
  });

  it("after a spam complaint, says so and offers no switch back on, even to an editor", () => {
    state.choice = {
      unsubscribed: true,
      since: AT,
      carried: false,
      spam: true,
      records: [
        { _id: "r1", action: "stopped", source: "spam_complaint", byName: null, note: "Marked one of your emails as spam.", createdAt: AT },
      ],
    };
    show();
    expect(
      card().getByText(
        `Marked one of your emails as spam on ${new Date(AT).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}. Marketing emails are stopped.`,
      ),
    ).toBeInTheDocument();
    expect(
      card().getByText(`After a spam complaint, marketing emails stay off. ${PLATFORM_NAME} has no way to switch them back on.`),
    ).toBeInTheDocument();
    expect(card().queryByRole("button", { name: "Switch emails back on…" })).toBeNull();
    expect(card().queryByRole("button", { name: "Stop marketing emails" })).toBeNull();
    fireEvent.click(card().getByRole("button", { name: "Show record" }));
    expect(card().getByText(/· Marked one of your emails as spam\./)).toBeInTheDocument();
    expect(card().queryByText(/^Note:/)).toBeNull();
  });

  it("follows the lock: a complaint on top of a newer link stop shows as the complaint, on its own date", () => {
    const complained = AT - 3 * 24 * 60 * 60 * 1000;
    state.choice = {
      unsubscribed: true,
      since: AT,
      carried: false,
      spam: true,
      spamAt: complained,
      link: false,
      records: [{ _id: "r1", action: "stopped", source: "link", byName: null, note: "Unsubscribed with the link in an email.", createdAt: AT }],
    };
    show();
    const line = card().getByText(/^Marked one of your emails as spam on .*\. Marketing emails are stopped\.$/);
    expect(line.textContent).toContain(new Date(complained).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }));
    expect(card().queryByRole("button", { name: "Switch emails back on…" })).toBeNull();
    expect(card().queryByRole("button", { name: "Ask them to confirm" })).toBeNull();
  });

  it("names where a carried complaint came from in the record", () => {
    state.choice = {
      unsubscribed: true, since: AT, carried: false, spam: true,
      records: [{
        _id: "r1", action: "stopped", source: "spam_complaint", byName: null,
        note: "Carried over: this email address marked one of your emails as spam.", createdAt: AT,
      }],
    };
    show();
    fireEvent.click(card().getByRole("button", { name: "Show record" }));
    expect(card().getByText(/· Carried over: this email address marked one of your emails as spam\./)).toBeInTheDocument();
  });

  it("closes the switch-back panel when a complaint arrives while it is open", () => {
    state.choice = STOPPED;
    const view = show();
    fireEvent.click(card().getByRole("button", { name: "Switch emails back on…" }));
    expect(card().getByLabelText("Why?")).toBeInTheDocument();
    state.choice = {
      ...STOPPED, spam: true,
      records: [{ _id: "r2", action: "stopped", source: "spam_complaint", byName: null, note: "Marked one of your emails as spam.", createdAt: AT + 1 }, ...STOPPED.records],
    };
    view.rerender(<ContactEmailChoice contactId={"c1" as Id<"contacts">} name="Dana Seller" hasMainEmail canEdit />);
    expect(card().queryByLabelText("Why?")).toBeNull();
    expect(card().queryByRole("button", { name: "Switch emails back on" })).toBeNull();
    expect(card().getByText(/^Marked one of your emails as spam on /)).toBeInTheDocument();
  });

  it("shows the spam refusal as it is, not as a failed save", async () => {
    state.choice = STOPPED;
    show();
    state.fail = "[CONVEX M(emailOptOut:restart)] Uncaught Error: This person marked your email as spam, so marketing emails to them stay off.";
    fireEvent.click(card().getByRole("button", { name: "Switch emails back on…" }));
    fireEvent.change(card().getByLabelText("Why?"), { target: { value: "They asked on a call" } });
    fireEvent.click(card().getByRole("button", { name: "Switch emails back on" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("This person marked your email as spam, so marketing emails to them stay off."),
    );
  });

  it("shows, under a carried stop, the original request with its date, who recorded it and their note", () => {
    const original = AT - 86_400_000;
    state.choice = {
      unsubscribed: true, since: AT, carried: true, spam: false,
      original: { createdAt: original, byName: "Pat Rivers", note: "She rang me and asked to stop.", spam: false },
      records: [{ _id: "r1", action: "stopped", source: "carried", byName: null, note: "Carried over: this email address had already asked to stop.", createdAt: AT }],
    };
    show();
    fireEvent.click(card().getByRole("button", { name: "Show record" }));
    const stamp = new Date(original).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
    expect(card().getByText(/^Original request:/)).toHaveTextContent(`Original request: ${stamp} · Stopped by Pat Rivers`);
    expect(card().getByText("Note: She rang me and asked to stop.")).toBeInTheDocument();
  });

  it("shows a carried complaint's original as the spam line, with no note", () => {
    state.choice = {
      unsubscribed: true, since: AT, carried: false, spam: true,
      original: { createdAt: AT - 1000, byName: null, note: "Marked one of your emails as spam.", spam: true },
      records: [{ _id: "r1", action: "stopped", source: "spam_complaint", byName: null, note: "Carried over: this email address marked one of your emails as spam.", createdAt: AT }],
    };
    show();
    fireEvent.click(card().getByRole("button", { name: "Show record" }));
    expect(card().getByText(/^Original request:/)).toHaveTextContent(/· Marked one of your emails as spam\.$/);
    expect(card().queryByText(/^Note:/)).toBeNull();
  });
});

describe("other contacts at the same email address", () => {
  it("names, before Yes, the other contacts that will stop too, and reads it out with the box", () => {
    state.choice = { ...ON, sameAddress: { count: 2, toStop: 2, names: ["Alex", "Sam"] } };
    show();
    fireEvent.click(card().getByRole("button", { name: "Stop marketing emails" }));
    const line = card().getByText("2 other contacts use this email address and will stop too: Alex and Sam.");
    expect(card().getByLabelText("How did they ask? (optional)").getAttribute("aria-describedby")?.split(" ")).toContain(line.id);
  });

  it("says it in the singular, and counts the rest past three names", () => {
    state.choice = { ...ON, sameAddress: { count: 1, toStop: 1, names: ["Alex"] } };
    const view = show();
    fireEvent.click(card().getByRole("button", { name: "Stop marketing emails" }));
    expect(card().getByText("1 other contact uses this email address and will stop too: Alex.")).toBeInTheDocument();
    view.unmount();
    state.choice = { ...ON, sameAddress: { count: 5, toStop: 5, names: ["Alex", "Blair", "Casey"] } };
    show();
    fireEvent.click(card().getByRole("button", { name: "Stop marketing emails" }));
    expect(
      card().getByText("5 other contacts use this email address and will stop too: Alex, Blair, Casey and 2 more."),
    ).toBeInTheDocument();
  });

  it("says nothing about others when none would stop", () => {
    state.choice = { ...ON, sameAddress: { count: 1, toStop: 0, names: [] } };
    show();
    fireEvent.click(card().getByRole("button", { name: "Stop marketing emails" }));
    expect(card().queryByText(/will stop too/)).toBeNull();
  });

  it("says a switch back on is for this contact only when others share the address", () => {
    state.choice = { ...STOPPED, sameAddress: { count: 2, toStop: 0, names: [] } };
    const view = show();
    fireEvent.click(card().getByRole("button", { name: "Switch emails back on…" }));
    const line = card().getByText(
      "This is for Dana Seller only: the 2 other contacts with this email address are not changed. They share this email address, so the other people will see these emails too.",
    );
    expect(card().getByLabelText("Why?").getAttribute("aria-describedby")?.split(" ")).toContain(line.id);
    view.unmount();
    state.choice = { ...STOPPED, sameAddress: { count: 1, toStop: 0, names: [] } };
    show();
    fireEvent.click(card().getByRole("button", { name: "Switch emails back on…" }));
    expect(
      card().getByText(
        "This is for Dana Seller only: the other contact with this email address is not changed. They share this email address, so the other person will see these emails too.",
      ),
    ).toBeInTheDocument();
  });

  it("names who shares the inbox when they are contacts here", () => {
    state.choice = { ...STOPPED, copied: true, stoppedBy: "Rosa Delgado", sameAddress: { count: 1, toStop: 0, names: [], sharing: ["Rosa Delgado"] } };
    show();
    fireEvent.click(card().getByRole("button", { name: "Switch emails back on…" }));
    expect(
      card().getByText(
        "This is for Dana Seller only: the other contact with this email address is not changed. They share this email address, so Rosa Delgado will see these emails too.",
      ),
    ).toBeInTheDocument();
  });

  it("says a stop copied from another contact at the address was theirs, naming them when they are here", () => {
    state.choice = { ...STOPPED, copied: true, stoppedBy: "Rosa Delgado" };
    const view = show();
    expect(card().getByText(`Stopped on ${new Date(AT).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })} because Rosa Delgado, who uses this email address, asked to stop.`)).toBeInTheDocument();
    expect(card().queryByText(/Asked not to get/)).toBeNull();
    view.unmount();
    state.choice = { ...STOPPED, copied: true, stoppedBy: null };
    show();
    expect(card().getByText(`Stopped on ${new Date(AT).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })} because another contact with this email address asked to stop.`)).toBeInTheDocument();
  });

  it("names who an automatic stop came from when they are here", () => {
    state.choice = { ...STOPPED, carried: true, stoppedBy: "Rosa Delgado" };
    show();
    expect(
      card().getByText(`Stopped automatically on ${new Date(AT).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })} because Rosa Delgado, who uses this email address, had asked to stop.`),
    ).toBeInTheDocument();
  });

  it("shows the agent's note under the stop without opening the record", () => {
    state.choice = { ...STOPPED, note: "Mr Tran asked last month", noteBy: "Sam Agent" };
    show();
    expect(card().getByText("Note from Sam Agent: Mr Tran asked last month")).toBeInTheDocument();
  });

  it("gives Switch emails back on a 44 px touch height on a phone", () => {
    state.choice = STOPPED;
    show();
    expect(card().getByRole("button", { name: "Switch emails back on…" }).className).toMatch(/\bmin-h-11\b/);
  });
});

describe("after the person used the unsubscribe link", () => {
  const LINKED = {
    unsubscribed: true,
    since: AT,
    carried: false,
    spam: false,
    link: true,
    askToConfirm: { available: true, lastAskedAt: null },
    original: null,
    records: [{ _id: "r1", action: "stopped", source: "link", byName: null, note: "Unsubscribed with the link in an email.", createdAt: AT }],
    sameAddress: { count: 0, toStop: 0, names: [] },
  };

  it("says so, offers no switch back on, and offers to ask them to confirm instead", async () => {
    state.choice = LINKED;
    show();
    expect(card().getByText(/^Unsubscribed with the link in an email on .*\. Marketing emails are stopped\.$/)).toBeInTheDocument();
    expect(card().getByText(/Only they can switch emails back on\./)).toBeInTheDocument();
    expect(card().queryByRole("button", { name: "Switch emails back on…" })).toBeNull();
    fireEvent.click(card().getByRole("button", { name: "Ask them to confirm" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "emailOptOut:askToConfirm", args: { contactId: "c1" } }]));
    expect(toast.success).toHaveBeenCalledWith("We emailed Dana Seller a link to confirm. Nothing changes unless they press its button.");
  });

  it("shows when they were last asked, and no button until 30 days have passed", () => {
    const asked = Date.now() - 2 * 24 * 60 * 60 * 1000;
    state.choice = { ...LINKED, askToConfirm: { available: true, lastAskedAt: asked } };
    show();
    expect(card().getByText(/^Asked to confirm on .*\. You can ask again on .*\.$/)).toBeInTheDocument();
    expect(card().queryByRole("button", { name: "Ask them to confirm" })).toBeNull();
  });

  it("offers nothing to a read-only member, or when the server says it cannot be asked", () => {
    state.choice = LINKED;
    show({ canEdit: false });
    expect(card().queryByRole("button", { name: "Ask them to confirm" })).toBeNull();
    cleanup();
    state.choice = { ...LINKED, askToConfirm: { available: false, lastAskedAt: null } };
    show();
    expect(card().queryByRole("button", { name: "Ask them to confirm" })).toBeNull();
    expect(card().queryByRole("button", { name: "Switch emails back on…" })).toBeNull();
  });

  it("shows the server's refusal as it is", async () => {
    state.choice = LINKED;
    state.fail = "Emails to this address bounced, so it cannot be asked. Change the address first.";
    show();
    fireEvent.click(card().getByRole("button", { name: "Ask them to confirm" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Emails to this address bounced, so it cannot be asked. Change the address first."),
    );
  });

  it("when their link stands on top of your own stop, says both are lifted only by their confirmation", () => {
    state.choice = { ...LINKED, alsoStopped: true, linkAt: AT };
    show();
    expect(card().getByText(/^Your own stop stands as well, but only they can switch emails back on now\./)).toHaveTextContent(
      "If they press it, both stops are lifted; if not, nothing changes.",
    );
    expect(card().getByRole("button", { name: "Ask them to confirm" })).toBeEnabled();
    expect(card().queryByRole("button", { name: "Switch emails back on…" })).toBeNull();
  });

  it("names the press and its date when another contact with the address used the link, not this one's carry", () => {
    const pressed = AT - 20 * 24 * 60 * 60 * 1000;
    state.choice = {
      ...LINKED,
      linkAt: pressed,
      linkByOther: true,
      records: [{ _id: "r1", action: "stopped", source: "link", byName: null, note: "Carried over: this email address unsubscribed with the link in an email.", createdAt: AT }],
    };
    show();
    const line = card().getByText(/^Another contact with this email address unsubscribed with the link on .*\. Marketing emails are stopped\.$/);
    expect(line.textContent).toContain(new Date(pressed).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }));
    expect(card().queryByText(/^Unsubscribed with the link in an email on/)).toBeNull();
  });

  it("writes the link's own line in the record, without repeating it as a note", () => {
    state.choice = LINKED;
    show();
    fireEvent.click(card().getByRole("button", { name: "Show record" }));
    expect(card().getAllByText(/Unsubscribed with the link in an email\./).length).toBeGreaterThan(0);
    expect(card().queryByText(/^Note:/)).toBeNull();
  });
});

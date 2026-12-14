import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";
import { toast } from "sonner";
import NewslettersPage from "@/app/(dashboard)/dashboard/newsletters/page";
import NewNewsletterPage from "@/app/(dashboard)/dashboard/newsletters/new/page";
import NewsletterPage from "@/app/(dashboard)/dashboard/newsletters/[id]/page";
import { newsletterVersion } from "../../convex/lib/newsletterText";

type Saved = Record<string, unknown> & { name: string; subject: string; body: string };
const READY = {
  problems: [] as string[],
  repliesTo: "sam@example.test" as string | null,
  nameMissing: false,
  agent: { agentName: "Sam Agent", agentPhone: "", agentEmail: "sam@example.test", companyName: "Sam & Co" },
  mailingAddress: "1 Main St" as string | null,
};
const state = vi.hoisted(() => ({
  one: undefined as unknown,
  list: undefined as unknown,
  sender: undefined as unknown,
  missed: null as unknown,
  role: "owner" as string,
  /** The workspace the server answers for now. */
  org: "o1",
  count: { count: 12, more: false } as { count: number; more: boolean; sharing?: number; people?: unknown },
  /** Held back, the count the send asks for stays on its way. */
  hold: null as Promise<void> | null,
  asked: [] as Array<{ name: string; args: unknown }>,
  calls: [] as Array<{ name: string; args: Record<string, unknown> }>,
  results: {} as Record<string, unknown>,
  /** A refusal by name: its words, or the error itself (a ConvexError, as a live server passes on). */
  failures: {} as Record<string, string | Error>,
  /** Held back, a save's answer stays on its way. */
  saving: null as Promise<void> | null,
  /** The sign-in is being checked again: every query reads as still loading. */
  rechecking: false,
  /** Newsletters by their id, where a test has more than the one above. */
  others: {} as Record<string, unknown>,
  /** What the server does with a save, as Convex shows it before the call finishes. */
  onUpdate: null as ((args: Record<string, unknown>) => void) | null,
  push: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// One router for good, as the real one is.
vi.mock("next/navigation", () => {
  const router = { push: state.push };
  return { useRouter: () => router };
});
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "member" } }) }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    return async (args: Record<string, unknown>) => {
      state.calls.push({ name, args });
      const failure = state.failures[name];
      if (failure) throw typeof failure === "string" ? new Error(failure) : failure;
      if (name === "newsletters:update") state.onUpdate?.(args);
      if (state.saving) await state.saving;
      return state.results[name] ?? null;
    };
  },
  useConvex: () => ({
    query: async (ref: Parameters<typeof getFunctionName>[0], args: Record<string, unknown>) => {
      state.calls.push({ name: getFunctionName(ref), args });
      await state.hold;
      return state.count;
    },
  }),
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args?: unknown) => {
    const name = getFunctionName(ref);
    state.asked.push({ name, args });
    if (args === "skip" || state.rechecking) return undefined;
    if (name === "organizations:getCurrent") return { _id: state.org, ownerId: "someone else" };
    if (name === "users:getCurrent") return { role: state.role };
    if (name === "newsletters:list") return state.list;
    if (name === "newsletters:get") {
      const { id } = args as { id: string };
      const one = id in state.others ? state.others[id] : state.one;
      // A new copy each time it is read: nothing may count on getting the same object back.
      return one ? structuredClone(one) : one;
    }
    // The other workspace has its own tags and its own address for replies.
    if (name === "newsletters:sender") return state.org === "o1" ? state.sender : { ...(state.sender as object), repliesTo: "other@o2.test" };
    if (name === "tags:list" && state.org !== "o1") return { tags: [{ name: "TheirTag", count: 7 }], complete: true };
    if (name === "newsletters:notReached") return state.missed;
    if (name === "newsletters:getRecipientCount") return state.count;
    if (name === "tags:list") return { tags: [{ name: "Buyer", count: 5 }, { name: "Seller", count: 3 }, { name: "Nobody", count: 0 }], complete: true };
    return undefined;
  },
}));
// The rich text editor stands in as a plain box that, like the real one, reads its text only when it is made.
vi.mock("@/components/shared/rich-text-editor", () => ({
  RichTextEditor: (props: { content: string; onChange: (html: string) => void; ariaLabelledBy?: string; ariaDescribedBy?: string }) => (
    <textarea defaultValue={props.content} onChange={(event) => props.onChange(event.target.value)} aria-labelledby={props.ariaLabelledBy} aria-describedby={props.ariaDescribedBy} />
  ),
}));
beforeEach(() => {
  state.sender = READY;
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  Object.assign(state, { one: undefined, list: undefined, missed: null, role: "owner", org: "o1", count: { count: 12, more: false }, hold: null, saving: null, rechecking: false, asked: [], calls: [], results: {}, failures: {}, others: {}, onUpdate: null });
});

const base = { _id: "n1", name: "March", subject: "March update", body: "<p>Hi</p>", recipientFilter: "all", status: "draft", createdAt: 1 };
const stats = (sent: number) => ({ sent, opens: 0, clicks: 0, bounces: 0 });
const params = Promise.resolve({ id: "n1" });
const openOne = async (one: Saved | null) => {
  state.one = one;
  state.onUpdate = (args) => {
    const { id: _id, basedOn: _basedOn, ...words } = args;
    state.one = { ...(state.one as Saved), ...words };
  };
  let view: ReturnType<typeof render> | undefined;
  await act(async () => {
    view = render(<NewsletterPage params={params} />);
  });
  return { again: async () => act(async () => view!.rerender(<NewsletterPage params={params} />)) };
};
const press = async (name: string | RegExp, within_: ReturnType<typeof within> | typeof screen = screen) =>
  act(async () => {
    fireEvent.click(within_.getByRole("button", { name }));
  });
const dialog = () => within(screen.getByRole("alertdialog"));
const called = (name: string) => state.calls.filter((call) => call.name === name);
const email = () => screen.getByRole("textbox", { name: "Email" });
const writeEmail = (html: string) => fireEvent.change(email(), { target: { value: html } });
/** Holds back what the server answers ("saving": a save; "hold": the count), until the returned call lets it go. */
const heldBack = (what: "saving" | "hold") => {
  let go = () => {};
  state[what] = new Promise<void>((resolve) => (go = resolve));
  return async () => {
    state[what] = null;
    await act(async () => go());
  };
};
/** A refusal as a live server passes it on: its data, and no words of its own. */
const live = (data: { code: string; message: string }) => Object.assign(new ConvexError(data), { message: "Server Error" });
const NOT_SENT_CHANGED =
  "Nothing was sent: something was changed while it was being made ready. What you changed is still here. Press the button again when you are done.";

describe("the list", () => {
  it("shows each one as a link with where it stands in plain words, and no opens or clicks", () => {
    state.list = [
      { ...base, _id: "a", name: "Draft one" },
      { ...base, _id: "b", name: "Waiting one", status: "scheduled", scheduledAt: new Date(2026, 11, 12, 9, 0).getTime() },
      { ...base, _id: "c", name: "Going one", status: "sending", recipientCount: 2000, stats: stats(150) },
      { ...base, _id: "d", name: "Gone one", status: "sent", recipientCount: 60, stats: stats(60), sentAt: new Date(2026, 11, 1, 9, 0).getTime() },
      { ...base, _id: "e", name: "Part one", status: "sent", recipientCount: 60, stats: stats(50), stoppedEarly: true, stopReason: "busy" },
      { ...base, _id: "f", name: "No one", status: "failed", failedReason: "too_long", stats: stats(0) },
    ];
    render(<NewslettersPage />);
    expect(screen.getByRole("link", { name: "Waiting one" })).toHaveAttribute("href", "/dashboard/newsletters/b");
    expect(screen.getByText("Goes on Sat, Dec 12, 2026, 9:00 AM")).toBeInTheDocument();
    expect(screen.getByText("Sending: 150 of 2000.")).toBeInTheDocument();
    expect(screen.getByText("Sent to 60 people. Tue, Dec 1, 2026, 9:00 AM.")).toBeInTheDocument();
    expect(screen.getByText(/^50 of 60 were sent\. The rest were not sent\. The email service would not take more/)).toBeInTheDocument();
    expect(screen.getByText(/too long for Gmail/)).toBeInTheDocument();
    expect(screen.queryByText(/opens|clicks/)).not.toBeInTheDocument();
  });

  it("each reason nothing was sent has its own sentence, and a send that stopped by itself says so", () => {
    const REASONS = {
      not_sent: "Nothing was sent.",
      no_recipients: "Nothing was sent: there was nobody to send it to (no one was chosen, or they have no email address, asked to stop, or their address bounced).",
      link_not_set_up: "Nothing was sent: the unsubscribe link every email must carry is not set up on the server yet.",
      web_address_not_set_up: "Nothing was sent: our web address, which the unsubscribe link uses, is not set up yet. That is ours to fix, not yours.",
      email_not_set_up: "The email service is not set up on the server, so nothing was sent.",
      no_mailing_address: "Nothing was sent: add your mailing address in Settings → Mailing address for your emails first.",
      too_many_stops: "This workspace has too many stop records to check in one go. Nothing was sent.",
      too_long: "This newsletter is too long for Gmail to show whole, so its unsubscribe link could be cut off. Shorten it and send again. Nothing was sent.",
    };
    state.list = [
      ...Object.keys(REASONS).map((failedReason) => ({ ...base, _id: failedReason, name: failedReason, status: "failed", failedReason, recipientCount: 10, stats: stats(0) })),
      { ...base, _id: "died", name: "died", status: "failed", failedReason: "not_sent", stopReason: "interrupted", recipientCount: 10, stats: stats(0) },
      { ...base, _id: "part", name: "part", status: "sent", stoppedEarly: true, stopReason: "interrupted", recipientCount: 10, stats: stats(4) },
    ];
    render(<NewslettersPage />);
    for (const line of Object.values(REASONS)) expect(screen.getByText(line)).toBeInTheDocument();
    expect(screen.getByText("Nothing was sent. The sending stopped by itself.")).toBeInTheDocument();
    expect(screen.getByText("4 of 10 were sent. The rest were not sent. The sending stopped by itself.")).toBeInTheDocument();
  });

  it("only one that went to everyone reads Sent", () => {
    const row = (_id: string, more: object) => ({ ...base, _id, name: _id, status: "sent", recipientCount: 60, ...more });
    state.list = [
      row("all", { stats: stats(60) }),
      row("some", { stats: stats(20), stoppedEarly: true, stopReason: "busy" }),
      row("fewer", { stats: stats(20), fewerLeft: true }),
      row("older", { stats: stats(20) }), // saved before anything said why
      row("none", { stats: stats(0), unconfirmed: 20, stoppedEarly: true, stopReason: "stopped" }),
      row("doubt", { stats: stats(0), unconfirmed: 60 }),
    ];
    render(<NewslettersPage />);
    const badge = (name: string, word: string) => within(screen.getByRole("link", { name }).closest("li")!).getByText(word);
    for (const name of ["all", "older"]) expect(badge(name, "Sent").className).toContain("success");
    // The two never disagree: nothing under an older one says that some were left out.
    expect(screen.getByRole("link", { name: "older" }).closest("li")).not.toHaveTextContent(/were sent|not sent/);
    for (const [name, word] of [["some", "Sent to some"], ["fewer", "Sent to some"], ["none", "Not confirmed"], ["doubt", "Not confirmed"]]) {
      expect(badge(name, word).className).not.toContain("success");
    }
  });

  it("the filters ask the server for that kind, and say when there are none", () => {
    state.list = [];
    render(<NewslettersPage />);
    expect(screen.getByText("No newsletters yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Not sent" }));
    expect(screen.getByRole("button", { name: "Not sent" })).toHaveAttribute("aria-pressed", "true");
    expect(state.asked.filter((one) => one.name === "newsletters:list").at(-1)?.args).toEqual({ status: "failed" });
    expect(screen.getByText("None failed to send.")).toBeInTheDocument();
  });

  it("someone who may only look has no New newsletter, and is told why", () => {
    state.role = "assistant";
    state.list = [];
    render(<NewslettersPage />);
    expect(screen.queryByRole("link", { name: /New newsletter/ })).not.toBeInTheDocument();
    expect(screen.getByText("Only people who can edit can write or send newsletters.")).toBeInTheDocument();
  });

  it("someone who may only look is not told to write or to add an email address of their own", () => {
    state.role = "assistant";
    state.list = [];
    state.sender = { ...READY, problems: ["no_mailing_address"], repliesTo: null };
    render(<NewslettersPage />);
    expect(screen.getByText("Newsletters cannot be sent yet. Nothing is sent until this is done:")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.queryByRole("link", { name: /Open/ })).not.toBeInTheDocument();
    cleanup();
    state.sender = { ...READY, repliesTo: null };
    render(<NewslettersPage />);
    expect(screen.queryByText(/cannot be sent yet/)).not.toBeInTheDocument();
  });

  it("says at the top everything that stops a send, and where to do the agent's own part", () => {
    state.list = [];
    state.sender = { ...READY, problems: ["email_not_set_up", "no_mailing_address"], repliesTo: null };
    render(<NewslettersPage />);
    expect(screen.getByText(/Newsletters cannot be sent yet/)).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByRole("link", { name: "Open Settings" })).toHaveAttribute("href", "/dashboard/settings#mailing-address");
    expect(screen.getByRole("link", { name: "Open Personalize" })).toHaveAttribute("href", "/dashboard/personalize");
  });
});

describe("writing one", () => {
  it("nobody is chosen until the agent chooses, the name is needed, and it is saved with the choice", async () => {
    state.results["newsletters:create"] = "n9";
    render(<NewNewsletterPage />);
    expect(screen.getByRole("radio", { name: "All contacts" })).not.toBeChecked();
    await press("Save and go on");
    expect(screen.getByText("Give the newsletter a name.")).toBeInTheDocument();
    expect(state.calls).toEqual([]);
    fireEvent.change(screen.getByLabelText("Name for your own list"), { target: { value: " March " } });
    fireEvent.click(screen.getByRole("radio", { name: "People with a tag" }));
    // Only tags somebody has.
    expect(screen.queryByRole("checkbox", { name: /Nobody/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Buyer (5)" }));
    expect(screen.getByText(/^12 people can get it now\./)).toBeInTheDocument();
    // Pressed twice quickly, it makes one draft.
    await act(async () => {
      const button = screen.getByRole("button", { name: "Save and go on" });
      fireEvent.click(button);
      fireEvent.click(button);
    });
    expect(state.calls).toEqual([
      // With the workspace it was written in, which the server checks is still the one open.
      { name: "newsletters:create", args: { name: "March", subject: "", body: "", recipientFilter: "tags", recipientTags: ["Buyer"], workspace: "o1" } },
    ]);
    expect(state.push).toHaveBeenCalledWith("/dashboard/newsletters/n9");
  });

  it("a second press after the draft is made, while its page still loads, makes no second draft; after a refused save it tries again", async () => {
    state.results["newsletters:create"] = "n9";
    state.failures["newsletters:create"] = "The name is taken.";
    render(<NewNewsletterPage />);
    fireEvent.change(screen.getByLabelText("Name for your own list"), { target: { value: "March" } });
    await press("Save and go on");
    expect(screen.getByRole("alert")).toHaveTextContent("The name is taken.");
    expect(state.push).not.toHaveBeenCalled();
    state.failures = {};
    const button = screen.getByRole("button", { name: "Save and go on" });
    await press("Save and go on");
    expect(called("newsletters:create")).toHaveLength(2);
    expect(state.push).toHaveBeenCalledTimes(1);
    // The server has answered; the new page is not here yet.
    expect(button).toBeDisabled();
    await act(async () => void fireEvent.click(button));
    await act(async () => void fireEvent.submit(button.closest("form")!));
    expect(called("newsletters:create")).toHaveLength(2);
    expect(state.push).toHaveBeenCalledTimes(1);
  });

  it("words typed while a new one is being made are kept and saved onto the same draft, and only then does its page open", async () => {
    state.results["newsletters:create"] = "n9";
    const view = render(<NewNewsletterPage />);
    fireEvent.change(screen.getByLabelText("Name for your own list"), { target: { value: " March " } });
    const answer = heldBack("saving");
    await press("Save and go on");
    writeEmail("<p>Typed since</p>");
    await answer();
    expect(state.push).not.toHaveBeenCalled();
    // Until the one it made has come back, another press would make a second.
    expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
    const made = { ...base, _id: "n9", name: "March", subject: "", body: "", recipientFilter: undefined };
    state.one = made;
    await act(async () => view.rerender(<NewNewsletterPage />));
    expect(email()).toHaveValue("<p>Typed since</p>");
    expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
    expect(screen.queryByText(/saved somewhere else/)).not.toBeInTheDocument();
    // Sending is on its own page, not here.
    expect(screen.queryByRole("button", { name: "Send now" })).not.toBeInTheDocument();
    await press("Save and go on");
    expect(state.calls.map((call) => call.name)).toEqual(["newsletters:create", "newsletters:update"]);
    expect(called("newsletters:update")[0].args).toEqual({
      id: "n9", name: "March", subject: "", body: "<p>Typed since</p>", basedOn: newsletterVersion(made as never),
    });
    expect(state.push).toHaveBeenCalledTimes(1);
    expect(state.push).toHaveBeenCalledWith("/dashboard/newsletters/n9");
  });

  it("words typed while a draft is being saved stay, not saved yet, and the next save keeps them", async () => {
    const { again } = await openOne(base);
    const answer = heldBack("saving");
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "New words " } });
    await press("Save draft");
    writeEmail("<p>Hi, and more</p>");
    fireEvent.change(screen.getByLabelText("Name for your own list"), { target: { value: "April" } });
    fireEvent.click(screen.getByRole("radio", { name: "People with a tag" }));
    await answer();
    await again();
    expect(toast.success).toHaveBeenLastCalledWith("Draft saved. What you changed since is not saved yet.");
    expect(email()).toHaveValue("<p>Hi, and more</p>");
    expect(screen.getByLabelText("Email preview")).toHaveTextContent("Hi, and more");
    expect(screen.getByLabelText("Name for your own list")).toHaveValue("April");
    expect(screen.getByLabelText("Subject")).toHaveValue("New words");
    expect(screen.getByRole("radio", { name: "People with a tag" })).toBeChecked();
    expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
    expect(screen.queryByText(/saved somewhere else/)).not.toBeInTheDocument();
    await press("Save draft");
    expect(called("newsletters:update")[1].args).toMatchObject({ name: "April", subject: "New words", body: "<p>Hi, and more</p>", recipientFilter: "tags" });
  });

  it("typed and put back while it is being saved: nothing is said to be unsaved, and a new one's page opens", async () => {
    await openOne(base);
    let answer = heldBack("saving");
    await press("Save draft");
    writeEmail("<p>Hi, oops</p>");
    writeEmail("<p>Hi</p>");
    await answer();
    expect(toast.success).toHaveBeenLastCalledWith("Draft saved");
    cleanup();
    state.one = undefined;
    state.results["newsletters:create"] = "n9";
    render(<NewNewsletterPage />);
    fireEvent.change(screen.getByLabelText("Name for your own list"), { target: { value: " March " } });
    answer = heldBack("saving");
    await press("Save and go on");
    writeEmail("<p>oops</p>");
    writeEmail("");
    await answer();
    expect(toast.success).toHaveBeenLastCalledWith("Draft saved. Next: send it now, or pick a time.");
    expect(state.push).toHaveBeenCalledWith("/dashboard/newsletters/n9");
    // Its page is opening: nothing more can be typed in this one.
    expect(screen.getByLabelText("Name for your own list").closest("[inert]")).not.toBeNull();
  });

  it("a sign-in recheck after a new one was made does not say it is saving", async () => {
    state.results["newsletters:create"] = "n9";
    const view = render(<NewNewsletterPage />);
    fireEvent.change(screen.getByLabelText("Name for your own list"), { target: { value: "March" } });
    const answer = heldBack("saving");
    await press("Save and go on");
    writeEmail("<p>Since</p>");
    await answer();
    state.one = { ...base, _id: "n9", subject: "", body: "", recipientFilter: undefined };
    await act(async () => view.rerender(<NewNewsletterPage />));
    expect(screen.getByRole("button", { name: "Save and go on" })).toBeEnabled();
    state.rechecking = true;
    await act(async () => view.rerender(<NewNewsletterPage />));
    expect(screen.getByRole("button", { name: "Save and go on" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Saving…" })).not.toBeInTheDocument();
    expect(email()).toHaveValue("<p>Since</p>");
  });

  it("opening another newsletter never shows the one before it while it loads", async () => {
    state.others = { n2: undefined };
    state.one = base;
    let view!: ReturnType<typeof render>;
    await act(async () => void (view = render(<NewsletterPage params={params} />)));
    expect(screen.getByLabelText("Name for your own list")).toHaveValue("March");
    const second = Promise.resolve({ id: "n2" });
    await act(async () => view.rerender(<NewsletterPage params={second} />));
    expect(screen.getByText("Loading the newsletter…")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    state.others = { n2: { ...base, _id: "n2", name: "April" } };
    await act(async () => view.rerender(<NewsletterPage params={second} />));
    expect(screen.getByLabelText("Name for your own list")).toHaveValue("April");
  });

  it("the same newsletter read again as a new copy is no change, over and over", async () => {
    const { again } = await openOne(base);
    writeEmail("<p>Mine</p>");
    await again();
    expect(email()).toHaveValue("<p>Mine</p>");
    expect(screen.queryByText(/saved somewhere else/)).not.toBeInTheDocument();
  });

  it("a sign-in recheck takes away neither form, nor what was typed", async () => {
    const view = render(<NewNewsletterPage />);
    fireEvent.change(screen.getByLabelText("Name for your own list"), { target: { value: "Mine" } });
    state.rechecking = true;
    view.rerender(<NewNewsletterPage />);
    expect(screen.getByLabelText("Name for your own list")).toHaveValue("Mine");
    state.rechecking = false;
    state.role = "assistant";
    view.rerender(<NewNewsletterPage />);
    expect(screen.getByText("Only people who can edit can write newsletters.")).toBeInTheDocument();
    cleanup();
    state.role = "owner";
    const { again } = await openOne(base);
    writeEmail("<p>Mine</p>");
    state.rechecking = true;
    await again();
    expect(email()).toHaveValue("<p>Mine</p>");
    state.rechecking = false;
    await again();
    expect(email()).toHaveValue("<p>Mine</p>");
    expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
  });

  it("has no grey example text in any box", () => {
    render(<NewNewsletterPage />);
    for (const box of screen.getAllByRole("textbox")) expect(box).not.toHaveAttribute("placeholder");
    expect(screen.getByLabelText("Name for your own list")).toHaveAccessibleDescription(/For example: March market update/);
  });

  it("the insert buttons are short to see and whole to a screen reader, the line about them is said once, and a held key never presses one again", () => {
    render(<NewNewsletterPage />);
    const line = "For words that change with each person. {{firstName}} here becomes their first name in the email.";
    expect(screen.getAllByText(line)).toHaveLength(1);
    expect(screen.getByLabelText("Subject")).toHaveAccessibleDescription(new RegExp(`^${line.replace(/[.{}]/g, "\\$&")}`));
    for (const group of ["Insert into the subject", "Insert into the email"]) {
      const buttons = within(screen.getByRole("group", { name: group })).getAllByRole("button");
      expect(screen.getByRole("group", { name: group }).textContent).toMatch(/^Insert:/);
      expect(buttons.map((button) => button.textContent)).toEqual(["First name", "Last name", "Spouse's name", "Your name", "Your phone", "Your email", "Your company"]);
      expect(buttons[0]).toHaveAccessibleName("Insert first name");
      expect(fireEvent.keyDown(buttons[0], { key: "Enter", repeat: true })).toBe(false);
      expect(fireEvent.keyDown(buttons[0], { key: "Enter" })).toBe(true);
    }
  });

  it("the preview is signed by the sender, with the footer every newsletter carries and where replies go", async () => {
    await openOne({ ...base, body: "<p>Hi {{firstName}}, from {{agentName}} {{agentPhone}}</p>" });
    const preview = screen.getByLabelText("Email preview");
    expect(preview).toHaveTextContent("Hi John, from Sam Agent");
    expect(preview).toHaveTextContent("Sam & Co · 1 Main St");
    expect(preview).toHaveTextContent("You are getting this email because you are in Sam & Co's contacts. Unsubscribe from these emails.");
    // Where to add it, as the name's line says: a newsletter is signed by whoever sends it, from their own Personalize.
    expect(
      screen.getByText("No phone number is saved for you, so that spot is left blank in the email. Add it in Personalize, take the field out, or type it in yourself."),
    ).toBeInTheDocument();
    expect(screen.getByText("Replies go to sam@example.test.")).toBeInTheDocument();
  });

  it("with no name saved, says the email carries the workspace's name", async () => {
    state.sender = { ...READY, nameMissing: true, agent: { ...READY.agent, agentName: "Sam & Co" } };
    await openOne({ ...base, body: "<p>From {{agentName}}</p>" });
    expect(screen.getByLabelText("Email preview")).toHaveTextContent("From Sam & Co");
    expect(screen.getByText("The email says Sam & Co where your name goes. Add your name in Personalize, or type it in yourself.")).toBeInTheDocument();
    cleanup();
    await openOne(base);
    expect(screen.queryByText(/where your name goes/)).not.toBeInTheDocument();
  });

  it("an email too long to keep is said on the screen, not sent to the server; an unfinished draft is still saved", async () => {
    await openOne({ ...base, recipientFilter: undefined });
    fireEvent.change(screen.getByRole("textbox", { name: "Email" }), { target: { value: `<p>${"x".repeat(50_000)}</p>` } });
    await press("Save draft");
    expect(state.calls).toEqual([]);
    expect(screen.getByRole("alert")).toHaveTextContent("The draft was not saved. What to change is marked above.");
    expect(screen.getByText("The email is too long. Shorten it.")).toBeInTheDocument();
    // Who gets it is not needed to save.
    expect(screen.queryByText("Choose who gets it.")).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Email" }), { target: { value: "" } });
    await press("Save draft");
    expect(called("newsletters:update")).toHaveLength(1);
  });

  it("leaving with something not saved asks first", async () => {
    await openOne(base);
    const back = () => fireEvent.click(screen.getByRole("link", { name: "Back to newsletters" }));
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Mine" } });
    act(() => void back());
    expect(dialog().getByRole("heading", { name: "Leave with changes not saved?" })).toBeInTheDocument();
    expect(dialog().getByText("What you changed in this newsletter is lost if you leave now.")).toBeInTheDocument();
    await press("Stay here", dialog());
    expect(screen.getByLabelText("Subject")).toHaveValue("Mine");
    expect(state.push).not.toHaveBeenCalled();
    act(() => void back());
    await press("Leave", dialog());
    expect(state.push).toHaveBeenCalledWith("/dashboard/newsletters");
  });

  it("someone who may only look sees a draft read only", async () => {
    state.role = "assistant";
    await openOne(base);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Draft" })).toBeInTheDocument();
    expect(screen.getByText("Only people who can edit can change or send newsletters.")).toBeInTheDocument();
  });

  it("says when it is not here", async () => {
    await openOne(null);
    expect(screen.getByText("This newsletter is not here. It may have been deleted.")).toBeInTheDocument();
  });

  it("a draft is deleted only once the agent says so", async () => {
    await openOne(base);
    await press("Delete this draft");
    expect(state.calls).toEqual([]);
    await press("Delete", dialog());
    expect(state.calls).toEqual([{ name: "newsletters:remove", args: { id: "n1" } }]);
    expect(state.push).toHaveBeenCalledWith("/dashboard/newsletters");
  });
});

describe("sending one", () => {
  it("saves what is on the screen, counts who the saved one goes to, asks, and sends exactly that", async () => {
    await openOne(base);
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "New words" } });
    await press("Send now");
    expect(state.calls.map((call) => call.name)).toEqual(["newsletters:update", "newsletters:getSendCount"]);
    expect(called("newsletters:update")[0].args).toEqual({
      id: "n1", name: "March", subject: "New words", body: "<p>Hi</p>", recipientFilter: "all", basedOn: newsletterVersion(base as never),
    });
    expect(dialog().getByRole("heading", { name: "Send it to 12 people now?" })).toBeInTheDocument();
    expect(dialog().getByText(/The subject is “New words”\. Replies go to sam@example\.test\./)).toBeInTheDocument();
    await press("Send now", dialog());
    expect(called("newsletters:schedule")).toEqual([
      { name: "newsletters:schedule", args: { id: "n1", basedOn: newsletterVersion({ ...base, subject: "New words" } as never) } },
    ]);
  });

  // The one thing a send may never do: go out with other words than the ones on the screen.
  it.each(["saving", "hold"] as const)("words typed after Send now, while it is made ready (%s): it does not ask, nothing is sent, and the next press sends them", async (step) => {
    const { again } = await openOne(base);
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "New words" } });
    const answer = heldBack(step);
    await press("Send now");
    writeEmail("<p>Hi, see you Friday</p>");
    await answer();
    await again();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("alert").textContent).toBe(NOT_SENT_CHANGED);
    expect(called("newsletters:schedule")).toEqual([]);
    expect(email()).toHaveValue("<p>Hi, see you Friday</p>");
    expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
    await press("Send now");
    await press("Send now", dialog());
    expect(called("newsletters:update").at(-1)?.args).toMatchObject({ subject: "New words", body: "<p>Hi, see you Friday</p>" });
    expect(called("newsletters:schedule")).toEqual([
      { name: "newsletters:schedule", args: { id: "n1", basedOn: newsletterVersion({ ...base, subject: "New words", body: "<p>Hi, see you Friday</p>" } as never) } },
    ]);
  });

  const pickTime = async (day: string, time: string) => {
    await press("Send it later");
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: day } });
    fireEvent.change(screen.getByLabelText("Time"), { target: { value: time } });
  };

  it("the day and time are off while it is made ready, and one that changes anyway schedules nothing", async () => {
    await openOne(base);
    await pickTime("2099-01-01", "09:00");
    for (const [box, value] of [["Time", "17:00"], ["Day", "2099-02-02"]]) {
      const answer = heldBack("hold");
      await press("Schedule it");
      expect.soft(screen.getByLabelText(box)).toBeDisabled();
      fireEvent.change(screen.getByLabelText(box), { target: { value } });
      await answer();
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(screen.getByRole("alert").textContent).toBe(NOT_SENT_CHANGED);
    }
    expect(called("newsletters:schedule")).toEqual([]);
    expect(screen.getByLabelText("Time")).toBeEnabled();
    await press("Schedule it");
    expect(dialog().getByRole("heading", { name: "Send it to 12 people on Mon, Feb 2, 2099, 5:00 PM?" })).toBeInTheDocument();
  });

  it.each(["Send now", "Schedule it"])("who gets it changed while it is counted (%s): it does not ask and nothing is sent", async (button) => {
    await openOne(base);
    if (button === "Schedule it") await pickTime("2099-01-01", "09:00");
    const answer = heldBack("hold");
    await press(button);
    fireEvent.click(screen.getByRole("radio", { name: "People with a tag" }));
    await answer();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("alert").textContent).toBe(NOT_SENT_CHANGED);
    expect(called("newsletters:schedule")).toEqual([]);
  });

  it("while the question is open the form behind it does nothing", async () => {
    await openOne(base);
    await press("Send now");
    await act(async () => void fireEvent.submit(document.getElementById("newsletter-subject")!.closest("form")!));
    expect(called("newsletters:update")).toEqual([]);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("while it counts, the buttons that are off say why", async () => {
    await openOne(base);
    await pickTime("2099-01-01", "09:00");
    const answer = heldBack("hold");
    await press("Send now");
    for (const name of ["Save draft", "Schedule it", "Send it later", "Delete this draft"]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
      expect(screen.getByRole("button", { name })).toHaveAccessibleDescription("Counting who gets it. One moment.");
    }
    await answer();
  });

  it("has one main button at a time", async () => {
    await openOne(base);
    const main = () => screen.getAllByRole("button").filter((button) => /(^| )bg-primary( |$)/.test(button.className)).map((button) => button.textContent);
    expect(main()).toEqual(["Send now"]);
    await press("Send it later");
    expect(main()).toEqual(["Schedule it"]);
    await press("Send it later");
    expect(main()).toEqual(["Send now"]);
  });

  it("a change that lands while the question is open sends nothing either", async () => {
    await openOne(base);
    await press("Send now");
    fireEvent.change(document.getElementById("newsletter-subject")!, { target: { value: "Late" } });
    await press("Send now", dialog());
    expect(called("newsletters:schedule")).toEqual([]);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("alert").textContent).toBe(NOT_SENT_CHANGED);
    expect(screen.getByLabelText("Subject")).toHaveValue("Late");
  });

  it("pressed twice quickly, it asks once and sends once", async () => {
    await openOne(base);
    const twice = async (button: HTMLElement) =>
      act(async () => {
        fireEvent.click(button);
        fireEvent.click(button);
      });
    await twice(screen.getByRole("button", { name: "Send now" }));
    expect(called("newsletters:getSendCount")).toHaveLength(1);
    await twice(dialog().getByRole("button", { name: "Send now" }));
    expect(called("newsletters:schedule")).toHaveLength(1);
  });

  it("while the count is on its way, says so and nothing can be sent", async () => {
    let arrive = () => {};
    state.hold = new Promise<void>((resolve) => (arrive = resolve));
    state.count = undefined as never;
    await openOne(base);
    expect(screen.getByText("Counting who can get it…")).toHaveAttribute("role", "status");
    state.count = { count: 12, more: false };
    await press("Send now");
    expect(screen.getByRole("button", { name: "Counting who gets it…" })).toBeDisabled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await act(async () => arrive());
    expect(dialog().getByRole("heading", { name: "Send it to 12 people now?" })).toBeInTheDocument();
    expect(called("newsletters:schedule")).toEqual([]);
  });

  it("the server's refusal is shown plainly, not wrapped in request details", async () => {
    state.failures["newsletters:schedule"] =
      "[CONVEX M(newsletters:schedule)] [Request ID: 1] Server Error\nUncaught Error: This uses {{month}}, which cannot be filled in.\n    at handler (x)";
    await openOne(base);
    await press("Send now");
    await press("Send now", dialog());
    expect(screen.getByRole("alert").textContent).toBe("Nothing was sent. This uses {{month}}, which cannot be filled in.");
  });

  it("a time that passes while the question is open schedules nothing and says so", async () => {
    await openOne(base);
    await press("Send it later");
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: "2099-01-01" } });
    fireEvent.change(screen.getByLabelText("Time"), { target: { value: "09:00" } });
    await press("Schedule it");
    const now = vi.spyOn(Date, "now").mockReturnValue(new Date(2099, 0, 1, 9, 1).getTime());
    await press("Schedule it", dialog());
    now.mockRestore();
    expect(called("newsletters:schedule")).toEqual([]);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("It was not scheduled: Thu, Jan 1, 2099, 9:00 AM passed while you were being asked. Choose a later time.");
  });

  it("Cancel sends nothing, and with nothing changed nothing is saved again", async () => {
    await openOne(base);
    await press("Send now");
    await press("Cancel", dialog());
    expect(state.calls.map((call) => call.name)).toEqual(["newsletters:getSendCount"]);
  });

  it("marks what is missing instead of sending", async () => {
    await openOne({ ...base, subject: "", body: "<p></p>", recipientFilter: undefined });
    await press("Send now");
    expect(screen.getByRole("alert")).toHaveTextContent("Some things are missing. They are marked above.");
    for (const line of ["Write the subject line.", "Write the email.", "Choose who gets it."]) expect(screen.getByText(line)).toBeInTheDocument();
    expect(state.calls).toEqual([]);
  });

  it("a field nothing can fill, or nobody to send it to, is said and nothing is sent", async () => {
    await openOne({ ...base, body: "<p>{{shoeSize}}</p>" });
    await press("Send now");
    expect(screen.getByRole("alert")).toHaveTextContent("{{shoeSize}}");
    expect(state.calls).toEqual([]);
    cleanup();
    state.count = { count: 0, more: false };
    await openOne(base);
    await press("Send now");
    expect(screen.getByRole("alert")).toHaveTextContent("No one chosen can get an email right now");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("says when some share an address, beside the count and in the question before it is sent", async () => {
    state.count = { count: 11, more: false, sharing: 1 };
    const line = "1 more shares an address with someone already counted, so that address gets one copy.";
    await openOne(base);
    expect(screen.getByText(/11 people can get it now/)).toHaveTextContent(line);
    await press("Send now");
    expect(screen.getByRole("alertdialog")).toHaveTextContent(line);
  });

  it("while nothing can be sent, the buttons are off and say why; saving still works", async () => {
    state.sender = { ...READY, problems: ["email_not_set_up"] };
    await openOne(base);
    for (const name of ["Send now", "Send it later"]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
      expect(screen.getByRole("button", { name })).toHaveAccessibleDescription("Nothing can be sent yet. The top of this page says what is missing.");
    }
    await press("Save draft");
    expect(called("newsletters:update")).toHaveLength(1);
  });

  it("later: asks for a day and time still to come, then schedules it", async () => {
    await openOne(base);
    await press("Send it later");
    await press("Schedule it");
    expect(screen.getByRole("alert")).toHaveTextContent("Choose the day and the time first.");
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: "2020-01-01" } });
    fireEvent.change(screen.getByLabelText("Time"), { target: { value: "09:00" } });
    await press("Schedule it");
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a time that has not passed yet.");
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: "2099-01-01" } });
    await press("Schedule it");
    expect(dialog().getByRole("heading", { name: "Send it to 12 people on Thu, Jan 1, 2099, 9:00 AM?" })).toBeInTheDocument();
    await press("Schedule it", dialog());
    expect(called("newsletters:schedule")[0].args).toMatchObject({ id: "n1", scheduledAt: new Date(2099, 0, 1, 9, 0).getTime() });
  });

  it("a save or a send the server refuses says so and keeps what was typed", async () => {
    state.failures["newsletters:update"] = "This newsletter was changed somewhere else a moment ago, so nothing was done. Look at it again, then try once more.";
    await openOne(base);
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Mine" } });
    await press("Send now");
    expect(screen.getByRole("alert")).toHaveTextContent("Nothing was sent.");
    expect(screen.getByLabelText("Subject")).toHaveValue("Mine");
    expect(called("newsletters:schedule")).toEqual([]);
  });
});

describe("changed somewhere else while it is open", () => {
  it("a renamed tag is taken in, and what was typed here stays", async () => {
    const { again } = await openOne({ ...base, recipientFilter: "tags", recipientTags: ["Buyers"] });
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Mine" } });
    state.one = { ...(state.one as Saved), recipientTags: ["Buyer"] };
    await again();
    expect(screen.getByRole("checkbox", { name: "Buyer (5)" })).toBeChecked();
    expect(screen.queryByRole("checkbox", { name: /Buyers/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Subject")).toHaveValue("Mine");
    expect(screen.queryByText(/saved somewhere else/)).not.toBeInTheDocument();
    await press("Save draft");
    expect(called("newsletters:update")[0].args).toMatchObject({ subject: "Mine", recipientTags: ["Buyer"] });
  });

  it("the same words changed in both places: said, and the agent chooses", async () => {
    const { again } = await openOne(base);
    fireEvent.change(screen.getByRole("textbox", { name: "Email" }), { target: { value: "<p>Mine</p>" } });
    state.one = { ...(state.one as Saved), body: "<p>Theirs</p>" };
    await again();
    expect(screen.getByText(/This newsletter was saved somewhere else since you opened it/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Email" })).toHaveValue("<p>Mine</p>");
    await press("Show the saved version instead");
    expect(screen.getByRole("textbox", { name: "Email" })).toHaveValue("<p>Theirs</p>");
  });
});

describe("deleted, sent or scheduled somewhere else while it is open", () => {
  const KEEP = "They are still here: save them as a new newsletter";
  const TWICE = "If you send that one to the same people, they get a second email.";
  const SAID = {
    deleted:
      "This newsletter is not here any more. It may have been deleted somewhere else. What you wrote is still here: save it as a new newsletter to keep it.",
    sending: `This newsletter is being sent from somewhere else, without your changes. ${KEEP} to keep them. ${TWICE}`,
    sent: `This newsletter was sent somewhere else without your changes. ${KEEP} to keep them. ${TWICE}`,
    scheduled: `This newsletter was scheduled somewhere else without your changes. ${KEEP}, or take the scheduled one back first to change it.`,
    failed:
      "Someone tried to send this newsletter from somewhere else, and it was not sent. Your changes are still here: save them as a new newsletter to keep them.",
  };
  const THEN: Record<keyof typeof SAID, Saved | null> = {
    deleted: null,
    sending: { ...base, status: "sending", recipientCount: 200, stats: stats(40) },
    sent: { ...base, status: "sent", recipientCount: 12, stats: stats(12), sentAt: 5 },
    scheduled: { ...base, status: "scheduled", scheduledAt: new Date(2099, 0, 1, 9, 0).getTime() },
    failed: { ...base, status: "failed", failedReason: "no_recipients", stats: stats(0) },
  };
  const ways = Object.keys(SAID) as Array<keyof typeof SAID>;
  const newOne = () => screen.queryByRole("button", { name: "Save as a new newsletter" });

  it.each(ways)("%s, with words not saved: they stay, it is said, and saving makes a new draft and sends nothing", async (way) => {
    state.results["newsletters:create"] = "n9";
    state.others = { n9: undefined };
    const { again } = await openOne(base);
    writeEmail("<p>Mine</p>");
    state.one = THEN[way];
    await again();
    expect(screen.getByText(SAID[way])).toHaveAttribute("role", "status");
    expect(email()).toHaveValue("<p>Mine</p>");
    expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
    for (const name of ["Send now", "Send it later", "Delete this draft", "Save draft"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    // Only one that still waits can be taken back.
    expect(screen.queryAllByRole("button", { name: "Take it back" })).toHaveLength(way === "scheduled" ? 1 : 0);
    await press("Save as a new newsletter");
    // One new draft, and nothing sent, scheduled or counted for a send.
    expect(state.calls).toEqual([
      { name: "newsletters:create", args: { name: "March", subject: "March update", body: "<p>Mine</p>", recipientFilter: "all", workspace: "o1" } },
    ]);
    expect(toast.success).toHaveBeenLastCalledWith("Saved as a new draft. Nothing was sent.");
    expect(state.push).toHaveBeenCalledTimes(1);
    expect(state.push).toHaveBeenCalledWith("/dashboard/newsletters/n9");
  });

  it.each(ways)("%s, with nothing typed: the page shows where it stands, as always", async (way) => {
    const { again } = await openOne(base);
    state.one = THEN[way];
    await again();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(newOne()).not.toBeInTheDocument();
    expect(screen.queryByText(SAID[way])).not.toBeInTheDocument();
    if (way === "deleted") expect(screen.getByText("This newsletter is not here. It may have been deleted.")).toBeInTheDocument();
    else expect(screen.getByRole("heading", { level: 1, name: "March" })).toBeInTheDocument();
    // Nothing is lost by leaving, so nothing is asked.
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(false);
  });

  it("sent somewhere else with the very words typed here: nothing is unsaved, so nothing is said", async () => {
    const { again } = await openOne(base);
    writeEmail("<p>Mine</p>");
    state.one = { ...(THEN.sent as Saved), body: "<p>Mine</p>" };
    await again();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(newOne()).not.toBeInTheDocument();
  });

  it("taken back somewhere else: the notice goes and the form carries on with it", async () => {
    const { again } = await openOne(base);
    writeEmail("<p>Mine</p>");
    state.one = THEN.scheduled;
    await again();
    expect(newOne()).toBeInTheDocument();
    state.one = base;
    await again();
    expect(screen.queryByText(SAID.scheduled)).not.toBeInTheDocument();
    expect(email()).toHaveValue("<p>Mine</p>");
    await press("Save draft");
    expect(called("newsletters:create")).toEqual([]);
    expect(called("newsletters:update")[0].args).toMatchObject({ id: "n1", body: "<p>Mine</p>" });
  });

  it("Take it back, in the notice: asks nothing, the words stay, and they are saved onto the same draft", async () => {
    const { again } = await openOne(base);
    writeEmail("<p>Mine</p>");
    state.one = THEN.scheduled;
    await again();
    const answer = heldBack("saving");
    await press("Take it back");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    // On its way: it says so, and nothing else can be done meanwhile.
    expect(screen.getByRole("button", { name: "Taking it back…" })).toBeDisabled();
    expect(newOne()).toBeDisabled();
    expect(newOne()).toHaveAccessibleDescription("Taking it back. One moment.");
    await act(async () => void fireEvent.submit(screen.getByLabelText("Name for your own list").closest("form")!));
    state.one = base;
    await again();
    await answer();
    expect(state.calls).toEqual([{ name: "newsletters:unschedule", args: { id: "n1" } }]);
    expect(toast.success).toHaveBeenCalledWith("Taken back. It is a draft again and will not be sent until you send it.");
    expect(screen.queryByText(SAID.scheduled)).not.toBeInTheDocument();
    expect(email()).toHaveValue("<p>Mine</p>");
    expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
    await press("Save draft");
    expect(called("newsletters:update")[0].args).toMatchObject({ id: "n1", body: "<p>Mine</p>", basedOn: newsletterVersion(base as never) });
  });

  it("Take it back, refused: it says so without telling the agent to reload, which would lose the words", async () => {
    state.failures["newsletters:unschedule"] = "This newsletter is not waiting to be sent any more. Reload to see where it stands.";
    const { again } = await openOne(base);
    writeEmail("<p>Mine</p>");
    state.one = THEN.scheduled;
    await again();
    await press("Take it back");
    expect(screen.getByRole("alert")).toHaveTextContent("It was not taken back. It may have started sending already. What you wrote is still here.");
    expect(toast.success).not.toHaveBeenCalled();
    expect(email()).toHaveValue("<p>Mine</p>");
    expect(screen.getByRole("button", { name: "Take it back" })).toBeEnabled();
  });

  it("scheduled here, taken back, then scheduled somewhere else with words not saved: that is news, and the words stay", async () => {
    const { again } = await openOne(base);
    await press("Send it later");
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: "2099-01-01" } });
    fireEvent.change(screen.getByLabelText("Time"), { target: { value: "09:00" } });
    await press("Schedule it");
    await press("Schedule it", dialog());
    state.one = THEN.scheduled;
    await again();
    expect(screen.getByRole("heading", { name: "Goes on Thu, Jan 1, 2099, 9:00 AM" })).toBeInTheDocument();
    state.one = base;
    await again();
    writeEmail("<p>Mine</p>");
    state.one = THEN.scheduled;
    await again();
    expect(screen.getByText(SAID.scheduled)).toBeInTheDocument();
    expect(email()).toHaveValue("<p>Mine</p>");
  });

  it.each([
    // Told apart by the code the server gives, never by its English.
    [
      "someone who is gone",
      live({ code: "person_gone", message: "Some of those people are not in your contacts. Reload and choose again." }),
      "Someone chosen for this newsletter is no longer in your contacts. Choose who gets it again, then save.",
    ],
    [
      "someone who asked to stop",
      live({ code: "person_stopped", message: "Ana Ruiz asked not to get emails, so they cannot be added." }),
      "Ana Ruiz asked not to get emails, so they cannot be added. Choose who gets it again, then save.",
    ],
    // A live server does not say why.
    [
      "a reason the server does not say",
      "[CONVEX M(newsletters:create)] [Request ID: 1a2b] Server Error",
      "The newsletter could not be saved. Someone chosen for it may no longer be in your contacts, or may have asked not to get emails. Choose who gets it again, then save.",
    ],
  ])("people chosen one by one, refused for %s: says what to do, and keeps the words", async (_why, refusal, words) => {
    state.failures["newsletters:create"] = refusal;
    const { again } = await openOne({ ...base, recipientFilter: "manual", recipientContactIds: ["c1", "c2"] });
    writeEmail("<p>Mine</p>");
    state.one = null;
    await again();
    await press("Save as a new newsletter");
    expect(screen.getByRole("alert")).toHaveTextContent(words);
    expect(screen.getByRole("alert")).not.toHaveTextContent("Reload");
    expect(email()).toHaveValue("<p>Mine</p>");
    // Choosing again is all it takes.
    state.failures = {};
    state.results["newsletters:create"] = "n9";
    fireEvent.click(screen.getByRole("radio", { name: "All contacts" }));
    await press("Save as a new newsletter");
    expect(called("newsletters:create")[1].args).toEqual({ name: "March", subject: "March update", body: "<p>Mine</p>", recipientFilter: "all", workspace: "o1" });
  });

  it("one by one picked again while the new one is being made for All contacts: the next save says who they are", async () => {
    state.results["newsletters:create"] = "n9";
    state.others = { n9: undefined };
    const { again } = await openOne({ ...base, recipientFilter: "manual", recipientContactIds: ["c1", "c2"] });
    fireEvent.click(screen.getByRole("radio", { name: "All contacts" }));
    state.one = null;
    await again();
    const answer = heldBack("saving");
    await press("Save as a new newsletter");
    fireEvent.click(screen.getByRole("radio", { name: "The people chosen one by one" }));
    await answer();
    const made = { ...base, _id: "n9", recipientFilter: "all" };
    state.others = { n9: made };
    await again();
    await press("Save and go on");
    expect(called("newsletters:update").map((call) => call.args)).toEqual([
      {
        id: "n9", name: "March", subject: "March update", body: "<p>Hi</p>", recipientFilter: "manual", recipientContactIds: ["c1", "c2"],
        basedOn: newsletterVersion(made as never),
      },
    ]);
  });

  it("a draft that has its people chosen one by one is saved without naming them again", async () => {
    // Naming them is checked afresh, and would refuse the words because one of them has asked to stop since.
    await openOne({ ...base, recipientFilter: "manual", recipientContactIds: ["c1", "c2"] });
    writeEmail("<p>Mine</p>");
    await press("Save draft");
    expect(called("newsletters:update")[0].args).not.toHaveProperty("recipientContactIds");
  });

  it("saved as a new one, with words typed since: says it is a new draft now, not the one that was opened", async () => {
    const NOW_NEW = "What is here is now a new draft, separate from the newsletter you opened. Save and go on to open it on its own page.";
    state.results["newsletters:create"] = "n9";
    state.others = { n9: undefined };
    const { again } = await openOne(base);
    expect(screen.getByRole("heading", { level: 1, name: "Edit newsletter" })).toBeInTheDocument();
    writeEmail("<p>Mine</p>");
    state.one = THEN.sent;
    await again();
    const answer = heldBack("saving");
    await press("Save as a new newsletter");
    writeEmail("<p>Mine, and more</p>");
    expect(screen.queryByText(NOW_NEW)).not.toBeInTheDocument();
    await answer();
    state.others = { n9: { ...base, _id: "n9", body: "<p>Mine</p>" } };
    await again();
    expect(screen.getByText(NOW_NEW)).toHaveAttribute("role", "status");
    expect(screen.getByRole("heading", { level: 1, name: "New newsletter" })).toBeInTheDocument();
    await press("Save and go on");
    // Its own page is on its way: nothing more to say here.
    expect(state.push).toHaveBeenCalledWith("/dashboard/newsletters/n9");
    expect(screen.queryByText(NOW_NEW)).not.toBeInTheDocument();
  });

  it("people chosen one by one go with it into the new one", async () => {
    state.results["newsletters:create"] = "n9";
    state.others = { n9: undefined };
    const { again } = await openOne({ ...base, recipientFilter: "manual", recipientContactIds: ["c1", "c2"] });
    writeEmail("<p>Mine</p>");
    state.one = null;
    await again();
    expect(screen.getByRole("radio", { name: "The people chosen one by one" })).toBeChecked();
    expect(state.asked.filter((one) => one.name === "newsletters:getRecipientCount").at(-1)?.args).toEqual({ recipientFilter: "manual", recipientContactIds: ["c1", "c2"] });
    await press("Save as a new newsletter");
    expect(called("newsletters:create")[0].args).toEqual({
      name: "March", subject: "March update", body: "<p>Mine</p>", recipientFilter: "manual", recipientContactIds: ["c1", "c2"], workspace: "o1",
    });
  });

  it("words typed while the new one is being made are saved onto that one, which is never sent from here", async () => {
    state.results["newsletters:create"] = "n9";
    state.others = { n9: undefined };
    const { again } = await openOne(base);
    writeEmail("<p>Mine</p>");
    state.one = THEN.sent;
    await again();
    const answer = heldBack("saving");
    await press("Save as a new newsletter");
    writeEmail("<p>Mine, and more</p>");
    await answer();
    state.others = { n9: { ...base, _id: "n9", body: "<p>Mine</p>" } };
    await again();
    expect(state.push).not.toHaveBeenCalled();
    expect(screen.queryByText(SAID.sent)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send now" })).not.toBeInTheDocument();
    await press("Save and go on");
    expect(called("newsletters:create")).toHaveLength(1);
    expect(called("newsletters:update")[0].args).toMatchObject({ id: "n9", body: "<p>Mine, and more</p>" });
    expect(state.push).toHaveBeenCalledWith("/dashboard/newsletters/n9");
  });

  it("a refused new one says so, keeps the words, and can be tried again", async () => {
    state.failures["newsletters:create"] = "This workspace is read only.";
    const { again } = await openOne(base);
    writeEmail("<p>Mine</p>");
    state.one = null;
    await again();
    await press("Save as a new newsletter");
    expect(screen.getByRole("alert")).toHaveTextContent("This workspace is read only.");
    expect(email()).toHaveValue("<p>Mine</p>");
    expect(newOne()).toBeEnabled();
  });

  it("it lands while a save is on its way: the notice alone is shown, not the server's word to reload", async () => {
    state.failures["newsletters:update"] = "This newsletter is not a draft any more, so it cannot be changed. Reload to see where it stands.";
    const { again } = await openOne(base);
    writeEmail("<p>Mine</p>");
    await press("Save draft");
    expect(screen.getByRole("alert")).toHaveTextContent("Reload to see where it stands.");
    state.one = THEN.sent;
    await again();
    expect(screen.getByText(SAID.sent)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("it lands while a send is counted: it never asks", async () => {
    const { again } = await openOne(base);
    const answer = heldBack("hold");
    await press("Send now");
    writeEmail("<p>Mine</p>");
    state.one = THEN.sending;
    await again();
    await answer();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText(SAID.sending)).toBeInTheDocument();
    expect(called("newsletters:schedule")).toEqual([]);
  });

  it("it lands while the question is open: the question goes", async () => {
    const { again } = await openOne(base);
    await press("Send now");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    state.one = THEN.sent;
    await again();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    state.one = base;
    await again();
    expect(screen.getByRole("button", { name: "Send now" })).toBeEnabled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("deleting it here, with words not saved, is no news from somewhere else", async () => {
    const { again } = await openOne(base);
    writeEmail("<p>Mine</p>");
    await press("Delete this draft");
    const answer = heldBack("saving");
    await press("Delete", dialog());
    state.one = null;
    await again();
    expect(screen.queryByText(SAID.deleted)).not.toBeInTheDocument();
    await answer();
    await again();
    expect(screen.queryByText(SAID.deleted)).not.toBeInTheDocument();
    expect(state.push).toHaveBeenCalledWith("/dashboard/newsletters");
  });

  it("sending it here is no news from somewhere else, even with words that landed meanwhile", async () => {
    const { again } = await openOne(base);
    await press("Send now");
    const answer = heldBack("saving");
    await press("Send now", dialog());
    fireEvent.change(document.getElementById("newsletter-subject")!, { target: { value: "Late" } });
    state.one = THEN.sending;
    await again();
    expect(screen.queryByText(SAID.sending)).not.toBeInTheDocument();
    await answer();
    await again();
    expect(screen.queryByText(SAID.sending)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stop sending" })).toBeInTheDocument();
  });

  it("a new one just made and then deleted somewhere else keeps the words typed since", async () => {
    state.results["newsletters:create"] = "n9";
    const view = render(<NewNewsletterPage />);
    fireEvent.change(screen.getByLabelText("Name for your own list"), { target: { value: "March" } });
    const answer = heldBack("saving");
    await press("Save and go on");
    writeEmail("<p>Since</p>");
    await answer();
    state.one = { ...base, _id: "n9", subject: "", body: "", recipientFilter: undefined };
    await act(async () => view.rerender(<NewNewsletterPage />));
    state.one = null;
    await act(async () => view.rerender(<NewNewsletterPage />));
    expect(screen.getByText(SAID.deleted)).toBeInTheDocument();
    expect(email()).toHaveValue("<p>Since</p>");
    await press("Save as a new newsletter");
    expect(called("newsletters:create")).toHaveLength(2);
  });
});

describe("another workspace opened in another tab, which this page is not taken away for", () => {
  const ELSEWHERE =
    "Another workspace is open now, so this newsletter cannot be saved here. What you wrote is still here. In the tab where you changed workspace, go back to the one you wrote this in: saving then comes on again by itself.";
  const saveButton = () => screen.getByRole("button", { name: /^Sav/ });
  const submit = () => act(async () => void fireEvent.submit(screen.getByLabelText("Name for your own list").closest("form")!));

  it("a draft with words not saved: it is said, nothing can be saved there, and back again it goes on as it was", async () => {
    const { again } = await openOne(base);
    writeEmail("<p>Mine</p>");
    // Where they may only look, which says nothing about this one.
    Object.assign(state, { org: "o2", one: null, role: "assistant" });
    await again();
    expect(screen.getByText(ELSEWHERE)).toHaveAttribute("role", "status");
    expect(screen.queryByText(/It may have been deleted/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save as a new newsletter" })).not.toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    expect(saveButton()).toHaveAccessibleDescription(ELSEWHERE);
    // The other workspace's people are not counted for it.
    expect(screen.queryByText(/can get it now/)).not.toBeInTheDocument();
    await submit();
    // Still so while the sign-in is being checked again.
    state.rechecking = true;
    await again();
    expect(saveButton()).toBeDisabled();
    await submit();
    expect(state.calls).toEqual([]);
    Object.assign(state, { org: "o1", one: base, role: "owner", rechecking: false });
    await again();
    expect(screen.queryByText(ELSEWHERE)).not.toBeInTheDocument();
    expect(email()).toHaveValue("<p>Mine</p>");
    await press("Save draft");
    expect(state.calls).toEqual([expect.objectContaining({ name: "newsletters:update", args: expect.objectContaining({ id: "n1", body: "<p>Mine</p>" }) })]);
  });

  it("a new one: the same, and it is made once, back in its own workspace", async () => {
    state.results["newsletters:create"] = "n9";
    const view = render(<NewNewsletterPage />);
    const again = () => act(async () => view.rerender(<NewNewsletterPage />));
    fireEvent.change(screen.getByLabelText("Name for your own list"), { target: { value: "March" } });
    Object.assign(state, { org: "o2", role: "assistant" });
    await again();
    expect(screen.getByText(ELSEWHERE)).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    await submit();
    expect(state.calls).toEqual([]);
    Object.assign(state, { org: "o1", role: "owner" });
    await again();
    expect(screen.getByLabelText("Name for your own list")).toHaveValue("March");
    await press("Save and go on");
    expect(called("newsletters:create")).toHaveLength(1);
  });

  it("deleted, then the switch lands as Save as a new newsletter is pressed: nothing is made", async () => {
    const { again } = await openOne(base);
    writeEmail("<p>Mine</p>");
    state.one = null;
    await again();
    const button = screen.getByRole("button", { name: "Save as a new newsletter" });
    state.org = "o2";
    await again();
    await act(async () => void fireEvent.click(button));
    await submit();
    expect(state.calls).toEqual([]);
    state.org = "o1";
    await again();
    await press("Save as a new newsletter");
    expect(called("newsletters:create")).toHaveLength(1);
  });

  it("the switch lands while the new one is being made: what was typed since is kept, and back again it is saved onto that one", async () => {
    state.results["newsletters:create"] = "n9";
    state.others = { n9: undefined };
    const { again } = await openOne(base);
    writeEmail("<p>Mine</p>");
    state.one = null;
    await again();
    const answer = heldBack("saving");
    await press("Save as a new newsletter");
    writeEmail("<p>Mine, and more</p>");
    state.org = "o2";
    await again();
    await answer();
    state.others = { n9: null };
    await again();
    expect(screen.getByText(ELSEWHERE)).toBeInTheDocument();
    expect(email()).toHaveValue("<p>Mine, and more</p>");
    await submit();
    expect(called("newsletters:create")).toHaveLength(1);
    expect(state.push).not.toHaveBeenCalled();
    Object.assign(state, { org: "o1", others: { n9: { ...base, _id: "n9", body: "<p>Mine</p>" } } });
    await again();
    await press("Save and go on");
    expect(called("newsletters:create")).toHaveLength(1);
    expect(called("newsletters:update")[0].args).toMatchObject({ id: "n9", body: "<p>Mine, and more</p>" });
  });
});

describe("another workspace open: nothing of it on this page, and nothing of this page saved into it", () => {
  const OTHER = "Another workspace is open now, so this was not saved. What you wrote is still here.";

  it("the other workspace's tags and reply address are not shown, who gets it cannot be changed meanwhile, and back again the choice is this one's", async () => {
    const { again } = await openOne({ ...base, recipientFilter: "tags", recipientTags: ["Buyer"] });
    writeEmail("<p>Mine</p>");
    Object.assign(state, { org: "o2", one: null });
    await again();
    expect(screen.queryByText(/TheirTag/)).not.toBeInTheDocument();
    expect(screen.queryByText(/other@o2\.test/)).not.toBeInTheDocument();
    expect(screen.getByText("Replies go to sam@example.test.")).toBeInTheDocument();
    const buyer = screen.getByRole("checkbox", { name: "Buyer (5)" });
    expect(buyer).toBeChecked();
    for (const box of [buyer, ...screen.getAllByRole("radio")]) expect(box).toBeDisabled();
    // Nor asked for: neither its tags nor its sender.
    const asked = state.asked.filter((one) => one.name === "tags:list" || one.name === "newsletters:sender").slice(-2);
    expect(asked.map((one) => one.args)).toEqual(["skip", "skip"]);
    Object.assign(state, { org: "o1", one: { ...base, recipientFilter: "tags", recipientTags: ["Buyer"] } });
    await again();
    expect(screen.getByRole("checkbox", { name: "Buyer (5)" })).toBeEnabled();
    await press("Save draft");
    expect(called("newsletters:update")[0].args).toMatchObject({ recipientFilter: "tags", recipientTags: ["Buyer"], body: "<p>Mine</p>" });
  });

  it("the moment it lands, before the draft reads as gone: nothing can be saved, sent or deleted, each says why, and a question open goes", async () => {
    const { again } = await openOne(base);
    writeEmail("<p>Mine</p>");
    await press("Delete this draft");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    state.org = "o2";
    await again();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    for (const name of ["Save draft", "Send now", "Send it later", "Delete this draft"]) {
      const button = screen.getByRole("button", { name });
      expect(button).toBeDisabled();
      expect(button).toHaveAccessibleDescription(/^Another workspace is open now/);
    }
    await act(async () => void fireEvent.submit(screen.getByLabelText("Name for your own list").closest("form")!));
    expect(state.calls).toEqual([]);
  });

  it("with nothing typed, the draft stays and says another workspace is open, not that it may have been deleted; back again it all comes on", async () => {
    const { again } = await openOne(base);
    Object.assign(state, { org: "o2", one: null });
    await again();
    expect(
      screen.getByText(
        "Another workspace is open now, so nothing can be saved or sent here. In the tab where you changed workspace, go back to the one you opened this in: it all comes on again by itself.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/deleted/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Name for your own list")).toHaveValue("March");
    expect(screen.getByRole("button", { name: "Send now" })).toBeDisabled();
    Object.assign(state, { org: "o1", one: base });
    await again();
    expect(screen.queryByText(/Another workspace is open now/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send now" })).toBeEnabled();
  });

  it("one that went out says another workspace is open, not that it may have been deleted", async () => {
    const { again } = await openOne({ ...base, status: "sent", sentAt: 2, stats: stats(12) });
    Object.assign(state, { org: "o2", one: null });
    await again();
    expect(
      screen.getByText("Another workspace is open now, so this newsletter cannot be shown here. In the tab where you changed workspace, go back to the one it is in."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/deleted/)).not.toBeInTheDocument();
  });

  it("one that went out, in the moment the other workspace opens and before its own newsletter reads as gone: already says so", async () => {
    const sent = { ...base, status: "sent", sentAt: 2, stats: stats(12) };
    const { again } = await openOne(sent);
    // The workspace is told first; the newsletter is still the one read before.
    state.org = "o2";
    await again();
    expect(
      screen.getByText("Another workspace is open now, so this newsletter cannot be shown here. In the tab where you changed workspace, go back to the one it is in."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "March" })).not.toBeInTheDocument();
  });

  it.each([
    ["with words typed and a day picked", true],
    ["with nothing typed", false],
  ])("coming back, %s, before its own newsletter has answered: it never reads as deleted, nothing is made, and then it all comes on", async (_how, typed) => {
    state.results["newsletters:create"] = "n9";
    const { again } = await openOne(base);
    if (typed) {
      writeEmail("<p>Mine</p>");
      await press("Send it later");
      fireEvent.change(screen.getByLabelText("Day"), { target: { value: "2099-01-01" } });
      fireEvent.change(screen.getByLabelText("Time"), { target: { value: "09:00" } });
    }
    Object.assign(state, { org: "o2", one: null });
    await again();
    // Back: the workspace is told first, the newsletter a moment later.
    Object.assign(state, { org: "o1", others: { n1: undefined } });
    await again();
    expect(screen.queryByText(/deleted|not here/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save as a new newsletter" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Name for your own list")).toHaveValue("March");
    Object.assign(state, { others: {}, one: base });
    await again();
    expect(state.calls).toEqual([]);
    expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Send now" })).toBeEnabled();
    if (typed) {
      expect(email()).toHaveValue("<p>Mine</p>");
      expect(screen.getByLabelText("Day")).toHaveValue("2099-01-01");
      expect(screen.getByLabelText("Time")).toHaveValue("09:00");
    }
  });

  it("saved in the moment back, before its own answer has come: the save says which copy it was based on, the one kept, so the server can refuse it if it changed at home", async () => {
    const { again } = await openOne(base);
    writeEmail("<p>Mine</p>");
    Object.assign(state, { org: "o2", one: null });
    await again();
    Object.assign(state, { org: "o1", others: { n1: undefined } });
    await again();
    await press("Save draft");
    expect(called("newsletters:update")).toHaveLength(1);
    expect(called("newsletters:update")[0].args).toMatchObject({ id: "n1", body: "<p>Mine</p>", basedOn: newsletterVersion(base as never) });
    expect(called("newsletters:create")).toEqual([]);
  });

  it("a new one made while the other workspace was open, with more typed since: coming back before it has answered, it is not taken as deleted, and no second one is made", async () => {
    state.results["newsletters:create"] = "n9";
    const view = render(<NewNewsletterPage />);
    const again = () => act(async () => view.rerender(<NewNewsletterPage />));
    fireEvent.change(screen.getByLabelText("Name for your own list"), { target: { value: "March" } });
    const answer = heldBack("saving");
    await press("Save and go on");
    writeEmail("<p>More</p>");
    Object.assign(state, { org: "o2", one: null });
    await again();
    await answer();
    await again();
    Object.assign(state, { org: "o1", others: { n9: undefined } });
    await again();
    expect(screen.queryByText(/deleted|not here/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save as a new newsletter" })).not.toBeInTheDocument();
    await act(async () => void fireEvent.submit(screen.getByLabelText("Name for your own list").closest("form")!));
    Object.assign(state, { others: { n9: { ...base, _id: "n9", subject: "", body: "", recipientFilter: undefined } } });
    await again();
    expect(called("newsletters:create")).toHaveLength(1);
    expect(email()).toHaveValue("<p>More</p>");
    // What was typed since goes onto the one it made.
    await press("Save and go on");
    expect(called("newsletters:update")[0].args).toMatchObject({ id: "n9", body: "<p>More</p>" });
  });

  it("a day and time picked to send it later stay through a switch away and back, and while off say why", async () => {
    const { again } = await openOne(base);
    await press("Send it later");
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: "2099-01-01" } });
    fireEvent.change(screen.getByLabelText("Time"), { target: { value: "09:00" } });
    Object.assign(state, { org: "o2", one: null });
    await again();
    for (const box of ["Day", "Time"]) {
      expect(screen.getByLabelText(box)).toBeDisabled();
      expect(screen.getByLabelText(box)).toHaveAccessibleDescription(/^Another workspace is open now/);
    }
    Object.assign(state, { org: "o1", one: base });
    await again();
    expect(screen.getByLabelText("Day")).toHaveValue("2099-01-01");
    expect(screen.getByLabelText("Time")).toHaveValue("09:00");
  });

  it("a new one the server refuses because another workspace is open now: its words are said, what was typed stays, and back again it is made once", async () => {
    state.results["newsletters:create"] = "n9";
    const view = render(<NewNewsletterPage />);
    fireEvent.change(screen.getByLabelText("Name for your own list"), { target: { value: "March" } });
    writeEmail("<p>Mine</p>");
    state.failures["newsletters:create"] = live({ code: "other_workspace", message: OTHER });
    await press("Save and go on");
    expect(screen.getByRole("alert")).toHaveTextContent(OTHER);
    expect(email()).toHaveValue("<p>Mine</p>");
    expect(state.push).not.toHaveBeenCalled();
    state.failures = {};
    await act(async () => view.rerender(<NewNewsletterPage />));
    await press("Save and go on");
    expect(called("newsletters:create").map((call) => call.args.workspace)).toEqual(["o1", "o1"]);
    expect(state.push).toHaveBeenCalledWith("/dashboard/newsletters/n9");
  });

  it("Send's own save refused for someone chosen: what to do, by the code, never to reload", async () => {
    state.failures["newsletters:update"] = live({ code: "person_stopped", message: "Ana Ruiz asked not to get emails, so they cannot be added." });
    await openOne(base);
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Mine" } });
    await press("Send now");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Nothing was sent. Ana Ruiz asked not to get emails, so they cannot be added. Choose who gets it again, then save.",
    );
    expect(called("newsletters:schedule")).toEqual([]);
  });
});

describe("another workspace, with nothing left to save", () => {
  it("the switch lands while the new one is being made: its page opens only once its own workspace is back", async () => {
    state.results["newsletters:create"] = "n9";
    const view = render(<NewNewsletterPage />);
    const again = () => act(async () => view.rerender(<NewNewsletterPage />));
    fireEvent.change(screen.getByLabelText("Name for your own list"), { target: { value: "March" } });
    const answer = heldBack("saving");
    await press("Save and go on");
    Object.assign(state, { org: "o2", one: null });
    await again();
    await answer();
    await again();
    // There it would say the newsletter is not here.
    expect(state.push).not.toHaveBeenCalled();
    Object.assign(state, { org: "o1", one: { ...base, _id: "n9", subject: "", body: "", recipientFilter: undefined } });
    await again();
    expect(state.push).toHaveBeenCalledTimes(1);
    expect(state.push).toHaveBeenCalledWith("/dashboard/newsletters/n9");
    expect(called("newsletters:create")).toHaveLength(1);
  });

  it("another newsletter opened in the other workspace is that one's own: it can be saved", async () => {
    let view!: ReturnType<typeof render>;
    state.one = base;
    await act(async () => void (view = render(<NewsletterPage params={params} />)));
    Object.assign(state, { org: "o2", one: { ...base, _id: "n2", name: "Theirs" } });
    const other = Promise.resolve({ id: "n2" });
    await act(async () => view.rerender(<NewsletterPage params={other} />));
    expect(screen.getByLabelText("Name for your own list")).toHaveValue("Theirs");
    expect(screen.queryByText(/Another workspace is open now/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled();
  });
});

describe("once it is on its way", () => {
  it("scheduled: says when, and can be taken back", async () => {
    await openOne({ ...base, status: "scheduled", scheduledAt: new Date(2099, 0, 1, 9, 0).getTime() });
    expect(screen.getByRole("heading", { name: "Goes on Thu, Jan 1, 2099, 9:00 AM" })).toBeInTheDocument();
    await press("Take it back to change it");
    expect(state.calls).toEqual([{ name: "newsletters:unschedule", args: { id: "n1" } }]);
  });

  it("sending: how far it has got, and Stop", async () => {
    await openOne({ ...base, status: "sending", recipientCount: 200, stats: stats(40) });
    expect(screen.getByText(/^Sending: 40 of 200\. You can leave this page/)).toHaveAttribute("role", "status");
    await press("Stop sending");
    expect(state.calls).toEqual([{ name: "newsletters:stop", args: { id: "n1" } }]);
  });

  it("stopped part-way: why, who it did not reach, and sending to the rest", async () => {
    state.missed = { people: [{ contactId: "c1", name: "Dana", email: "dana@example.com", why: "refused" }, { contactId: null, name: "Someone no longer in your contacts", email: "x@example.com", why: "unconfirmed" }], more: true };
    await openOne({ ...base, status: "sent", recipientCount: 200, stats: stats(40), refused: 1, unconfirmed: 1, stoppedEarly: true, stopReason: "busy", sentAt: 5 });
    expect(screen.getByText(/40 of 200 were sent\. 1 was refused by the email service\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dana" })).toHaveAttribute("href", "/dashboard/contacts/c1");
    expect(screen.getByText(/There may be more/)).toBeInTheDocument();
    await press("Send to the rest");
    expect(state.calls).toEqual([{ name: "newsletters:carryOn", args: { id: "n1" } }]);
  });

  it("who it went to: a removed tag is said to be gone, and one it has again is named once", async () => {
    const went = { ...base, status: "sent", recipientFilter: "tags", recipientCount: 12, stats: stats(12), sentAt: 5 };
    await openOne({ ...went, recipientTags: ["Buyer"], removedTags: ["Lead"] });
    expect(screen.getByText("People with the tags Buyer, Lead (removed since)")).toBeInTheDocument();
    cleanup();
    await openOne({ ...went, recipientTags: ["Lead"], removedTags: ["Lead"] });
    expect(screen.getByText("People with the tag Lead")).toBeInTheDocument();
  });

  it("sent to everyone: no buttons, only how it went", async () => {
    state.missed = { people: [], more: false };
    await openOne({ ...base, status: "sent", recipientCount: 12, stats: stats(12), sentAt: new Date(2026, 11, 1, 9, 0).getTime() });
    expect(screen.getByText("Tue, Dec 1, 2026, 9:00 AM. Sent to 12 people.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Who it did not surely reach" })).not.toBeInTheDocument();
  });

  it("once anything went or may have gone, it is never offered to change and try again", async () => {
    for (const more of [{ status: "sent", stats: stats(60) }, { status: "failed", failedReason: "not_sent", stats: stats(1) }, { status: "failed", failedReason: "not_sent", stats: stats(0), unconfirmed: 1 }]) {
      await openOne({ ...base, recipientCount: 60, ...more });
      expect(screen.queryByRole("button", { name: "Change it and try again" })).not.toBeInTheDocument();
      cleanup();
    }
  });

  it("stopped before anyone surely got it: not headed as sent", async () => {
    await openOne({ ...base, status: "sent", recipientCount: 50, stats: stats(0), unconfirmed: 20, stoppedEarly: true, stopReason: "stopped", sentAt: 5 });
    expect(screen.getByRole("heading", { name: "Not confirmed" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send to the rest" })).toBeInTheDocument();
  });

  it("not sent: why, and it can be changed and tried again; a refusal is shown", async () => {
    state.failures["newsletters:reopen"] = "Only a newsletter that sent nothing can be opened again";
    await openOne({ ...base, status: "failed", failedReason: "no_recipients", stats: stats(0) });
    expect(screen.getByText(/^Nothing was sent: there was nobody to send it to/)).toBeInTheDocument();
    await press("Change it and try again");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Only a newsletter that sent nothing can be opened again"));
  });
});

describe("what a new person missed in Newsletters", () => {
  afterEach(() => window.sessionStorage.clear());
  const people = (more: object = {}) => ({
    gets: [["Ana Ruiz"], ["Cy Park", "Dee Park"]],
    left: [
      { name: "Tom Havers", why: "no_email" },
      { name: "Lily Brennan", why: "asked_to_stop" },
      { name: "Bo Bounce", why: "bounced" },
      { name: "Al Stop", why: "address_stopped" },
    ],
    leftCount: 14,
    inChoice: 18,
    first: { name: "Ana Ruiz", spouseName: "Luis" },
    ...more,
  });
  const names = () => screen.getByRole("region", { name: "Who gets it, by name" });

  it("who gets it is named, a shared address once without saying which of them gets the copy, and each person left out says why", async () => {
    state.count = { count: 5, more: false, sharing: 1, people: people() };
    await openOne(base);
    expect(screen.getByText("5 people can get it now.")).toHaveAttribute("role", "status");
    expect(within(names()).getByText("Gets it: Ana Ruiz, Cy Park or Dee Park (one shared address, one copy) and 3 more.")).toBeInTheDocument();
    expect(within(names()).getByText("Left out (14):")).toBeInTheDocument();
    expect(within(names()).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Tom Havers: no email address",
      "Lily Brennan: asked not to get emails",
      "Bo Bounce: their address bounced",
      "Al Stop: emails to their address were stopped",
    ]);
    expect(within(names()).getByText("and 10 more")).toBeInTheDocument();
    // The names say it now: not the general line, nor the sharing count, again.
    expect(screen.queryByText(/People without an email address/)).not.toBeInTheDocument();
    expect(screen.queryByText(/shares an address with someone already counted/)).not.toBeInTheDocument();
  });

  it("everyone named fits: no “more”; past the most the count reads, “and more”", async () => {
    state.count = { count: 1, more: false, people: { gets: [["Ana Ruiz"]], left: [{ name: "Tom Havers", why: "no_email" }], leftCount: 1, inChoice: 2 } };
    await openOne(base);
    expect(within(names()).getByText("Gets it: Ana Ruiz.")).toBeInTheDocument();
    expect(within(names()).getByText("Left out (1):")).toBeInTheDocument();
    expect(within(names()).queryByText(/more/)).not.toBeInTheDocument();
    cleanup();
    state.count = { count: 4000, more: true, people: people({ leftCount: 4 }) };
    await openOne(base);
    expect(within(names()).getByText("Gets it: Ana Ruiz, Cy Park or Dee Park (one shared address, one copy) and more.")).toBeInTheDocument();
    expect(within(names()).getByText("Left out (4 or more):")).toBeInTheDocument();
  });

  it("a shared address with more people than are named says how many others; shared addresses not named still get a line", async () => {
    state.count = {
      count: 20,
      more: false,
      sharing: 9,
      people: {
        gets: [["Ana Ruiz"], ["Cy Park", "Dee Park"], ["Al One", "Bo Two", "Cy Three", "Di Four", "Ed Five"], ["Fay Six", "Gus Seven"]],
        getsOthers: [0, 0, 2, 1],
        left: [],
        leftCount: 0,
        inChoice: 28,
      },
    };
    await openOne(base);
    expect(
      within(names()).getByText(
        "Gets it: Ana Ruiz, Cy Park or Dee Park (one shared address, one copy), Al One, Bo Two, Cy Three, Di Four, Ed Five or 2 others (one shared address, one copy), Fay Six, Gus Seven or 1 other (one shared address, one copy) and 16 more.",
      ),
    ).toBeInTheDocument();
    // Every one who shares an address (1 + 6 + 2 more than one per address) is in the names already: no line.
    expect(within(names()).queryByText(/share an address/)).not.toBeInTheDocument();
    cleanup();
    state.count = { count: 20, more: false, sharing: 3, people: { gets: [["Ana Ruiz"], ["Cy Park", "Dee Park"]], left: [], leftCount: 0, inChoice: 23 } };
    await openOne(base);
    // One of the three who share is in the names; the other two are not.
    expect(within(names()).getByText("2 more share an address with someone already counted, so each address gets one copy.")).toBeInTheDocument();
  });

  it("past the most the count reads, a count of nobody does not say nobody has the tags", async () => {
    state.count = { count: 0, more: true, people: { gets: [], left: [], leftCount: 0, inChoice: 0 } };
    await openOne({ ...base, recipientFilter: "tags", recipientTags: ["Buyer"] });
    expect(screen.getByText("0+ people can get it now.")).toHaveAttribute("role", "status");
    expect(screen.queryByText(/Nobody has/)).not.toBeInTheDocument();
  });

  it("an older server that names nobody: the count and the general line, as before", async () => {
    state.count = { count: 11, more: false, sharing: 1 };
    await openOne(base);
    expect(screen.getByText(/^11 people can get it now\./)).toHaveTextContent("People without an email address, who asked not to get emails, or whose address bounced are left out.");
    expect(screen.queryByRole("region", { name: "Who gets it, by name" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Show it as/ })).not.toBeInTheDocument();
  });

  it("nobody can get it: says why where it can", async () => {
    state.count = { count: 0, more: false, people: { gets: [], left: [], leftCount: 0, inChoice: 0 } };
    await openOne(base);
    expect(screen.getByText("0 people can get it now. You have no contacts yet.")).toBeInTheDocument();
    cleanup();
    await openOne({ ...base, recipientFilter: "tags", recipientTags: ["Buyer"] });
    expect(screen.getByText("0 people can get it now. Nobody has the tags ticked.")).toBeInTheDocument();
    cleanup();
    // Everyone chosen is left out: the list says why, person by person.
    state.count = { count: 0, more: false, people: { gets: [], left: [{ name: "Tom Havers", why: "no_email" }], leftCount: 1, inChoice: 1 } };
    await openOne(base);
    expect(screen.getByText("0 people can get it now.")).toBeInTheDocument();
    expect(within(names()).getByRole("listitem")).toHaveTextContent("Tom Havers: no email address");
    expect(within(names()).queryByText(/^Gets it/)).not.toBeInTheDocument();
  });

  it("People with a tag and no tag ticked says nobody is chosen yet, quietly, until a press asks for one", async () => {
    await openOne({ ...base, recipientFilter: "tags", recipientTags: [] });
    expect(screen.getByText("No tag is ticked, so nobody is chosen yet.")).toHaveAttribute("role", "status");
    await press("Send now");
    expect(screen.getByText("Choose at least one tag.")).toBeInTheDocument();
    expect(screen.queryByText("No tag is ticked, so nobody is chosen yet.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Buyer (5)" }));
    expect(screen.queryByText(/No tag is ticked/)).not.toBeInTheDocument();
  });

  it("the preview can be shown as the first real person it goes to, and back to the example; nothing is sent", async () => {
    state.count = { count: 5, more: false, people: people() };
    await openOne({ ...base, subject: "{{firstName}}, your note", body: "<p>Hi {{firstName}} {{lastName}} and {{spouseName}}</p>" });
    const preview = () => screen.getByLabelText("Email preview");
    const toggle = screen.getByRole("button", { name: "Show it as Ana Ruiz" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(preview()).toHaveTextContent("John, your note");
    expect(preview()).toHaveTextContent("Hi John Smith and Jane");
    expect(screen.getByText("The contact, John Smith, is an example. Updates as you type.")).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(preview()).toHaveTextContent("Ana, your note");
    expect(preview()).toHaveTextContent("Hi Ana Ruiz and Luis");
    expect(screen.getByText("As Ana Ruiz would get it. Nothing is sent. Updates as you type.")).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(preview()).toHaveTextContent("Hi John Smith and Jane");
    expect(state.calls).toEqual([]);
    cleanup();
    // Nobody alone at their address: no real person to show it as.
    state.count = { count: 1, more: false, people: { gets: [["Cy Park", "Dee Park"]], left: [], leftCount: 0, inChoice: 2 } };
    await openOne(base);
    expect(screen.queryByRole("button", { name: /^Show it as/ })).not.toBeInTheDocument();
  });

  it("the list shows a subject's fields in plain words, not as typed and not as an example person", () => {
    state.list = [{ ...base, subject: "{{firstName}}, your December note from {{ agentName }} {{shoeSize}}" }];
    render(<NewslettersPage />);
    expect(screen.getByText("[First name], your December note from [Your name] {{shoeSize}}")).toBeInTheDocument();
    expect(screen.queryByText(/John/)).not.toBeInTheDocument();
  });

  it("a deleted draft is said on the list it goes back to, once; a link cannot make the list say it", async () => {
    await openOne(base);
    await press("Delete this draft");
    await press("Delete", dialog());
    expect(state.push).toHaveBeenCalledWith("/dashboard/newsletters");
    expect(toast.success).not.toHaveBeenCalled();
    cleanup();
    state.list = [];
    render(<NewslettersPage />);
    expect(await screen.findByText("Deleted “March”.")).toHaveAttribute("role", "status");
    // Said until another view is asked for.
    fireEvent.click(screen.getByRole("button", { name: "Drafts" }));
    expect(screen.queryByText(/^Deleted/)).not.toBeInTheDocument();
    cleanup();
    render(<NewslettersPage />);
    expect(screen.queryByText(/^Deleted/)).not.toBeInTheDocument();
    cleanup();
    window.history.replaceState(null, "", "/dashboard/newsletters?deleted=Free%20money");
    render(<NewslettersPage />);
    expect(screen.queryByText(/Free money/)).not.toBeInTheDocument();
    window.history.replaceState(null, "", "/");
  });

  it("the name box says it is for the agent's own list, apart from the subject people see", () => {
    render(<NewNewsletterPage />);
    expect(screen.getByLabelText("Name for your own list")).toHaveAccessibleDescription(
      "For example: March market update. Only you and your team see it; the people who get it see the subject.",
    );
  });

  it("while nothing can be sent, says what each button will do once it can, with no stand-in boxes", async () => {
    state.sender = { ...READY, problems: ["email_not_set_up"] };
    await openOne(base);
    const line = "Once sending is set up, Send now asks you first, then sends it; Send it later lets you pick a day and time.";
    expect(screen.getByText(line)).toBeInTheDocument();
    expect(screen.queryByLabelText("Day")).not.toBeInTheDocument();
    cleanup();
    state.sender = READY;
    await openOne(base);
    expect(screen.queryByText(line)).not.toBeInTheDocument();
  });

  it("on a phone: a long address for replies wraps, and the list's six views keep to one line", async () => {
    state.sender = { ...READY, repliesTo: "a-very-long-mailbox-name-for-replies@an-even-longer-brokerage-domain.example" };
    await openOne(base);
    expect(screen.getByText(/^Replies go to a-very-long/).className).toContain("[overflow-wrap:anywhere]");
    cleanup();
    state.list = [];
    render(<NewslettersPage />);
    expect(screen.getByRole("group", { name: "Show" }).className.split(/\s+/)).toEqual(expect.arrayContaining(["gap-x-5", "sm:gap-x-7"]));
  });
});

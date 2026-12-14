import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";
import { toast } from "sonner";
import { TemplatePreview } from "@/components/dashboard/template-preview";
import TemplatesPage from "@/app/(dashboard)/dashboard/templates/page";
import NewTemplatePage from "@/app/(dashboard)/dashboard/templates/new/page";
import TemplateEditPage from "@/app/(dashboard)/dashboard/templates/[id]/page";
import { TEMPLATE_CHANGED_WHILE_SAVING, TEMPLATE_LIMITS, templateVersion } from "../../convex/lib/templateText";

const KNOWN = "{{firstName}}, {{lastName}}, {{spouseName}}, {{agentName}}, {{agentPhone}}, {{agentEmail}}, {{companyName}}";
const WRAPPED = (message: string) =>
  new Error(`[CONVEX M(templates:x)] [Request ID: 1] Server Error\nUncaught Error: ${message}\n    at handler (../convex/templates.ts:1:1)`);

/** The description, allowing the space an empty "cannot be filled in" line leaves at the end. */
const described = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`);

const state = vi.hoisted(() => ({
  template: undefined as unknown,
  list: undefined as unknown,
  full: false,
  more: false,
  complete: true,
  role: "owner" as string,
  agent: {} as Record<string, unknown>,
  failure: null as Error | null,
  // The sign-in is being checked again: every query reads as still loading.
  rechecking: false,
  // A save waits for this before the server answers.
  wait: null as Promise<void> | null,
  calls: [] as Array<{ name: string; args: unknown }>,
  /** Every query asked, with what it was asked with. */
  asked: [] as Array<{ name: string; args: unknown }>,
  /** The workspace the server answers for now. */
  org: "o1",
  /** Every query asked while another workspace was open, and whether it was skipped. */
  during: [] as Array<{ name: string; skipped: boolean }>,
  /** Going away: the other workspace's answers come in before the workspace is said to have changed. */
  early: false,
  /** Coming back: the workspace is said to be this one again before the other answers have come. */
  backPending: false,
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
    return async (args: unknown) => {
      state.calls.push({ name, args });
      if (state.wait) await state.wait;
      if (state.failure) throw state.failure;
      return "t1";
    };
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args?: unknown) => {
    const name = getFunctionName(ref);
    state.asked.push({ name, args });
    if (state.org !== "o1") state.during.push({ name, skipped: args === "skip" });
    if (state.rechecking || args === "skip") return undefined;
    if (name === "organizations:getCurrent") return { _id: state.org, ownerId: "someone else" };
    if (name === "users:getCurrent") return { role: state.role };
    // Back, with the server's answers not all in yet: one asked again afresh (skipped all the while it was away) is
    // still loading; one that went on being asked still holds the other workspace's answer.
    const afresh = state.during.some((one) => one.name === name) && state.during.every((one) => one.name !== name || one.skipped);
    if (state.backPending && afresh) return undefined;
    // Another workspace: this template is not in it, and it has its own templates and its own agent. `early`: its
    // answers come in before the workspace's own does.
    if (state.org !== "o1" || state.early || state.backPending) {
      if (name === "templates:list") return { templates: [{ _id: "tb", usedIn: ["Their drip"] }], full: false, more: false, usedInComplete: true };
      if (name === "templates:previewAgent") return { agentName: "Tess Theirs", agentPhone: "555-0199", agentEmail: "tess@their.test", companyName: "Their Co" };
      return null;
    }
    if (name === "templates:list") return state.list === undefined ? undefined : { templates: state.list, full: state.full, more: state.more, usedInComplete: state.complete };
    if (name === "templates:previewAgent") return { agentName: "Sam Agent", agentPhone: "", agentEmail: "sam@example.test", companyName: "Sam & Co", ...state.agent };
    // A new copy each time it is read: nothing may count on getting the same object back.
    return state.template ? { ...(state.template as object) } : state.template;
  },
}));
// The rich text editor stands in as a plain box, named and described as the real one is. Like the real one it reads
// its text only when it is made (uncontrolled), so a form that swaps the text without remaking it fails here.
vi.mock("@/components/shared/rich-text-editor", () => ({
  RichTextEditor: (props: { content: string; onChange: (html: string) => void; ariaLabelledBy?: string; ariaDescribedBy?: string }) => (
    <textarea
      defaultValue={props.content}
      onChange={(event) => props.onChange(event.target.value)}
      aria-labelledby={props.ariaLabelledBy}
      aria-describedby={props.ariaDescribedBy}
    />
  ),
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.failure = null;
  state.wait = null;
  state.rechecking = false;
  state.calls = [];
  state.template = undefined;
  state.list = undefined;
  state.full = false;
  state.more = false;
  state.complete = true;
  state.role = "owner";
  state.agent = {};
  state.asked = [];
  state.org = "o1";
  state.during = [];
  state.early = false;
  state.backPending = false;
});

const body = () => screen.getByRole("textbox", { name: "Email" });
const fill = (name: string, subject: string, html: string) => {
  fireEvent.change(screen.getByLabelText("Template name"), { target: { value: name } });
  fireEvent.change(screen.getByLabelText("Subject"), { target: { value: subject } });
  fireEvent.change(body(), { target: { value: html } });
};

/**
 * Leave by Back keeps watching for 600 ms whether there was a page to go back to, and goes to the list if not. A test
 * that leaves that way waits it out, so the watch cannot fire inside the next test, on its page of the same address.
 */
const outlastBack = () => act(async () => void (await new Promise((done) => setTimeout(done, 650))));

const fromNowhere = Promise.resolve({});
const renderNew = async (searchParams: Promise<{ campaign?: string }> = fromNowhere) => {
  let view: ReturnType<typeof render> | undefined;
  await act(async () => {
    view = render(<NewTemplatePage searchParams={searchParams} />);
  });
  return view!;
};
/** The line over the buttons that put a field in: said once, under the subject, and describing the email box too. */
const FIELDS = "For words that change with each person. {{firstName}} here becomes their first name in the email.";
/** What a template is for, in words a new person knows: on the list page and over the form. */
const CAMPAIGN_SAID = "Emails you write once and use again. A campaign sends a few of them to a person one after another, days apart.";
const NAME_SAID = "Only you and your team see this name; the people you email never do. For example: Open house follow-up.";

describe("new template", () => {
  it("names every box, offers a button for each field, and has no placeholder text", async () => {
    const { container } = await renderNew();
    expect(screen.getByText(CAMPAIGN_SAID)).toBeInTheDocument();
    // Not taken for the buyer's name.
    expect(screen.getByLabelText("Template name")).toHaveAccessibleDescription(NAME_SAID);
    expect(screen.getByLabelText("Subject")).toHaveAccessibleDescription(described(FIELDS));
    expect(body()).toHaveAccessibleDescription(described(FIELDS));
    // Said once, not twice: on a phone the buttons and Save come sooner.
    expect(screen.getAllByText(FIELDS)).toHaveLength(1);
    for (const group of ["Insert into the subject", "Insert into the email"]) {
      const buttons = within(screen.getByRole("group", { name: group })).getAllByRole("button");
      // Short words to see, after "Insert:"; the whole name to a screen reader, the words seen inside it.
      expect(screen.getByRole("group", { name: group }).textContent).toMatch(/^Insert:/);
      expect(buttons.map((button) => button.textContent)).toEqual([
        "First name", "Last name", "Spouse's name", "Your name", "Your phone", "Your email", "Your company",
      ]);
      expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
        "Insert first name", "Insert last name", "Insert spouse's name", "Insert your name", "Insert your phone", "Insert your email", "Insert your company",
      ]);
      // At least 40 px high, so a thumb on a phone hits the one it means.
      for (const button of buttons) expect(button.className).toMatch(/(^| )min-h-10( |$)/);
    }
    expect(container.querySelectorAll("[placeholder]")).toHaveLength(0);
    // No categories anywhere.
    expect(screen.queryByText(/Category|Drip|Newsletter|Alert/)).toBeNull();
  });

  it("Insert first name goes into the subject at the caret, or at the end before they have been in the box", async () => {
    await renderNew();
    const subject = screen.getByLabelText<HTMLInputElement>("Subject");
    const insert = within(screen.getByRole("group", { name: "Insert into the subject" })).getByRole("button", { name: "Insert first name" });
    fireEvent.change(subject, { target: { value: "Hello " } });
    fireEvent.click(insert);
    expect(subject).toHaveValue("Hello {{firstName}}");
    expect(subject).toHaveFocus();
    act(() => subject.focus());
    fireEvent.change(subject, { target: { value: "Hi , welcome" } });
    subject.setSelectionRange(3, 3);
    fireEvent.click(insert);
    expect(subject).toHaveValue("Hi {{firstName}}, welcome");
    expect(subject.selectionStart).toBe("Hi {{firstName}}".length);
  });

  it("each press of an insert button puts one in, and a key held down on it never presses it again", async () => {
    await renderNew();
    const subject = screen.getByLabelText<HTMLInputElement>("Subject");
    const insert = within(screen.getByRole("group", { name: "Insert into the subject" })).getByRole("button", { name: "Insert first name" });
    fireEvent.change(subject, { target: { value: "Hi " } });
    fireEvent.click(insert);
    fireEvent.click(insert);
    expect(subject).toHaveValue("Hi {{firstName}}{{firstName}}");
    // The browser presses a button again for each repeat of a held Enter; a held key is stopped there, in both groups.
    for (const group of ["Insert into the subject", "Insert into the email"]) {
      const button = within(screen.getByRole("group", { name: group })).getByRole("button", { name: "Insert first name" });
      for (const key of ["Enter", " "]) {
        expect(fireEvent.keyDown(button, { key, repeat: true })).toBe(false);
        // A first press is left to work as a button does.
        expect(fireEvent.keyDown(button, { key })).toBe(true);
      }
    }
  });

  it("a refused Create says beside the button why nothing was saved, and goes to the first box to fix", async () => {
    const scrolled = vi.fn();
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrolled;
    try {
      await renderNew();
      const name = screen.getByLabelText("Template name");
      const subject = screen.getByLabelText("Subject");
      const create = () => act(async () => void fireEvent.click(screen.getByRole("button", { name: "Create template" })));
      const why = (text: string) => expect(screen.getByText(text)).toHaveAttribute("role", "status");
      fill("  ", "", "<p> </p>");
      await create();
      why("Not saved: the template needs a name, a subject line and the email written.");
      expect(name).toHaveFocus();
      expect(scrolled.mock.contexts.at(-1)).toBe(name);
      expect(name).toHaveAttribute("aria-invalid", "true");
      expect(name).toHaveAccessibleDescription(`${NAME_SAID} Give the template a name.`);
      fireEvent.change(name, { target: { value: "Welcome" } });
      await create();
      why("Not saved: the template needs a subject line and the email written.");
      expect(subject).toHaveFocus();
      expect(scrolled.mock.contexts.at(-1)).toBe(subject);
      fireEvent.change(subject, { target: { value: "x".repeat(TEMPLATE_LIMITS.subject + 1) } });
      await create();
      why("Not saved: the template needs a shorter subject line and the email written.");
      expect(subject).toHaveFocus();
      fireEvent.change(subject, { target: { value: "Hi" } });
      await create();
      why("Not saved: the template needs the email written.");
      expect(body()).toHaveFocus();
      expect(scrolled.mock.contexts.at(-1)).toBe(body());
      fireEvent.change(name, { target: { value: "x".repeat(TEMPLATE_LIMITS.name + 1) } });
      await create();
      why("Not saved: the template needs a shorter name and the email written.");
      expect(name).toHaveFocus();
      expect(state.calls).toEqual([]);
      // Fixed, it says no more than that it is not saved yet.
      fireEvent.change(name, { target: { value: "Welcome" } });
      fireEvent.change(body(), { target: { value: "<p>Hello</p>" } });
      expect(screen.queryByText(/^Not saved:/)).toBeNull();
      expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });

  it("opened from a campaign, goes back to it once created; an address that is not one is ignored", async () => {
    const { unmount } = await renderNew(Promise.resolve({ campaign: "new" }));
    expect(screen.getByRole("link", { name: "Back to your campaign" })).toHaveAttribute("href", "/dashboard/campaigns/new");
    fill("Welcome", "Hi", "<p>Hello</p>");
    fireEvent.click(screen.getByRole("button", { name: "Create template" }));
    // Back with the new one, which the campaign adds as its next email.
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/campaigns/new?added=t1"));
    expect(toast.success).toHaveBeenCalledWith("Template created. It goes into your campaign as the next email.");
    unmount();
    await renderNew(Promise.resolve({ campaign: "../../evil.example" }));
    expect(screen.getByRole("link", { name: "Back to templates" })).toBeInTheDocument();
  });

  it("the browser's Back asks too: Stay stays and asks again next time, Leave goes back; with nothing typed it just goes", async () => {
    // A page before this one, to go back to.
    window.history.pushState({ before: true }, "", "/dashboard/templates");
    window.history.pushState({ kept: 1 }, "", "/dashboard/templates/new");
    await renderNew();
    fill("Welcome", "", "");
    expect(window.history.state).toMatchObject({ kept: 1 });
    await act(async () => window.history.back());
    expect(await screen.findByRole("alertdialog", { name: "Leave with changes not saved?" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/dashboard/templates/new");
    fireEvent.click(screen.getByRole("button", { name: "Stay here" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByLabelText("Template name")).toHaveValue("Welcome");
    await act(async () => window.history.back());
    fireEvent.click(await screen.findByRole("button", { name: "Leave" }));
    await waitFor(() => expect(window.location.pathname).toBe("/dashboard/templates"));
    await outlastBack();
    cleanup();

    window.history.pushState({}, "", "/dashboard/templates/new");
    await renderNew();
    fill("Welcome", "", "");
    fill("", "", "");
    await act(async () => window.history.back());
    await waitFor(() => expect(window.location.pathname).toBe("/dashboard/templates"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await outlastBack();
    window.history.pushState(null, "", "/");
  });

  it("Leave really leaves, past entries of this page a \"#\" link made; following one is not leaving, and Back asks from there too", async () => {
    window.history.pushState({ before: true }, "", "/dashboard/templates");
    window.history.pushState({}, "", "/dashboard/templates/new");
    await renderNew();
    const skip = document.createElement("a");
    skip.href = "#main-content";
    skip.textContent = "Skip to content";
    document.body.append(skip);
    const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 120))));
    // One before anything is typed, and one after.
    await act(async () => skip.click());
    await settle();
    fill("Welcome", "", "");
    skip.href = "#other";
    await act(async () => skip.click());
    await settle();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(window.location.hash).toBe("#other");
    await act(async () => window.history.back());
    fireEvent.click(await screen.findByRole("button", { name: "Leave" }));
    await waitFor(() => expect(window.location.pathname).toBe("/dashboard/templates"));
    await outlastBack();
    expect(state.push).not.toHaveBeenCalled();
    skip.remove();
    window.history.pushState(null, "", "/");
  });

  it("says under the box, as they type, when a field cannot be filled in", async () => {
    await renderNew();
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "At {{propertyAddress}}" } });
    const message = `This uses {{propertyAddress}}, which cannot be filled in. Remove it or use one of: ${KNOWN}.`;
    expect(screen.getByLabelText("Subject")).toHaveAccessibleDescription(`${FIELDS} ${message}`);
    expect(screen.getByText(message)).toHaveAttribute("role", "status");
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Hi {{firstName}}" } });
    expect(screen.queryByText(message)).toBeNull();
  });

  it("says what is missing under each box and sends nothing; a good one is created without a category", async () => {
    await renderNew();
    fill("  ", "", "<p> </p>");
    fireEvent.click(screen.getByRole("button", { name: "Create template" }));
    expect(screen.getByLabelText("Template name")).toHaveAccessibleDescription(/Give the template a name\.$/);
    expect(screen.getByLabelText("Subject")).toHaveAccessibleDescription(/Write the subject line\.$/);
    expect(body()).toHaveAccessibleDescription(/Write the email\.$/);
    expect(state.calls).toEqual([]);
    fill("Welcome", "Hi {{firstName}}", "<p>Hello</p>");
    fireEvent.click(screen.getByRole("button", { name: "Create template" }));
    // With the workspace it was written in, which the server checks is still the one open.
    await waitFor(() =>
      expect(state.calls).toEqual([{ name: "templates:create", args: { name: "Welcome", subject: "Hi {{firstName}}", body: "<p>Hello</p>", workspace: "o1" } }]),
    );
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/templates/t1?made=1"));
    // Made, and the next page is still loading: another press makes no second one.
    const button = screen.getByRole("button", { name: "Creating…" });
    expect(button).toBeDisabled();
    await act(async () => void fireEvent.submit(button.closest("form")!));
    expect(state.calls).toHaveLength(1);
  });

  it("two presses before the server answers make one template; after a refusal it can be pressed again", async () => {
    state.failure = WRAPPED("Not now.");
    await renderNew();
    fill("Welcome", "Hi", "<p>Hello</p>");
    const form = screen.getByRole("button", { name: "Create template" }).closest("form")!;
    await act(async () => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    expect(state.calls).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Not now.");
    state.failure = null;
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Create template" })));
    expect(state.calls).toHaveLength(2);
    expect(state.push).toHaveBeenCalledTimes(1);
  });

  it("words typed while it is being created are kept and saved onto the same template, and only then does the page change", async () => {
    let answer!: () => void;
    state.wait = new Promise<void>((resolve) => (answer = resolve));
    const view = await renderNew();
    fill(" Welcome ", "Hi", "<p>Hello</p>");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Create template" })));
    fireEvent.change(body(), { target: { value: "<p>Hello again</p>" } });
    await act(async () => answer());
    state.wait = null;
    expect(state.push).not.toHaveBeenCalled();
    // Until the one it made has come back, another press would make a second.
    expect(screen.getByRole("button", { name: "Creating…" })).toBeDisabled();
    const made = { _id: "t1", name: "Welcome", subject: "Hi", body: "<p>Hello</p>" };
    state.template = made;
    await act(async () => view.rerender(<NewTemplatePage searchParams={fromNowhere} />));
    expect(body()).toHaveValue("<p>Hello again</p>");
    expect(screen.getByLabelText("Template name")).toHaveValue("Welcome");
    expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
    expect(screen.queryByText(/saved somewhere else/)).toBeNull();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save template" })));
    expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
    expect(state.calls.map((call) => call.name)).toEqual(["templates:create", "templates:update"]);
    expect(state.calls[1].args).toEqual({ id: "t1", name: "Welcome", subject: "Hi", body: "<p>Hello again</p>", basedOn: templateVersion(made) });
    expect(state.push).toHaveBeenCalledTimes(1);
    expect(state.push).toHaveBeenCalledWith("/dashboard/templates/t1?made=1");
  });

  it("opened from a campaign: says where it goes only once the page goes back there", async () => {
    let answer!: () => void;
    state.wait = new Promise<void>((resolve) => (answer = resolve));
    const campaign = Promise.resolve({ campaign: "c1" });
    const view = await renderNew(campaign);
    fill("Welcome", "Hi", "<p>Hello</p>");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Create template" })));
    fireEvent.change(body(), { target: { value: "<p>Hello again</p>" } });
    await act(async () => answer());
    state.wait = null;
    expect(toast.success).toHaveBeenLastCalledWith("Template created. What you changed since is not saved yet.");
    expect(state.push).not.toHaveBeenCalled();
    state.template = { _id: "t1", name: "Welcome", subject: "Hi", body: "<p>Hello</p>" };
    await act(async () => view.rerender(<NewTemplatePage searchParams={campaign} />));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save template" })));
    // Made here: still the new one to add there, though saved again before going back.
    expect(toast.success).toHaveBeenLastCalledWith("Template saved. It goes into your campaign as the next email.");
    expect(state.push).toHaveBeenCalledWith("/dashboard/campaigns/c1?added=t1");
  });

  it("one already made, opened from a campaign's Edit: back to the campaign with nothing added", async () => {
    state.template = { _id: "t1", name: "Welcome", subject: "Hi", body: "<p>Hello</p>" };
    await act(async () => void render(<TemplateEditPage params={Promise.resolve({ id: "t1" })} searchParams={Promise.resolve({ campaign: "c1" })} />));
    fireEvent.change(screen.getByLabelText("Template name"), { target: { value: "Welcome 2" } });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save template" })));
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/campaigns/c1"));
    expect(state.push).not.toHaveBeenCalledWith(expect.stringContaining("added="));
    expect(toast.success).toHaveBeenLastCalledWith(expect.not.stringContaining("next email"));
  });

  it("a sign-in recheck does not take the form away; losing the right to edit still does", async () => {
    const view = await renderNew();
    fill("Welcome", "Hi", "<p>Hello</p>");
    state.rechecking = true;
    await act(async () => view.rerender(<NewTemplatePage searchParams={fromNowhere} />));
    expect(screen.getByLabelText("Template name")).toHaveValue("Welcome");
    state.rechecking = false;
    state.role = "assistant";
    await act(async () => view.rerender(<NewTemplatePage searchParams={fromNowhere} />));
    expect(screen.getByText("Only people who can edit can change templates.")).toBeInTheDocument();
  });

  it("once the next page is opening nothing more can be typed", async () => {
    await renderNew();
    fill("Welcome", "Hi", "<p>Hello</p>");
    expect(body().closest("[inert]")).toBeNull();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Create template" })));
    expect(document.querySelector("[inert] #template-name")).not.toBeNull();
  });

  it("shows the server's refusal plainly", async () => {
    state.failure = WRAPPED("This uses {{city}}, which cannot be filled in.");
    await renderNew();
    fill("Welcome", "Hi", "<p>Hi</p>");
    fireEvent.click(screen.getByRole("button", { name: "Create template" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/^This uses \{\{city\}\}, which cannot be filled in\.$/);
  });

  it("leaving with something typed asks first; Stay keeps it, Leave goes", async () => {
    await renderNew();
    expect(screen.queryByText("Not saved yet.")).toBeNull();
    fill("Welcome", "", "");
    expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole("link", { name: "Back to templates" }));
    expect(screen.getByRole("alertdialog", { name: "Leave with changes not saved?" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Stay here" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByLabelText("Template name")).toHaveValue("Welcome");
    fireEvent.click(screen.getByRole("link", { name: "Back to templates" }));
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(state.push).toHaveBeenCalledWith("/dashboard/templates");
  });

  it("someone who may not edit is told so, with no boxes", async () => {
    state.role = "assistant";
    await renderNew();
    expect(screen.getByText("Only people who can edit can change templates.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});

describe("edit template", () => {
  const template = {
    _id: "t1", name: "Open house", subject: "Great Meeting You at {{propertyAddress}}!", body: "<p>Hi {{firstName}}</p>",
    category: "drip", variables: ["firstName", "propertyAddress", "agentName"],
  };
  // One params promise, as Next gives one page: a new one on each render would suspend again.
  const params = Promise.resolve({ id: "t1" });
  const renderEdit = async () => {
    let view: ReturnType<typeof render> | undefined;
    await act(async () => {
      view = render(<TemplateEditPage params={params} searchParams={fromNowhere} />);
    });
    return view!;
  };

  it("in use: names the campaigns and says when people part-way get the new words, on the page and once saved", async () => {
    state.template = template;
    state.list = [{ _id: "t9", usedIn: ["Other"] }, { _id: "t1", usedIn: ["Buyer drip", "Sphere"] }];
    await renderEdit();
    const line = 'Used in the campaigns "Buyer drip" and "Sphere". Emails sent from now on use the new words.';
    expect(screen.getByText(line)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Template name"), { target: { value: "Open house 2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save template" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(`Template saved. ${line}`));
  });

  it("the preview signs off with the agent's own details and says when one is blank", async () => {
    state.template = { ...template, body: "<p>{{agentName}}, {{companyName}}, {{ agentPhone }}</p>" };
    state.agent = { own: true };
    const view = await renderEdit();
    const preview = screen.getByLabelText("Email preview");
    expect(preview).toHaveTextContent("Sam Agent, Sam & Co,");
    expect(preview).toHaveAccessibleDescription(
      "The contact, John Smith, is an example. The agent's name, phone, email and company are the real ones your emails carry. Updates as you type.",
    );
    // Where to add it, as the name's line says.
    expect(
      screen.getByText("Your emails have no phone number to fill in, so that spot is left blank. Add it in Personalize, take the field out, or type it in yourself."),
    ).toBeInTheDocument();
    view.unmount();
    // Both: said once, for both.
    state.template = { ...template, body: "<p>{{agentPhone}} {{agentEmail}}</p>" };
    state.agent = { own: true, agentEmail: "" };
    const both = await renderEdit();
    expect(
      screen.getByText(
        "Your emails have no phone number or email address to fill in, so those spots are left blank. Add them in Personalize, take the fields out, or type them in yourself.",
      ),
    ).toBeInTheDocument();
    both.unmount();
    // Another's details (the workspace owner's): only they can add them, in their own Personalize.
    state.agent = { own: false, agentEmail: "" };
    await renderEdit();
    expect(
      screen.getByText(
        "The workspace owner has no phone number or email address in Personalize, so those spots are left blank. They can add them there, or you can take the fields out or type them in yourself.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Your emails have no/)).toBeNull();
  });

  it("what needs doing is read first: the red lines come before the grey ones under the preview", async () => {
    state.template = { ...template, body: "<p>{{agentName}} {{agentPhone}}</p>" };
    state.agent = { agentName: "Sam & Co", nameMissing: true, own: true, mailingAddress: null };
    await renderEdit();
    const name = screen.getByText(/where your name goes/);
    const phone = screen.getByText(/^Your emails have no phone number/);
    const footer = screen.getByText(/^The two lines at the bottom/);
    expect(name.compareDocumentPosition(phone) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(phone.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows the footer every campaign email carries, and what is missing from it", async () => {
    state.template = template;
    state.agent = { mailingAddress: "1 Main St, Naples, FL" };
    const view = await renderEdit();
    const footer = "Sam & Co · 1 Main St, Naples, FLYou are getting this email because you are in Sam & Co's contacts. Unsubscribe from these emails.";
    expect(screen.getByLabelText("Email preview")).toHaveTextContent(footer);
    // Short, so it is read; with the address set, nothing about adding it.
    expect(screen.getByText("The two lines at the bottom, with your mailing address, go on every campaign email.")).toBeInTheDocument();
    expect(screen.queryByText(/add it in Settings/)).toBeNull();
    view.unmount();
    state.agent = { mailingAddress: null };
    await renderEdit();
    expect(screen.getByLabelText("Email preview")).toHaveTextContent("Sam & Co · (your mailing address goes here)");
    expect(
      screen.getByText(
        'The two lines at the bottom go on every campaign email. Campaign emails wait for your mailing address: add it in Settings, under "Mailing address for your emails".',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/This is a sample/)).toBeNull();
    expect(screen.queryByText(/no campaign email goes out without one/)).toBeNull();
  });

  it("says when the company's name stands where the agent's goes, only for an email that uses it", async () => {
    state.template = { ...template, body: "<p>{{agentName}}</p>" };
    state.agent = { agentName: "Sam & Co", nameMissing: true, own: true };
    const view = await renderEdit();
    expect(screen.getByText("The email says Sam & Co where your name goes. Add your name in Personalize, or type it in yourself.")).toBeInTheDocument();
    expect(screen.queryByText(/The agent's name, phone/)).toBeNull();
    fireEvent.change(body(), { target: { value: "<p>Hello</p>" } });
    expect(screen.queryByText(/where your name goes/)).toBeNull();
    view.unmount();
    state.agent = { agentName: "Sam & Co", nameMissing: true, own: false };
    await renderEdit();
    expect(screen.getByText("The email says Sam & Co where the workspace owner's name goes. They can add it in Personalize.")).toBeInTheDocument();
  });

  it("a name that is the workspace's own is a calm hint, and is still called one of the real ones", async () => {
    state.template = { ...template, body: "<p>{{agentName}}</p>" };
    state.agent = { agentName: "Sam & Co", nameIsWorkspace: true, own: true };
    await renderEdit();
    const hint = screen.getByText("Your name here is Sam & Co, the same as your workspace's. If that is not your name, change it in Personalize.");
    expect(hint.className).not.toMatch(/error|destructive/);
    expect(screen.getByText(/The agent's name, phone, email and company are the real ones/)).toBeInTheDocument();
  });

  it("a save that is refused never reads as saved beside the reason", async () => {
    state.template = template;
    state.failure = WRAPPED("Not now.");
    await act(async () => void render(<TemplateEditPage params={params} searchParams={Promise.resolve({ made: "1" })} />));
    expect(screen.getByText("Saved.")).toBeInTheDocument();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save template" })));
    expect(screen.getByRole("alert")).toHaveTextContent("Not now.");
    expect(screen.queryByText(/Saved/)).toBeNull();
  });

  it("just made: says it is saved and where it is, until something is changed", async () => {
    state.template = template;
    await act(async () => void render(<TemplateEditPage params={params} searchParams={Promise.resolve({ made: "1" })} />));
    expect(screen.getByText("Saved. It is in your templates, ready to choose in a campaign. You can still change it here.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Template name"), { target: { value: "Other" } });
    expect(screen.queryByText(/It is in your templates/)).toBeNull();
    expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
  });

  it("says so when the email address that goes out is the one the owner signs in with; not when the email does not use it", async () => {
    state.template = { ...template, body: "<p>{{agentEmail}}</p>" };
    state.agent = { signInEmail: true, own: true };
    const view = await renderEdit();
    expect(
      screen.getByText("The email address in it, sam@example.test, is the one you sign in with. To give out another, put it in Personalize."),
    ).toBeInTheDocument();
    view.unmount();
    state.agent = { signInEmail: true, own: false };
    const teammate = await renderEdit();
    expect(
      screen.getByText("The email address in it, sam@example.test, is the one the workspace's owner signs in with. They can put another in Personalize."),
    ).toBeInTheDocument();
    teammate.unmount();
    state.template = { ...template, body: "<p>{{agentName}}</p>" };
    await renderEdit();
    expect(screen.queryByText(/signs? in with/)).toBeNull();
  });

  it("someone who may only look is told the phone and email are filled in when it is sent, never that they are blank", async () => {
    state.template = { ...template, body: "<p>{{agentName}}: {{agentPhone}}, {{agentEmail}}</p>" };
    state.role = "assistant";
    state.agent = { agentPhone: "", agentEmail: "", withheld: { phone: true, email: true } };
    const view = await renderEdit();
    const preview = screen.getByLabelText("Email preview");
    expect(preview).toHaveTextContent("Sam Agent: (filled in when the email is sent), (filled in when the email is sent)");
    expect(preview).toHaveAccessibleDescription(
      "The contact, John Smith, is an example. The agent's name and company are the real ones these emails carry. Their phone and email are filled in when the email is sent; only people who can edit see them here.",
    );
    expect(screen.queryByText(/left blank/)).toBeNull();
    view.unmount();
    // One nobody has filled in is blank for them too, and said.
    state.agent = { agentPhone: "", agentEmail: "", withheld: { phone: false, email: true } };
    const one = await renderEdit();
    // Not the owner, and may not edit: who adds it, and nothing for them to do to the template.
    expect(screen.getByText("The workspace owner has no phone number in Personalize, so that spot is left blank. They can add it there.")).toBeInTheDocument();
    const said = (what: string) =>
      expect(screen.getByLabelText("Email preview")).toHaveAccessibleDescription(
        `The contact, John Smith, is an example. The agent's name and company are the real ones these emails carry. Their ${what} is filled in when the email is sent; only people who can edit see it here.`,
      );
    said("email");
    one.unmount();
    state.agent = { agentPhone: "", agentEmail: "", withheld: { phone: true, email: false } };
    await renderEdit();
    said("phone");
  });

  it("flags the field that cannot be filled, and previews with a sample contact", async () => {
    state.template = template;
    await renderEdit();
    expect(screen.getByLabelText("Subject")).toHaveAccessibleDescription(
      `${FIELDS} This uses {{propertyAddress}}, which cannot be filled in. Remove it or use one of: ${KNOWN}.`,
    );
    expect(body()).toHaveAccessibleDescription(described(FIELDS));
    expect(within(screen.getByLabelText("Email preview")).getByText("Hi John")).toBeInTheDocument();
    expect(screen.queryByText(/Category/)).toBeNull();
  });

  it("a save says which saved version it was made on, so one landing first makes the server refuse it", async () => {
    state.template = template;
    await renderEdit();
    fireEvent.change(screen.getByLabelText("Template name"), { target: { value: "Open house 2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save template" }));
    await waitFor(() => expect(state.calls).toHaveLength(1));
    expect(state.calls[0]).toEqual({
      name: "templates:update",
      args: { id: "t1", name: "Open house 2", subject: template.subject, body: template.body, basedOn: templateVersion(template) },
    });
  });

  it("deleted somewhere else: with nothing typed it says so, and with words typed they can be saved as a new template", async () => {
    state.template = template;
    const view = await renderEdit();
    state.template = null;
    await act(async () => view.rerender(<TemplateEditPage params={params} searchParams={fromNowhere} />));
    expect(screen.getByText("This template is not here. It may have been deleted.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to templates" })).toBeInTheDocument();
    view.unmount();
    state.template = template;
    const again = await renderEdit();
    fill("Open house", "Great meeting you", "<p>My words</p>");
    state.template = null;
    await act(async () => again.rerender(<TemplateEditPage params={params} searchParams={fromNowhere} />));
    expect(screen.getByText("This template was deleted somewhere else. What you wrote is still here: save it as a new template to keep it.")).toBeInTheDocument();
    expect(body()).toHaveValue("<p>My words</p>");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save as a new template" })));
    expect(state.calls).toEqual([
      { name: "templates:create", args: { name: "Open house", subject: "Great meeting you", body: "<p>My words</p>", workspace: "o1" } },
    ]);
    expect(state.push).toHaveBeenCalledWith("/dashboard/templates/t1?made=1");
  });

  it("a sign-in recheck does not take the form away, nor what was typed", async () => {
    state.template = template;
    const view = await renderEdit();
    fireEvent.change(body(), { target: { value: "<p>Mine</p>" } });
    state.rechecking = true;
    await act(async () => view.rerender(<TemplateEditPage params={params} searchParams={fromNowhere} />));
    expect(body()).toHaveValue("<p>Mine</p>");
    state.rechecking = false;
    await act(async () => view.rerender(<TemplateEditPage params={params} searchParams={fromNowhere} />));
    expect(body()).toHaveValue("<p>Mine</p>");
    expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
  });

  it.each([
    ["still here", template as unknown],
    ["deleted", null],
  ])("someone who may not edit any more, with words not saved and the template %s: the link back works and nothing is asked", async (_what, then) => {
    state.template = template;
    const view = await renderEdit();
    fireEvent.change(body(), { target: { value: "<p>Mine</p>" } });
    state.role = "assistant";
    state.template = then;
    await act(async () => view.rerender(<TemplateEditPage params={params} searchParams={fromNowhere} />));
    expect(screen.queryByRole("textbox")).toBeNull();
    // Shown as it is saved, not as it was typed.
    expect(screen.queryByText("Mine")).toBeNull();
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(false);
    // Not stopped on its way: before, the click was stopped and the question had nowhere to show.
    const reached = vi.fn((event: Event) => event.preventDefault());
    const link = screen.getByRole("link", { name: "Back to templates" });
    let stopped: boolean | undefined;
    link.addEventListener("click", (event) => {
      stopped = event.defaultPrevented;
      reached(event);
    });
    fireEvent.click(link);
    expect(reached).toHaveBeenCalled();
    expect(stopped).toBe(false);
  });

  it("words typed while a save is on its way stay here, not saved yet; taking them back by hand does not leave the page", async () => {
    state.template = template;
    const view = await renderEdit();
    let answer!: () => void;
    state.wait = new Promise<void>((resolve) => (answer = resolve));
    // One the server takes: the field that cannot be filled in is out.
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Great meeting you" } });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save template" })));
    fireEvent.change(body(), { target: { value: "<p>Hi {{firstName}}, more</p>" } });
    state.template = { ...template, subject: "Great meeting you" };
    await act(async () => view.rerender(<TemplateEditPage params={params} searchParams={fromNowhere} />));
    await act(async () => answer());
    state.wait = null;
    expect(toast.success).toHaveBeenCalledWith("Template saved. What you changed since is not saved yet.");
    expect(body()).toHaveValue("<p>Hi {{firstName}}, more</p>");
    expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
    expect(screen.queryByText(/saved somewhere else/)).toBeNull();
    fireEvent.change(body(), { target: { value: template.body } });
    expect(screen.getByText("Saved.")).toBeInTheDocument();
    expect(state.push).not.toHaveBeenCalled();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save template" })));
    expect(state.push).toHaveBeenCalledWith("/dashboard/templates");
  });

  it("the server's refusal of a save made on an older version is shown, and what was typed stays", async () => {
    state.template = template;
    state.failure = WRAPPED(TEMPLATE_CHANGED_WHILE_SAVING);
    await renderEdit();
    fireEvent.change(screen.getByLabelText("Template name"), { target: { value: "Mine" } });
    fireEvent.click(screen.getByRole("button", { name: "Save template" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(TEMPLATE_CHANGED_WHILE_SAVING);
    expect(screen.getByLabelText("Template name")).toHaveValue("Mine");
  });

  it("shows a refused save plainly", async () => {
    state.template = template;
    state.failure = WRAPPED("This uses {{propertyAddress}}, which cannot be filled in.");
    await renderEdit();
    fireEvent.click(screen.getByRole("button", { name: "Save template" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This uses {{propertyAddress}}, which cannot be filled in.");
  });

  it("a save made elsewhere is shown when nothing was changed here, and is said, not written over, when something was", async () => {
    state.template = template;
    const view = await renderEdit();
    state.template = { ...template, name: "Open house (new)" };
    view.rerender(<TemplateEditPage params={params} searchParams={fromNowhere} />);
    expect(screen.getByLabelText("Template name")).toHaveValue("Open house (new)");
    fireEvent.change(screen.getByLabelText("Template name"), { target: { value: "Mine" } });
    state.template = { ...template, name: "Theirs" };
    view.rerender(<TemplateEditPage params={params} searchParams={fromNowhere} />);
    expect(screen.getByText("This template was saved somewhere else since you opened it. Saving here replaces that version with yours.")).toBeInTheDocument();
    expect(screen.getByLabelText("Template name")).toHaveValue("Mine");
    expect(screen.getByRole("button", { name: "Save mine over it" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show the saved version instead" }));
    expect(screen.getByLabelText("Template name")).toHaveValue("Theirs");
    expect(screen.getByRole("button", { name: "Save template" })).toBeInTheDocument();
  });

  it("the email box itself shows the version saved elsewhere, so the next keystroke and save keep it", async () => {
    state.template = template;
    const view = await renderEdit();
    state.template = { ...template, body: "<p>New body from the other tab</p>" };
    view.rerender(<TemplateEditPage params={params} searchParams={fromNowhere} />);
    expect(body()).toHaveValue("<p>New body from the other tab</p>");
    fireEvent.change(body(), { target: { value: "<p>New body from the other tab, more</p>" } });
    fireEvent.click(screen.getByRole("button", { name: "Save template" }));
    await waitFor(() => expect(state.calls).toHaveLength(1));
    expect(state.calls[0].args).toMatchObject({ body: "<p>New body from the other tab, more</p>" });
  });

  it("Show the saved version instead puts the saved email in the box, not only in the preview", async () => {
    state.template = template;
    const view = await renderEdit();
    fireEvent.change(body(), { target: { value: "<p>Mine</p>" } });
    state.template = { ...template, body: "<p>Theirs</p>" };
    view.rerender(<TemplateEditPage params={params} searchParams={fromNowhere} />);
    expect(body()).toHaveValue("<p>Mine</p>");
    fireEvent.click(screen.getByRole("button", { name: "Show the saved version instead" }));
    expect(body()).toHaveValue("<p>Theirs</p>");
    expect(within(screen.getByLabelText("Email preview")).getByText("Theirs")).toBeInTheDocument();
    expect(screen.queryByText("Not saved yet.")).toBeNull();
  });

  it("someone who may not edit sees the template and its preview, read only", async () => {
    state.template = template;
    state.role = "assistant";
    await renderEdit();
    expect(screen.getByRole("heading", { name: "Open house" })).toBeInTheDocument();
    expect(screen.getByLabelText("Email preview")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /Save/ })).toBeNull();
  });
});

describe("a template while another workspace is open in another tab", () => {
  const TYPED =
    "Another workspace is open now, so this template cannot be saved here. What you wrote is still here. In the tab where you changed workspace, go back to the one you wrote this in: saving then comes on again by itself.";
  const UNTYPED =
    "Another workspace is open now, so nothing can be saved here. In the tab where you changed workspace, go back to the one you opened this in: it all comes on again by itself.";
  const template = { _id: "t1", name: "Open house", subject: "Hi {{firstName}}", body: "<p>Call {{agentName}} at {{companyName}}</p>" };
  /** Typed in while it is open: the preview signs it with whichever agent it holds. */
  const MINE = "<p>Mine. Call {{agentName}} at {{companyName}}</p>";
  const MINE_SEEN = "Mine. Call Sam Agent at Sam & Co";
  const params = Promise.resolve({ id: "t1" });
  const page = () => <TemplateEditPage params={params} searchParams={fromNowhere} />;
  const openIt = async () => {
    state.template = template;
    state.list = [{ _id: "t1", usedIn: ["Buyer drip"] }];
    let view!: ReturnType<typeof render>;
    await act(async () => void (view = render(page())));
    return { again: () => act(async () => view.rerender(page())) };
  };

  it("the page holds still as its own workspace had it: nothing of the other one shows, nothing can be saved, and back again it can", async () => {
    const { again } = await openIt();
    fireEvent.change(body(), { target: { value: MINE } });
    state.org = "o2";
    await again();
    expect(screen.getByText(TYPED)).toHaveAttribute("role", "status");
    expect(screen.queryByText(/deleted/)).toBeNull();
    expect(body()).toHaveValue(MINE);
    // This workspace's campaigns and agent, not the other one's; neither is asked for meanwhile.
    expect(screen.getByText(/Used in the campaign "Buyer drip"/)).toBeInTheDocument();
    expect(screen.queryByText(/Their drip|Tess Theirs|Their Co/)).toBeNull();
    expect(document.body.textContent).toContain(MINE_SEEN);
    const last = (name: string) => state.asked.filter((one) => one.name === name).at(-1)?.args;
    expect([last("templates:list"), last("templates:previewAgent")]).toEqual(["skip", "skip"]);
    const save = screen.getByRole("button", { name: "Save template" });
    expect(save).toBeDisabled();
    expect(save).toHaveAccessibleDescription(TYPED);
    await act(async () => void fireEvent.submit(save.closest("form")!));
    expect(state.calls).toEqual([]);
    state.org = "o1";
    await again();
    expect(screen.queryByText(TYPED)).toBeNull();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save template" })));
    expect(state.calls).toEqual([{ name: "templates:update", args: expect.objectContaining({ id: "t1", body: MINE }) }]);
  });

  it("with nothing typed it says another workspace is open, not that it may have been deleted; coming back, it never reads as deleted while it loads", async () => {
    const { again } = await openIt();
    state.org = "o2";
    await again();
    expect(screen.getByText(UNTYPED)).toBeInTheDocument();
    expect(screen.queryByText(/deleted/)).toBeNull();
    expect(screen.getByRole("button", { name: "Save template" })).toBeDisabled();
    // Back, with its answer still on the way.
    Object.assign(state, { org: "o1", template: undefined });
    await again();
    expect(screen.queryByText(/deleted/)).toBeNull();
    expect(screen.getByLabelText("Template name")).toHaveValue("Open house");
    state.template = template;
    await again();
    expect(screen.getByRole("button", { name: "Save template" })).toBeEnabled();
  });

  it("a new one refused because another workspace is open now: its words are said, and what was typed stays", async () => {
    state.failure = Object.assign(
      new ConvexError({ code: "other_workspace", message: "Another workspace is open now, so this was not saved. What you wrote is still here." }),
      { message: "Server Error" },
    );
    await renderNew();
    fill("Welcome", "Hi", "<p>Hello</p>");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Create template" })));
    expect(screen.getByRole("alert")).toHaveTextContent("Another workspace is open now, so this was not saved. What you wrote is still here.");
    expect(body()).toHaveValue("<p>Hello</p>");
    expect(state.calls[0].args).toMatchObject({ workspace: "o1" });
    expect(state.push).not.toHaveBeenCalled();
  });

  it("the preview without the hold asks for the agent and signs with them, as it always has", () => {
    for (const held of [undefined, false]) {
      state.asked = [];
      const { container, unmount } = render(
        <TemplatePreview subject="Hi {{firstName}}" body="<p>Call {{agentName}} at {{companyName}}</p>" live {...(held === undefined ? {} : { held })} />,
      );
      expect(state.asked.filter((one) => one.name === "templates:previewAgent").map((one) => one.args)).toEqual([{}]);
      expect(container.textContent).toContain("Call Sam Agent at Sam & Co");
      unmount();
    }
  });

  it("coming back, the workspace answering before the template does: it holds on until the template's own answer, so nothing of the other one shows and nothing is made", async () => {
    const { again } = await openIt();
    fireEvent.change(body(), { target: { value: MINE } });
    state.org = "o2";
    await again();
    Object.assign(state, { org: "o1", backPending: true });
    await again();
    expect(screen.queryByText(/deleted/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Save as a new template" })).toBeNull();
    expect(screen.queryByText(/Their drip|Tess Theirs|Their Co/)).toBeNull();
    expect(document.body.textContent).toContain(MINE_SEEN);
    await act(async () => void fireEvent.submit(body().closest("form")!));
    expect(state.calls).toEqual([]);
    state.backPending = false;
    await again();
    expect(screen.getByRole("button", { name: "Save template" })).toBeEnabled();
    expect(body()).toHaveValue(MINE);
    expect(screen.getByText(/Used in the campaign "Buyer drip"/)).toBeInTheDocument();
  });

  it("going away, the template answering before the workspace does, nothing typed: the words say not here meanwhile, there is no form to save, and back again it is all there", async () => {
    const { again } = await openIt();
    state.early = true;
    await again();
    Object.assign(state, { org: "o2", early: false });
    await again();
    // The case accepted: the other workspace's "not found" came first, so the words are wrong while it lasts.
    expect(screen.getByText("This template is not here. It may have been deleted.")).toBeInTheDocument();
    expect(document.querySelector("form")).toBeNull();
    expect(state.calls).toEqual([]);
    state.org = "o1";
    await again();
    expect(screen.queryByText(/deleted/)).toBeNull();
    expect(screen.getByLabelText("Template name")).toHaveValue("Open house");
    expect(screen.getByRole("button", { name: "Save template" })).toBeEnabled();
    expect(document.body.textContent).toContain("Call Sam Agent at Sam & Co");
  });

  it("going away, the template answering before the workspace does, words typed: the preview signs with the other workspace's agent for the whole hold, nothing can be made, and back again it is all this one's", async () => {
    const { again } = await openIt();
    fireEvent.change(body(), { target: { value: MINE } });
    state.early = true;
    await again();
    Object.assign(state, { org: "o2", early: false });
    await again();
    // The case accepted, and not words only: the preview had the other workspace's agent before the hold began.
    expect(document.body.textContent).toContain("Mine. Call Tess Theirs at Their Co");
    const asNew = screen.getByRole("button", { name: "Save as a new template" });
    expect(asNew).toBeDisabled();
    await act(async () => void fireEvent.submit(asNew.closest("form")!));
    expect(state.calls).toEqual([]);
    state.org = "o1";
    await again();
    expect(screen.queryByText(/deleted/)).toBeNull();
    expect(body()).toHaveValue(MINE);
    expect(document.body.textContent).toContain(MINE_SEEN);
    expect(screen.queryByText(/Tess Theirs|Their Co/)).toBeNull();
    expect(screen.getByRole("button", { name: "Save template" })).toBeEnabled();
  });

  it("another workspace opened before the template first came: it says so, not that it is still loading", async () => {
    // Opened in this workspace, the template still on its way.
    let view!: ReturnType<typeof render>;
    await act(async () => void (view = render(page())));
    expect(screen.getByText("Loading the template…")).toBeInTheDocument();
    state.org = "o2";
    await act(async () => view.rerender(page()));
    expect(screen.queryByText("Loading the template…")).toBeNull();
    expect(
      screen.getByText(
        "Another workspace is open now, so this template cannot be shown here. In the tab where you changed workspace, go back to the one you opened this in: it shows again by itself.",
      ),
    ).toHaveAttribute("role", "status");
    Object.assign(state, { org: "o1", template });
    await act(async () => view.rerender(page()));
    expect(screen.getByLabelText("Template name")).toHaveValue("Open house");
    expect(screen.getByRole("button", { name: "Save template" })).toBeEnabled();
  });

  it("one just made, its page not come yet, when another workspace opens: the button does not say Creating all the while", async () => {
    const view = await renderNew();
    fill("Welcome", "Hi", "<p>Hello</p>");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Create template" })));
    expect(screen.getByRole("button", { name: "Creating…" })).toBeDisabled();
    state.org = "o2";
    await act(async () => view.rerender(<NewTemplatePage searchParams={fromNowhere} />));
    expect(screen.queryByRole("button", { name: "Creating…" })).toBeNull();
    const button = screen.getByRole("button", { name: /template/ });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(/^Another workspace is open now/);
  });
});

describe("a template's save, kept true", () => {
  const template = { _id: "t1", name: "Open house", subject: "Hi", body: "<p>Hello</p>" };
  const params = Promise.resolve({ id: "t1" });

  it("typed and taken back while the save is on its way: it does not say something is not saved, and goes on", async () => {
    state.template = template;
    await act(async () => void render(<TemplateEditPage params={params} searchParams={fromNowhere} />));
    let answer!: () => void;
    state.wait = new Promise<void>((resolve) => (answer = resolve));
    fireEvent.change(screen.getByLabelText("Template name"), { target: { value: "Open house 2" } });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save template" })));
    fireEvent.change(body(), { target: { value: "<p>Hello, more</p>" } });
    fireEvent.change(body(), { target: { value: "<p>Hello</p>" } });
    await act(async () => answer());
    expect(toast.success).toHaveBeenCalledWith("Template saved");
    expect(state.push).toHaveBeenCalledWith("/dashboard/templates");
  });

  it("made, and its page coming: the button keeps saying Creating, never Saving", async () => {
    const view = await renderNew();
    fill("Welcome", "Hi", "<p>Hello</p>");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Create template" })));
    expect(screen.getByRole("button", { name: "Creating…" })).toBeDisabled();
    state.template = { _id: "t1", name: "Welcome", subject: "Hi", body: "<p>Hello</p>" };
    await act(async () => view.rerender(<NewTemplatePage searchParams={fromNowhere} />));
    expect(screen.getByRole("button", { name: "Creating…" })).toBeDisabled();
  });
});

describe("the templates list", () => {
  const rows = [
    { _id: "t2", name: "Spare", subject: "Hi", usedIn: [] },
    { _id: "t1", name: "Welcome", subject: "Hi {{firstName}}", usedIn: ["Buyer drip", "Seller drip", "Sphere", "Past clients"] },
  ];

  it("says it is loading, then lists each template with where it is used, and no categories", () => {
    const { rerender } = render(<TemplatesPage />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading your templates…");
    state.list = rows;
    rerender(<TemplatesPage />);
    const cards = within(screen.getByRole("list", { name: "Templates" })).getAllByRole("listitem");
    expect(cards.map((card) => within(card).getByRole("heading").textContent)).toEqual(["Spare", "Welcome"]);
    expect(within(cards[0]).getByText("Not in any campaign yet")).toBeInTheDocument();
    expect(within(cards[1]).getByText("Used in: Buyer drip, Seller drip and 2 more")).toBeInTheDocument();
    expect(screen.getByText(CAMPAIGN_SAID)).toBeInTheDocument();
    expect(screen.queryByText(/steps of a campaign/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^(All|Drip|Newsletter|Alert|General)$/ })).toBeNull();
  });

  it("a click on a template's name opens it: one link over the whole card, with Delete still reachable above it", () => {
    state.list = rows;
    render(<TemplatesPage />);
    const cards = within(screen.getByRole("list", { name: "Templates" })).getAllByRole("listitem");
    for (const [card, name] of [[cards[0], "Spare"], [cards[1], "Welcome"]] as const) {
      // One stop for the keyboard; its name holds the word seen on it.
      const links = within(card).getAllByRole("link");
      expect(links).toHaveLength(1);
      expect(links[0]).toHaveAccessibleName(`Edit ${name}`);
      expect(links[0]).toHaveTextContent("Edit");
      expect(links[0]).toHaveAttribute("href", `/dashboard/templates/${name === "Spare" ? "t2" : "t1"}`);
      // Its clickable area covers the card (the name included), and the card shows where the keyboard is.
      expect(card.className).toMatch(/(^| )relative( |$)/);
      expect(links[0].className).toMatch(/after:absolute/);
      expect(links[0].className).toMatch(/after:inset-0/);
      // Only while the link has the keyboard: Delete has its own ring.
      expect(card.className).toMatch(/has-\[a:focus-visible\]:ring-2/);
      expect(card.className).not.toMatch(/focus-within:/);
      // Delete sits above it, for the mouse, and stays a button of its own for the keyboard.
      const remove = within(card).getByRole("button", { name: `Delete ${name}` });
      expect(remove.className).toMatch(/(^| )relative( |$)/);
      expect(remove.className).toMatch(/(^| )z-10( |$)/);
    }
  });

  it("a subject's fields are shown in plain words, not as typed and not as an example person", () => {
    state.list = [{ _id: "t9", name: "Note", subject: "{{firstName}}, a note from {{ companyName }} {{shoeSize}}", usedIn: [] }];
    render(<TemplatesPage />);
    expect(screen.getByText("[First name], a note from [Your company] {{shoeSize}}")).toBeInTheDocument();
    expect(screen.queryByText(/John/)).toBeNull();
  });

  it("with none: a true empty state", () => {
    state.list = [];
    render(<TemplatesPage />);
    expect(screen.getByText("No templates yet")).toBeInTheDocument();
    expect(screen.getByText("Write your first one with New template.")).toBeInTheDocument();
  });

  it("delete asks first; Cancel deletes nothing; Delete does", async () => {
    state.list = rows;
    render(<TemplatesPage />);
    fireEvent.click(screen.getByRole("button", { name: "Delete Spare" }));
    expect(screen.getByRole("alertdialog", { name: "Delete “Spare”?" })).toHaveTextContent("This cannot be undone.");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(state.calls).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Delete Spare" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "templates:remove", args: { id: "t2" } }]));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Deleted "Spare"'));
  });

  it("one used in a campaign says why it cannot be deleted before anyone tries, and offers no Delete", () => {
    state.list = rows;
    render(<TemplatesPage />);
    fireEvent.click(screen.getByRole("button", { name: "Delete Welcome" }));
    const dialog = screen.getByRole("alertdialog", { name: "“Welcome” cannot be deleted" });
    expect(dialog).toHaveTextContent(
      'It is used in the campaigns "Buyer drip", "Seller drip" and 2 more. Choose another template there first, then delete it.',
    );
    expect(within(dialog).queryByRole("button", { name: "Delete" })).toBeNull();
    expect(state.calls).toEqual([]);
  });

  it("at the most templates there can be, New template is off and says why", () => {
    state.list = rows;
    state.full = true;
    render(<TemplatesPage />);
    expect(screen.queryByRole("link", { name: /New template/ })).toBeNull();
    const button = screen.getByRole("button", { name: "New template" });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription("You have 100 templates, the most there can be. Delete one you no longer use to add another.");
  });

  it("with more campaigns than were looked at, each card says it may be used in more", () => {
    state.list = rows;
    state.complete = false;
    render(<TemplatesPage />);
    const cards = within(screen.getByRole("list", { name: "Templates" })).getAllByRole("listitem");
    expect(within(cards[0]).getByText("Not used in your first 500 campaigns; it may be used in a later one")).toBeInTheDocument();
    expect(within(cards[1]).getByText("Used in: Buyer drip, Seller drip and at least 2 more")).toBeInTheDocument();
  });

  it("with a few names and more campaigns than were looked at: the names, and possibly more", () => {
    state.list = [{ _id: "t3", name: "Few", subject: "Hi", usedIn: ["Buyer drip", "Sphere"] }];
    state.complete = false;
    render(<TemplatesPage />);
    expect(screen.getByText("Used in: Buyer drip and Sphere, and possibly more")).toBeInTheDocument();
  });

  it("past the most there can be (older data): says only the newest are shown, and the full line gives no wrong number", () => {
    state.list = rows;
    state.full = true;
    state.more = true;
    render(<TemplatesPage />);
    expect(screen.getByText("Only your newest 100 templates are shown here. Delete ones you no longer use to see the older ones.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New template" })).toHaveAccessibleDescription(
      "You have more templates than there can be now. Delete ones you no longer use to add another.",
    );
  });

  it("someone who may not edit can open each template but not add or delete", () => {
    state.list = rows;
    state.role = "assistant";
    render(<TemplatesPage />);
    expect(screen.getByText("Only people who can edit can change templates.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /New template/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Delete/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Open Welcome" })).toHaveAttribute("href", "/dashboard/templates/t1");
  });
});

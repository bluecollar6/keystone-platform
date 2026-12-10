import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import TemplatesPage from "@/app/(dashboard)/dashboard/templates/page";
import NewTemplatePage from "@/app/(dashboard)/dashboard/templates/new/page";
import TemplateEditPage from "@/app/(dashboard)/dashboard/templates/[id]/page";
import { TEMPLATE_CHANGED_WHILE_SAVING, templateVersion } from "../../convex/lib/templateText";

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
  failure: null as Error | null,
  calls: [] as Array<{ name: string; args: unknown }>,
  push: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "member" } }) }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    return async (args: unknown) => {
      state.calls.push({ name, args });
      if (state.failure) throw state.failure;
      return "t1";
    };
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "someone else" };
    if (name === "users:getCurrent") return { role: state.role };
    if (name === "templates:list") return state.list === undefined ? undefined : { templates: state.list, full: state.full, more: state.more, usedInComplete: state.complete };
    return state.template;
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
  state.calls = [];
  state.template = undefined;
  state.list = undefined;
  state.full = false;
  state.more = false;
  state.complete = true;
  state.role = "owner";
});

const body = () => screen.getByRole("textbox", { name: "Email" });
const fill = (name: string, subject: string, html: string) => {
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: name } });
  fireEvent.change(screen.getByLabelText("Subject"), { target: { value: subject } });
  fireEvent.change(body(), { target: { value: html } });
};

describe("new template", () => {
  it("names every box, lists the fields that can be used, and has no placeholder text", () => {
    const { container } = render(<NewTemplatePage />);
    expect(screen.getByLabelText("Name")).toHaveAccessibleDescription("For example: Open house follow-up. Only you and your team see it.");
    expect(screen.getByLabelText("Subject")).toHaveAccessibleDescription(described(`You can use: ${KNOWN}`));
    expect(body()).toHaveAccessibleDescription(described(`You can use: ${KNOWN}`));
    expect(container.querySelectorAll("[placeholder]")).toHaveLength(0);
    // No categories anywhere.
    expect(screen.queryByText(/Category|Drip|Newsletter|Alert/)).toBeNull();
  });

  it("says under the box, as they type, when a field cannot be filled in", () => {
    render(<NewTemplatePage />);
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "At {{propertyAddress}}" } });
    const message = `This uses {{propertyAddress}}, which cannot be filled in. Remove it or use one of: ${KNOWN}.`;
    expect(screen.getByLabelText("Subject")).toHaveAccessibleDescription(`You can use: ${KNOWN} ${message}`);
    expect(screen.getByText(message)).toHaveAttribute("role", "status");
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Hi {{firstName}}" } });
    expect(screen.queryByText(message)).toBeNull();
  });

  it("says what is missing under each box and sends nothing; a good one is created without a category", async () => {
    render(<NewTemplatePage />);
    fill("  ", "", "<p> </p>");
    fireEvent.click(screen.getByRole("button", { name: "Create template" }));
    expect(screen.getByLabelText("Name")).toHaveAccessibleDescription(/Give the template a name\.$/);
    expect(screen.getByLabelText("Subject")).toHaveAccessibleDescription(/Write the subject line\.$/);
    expect(body()).toHaveAccessibleDescription(/Write the email\.$/);
    expect(state.calls).toEqual([]);
    fill("Welcome", "Hi {{firstName}}", "<p>Hello</p>");
    fireEvent.click(screen.getByRole("button", { name: "Create template" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "templates:create", args: { name: "Welcome", subject: "Hi {{firstName}}", body: "<p>Hello</p>" } }]));
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/templates/t1"));
  });

  it("shows the server's refusal plainly", async () => {
    state.failure = WRAPPED("This uses {{city}}, which cannot be filled in.");
    render(<NewTemplatePage />);
    fill("Welcome", "Hi", "<p>Hi</p>");
    fireEvent.click(screen.getByRole("button", { name: "Create template" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/^This uses \{\{city\}\}, which cannot be filled in\.$/);
  });

  it("leaving with something typed asks first; Stay keeps it, Leave goes", async () => {
    render(<NewTemplatePage />);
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
    expect(screen.getByLabelText("Name")).toHaveValue("Welcome");
    fireEvent.click(screen.getByRole("link", { name: "Back to templates" }));
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(state.push).toHaveBeenCalledWith("/dashboard/templates");
  });

  it("someone who may not edit is told so, with no boxes", () => {
    state.role = "assistant";
    render(<NewTemplatePage />);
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
      view = render(<TemplateEditPage params={params} />);
    });
    return view!;
  };

  it("flags the field that cannot be filled, and previews with a sample contact", async () => {
    state.template = template;
    await renderEdit();
    expect(screen.getByLabelText("Subject")).toHaveAccessibleDescription(
      `You can use: ${KNOWN} This uses {{propertyAddress}}, which cannot be filled in. Remove it or use one of: ${KNOWN}.`,
    );
    expect(body()).toHaveAccessibleDescription(described(`You can use: ${KNOWN}`));
    expect(within(screen.getByLabelText("Email preview")).getByText("Hi John")).toBeInTheDocument();
    expect(screen.queryByText(/Category/)).toBeNull();
  });

  it("a save says which saved version it was made on, so one landing first makes the server refuse it", async () => {
    state.template = template;
    await renderEdit();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Open house 2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save template" }));
    await waitFor(() => expect(state.calls).toHaveLength(1));
    expect(state.calls[0]).toEqual({
      name: "templates:update",
      args: { id: "t1", name: "Open house 2", subject: template.subject, body: template.body, basedOn: templateVersion(template) },
    });
  });

  it("the server's refusal of a save made on an older version is shown, and what was typed stays", async () => {
    state.template = template;
    state.failure = WRAPPED(TEMPLATE_CHANGED_WHILE_SAVING);
    await renderEdit();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Mine" } });
    fireEvent.click(screen.getByRole("button", { name: "Save template" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(TEMPLATE_CHANGED_WHILE_SAVING);
    expect(screen.getByLabelText("Name")).toHaveValue("Mine");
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
    view.rerender(<TemplateEditPage params={params} />);
    expect(screen.getByLabelText("Name")).toHaveValue("Open house (new)");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Mine" } });
    state.template = { ...template, name: "Theirs" };
    view.rerender(<TemplateEditPage params={params} />);
    expect(screen.getByText("This template was saved somewhere else since you opened it. Saving here replaces that version with yours.")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Mine");
    expect(screen.getByRole("button", { name: "Save mine over it" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show the saved version instead" }));
    expect(screen.getByLabelText("Name")).toHaveValue("Theirs");
    expect(screen.getByRole("button", { name: "Save template" })).toBeInTheDocument();
  });

  it("the email box itself shows the version saved elsewhere, so the next keystroke and save keep it", async () => {
    state.template = template;
    const view = await renderEdit();
    state.template = { ...template, body: "<p>New body from the other tab</p>" };
    view.rerender(<TemplateEditPage params={params} />);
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
    view.rerender(<TemplateEditPage params={params} />);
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
    expect(within(cards[0]).getByText("Not used in a campaign")).toBeInTheDocument();
    expect(within(cards[1]).getByText("Used in: Buyer drip, Seller drip and 2 more")).toBeInTheDocument();
    expect(screen.getByText("Emails you write once and reuse as the steps of a campaign.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^(All|Drip|Newsletter|Alert|General)$/ })).toBeNull();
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

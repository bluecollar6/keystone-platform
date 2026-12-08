import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import NewTemplatePage from "@/app/(dashboard)/dashboard/templates/new/page";
import TemplateEditPage from "@/app/(dashboard)/dashboard/templates/[id]/page";

const KNOWN = "{{firstName}}, {{lastName}}, {{spouseName}}, {{agentName}}, {{agentPhone}}, {{agentEmail}}, {{companyName}}";
const WRAPPED = (message: string) =>
  new Error(`[CONVEX M(templates:x)] [Request ID: 1] Server Error\nUncaught Error: ${message}\n    at handler (../convex/templates.ts:1:1)`);

/** The description, allowing the space an empty "cannot be filled in" line leaves at the end. */
const described = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`);

const state = vi.hoisted(() => ({
  template: undefined as unknown,
  failure: null as Error | null,
  calls: [] as Array<{ name: string; args: unknown }>,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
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
vi.mock("@/hooks/use-authed-query", () => ({ useAuthedQuery: () => state.template }));
// The rich text editor stands in as a plain box, named and described as the real one is.
vi.mock("@/components/shared/rich-text-editor", () => ({
  RichTextEditor: (props: { content: string; onChange: (html: string) => void; ariaLabelledBy?: string; ariaDescribedBy?: string }) => (
    <textarea
      value={props.content}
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
});

describe("new template", () => {
  it("names every box, lists the fields that can be used, and has no placeholder text", () => {
    const { container } = render(<NewTemplatePage />);
    expect(screen.getByLabelText("Name")).toHaveAccessibleDescription("For example: Open house follow-up");
    expect(screen.getByLabelText("Subject")).toHaveAccessibleDescription(described(`You can use: ${KNOWN}`));
    expect(screen.getByRole("textbox", { name: "Body" })).toHaveAccessibleDescription(described(`You can use: ${KNOWN}`));
    expect(container.querySelectorAll("[placeholder]")).toHaveLength(0);
  });

  it("says under the box, as they type, when a field cannot be filled in", () => {
    render(<NewTemplatePage />);
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "At {{propertyAddress}}" } });
    const message = `This uses {{propertyAddress}}, which cannot be filled in. Remove it or use one of: ${KNOWN}.`;
    expect(screen.getByLabelText("Subject")).toHaveAccessibleDescription(`You can use: ${KNOWN} ${message}`);
    expect(screen.getByText(message)).toHaveAttribute("role", "status");
    fireEvent.change(screen.getByRole("textbox", { name: "Body" }), { target: { value: "<p>{{city}}</p>" } });
    expect(screen.getByRole("textbox", { name: "Body" })).toHaveAccessibleDescription(
      `You can use: ${KNOWN} This uses {{city}}, which cannot be filled in. Remove it or use one of: ${KNOWN}.`,
    );
    // Fixed: the message goes.
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Hi {{firstName}}" } });
    expect(screen.queryByText(message)).toBeNull();
  });

  it("shows the server's refusal plainly", async () => {
    state.failure = WRAPPED("This uses {{city}}, which cannot be filled in.");
    render(<NewTemplatePage />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Welcome" } });
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Hi" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Body" }), { target: { value: "<p>Hi</p>" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Template" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/^This uses \{\{city\}\}, which cannot be filled in\.$/);
  });
});

describe("edit template", () => {
  const template = {
    _id: "t1", name: "Open house", subject: "Great Meeting You at {{propertyAddress}}!", body: "<p>Hi {{firstName}}</p>",
    category: "drip", variables: ["firstName", "propertyAddress", "agentName"],
  };
  const renderEdit = async () => {
    await act(async () => {
      render(<TemplateEditPage params={Promise.resolve({ id: "t1" })} />);
    });
  };

  it("lists the fields that can be filled, not the template's own stored list, and flags the one that cannot", async () => {
    state.template = template;
    await renderEdit();
    const available = screen.getByText("Available Variables").parentElement as HTMLElement;
    expect(available).toHaveTextContent(KNOWN.replaceAll(", ", ""));
    expect(available).not.toHaveTextContent("propertyAddress");
    expect(screen.getByLabelText("Email Subject")).toHaveAccessibleDescription(
      `You can use: ${KNOWN} This uses {{propertyAddress}}, which cannot be filled in. Remove it or use one of: ${KNOWN}.`,
    );
    expect(screen.getByRole("textbox", { name: "Body" })).toHaveAccessibleDescription(described(`You can use: ${KNOWN}`));
  });

  it("shows a refused save plainly", async () => {
    state.template = template;
    state.failure = WRAPPED("This uses {{propertyAddress}}, which cannot be filled in.");
    await renderEdit();
    fireEvent.click(screen.getByRole("button", { name: /Save Template/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("This uses {{propertyAddress}}, which cannot be filled in."));
  });
});

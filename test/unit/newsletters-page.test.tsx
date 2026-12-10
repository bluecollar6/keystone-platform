import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import NewslettersPage from "@/app/(dashboard)/dashboard/newsletters/page";

const state = vi.hoisted(() => ({
  newsletters: [] as unknown[],
  // The form's count, by the chosen filter; undefined while it loads.
  count: ((args: { recipientFilter: string; recipientTags?: string[] }) =>
    args.recipientFilter === "tags" ? { count: 12, more: false } : { count: 7, more: false }) as
    | ((args: { recipientFilter: string; recipientTags?: string[] }) => { count: number; more: boolean } | undefined),
  countSubscriptions: [] as unknown[],
  calls: [] as Array<{ name: string; args: unknown }>,
  results: {} as Record<string, unknown>,
  failures: {} as Record<string, string>,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    return async (args: unknown) => {
      state.calls.push({ name, args });
      if (state.failures[name]) throw new Error(state.failures[name]);
      return state.results[name] ?? null;
    };
  },
  useConvex: () => ({
    query: async (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
      const name = getFunctionName(ref);
      state.calls.push({ name, args });
      return state.results[name] ?? null;
    },
  }),
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args?: unknown) => {
    const name = getFunctionName(ref);
    if (name === "newsletters:list") return state.newsletters;
    if (name === "newsletters:getRecipientCount") {
      state.countSubscriptions.push(args);
      return args === "skip" ? undefined : state.count(args as { recipientFilter: string });
    }
    return undefined;
  },
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.calls = [];
  state.results = {};
  state.failures = {};
  state.countSubscriptions = [];
  state.count = (args) => (args.recipientFilter === "tags" ? { count: 12, more: false } : { count: 7, more: false });
});

const base = { name: "March", subject: "March update", body: "<p>Hi</p>", recipientFilter: "all", createdAt: 1 };
const stats = (sent: number) => ({ sent, opens: 0, clicks: 0, bounces: 0 });

it("says how far a send has got, and what happened when it stopped part-way or sent nothing", () => {
  state.newsletters = [
    { ...base, _id: "n1", status: "sending", recipientCount: 2000, stats: stats(150) },
    { ...base, _id: "n2", status: "sent", recipientCount: 60, stats: stats(50), stoppedEarly: true, sentAt: 5 },
    { ...base, _id: "n3", status: "failed", failedReason: "not_sent", recipientCount: 10, stats: stats(0) },
    { ...base, _id: "n4", status: "failed", failedReason: "no_recipients", recipientCount: 0 },
  ];
  render(<NewslettersPage />);
  expect(screen.getByText("Sending: 150 of 2000.")).toHaveAttribute("role", "status");
  expect(screen.getByText("50 of 60 were sent. The rest were not sent.")).toBeInTheDocument();
  expect(screen.getByText("Nothing was sent.")).toBeInTheDocument();
  expect(
    screen.getByText("Nothing was sent: no one chosen can get it (no email address, asked to stop, or their address bounced)."),
  ).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "Edit and try again" })).toHaveLength(2);
});

it("says why nothing was sent when the unsubscribe link or the mailing address is missing", () => {
  state.newsletters = [
    { ...base, _id: "n5", status: "failed", failedReason: "link_not_set_up", recipientCount: 10 },
    { ...base, _id: "n6", status: "failed", failedReason: "no_mailing_address", recipientCount: 10 },
  ];
  render(<NewslettersPage />);
  expect(
    screen.getByText("Nothing was sent: the unsubscribe link every email must carry is not set up on the server yet."),
  ).toBeInTheDocument();
  expect(
    screen.getByText("Nothing was sent: add your mailing address in Settings → Mailing address for your emails first."),
  ).toBeInTheDocument();
});

it("says plainly when there were too many stop records to check", () => {
  state.newsletters = [{ ...base, _id: "n7", status: "failed", failedReason: "too_many_stops", recipientCount: 10 }];
  render(<NewslettersPage />);
  expect(screen.getByText("This workspace has too many stop records to check in one go. Nothing was sent.")).toBeInTheDocument();
});

it("says plainly when the email service is not set up", () => {
  state.newsletters = [{ ...base, _id: "n9", status: "failed", failedReason: "email_not_set_up", recipientCount: 10 }];
  render(<NewslettersPage />);
  expect(screen.getByText("The email service is not set up on the server, so nothing was sent.")).toBeInTheDocument();
});

it("says plainly when our own web address is not set up", () => {
  state.newsletters = [{ ...base, _id: "n10", status: "failed", failedReason: "web_address_not_set_up", recipientCount: 10 }];
  render(<NewslettersPage />);
  expect(screen.getByText("Nothing was sent: our web address, which the unsubscribe link uses, is not set up yet. That is ours to fix, not yours.")).toBeInTheDocument();
});

it("says plainly when a newsletter was too long for Gmail", () => {
  state.newsletters = [{ ...base, _id: "n8", status: "failed", failedReason: "too_long", recipientCount: 10 }];
  render(<NewslettersPage />);
  expect(
    screen.getByText("This newsletter is too long for Gmail to show whole, so its unsubscribe link could be cut off. Shorten it and send again. Nothing was sent."),
  ).toBeInTheDocument();
});

it("opens a failed newsletter that sent nothing as a draft to edit and send again", async () => {
  state.newsletters = [{ ...base, _id: "n3", status: "failed", failedReason: "not_sent", recipientCount: 10, stats: stats(0) }];
  render(<NewslettersPage />);
  fireEvent.click(screen.getByRole("button", { name: "Edit and try again" }));
  await waitFor(() => expect(screen.getByText("Edit Newsletter")).toBeInTheDocument());
  expect(state.calls).toEqual([{ name: "newsletters:reopen", args: { id: "n3" } }]);
});

it("offers no try again once anything was sent", () => {
  state.newsletters = [{ ...base, _id: "n5", status: "sent", recipientCount: 60, stats: stats(60), sentAt: 5 }];
  render(<NewslettersPage />);
  expect(screen.queryByRole("button", { name: "Edit and try again" })).toBeNull();
  expect(screen.queryByText(/were sent\. The rest/)).toBeNull();
});

it("uses the server's count of who can get it, and says it is sending after Send now", async () => {
  state.newsletters = [{ ...base, _id: "d1", status: "draft" }];
  state.results["newsletters:getSendCount"] = { count: 7, more: false };
  state.results["newsletters:schedule"] = { recipientCount: 7 };
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<NewslettersPage />);
  fireEvent.click(screen.getByRole("button", { name: /Edit/ }));
  expect(screen.getByText("eligible recipients").parentElement).toHaveTextContent("7 eligible recipients");
  fireEvent.click(screen.getByRole("button", { name: /Send Now/ }));
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Sending to 7 people. This page shows when it is done."));
  expect(confirm).toHaveBeenCalledWith("Send this newsletter to 7 recipient(s) now?");
  confirm.mockRestore();
});

it("saves the form first, then asks with the server's count of the saved newsletter, then sends", async () => {
  // Saved as All contacts; changed on screen to the Buyer tag and not saved.
  state.newsletters = [{ ...base, _id: "d1", status: "draft" }];
  state.results["newsletters:getSendCount"] = { count: 12, more: false };
  state.results["newsletters:schedule"] = { recipientCount: 12 };
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<NewslettersPage />);
  fireEvent.click(screen.getByRole("button", { name: /Edit/ }));
  fireEvent.click(screen.getByRole("radio", { name: "By tags" }));
  fireEvent.change(screen.getByLabelText("Tags"), { target: { value: "Buyer" } });
  expect(screen.getByText("eligible recipients").parentElement).toHaveTextContent("12 eligible recipients");
  fireEvent.click(screen.getByRole("button", { name: /Send Now/ }));
  await waitFor(() => expect(state.calls.map((call) => call.name)).toContain("newsletters:schedule"));
  expect(state.calls).toEqual([
    {
      name: "newsletters:update",
      args: { id: "d1", name: "March", subject: "March update", body: "<p>Hi</p>", recipientFilter: "tags", recipientTags: ["Buyer"] },
    },
    { name: "newsletters:getSendCount", args: { id: "d1" } },
    { name: "newsletters:schedule", args: { id: "d1" } },
  ]);
  expect(confirm).toHaveBeenCalledWith("Send this newsletter to 12 recipient(s) now?");
  confirm.mockRestore();
});

it("a new draft is saved with who was chosen on the form", async () => {
  const fill = () => {
    fireEvent.click(screen.getByRole("button", { name: /New Newsletter/ }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "April" } });
    fireEvent.change(screen.getByLabelText("Subject Line"), { target: { value: "April update" } });
  };
  render(<NewslettersPage />);
  fill();
  fireEvent.click(screen.getByRole("radio", { name: "By tags" }));
  // Nothing typed yet: said, not shown as a number.
  expect(screen.getByText("Type at least one tag first, or choose All contacts.")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Tags"), { target: { value: "Buyer, Past Client" } });
  fireEvent.click(screen.getByRole("button", { name: "Create Draft" }));
  await waitFor(() => expect(state.calls).toHaveLength(1));
  expect(state.calls[0]).toEqual({
    name: "newsletters:create",
    args: { name: "April", subject: "April update", body: "", recipientFilter: "tags", recipientTags: ["Buyer", "Past Client"] },
  });
  await screen.findByRole("button", { name: /New Newsletter/ });
  fill();
  fireEvent.click(screen.getByRole("button", { name: "Create Draft" }));
  await waitFor(() => expect(state.calls).toHaveLength(2));
  expect(state.calls[1].args).toEqual({ name: "April", subject: "April update", body: "", recipientFilter: "all" });
});

it("a draft saved with no choice shows none, cannot be sent until one is made, and never turns into All contacts by itself", async () => {
  state.newsletters = [{ ...base, _id: "d1", status: "draft", recipientFilter: undefined }];
  render(<NewslettersPage />);
  fireEvent.click(screen.getByRole("button", { name: /Edit/ }));
  for (const radio of screen.getAllByRole("radio")) expect(radio).not.toBeChecked();
  expect(screen.getByRole("button", { name: /Send Now/ })).toBeDisabled();
  expect(screen.getByRole("button", { name: /Send Now/ })).toHaveAccessibleDescription("Choose who gets this newsletter first.");
  expect(state.countSubscriptions.every((args) => args === "skip")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(state.calls).toHaveLength(1));
  expect(state.calls[0].args).toEqual({ id: "d1", name: "March", subject: "March update", body: "<p>Hi</p>" });
});

it("sends nothing and says so when the save fails", async () => {
  state.newsletters = [{ ...base, _id: "d1", status: "draft" }];
  state.failures["newsletters:update"] = "Cannot edit a newsletter that is not in draft status";
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<NewslettersPage />);
  fireEvent.click(screen.getByRole("button", { name: /Edit/ }));
  fireEvent.click(screen.getByRole("button", { name: /Send Now/ }));
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(
      "Your changes could not be saved, so nothing was sent. Cannot edit a newsletter that is not in draft status",
    ),
  );
  expect(confirm).not.toHaveBeenCalled();
  expect(state.calls.map((call) => call.name)).toEqual(["newsletters:update"]);
  confirm.mockRestore();
});

it("sends once however quickly Send Now is pressed twice", async () => {
  state.newsletters = [{ ...base, _id: "d1", status: "draft" }];
  state.results["newsletters:getSendCount"] = { count: 7, more: false };
  state.results["newsletters:schedule"] = { recipientCount: 7 };
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<NewslettersPage />);
  fireEvent.click(screen.getByRole("button", { name: /Edit/ }));
  const sendNow = screen.getByRole("button", { name: /Send Now/ });
  fireEvent.click(sendNow);
  fireEvent.click(sendNow);
  await waitFor(() => expect(toast.success).toHaveBeenCalled());
  expect(state.calls.filter((call) => call.name === "newsletters:schedule")).toHaveLength(1);
  expect(state.calls.filter((call) => call.name === "newsletters:update")).toHaveLength(1);
  expect(confirm).toHaveBeenCalledTimes(1);
  confirm.mockRestore();
});

it("keeps Send Now off, and says why, while the count is loading", () => {
  state.newsletters = [{ ...base, _id: "d1", status: "draft" }];
  state.count = () => undefined;
  render(<NewslettersPage />);
  fireEvent.click(screen.getByRole("button", { name: /Edit/ }));
  const sendNow = screen.getByRole("button", { name: /Send Now/ });
  expect(sendNow).toBeDisabled();
  expect(sendNow).toHaveAccessibleDescription("Counting who will get it. Send Now works once the count is in.");
  expect(screen.getByText("Counting eligible recipients…")).toBeInTheDocument();
});

it("counts only while the form is open, and shows 4,000+ past what the count reads", () => {
  state.newsletters = [{ ...base, _id: "d1", status: "draft" }];
  state.count = () => ({ count: 4000, more: true });
  render(<NewslettersPage />);
  expect(state.countSubscriptions.every((args) => args === "skip")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: /Edit/ }));
  expect(screen.getByText("eligible recipients").parentElement).toHaveTextContent("4,000+ eligible recipients");
});

describe("Schedule", () => {
  const pickTomorrow = () => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const day = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;
    fireEvent.change(screen.getByLabelText("Send date"), { target: { value: day } });
    fireEvent.change(screen.getByLabelText("Send time"), { target: { value: "09:30" } });
    return new Date(`${day}T09:30`).getTime();
  };

  it("saves what is on the screen first, then schedules it", async () => {
    state.newsletters = [{ ...base, _id: "d1", status: "draft" }];
    render(<NewslettersPage />);
    fireEvent.click(screen.getByRole("button", { name: /Edit/ }));
    fireEvent.change(screen.getByDisplayValue("March update"), { target: { value: "April update" } });
    const scheduledAt = pickTomorrow();
    fireEvent.click(screen.getByRole("button", { name: /Schedule/ }));
    await waitFor(() => expect(state.calls.map((call) => call.name)).toEqual(["newsletters:update", "newsletters:schedule"]));
    expect(state.calls[0].args).toMatchObject({ id: "d1", subject: "April update" });
    expect(state.calls[1].args).toEqual({ id: "d1", scheduledAt });
  });

  it("schedules nothing and says so when the save fails", async () => {
    state.newsletters = [{ ...base, _id: "d1", status: "draft" }];
    state.failures["newsletters:update"] = "Cannot edit a newsletter that is not in draft status";
    render(<NewslettersPage />);
    fireEvent.click(screen.getByRole("button", { name: /Edit/ }));
    pickTomorrow();
    fireEvent.click(screen.getByRole("button", { name: /Schedule/ }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Your changes could not be saved, so it was not scheduled. Cannot edit a newsletter that is not in draft status",
      ),
    );
    expect(state.calls.map((call) => call.name)).toEqual(["newsletters:update"]);
  });
});

describe("the editor", () => {
  const KNOWN = "{{firstName}}, {{lastName}}, {{spouseName}}, {{agentName}}, {{agentPhone}}, {{agentEmail}}, {{companyName}}";
  const described = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`);

  it("names every box, gives examples under them, lists the fields that can be used, and has no placeholder text", () => {
    state.newsletters = [{ ...base, _id: "d1", status: "draft" }];
    const { container } = render(<NewslettersPage />);
    fireEvent.click(screen.getByRole("button", { name: /Edit/ }));
    expect(screen.getByLabelText("Name")).toHaveAccessibleDescription("For example: Monthly Update");
    expect(screen.getByLabelText("Subject Line")).toHaveAccessibleDescription(
      described(`For example: Your monthly real estate update You can use: ${KNOWN}`),
    );
    expect(screen.getByLabelText("Content")).toHaveAccessibleDescription(described(`HTML works here. You can use: ${KNOWN}`));
    fireEvent.click(screen.getByRole("radio", { name: "By tags" }));
    expect(screen.getByLabelText("Tags")).toHaveAccessibleDescription("Comma-separated tags For example: Buyer, Seller, Open House");
    expect(container.querySelectorAll("[placeholder]")).toHaveLength(0);
  });

  it("says under the box, as they type, when a field cannot be filled in", () => {
    state.newsletters = [{ ...base, _id: "d1", status: "draft" }];
    render(<NewslettersPage />);
    fireEvent.click(screen.getByRole("button", { name: /Edit/ }));
    fireEvent.change(screen.getByLabelText("Content"), { target: { value: "<p>{{month}} update</p>" } });
    const message = `This uses {{month}}, which cannot be filled in. Remove it or use one of: ${KNOWN}.`;
    expect(screen.getByText(message)).toHaveAttribute("role", "status");
    expect(screen.getByLabelText("Content")).toHaveAccessibleDescription(`HTML works here. You can use: ${KNOWN} ${message}`);
  });

  it("shows the server's refusal plainly, not wrapped in request details", async () => {
    state.newsletters = [{ ...base, _id: "d1", status: "draft" }];
    state.results["newsletters:getSendCount"] = { count: 7, more: false };
    state.failures["newsletters:schedule"] =
      "[CONVEX M(newsletters:schedule)] [Request ID: 1] Server Error\nUncaught Error: This uses {{month}}, which cannot be filled in.\n    at handler (x)";
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<NewslettersPage />);
    fireEvent.click(screen.getByRole("button", { name: /Edit/ }));
    fireEvent.click(screen.getByRole("button", { name: /Send Now/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("This uses {{month}}, which cannot be filled in."));
    confirm.mockRestore();
  });
});

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../../convex/_generated/dataModel";
import { ContactComposeEmail } from "@/components/dashboard/contact-compose-email";
import { EmailComposeModal } from "@/components/dashboard/email-compose-modal";

const details = {
  ready: true,
  from: { name: "Pat Agent", address: "noreply@sunnyhomes.test" },
  replyTo: "pat@example.test" as string | null,
  signature: ["Pat Agent", "239-555-0100"],
  copyStopped: false,
};
const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
  details: undefined as unknown,
  canEdit: true as boolean | undefined,
}));
vi.mock("convex/react", () => ({ useAction: () => mocks.send }));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("@/hooks/use-edit-access", () => ({ useEditAccess: () => mocks.canEdit }));
vi.mock("@/hooks/use-authed-query", () => ({ useAuthedQuery: (_ref: unknown, args: unknown) => (args === "skip" ? undefined : mocks.details) }));
vi.mock("@/components/shared/rich-text-editor", () => ({
  RichTextEditor: ({ content, onChange, ariaLabelledBy }: { content: string; onChange: (value: string) => void; ariaLabelledBy?: string }) => (
    <textarea aria-labelledby={ariaLabelledBy} defaultValue={content} onChange={(event) => onChange(event.target.value)} />
  ),
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.details = undefined;
  mocks.canEdit = true;
});

const START = "<p></p><p>Pat Agent<br>239-555-0100</p>";
const modal = (extra: object = {}, onClose = vi.fn()) => (
  <EmailComposeModal contactId={"contact" as Id<"contacts">} contactName="Maria Lopez" to="maria@example.test" details={details} onClose={onClose} {...extra} />
);
function open(extra: object = {}) {
  const onClose = vi.fn();
  const view = render(modal(extra, onClose));
  return { onClose, again: (more: object) => view.rerender(modal({ ...extra, ...more }, onClose)) };
}
const subject = () => screen.getByLabelText("Subject") as HTMLInputElement;
const write = (body = `<p>See you at 10.</p>${START}`) => {
  fireEvent.change(subject(), { target: { value: "Saturday showing" } });
  fireEvent.change(screen.getByLabelText("Your email"), { target: { value: body } });
};
const press = () => fireEvent.click(screen.getByRole("button", { name: "Send email" }));
const keyOf = (call: number) => mocks.send.mock.calls[call][0].key as string;
const UNSURE = "We could not tell whether this email went. Press Send email again today without changing it: it will not go twice.";

describe("the email window", () => {
  it("shows who it is from and where replies go before anything is sent, and starts with the agent's own lines", async () => {
    mocks.send.mockResolvedValue({ ok: true });
    const { onClose } = open();
    expect(screen.getByText("From Pat Agent")).toBeInTheDocument();
    expect(screen.getByText(/^Replies go to/)).toHaveTextContent("Replies go to pat@example.test.");
    const change = screen.getByRole("link", { name: /Change it in Personalize/ });
    expect(change).toHaveAttribute("href", "/dashboard/personalize");
    expect(change).toHaveAttribute("target", "_blank");
    expect(screen.getByLabelText("Your email")).toHaveValue(START);
    expect(document.querySelectorAll("[placeholder]")).toHaveLength(0);
    write();
    press();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(mocks.send).toHaveBeenCalledWith({
      contactId: "contact", to: "maria@example.test", cc: undefined, subject: "Saturday showing", body: `<p>See you at 10.</p>${START}`,
      repliesTo: "pat@example.test", key: expect.stringMatching(/^[\w-]{8,100}$/),
    });
    expect(mocks.toast.success).toHaveBeenCalledWith("Email sent to Maria Lopez.");
  });

  it("does not send with no subject, or with only the agent's own lines", () => {
    open();
    press();
    expect(screen.getByRole("alert")).toHaveTextContent("Write the subject line.");
    fireEvent.change(subject(), { target: { value: "Hi" } });
    press();
    expect(screen.getByRole("alert")).toHaveTextContent("Write the email.");
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("cannot be closed while sending; a clear no keeps the words, says why, and the next press is a fresh try", async () => {
    let finish: (result: unknown) => void = () => {};
    mocks.send.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; })).mockResolvedValue({ ok: true });
    const { onClose } = open();
    write();
    press();
    await screen.findByRole("button", { name: "Sending…" });
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByText(/Throw this email away/)).toBeNull();
    await act(async () => finish({ ok: false, message: "The email was not sent because the email service refused it." }));
    expect(screen.getByRole("alert")).toHaveTextContent("The email was not sent because the email service refused it.");
    expect(subject().value).toBe("Saturday showing");
    press();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(keyOf(1)).not.toBe(keyOf(0));
  });

  it("nobody could tell whether it went: pressing again keeps the key; changing it says it would be a new email, and is one", async () => {
    mocks.send.mockResolvedValueOnce({ ok: false, unsure: true, message: UNSURE }).mockRejectedValueOnce(new Error("Connection lost")).mockResolvedValue({ ok: true });
    const { onClose } = open();
    write();
    press();
    expect(await screen.findByRole("alert")).toHaveTextContent(UNSURE);
    press();
    await waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(2));
    expect(keyOf(1)).toBe(keyOf(0));
    expect(await screen.findByRole("alert")).toHaveTextContent(UNSURE);
    fireEvent.change(subject(), { target: { value: "Saturday at 10" } });
    expect(screen.getByRole("alert")).toHaveTextContent("You have changed it since. Sending it now sends a new email, even if the first one went.");
    press();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(keyOf(2)).not.toBe(keyOf(0));
  });

  it("closing asks first once something is written, and just closes when nothing is", async () => {
    const { onClose } = open();
    write();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("Throw this email away? It is not kept.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Keep writing" }));
    expect(subject().value).toBe("Saturday showing");
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    fireEvent.click(await screen.findByRole("button", { name: "Throw it away" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    cleanup();
    const empty = open();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(empty.onClose).toHaveBeenCalledTimes(1);
  });

  it("copies in the household address only when ticked, and never one that cannot be", async () => {
    mocks.send.mockResolvedValue({ ok: false, message: "No." });
    const { again } = open({ copyTo: "alex@example.test" });
    write();
    fireEvent.click(screen.getByRole("checkbox", { name: "Also copy in alex@example.test" }));
    press();
    await waitFor(() => expect(mocks.send.mock.calls[0][0].cc).toBe("alex@example.test"));
    await screen.findByRole("alert");
    // They ask to stop while the window is open.
    again({ copyProblem: "They asked not to get emails." });
    expect(screen.getByText("They asked not to get emails.")).toBeInTheDocument();
    press();
    await waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(2));
    expect(mocks.send.mock.calls[1][0].cc).toBeUndefined();
  });

  it("says a bounced address's date in the viewer's own time, and when the Timeline could not be written", async () => {
    const zone = process.env.TZ;
    process.env.TZ = "America/New_York";
    try {
      // 02:00 UTC on Dec 8 is still Dec 7 in New York; the server's own sentence (in UTC) is not shown.
      mocks.send.mockResolvedValueOnce({ ok: false, message: "bounced on Dec 8, 2026", bouncedAt: Date.UTC(2026, 11, 8, 2) }).mockResolvedValue({ ok: true, unrecorded: true });
      open();
      write();
      press();
      expect(await screen.findByText("The last email to this address bounced on Dec 7, 2026. Check the address.")).toBeInTheDocument();
      press();
      await waitFor(() => expect(mocks.toast.success).toHaveBeenCalledWith("Email sent to Maria Lopez. It could not be added to their Timeline."));
    } finally {
      process.env.TZ = zone;
    }
  });
});

describe("the button on the contact page", () => {
  const person = { _id: "contact" as Id<"contacts">, primaryName: "Maria Lopez", primaryEmail: "maria@example.test" };
  const button = () => screen.getByRole("button", { name: "Write an email" });

  it.each([
    ["sending is not set up", { details: { ...details, ready: false } }, "Sending email from here is not set up yet. You can write to them from your own email program."],
    ["there is nowhere for replies to go", { details: { ...details, replyTo: null } }, "Add your email address in Personalize first, so their reply reaches you."],
    ["they can only look", { canEdit: false }, "Only people who can edit can send emails."],
    ["there is no address", { person: { primaryEmail: undefined } }, "Add their email address first."],
    ["they asked to stop", { person: { unsubscribed: true } }, "They asked not to get your emails."],
    ["the address bounced", { person: { emailBounces: [{ address: "maria@example.test", at: Date.UTC(2026, 11, 8, 12), type: "permanent" as const }] } }, "The last email to this address bounced on Dec 8, 2026. Check the address."],
    ["the contact was deleted", { details: null }, "This person is no longer in your contacts."],
  ])("is off and says why when %s", (_why, state: { details?: unknown; canEdit?: boolean; person?: object }, words) => {
    mocks.details = state.details === undefined ? details : state.details;
    mocks.canEdit = state.canEdit ?? true;
    render(<ContactComposeEmail contact={{ ...person, ...state.person }} />);
    expect(button()).toBeDisabled();
    expect(button()).toHaveAccessibleDescription(words);
  });

  it("opens the window, and gives no reason while it is still finding out", async () => {
    const view = render(<ContactComposeEmail contact={person} />);
    expect(button()).toBeDisabled();
    expect(button()).not.toHaveAttribute("aria-describedby");
    mocks.details = details;
    view.rerender(<ContactComposeEmail contact={person} />);
    fireEvent.click(button());
    expect(await screen.findByRole("heading", { name: "Email to Maria Lopez" })).toBeInTheDocument();
  });
});

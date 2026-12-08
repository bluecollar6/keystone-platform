import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Id } from "../../convex/_generated/dataModel";
import { EmailComposeModal } from "@/components/dashboard/email-compose-modal";

const mocks = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("convex/react", () => ({ useAction: () => mocks.send }));
vi.mock("@/components/shared/rich-text-editor", () => ({
  RichTextEditor: ({ onChange }: { onChange: (value: string) => void }) => (
    <textarea aria-label="Body" onChange={(event) => onChange(event.target.value)} />
  ),
}));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

function open() {
  const onClose = vi.fn();
  render(
    <EmailComposeModal contactId={"contact" as Id<"contacts">} contactEmail="maria@example.test" contactName="Maria Lopez" onClose={onClose} />,
  );
  fireEvent.change(screen.getByPlaceholderText("Email subject"), { target: { value: "Saturday showing" } });
  fireEvent.change(screen.getByLabelText("Body"), { target: { value: "See you at 10." } });
  return onClose;
}

it("cannot be closed while sending, and a refusal keeps the message and says why", async () => {
  let finish: (result: { ok: boolean; message?: string }) => void = () => {};
  mocks.send.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const onClose = open();

  fireEvent.click(screen.getByRole("button", { name: "Send Email" }));
  await screen.findByRole("button", { name: "Sending..." });
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  expect(onClose).not.toHaveBeenCalled();

  await act(async () => finish({ ok: false, message: "The email was not sent because the email service refused it." }));

  expect(await screen.findByText("The email was not sent because the email service refused it.")).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
  expect((screen.getByPlaceholderText("Email subject") as HTMLInputElement).value).toBe("Saturday showing");
});

it("closes once the email is sent", async () => {
  mocks.send.mockResolvedValue({ ok: true, messageId: "re_1" });
  const onClose = open();

  fireEvent.click(screen.getByRole("button", { name: "Send Email" }));

  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
});

it("can still be closed with Escape when it is not sending", async () => {
  const onClose = open();
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  await waitFor(() => expect(onClose).toHaveBeenCalled());
});

it("says a bounced address's date in the viewer's own time, as the contact page does, and keeps the message", async () => {
  const zone = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    // 02:00 UTC on Dec 8 is still Dec 7 in New York; the server's own sentence (in UTC) is not shown.
    mocks.send.mockResolvedValue({
      ok: false,
      message: "The last email to this address bounced on Dec 8, 2026. Check the address.",
      bouncedAt: Date.UTC(2026, 11, 8, 2),
    });
    const onClose = open();
    fireEvent.click(screen.getByRole("button", { name: "Send Email" }));
    expect(await screen.findByText("The last email to this address bounced on Dec 7, 2026. Check the address.")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect((screen.getByPlaceholderText("Email subject") as HTMLInputElement).value).toBe("Saturday showing");
  } finally {
    process.env.TZ = zone;
  }
});

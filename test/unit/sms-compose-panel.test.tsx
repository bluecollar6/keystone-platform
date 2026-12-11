import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SMSComposePanel } from "@/components/dashboard/sms-compose-panel";
import { TEXT_FROM_HOUR, TEXT_UNTIL_HOUR, TEXTS_A_DAY } from "../../convex/lib/textHours";
import type { Id } from "../../convex/_generated/dataModel";

const send = vi.hoisted(() => vi.fn());
vi.mock("convex/react", () => ({ useAction: () => send }));

const UNSURE = "We could not confirm whether that text went. Check with them before you send it again.";
const onClose = vi.fn();
const open = () =>
  render(
    <SMSComposePanel contactId={"c1" as Id<"contacts">} contactPhone="239-555-0101" spousePhone="239-555-0102" contactName="Pat Client" onClose={onClose} />,
  );
const type = (words: string) => fireEvent.change(screen.getByRole("textbox", { name: "Message" }), { target: { value: words } });
const press = async (name: string) => act(async () => fireEvent.click(screen.getByRole("button", { name })));
const to = () => send.mock.calls.map(([args]) => args.to);

beforeEach(() => {
  send.mockReset().mockResolvedValue({ success: true, sid: "SM1" });
  onClose.mockReset();
});
afterEach(cleanup);

it("says the rules before anything is sent, with no grey example text", async () => {
  open();
  expect([TEXT_FROM_HOUR, TEXT_UNTIL_HOUR, TEXTS_A_DAY]).toEqual([8, 20, 3]);
  expect(screen.getByRole("textbox", { name: "Message" })).toHaveAccessibleDescription(
    "Texts only go between 8 am and 8 pm where they are, and at most 3 to one number in 24 hours.",
  );
  expect(document.querySelectorAll("[placeholder]")).toHaveLength(0);
  await press("Send Text");
  expect(screen.getByRole("alert")).toHaveTextContent("Type a message first.");
  expect(send).not.toHaveBeenCalled();
});

it("a refusal keeps what was typed and gives the time on the agent's own clock, up to the next minute", async () => {
  const opens = new Date(2026, 11, 11, 11, 0, 20).getTime();
  send.mockRejectedValue(new ConvexError({ message: "It is 5:30 am where they are.", nextAt: opens }));
  open();
  type("Hello Pat");
  await press("Send Text");
  expect(screen.getByRole("alert")).toHaveTextContent("It is 5:30 am where they are. You can send it from Fri, Dec 11, 11:01 AM, your time.");
  expect(screen.getByRole("textbox", { name: "Message" })).toHaveValue("Hello Pat");
  expect(onClose).not.toHaveBeenCalled();
});

it("a refusal with no time, and one whose words a live backend hides", async () => {
  send.mockRejectedValueOnce(new ConvexError("This contact asked not to be texted."));
  open();
  type("Hello");
  await press("Send Text");
  expect(screen.getByRole("alert").textContent).toBe("This contact asked not to be texted.");
  send.mockRejectedValueOnce(new Error("[CONVEX A(smsActions:sendSMS)] [Request ID: 1] Server Error"));
  await press("Send Text");
  expect(screen.getByRole("alert").textContent).toBe(UNSURE);
  expect(screen.getByRole("button", { name: "Send it again anyway" })).toBeInTheDocument();
});

it("when a text may have gone, the warning stays and only a button that says so sends it again", async () => {
  send.mockRejectedValueOnce(new ConvexError({ message: UNSURE, unsure: true }));
  open();
  type("Hello");
  await press("Send Text");
  expect(screen.getByRole("alert").textContent).toBe(UNSURE);
  expect(screen.queryByRole("button", { name: "Send Text" })).toBeNull();
  // Changing the words does not make the first one certain.
  type("Hello again");
  expect(screen.getByRole("button", { name: "Send it again anyway" })).toBeInTheDocument();
  // A clear no to the second says nothing about the first.
  send.mockRejectedValueOnce(new ConvexError("They have had 3 texts."));
  await press("Send it again anyway");
  expect(screen.getByRole("alert").textContent).toBe("They have had 3 texts. An earlier try may already have gone.");
  await press("Send it again anyway");
  expect(send).toHaveBeenCalledTimes(3);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("once the first is sent after all, a clear no to the spouse is only about the spouse", async () => {
  send.mockRejectedValueOnce(new ConvexError({ message: UNSURE, unsure: true })).mockResolvedValueOnce({ onTimeline: true }).mockRejectedValueOnce(new ConvexError("This number asked to stop texts."));
  open();
  type("Hello both");
  fireEvent.click(screen.getByRole("checkbox", { name: /Also send to spouse/ }));
  await press("Send Text");
  await press("Send it again anyway");
  expect(screen.getByRole("alert").textContent).toBe("The text to Pat Client has gone. About the one to their spouse: This number asked to stop texts.");
  expect(screen.getByRole("button", { name: "Send to their spouse" })).toBeInTheDocument();
});

it("a text that went but is not on the Timeline says so, and nothing is left to send", async () => {
  send.mockResolvedValue({ success: true, sid: "SM1", onTimeline: false });
  open();
  type("Hello");
  await press("Send Text");
  expect(screen.getByText("The text has gone, but it could not be added to their Timeline.")).toBeInTheDocument();
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByRole("button", { name: /Send/ })).toBeNull();
  // The window's own cross says Close too.
  await act(async () => fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledTimes(1);
});

it.each([
  ["the contact's", false, true, "Both texts have gone, but the one to Pat Client could not be added to Pat Client’s Timeline."],
  ["the spouse's", true, false, "Both texts have gone, but the one to their spouse could not be added to Pat Client’s Timeline."],
  ["either", false, false, "Both texts have gone, but neither could be added to Pat Client’s Timeline."],
])("with two texts, it says which one is not on the Timeline: %s", async (_which, first, spouse, words) => {
  send.mockResolvedValueOnce({ sid: "SM1", onTimeline: first }).mockResolvedValueOnce({ sid: "SM2", onTimeline: spouse });
  open();
  type("Hello both");
  fireEvent.click(screen.getByRole("checkbox", { name: /Also send to spouse/ }));
  await press("Send Text");
  expect(screen.getByText(words)).toBeInTheDocument();
  expect(to()).toEqual(["239-555-0101", "239-555-0102"]);
  expect(onClose).not.toHaveBeenCalled();
});

it("when only the spouse's text is refused, sending again never texts the first person twice", async () => {
  send.mockResolvedValueOnce({ success: true, sid: "SM1" }).mockRejectedValueOnce(new ConvexError("This number asked to stop texts."));
  open();
  type("Hello both");
  fireEvent.click(screen.getByRole("checkbox", { name: /Also send to spouse/ }));
  await press("Send Text");
  expect(screen.getByRole("alert")).toHaveTextContent("The text to Pat Client has gone. About the one to their spouse: This number asked to stop texts.");
  expect(screen.getByText("Pat Client’s spouse (239-555-0102)")).toBeInTheDocument();
  expect(screen.queryByRole("checkbox")).toBeNull();
  await press("Send to their spouse");
  expect(to()).toEqual(["239-555-0101", "239-555-0102", "239-555-0102"]);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("two quick presses send one text", async () => {
  let done = (_: unknown) => {};
  send.mockReturnValue(new Promise((resolve) => (done = resolve)));
  open();
  type("Hello");
  const button = screen.getByRole("button", { name: "Send Text" });
  act(() => {
    button.click();
    button.click();
  });
  expect(send).toHaveBeenCalledTimes(1);
  await act(async () => done({ success: true, sid: "SM1" }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

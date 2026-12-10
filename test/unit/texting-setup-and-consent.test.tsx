import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { TextingSetup, splitAddress } from "@/components/dashboard/texting-setup";
import { SmsConsentCheckbox } from "@/components/portal/sms-consent-checkbox";
import { ContactTextingConsent, type TextingConsent } from "@/components/dashboard/contact-texting-consent";
import type { Id } from "../../convex/_generated/dataModel";

const baseSetup = {
  stage: "not_started",
  canEdit: true,
  rejectionReason: null,
  ownWebsite: null as string | null,
  fields: {
    businessType: "sole_proprietor",
    legalName: "",
    ein: "",
    street: "",
    city: "",
    state: "FL",
    zip: "",
    website: "",
    contactFirstName: "Jennifer",
    contactLastName: "Ruiz",
    contactEmail: "jennifer@example.test",
    contactPhone: "",
  },
  knownAddress: "12 Palm Way, Cape Coral, FL 33904",
  filedForYou: {
    useCase: "Palm Realty texts people who asked to hear from them.",
    howPeopleAgree: "Visitors tick an optional box.",
    sampleMessages: ["Hi Maria, thanks for stopping by."],
  },
};

const state = vi.hoisted(() => ({
  setup: null as unknown,
  disclosure: undefined as string | null | undefined,
  saveDraft: vi.fn(),
  submit: vi.fn(),
  stopTexting: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/hooks/use-authed-query", () => ({ useAuthedQuery: () => state.setup }));
vi.mock("convex/react", () => ({
  useQuery: () => state.disclosure,
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "smsRegistration:saveDraft") return state.saveDraft;
    if (name === "smsRegistration:submit") return state.submit;
    return state.stopTexting;
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.setup = null;
  state.disclosure = undefined;
});

it("splits a one-line address only when it has the usual shape", () => {
  expect(splitAddress("12 Palm Way, Cape Coral, fl 33904")).toEqual({
    street: "12 Palm Way", city: "Cape Coral", state: "FL", zip: "33904",
  });
  expect(splitAddress("12 Palm Way Cape Coral")).toBeNull();
  expect(splitAddress(null)).toBeNull();
});

it("starts the signup filled in with what is already known", () => {
  state.setup = baseSetup;
  render(<TextingSetup />);
  expect(screen.getByLabelText("Street address")).toHaveValue("12 Palm Way");
  expect(screen.getByLabelText("City")).toHaveValue("Cape Coral");
  expect(screen.getByLabelText("ZIP code")).toHaveValue("33904");
  expect(screen.getByLabelText("First name")).toHaveValue("Jennifer");
  expect(screen.getByLabelText("Website")).toHaveValue("");
  expect(screen.getByLabelText("Website")).toHaveAccessibleDescription(
    "Your site here does not have its own web address yet. If you have another website, enter it starting with https://, or leave this empty.",
  );
  // No tax ID question for someone working under their own name.
  expect(screen.queryByLabelText("Business tax ID (EIN)")).not.toBeInTheDocument();
  fireEvent.click(screen.getByLabelText(/Yes, I have an EIN/));
  expect(screen.getByLabelText("Business tax ID (EIN)")).toBeInTheDocument();
});

it("A2: every box has a name you can see above it and no grey text; examples are lines under the boxes", () => {
  state.setup = baseSetup;
  const { container } = render(<TextingSetup />);
  fireEvent.click(screen.getByLabelText(/Yes, I have an EIN/));
  expect(container.querySelectorAll("input[placeholder], textarea[placeholder]")).toHaveLength(0);
  for (const name of ["City", "State", "ZIP code", "First name", "Last name", "Email", "Mobile number"]) {
    const box = screen.getByLabelText(name);
    expect(box).not.toHaveAttribute("aria-label");
    expect(screen.getByText(name, { selector: "label" })).toHaveAttribute("for", box.id);
  }
  const said = (box: HTMLElement) => document.getElementById(box.getAttribute("aria-describedby") ?? "")?.textContent;
  expect(said(screen.getByLabelText("Business tax ID (EIN)"))).toBe("For example: 12-3456789");
  expect(said(screen.getByLabelText("State"))).toBe("State as two letters, for example: FL");
});

const full = {
  ...baseSetup,
  stage: "draft",
  fields: { ...baseSetup.fields, legalName: "Jennifer Ruiz", street: "12 Palm Way", city: "Cape Coral", zip: "33904", contactPhone: "239-555-0100" },
};
// A new element each time: React skips drawing one it has already seen.
const page = () => <TextingSetup />;

it("says texting is not available, what is missing and who does each part, and offers nothing that sends or costs", () => {
  state.setup = full;
  const { container } = render(page());
  expect(screen.getByText("Texting is not available yet, and no texts are sent.")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "What is still missing" })).toBeInTheDocument();
  const missing = screen.getAllByRole("listitem").map((item) => item.textContent);
  expect(missing).toEqual([
    "The phone carriers' approval. They check who is texting before they deliver anything. Your part is the details below. Sending them to the carriers is our part, and it is not ready yet.",
    "A phone number to text from. We set this up, after the approval.",
    "Each person's own yes. Only the person can agree, by ticking the texting box on your contact form or open house sign-in. You cannot agree for them.",
  ]);
  expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["See what we wrote", "Save my details"]);
  const words = container.textContent ?? "";
  expect(words).not.toMatch(/\$|per month|buy|purchase/i);
  expect(words).not.toMatch(/has been sent|is with the phone carriers|handle the rest|nothing more is needed/i);
});

it("saves a part-filled form, says it went nowhere, and marks what is missing by its box", async () => {
  state.setup = baseSetup;
  state.saveDraft.mockResolvedValue(null);
  const view = render(page());
  // Not told off before starting.
  expect(view.container.querySelectorAll("[aria-invalid]")).toHaveLength(0);
  expect(screen.getByRole("status")).toHaveTextContent("Saving keeps your details here. It does not send them to anyone.");

  fireEvent.change(screen.getByLabelText("Your full legal name"), { target: { value: "Jennifer Ruiz" } });
  expect(screen.getByRole("status")).toHaveTextContent("You have changes that are not saved yet.");
  fireEvent.click(screen.getByRole("button", { name: "Save my details" }));
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Your details are saved. They have not been sent to anyone."));
  expect(state.saveDraft.mock.calls[0][0]).toMatchObject({ legalName: "Jennifer Ruiz", street: "12 Palm Way", contactPhone: "" });
  expect(state.submit).not.toHaveBeenCalled();

  state.setup = { ...full, fields: { ...full.fields, zip: "", contactPhone: "" } };
  view.rerender(page());
  expect(screen.getByRole("status")).toHaveTextContent(
    "Your details are saved. They have not been sent to anyone. You can change them at any time. 2 answers still need attention: each is marked by its box.",
  );
  expect(screen.getByLabelText("ZIP code")).toBeInvalid();
  expect(screen.getByLabelText("ZIP code")).toHaveAccessibleDescription("Add a 5-digit ZIP code.");
  expect(screen.getByLabelText("Mobile number")).toHaveAccessibleDescription(/they text a code .* Add a 10-digit mobile number for the contact person\.$/);
  // It goes as soon as the box is right.
  fireEvent.change(screen.getByLabelText("ZIP code"), { target: { value: "33904" } });
  expect(screen.getByLabelText("ZIP code")).toBeValid();
  expect(screen.queryByText("Add a 5-digit ZIP code.")).not.toBeInTheDocument();
});

it("saved details stay open to change, and an emptied address is not filled in again", () => {
  state.setup = { ...full, fields: { ...full.fields, street: "", city: "", zip: "" } };
  render(page());
  expect(screen.getByLabelText("Street address")).toBeEnabled();
  expect(screen.getByLabelText("Street address")).toHaveValue("");
  expect(screen.getByRole("button", { name: "Save my details" })).toBeEnabled();
});

it("what is typed while a save is under way is kept, and still counts as not saved", async () => {
  state.setup = full;
  let finish = () => {};
  state.saveDraft.mockReturnValue(new Promise<null>((resolve) => { finish = () => resolve(null); }));
  render(page());
  fireEvent.change(screen.getByLabelText("City"), { target: { value: "Naples" } });
  fireEvent.click(screen.getByRole("button", { name: "Save my details" }));
  fireEvent.change(screen.getByLabelText("City"), { target: { value: "Estero" } });
  finish();
  await waitFor(() => expect(screen.getByRole("button", { name: "Save my details" })).toBeEnabled());
  expect(screen.getByLabelText("City")).toHaveValue("Estero");
  expect(screen.getByRole("status")).toHaveTextContent("You have changes that are not saved yet.");
});

it("a save that fails says so and keeps what was typed", async () => {
  state.setup = full;
  state.saveDraft.mockRejectedValueOnce(new Error("[CONVEX M(smsRegistration:saveDraft)] [Request ID: x] Server Error"));
  render(page());
  fireEvent.change(screen.getByLabelText("City"), { target: { value: "Naples" } });
  fireEvent.click(screen.getByRole("button", { name: "Save my details" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Your details could not be saved. Please try again.");
  expect(screen.getByLabelText("City")).toHaveValue("Naples");
  expect(toast.success).not.toHaveBeenCalled();
});

it("a website that was saved and left out is named with the reason, until something else is typed", () => {
  state.setup = { ...full, websiteLeftOut: "https://jen.realplatform.com" };
  render(page());
  const website = screen.getByLabelText("Website");
  expect(website).toHaveValue("");
  const why = "https://jen.realplatform.com was left out because it does not work yet. Enter another website, or leave the box empty.";
  expect(website).toHaveAccessibleDescription(expect.stringContaining(why));
  // Empty is a fine answer, so it is not counted as one that needs attention.
  expect(screen.getByRole("status")).not.toHaveTextContent("attention");
  fireEvent.change(website, { target: { value: "https://jen.example.test" } });
  expect(screen.queryByText(why)).not.toBeInTheDocument();
});

it("made-up numbers are not taken: a tax ID or a phone that can never be real is marked by its box", () => {
  state.setup = { ...full, fields: { ...full.fields, businessType: "business", ein: "12-3456789" } };
  render(page());
  const [ein, mobile] = [screen.getByLabelText("Business tax ID (EIN)"), screen.getByLabelText("Mobile number")];
  expect([ein, mobile].map((box) => box.getAttribute("aria-invalid"))).toEqual([null, null]);
  for (const typed of ["000000000", "00-1234567", "11-1111111"]) {
    fireEvent.change(ein, { target: { value: typed } });
    expect(ein).toHaveAccessibleDescription(/This is not a real tax ID\. Copy the 9 digits from your IRS paperwork\.$/);
  }
  for (const typed of ["0000000000", "123-555-0100", "239-155-0100", "555-555-5555"]) {
    fireEvent.change(mobile, { target: { value: typed } });
    expect(mobile).toHaveAccessibleDescription(/This is not a real US phone number\. Check the digits\.$/);
  }
  fireEvent.change(mobile, { target: { value: "+1 (239) 555-0100" } });
  expect(mobile).toBeValid();
});

it("names the workspace's own web address when it has one", () => {
  state.setup = { ...baseSetup, ownWebsite: "https://palmrealty.test", fields: { ...baseSetup.fields, website: "https://palmrealty.test" } };
  render(page());
  expect(screen.getByLabelText("Website")).toHaveValue("https://palmrealty.test");
  expect(screen.getByLabelText("Website")).toHaveAccessibleDescription(/^Your site here is https:\/\/palmrealty\.test\./);
});

it("sign-up keeps its own two buttons, and checks on the screen: what is missing is marked by its box and nothing is asked of the server", async () => {
  state.setup = baseSetup;
  const { container } = render(<TextingSetup signup />);
  expect(screen.getByRole("button", { name: "Save and finish later" })).toBeInTheDocument();
  expect(screen.queryByText("What is still missing")).not.toBeInTheDocument();
  expect(screen.getByText("Your details are only kept here. They are not sent to anyone yet, and no texts are sent.")).toBeInTheDocument();
  expect(container.textContent).not.toMatch(/until you are approved/i);
  // Not told off before asking.
  expect(container.querySelectorAll("[aria-invalid]")).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Check and finish" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Not saved yet. 2 answers need attention: each is marked by its box. You can also save and finish later.");
  expect(screen.getByLabelText("Your full legal name")).toHaveAccessibleDescription(/Add your full legal name\.$/);
  expect(screen.getByLabelText("Mobile number")).toBeInvalid();
  expect(state.submit).not.toHaveBeenCalled();

  fireEvent.change(screen.getByLabelText("Your full legal name"), { target: { value: "Jennifer Ruiz" } });
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Your full legal name")).toBeValid();
  fireEvent.click(screen.getByRole("button", { name: "Check and finish" }));
  expect(screen.getByRole("alert")).toHaveTextContent("One answer needs attention: it is marked by its box.");
  fireEvent.change(screen.getByLabelText("Mobile number"), { target: { value: "239-555-0100" } });
  state.submit.mockResolvedValueOnce(null);
  fireEvent.click(screen.getByRole("button", { name: "Check and finish" }));
  await waitFor(() => expect(state.submit).toHaveBeenCalledTimes(1));
  expect(state.submit.mock.calls[0][0]).toMatchObject({
    businessType: "sole_proprietor",
    legalName: "Jennifer Ruiz",
    street: "12 Palm Way",
    state: "FL",
    ein: undefined,
  });
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Your details are saved. They have not been sent to anyone."));
});

it("shows the reason when the carriers refuse the details, and lets them be corrected", () => {
  state.setup = { ...full, stage: "rejected", rejectionReason: "Name does not match tax records" };
  render(page());
  expect(screen.getByRole("alert")).toHaveTextContent(
    "The carriers did not approve these details: Name does not match tax records. Correct them below and save them.",
  );
  expect(screen.getByRole("button", { name: "Save my details" })).toBeEnabled();
});

it("once texting is approved, says so, drops what is missing, and closes the form", () => {
  state.setup = { ...full, stage: "approved" };
  const { rerender } = render(page());
  // Approved without a number to text from sends nothing, so it is not promised.
  expect(screen.getByRole("status")).toHaveTextContent("The phone carriers have approved your details. Your workspace has no phone number to text from yet, so no texts are sent. We set the number up.");
  expect(screen.queryByText(/You can text contacts/)).not.toBeInTheDocument();
  state.setup = { ...full, stage: "approved", hasNumber: true };
  rerender(page());
  expect(screen.getByRole("status")).toHaveTextContent("Texting is approved. You can text contacts who have agreed to receive texts.");
  expect(screen.queryByText("What is still missing")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Street address")).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Save my details" })).not.toBeInTheDocument();
});

it("shows no details and no form to someone who is not an owner or admin, and says who can see them", () => {
  state.setup = { ...baseSetup, canEdit: false, fields: null, knownAddress: null };
  render(<TextingSetup />);
  expect(screen.getByText("Only the workspace's owner or an admin can see or fill in these details.")).toBeInTheDocument();
  expect(screen.getByText("Texting is not available yet, and no texts are sent.")).toBeInTheDocument();
  expect(screen.getByText(/The workspace's owner or an admin fills in the details\./)).toBeInTheDocument();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

it("shows the texting box unticked with the full wording, and nothing until the wording has loaded", () => {
  const onChange = vi.fn();
  const view = render(<SmsConsentCheckbox organizationId="org" checked={false} onCheckedChange={onChange} />);
  expect(view.container).toBeEmptyDOMElement();

  state.disclosure = "I agree to receive text messages from Palm Realty. Reply STOP to opt out.";
  view.rerender(<SmsConsentCheckbox organizationId="org" checked={false} onCheckedChange={onChange} />);
  expect(screen.getByText(/Reply STOP to opt out/)).toBeInTheDocument();
  const box = screen.getByRole("checkbox");
  expect(box).not.toBeChecked();
  fireEvent.click(box);
  expect(onChange).toHaveBeenCalledWith(true);
});

it("shows a contact's consent record and lets the agent stop texts, but never grant them", async () => {
  state.stopTexting.mockResolvedValue(null);
  const consent = {
    status: "granted" as const,
    since: Date.UTC(2026, 11, 3, 15, 0),
    blockedReason: null,
    records: [
      {
        _id: "r1", action: "granted" as const, source: "open_house" as const, phone: "239-555-0101",
        disclosure: "I agree to receive text messages from Palm Realty.", pageUrl: "https://palm.realplatform.com/portal/open-house/abc",
        detail: null, createdAt: Date.UTC(2026, 11, 3, 15, 0),
      },
    ],
  };
  render(<ContactTextingConsent contactId={"contact" as Id<"contacts">} consent={consent} canEdit />);
  expect(screen.getByText(/Agreed to texts/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Show record" }));
  expect(screen.getByText(/ticked the texting box at an open house sign-in/)).toBeInTheDocument();
  expect(screen.getByText(/They were shown: “I agree to receive text messages from Palm Realty.”/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /agree|allow|grant/i })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Stop texts" }));
  await waitFor(() => expect(state.stopTexting).toHaveBeenCalledWith({ contactId: "contact" }));
});

it("a stopped number: says which, that texts stay off, and that there is no way back here yet; a later tick did not count", () => {
  const since = Date.UTC(2026, 11, 1, 15, 0);
  const note = "This number had already asked to stop texts, so this did not turn texts on.";
  const show = (consent: Partial<TextingConsent>) =>
    render(
      <ContactTextingConsent
        contactId={"contact" as Id<"contacts">}
        consent={{ status: "revoked", since, blockedReason: "This number asked to stop texts.", records: [], ...consent }}
        canEdit
      />,
    );
  const line = (text: string) => expect(screen.getByTestId("texting-consent")).toHaveTextContent(text);

  const tick = show({
    stopped: { numbers: ["239-555-0101"], since, all: true, own: false },
    records: [
      { _id: "r1", action: "granted", source: "contact_form", phone: "239-555-0101", disclosure: "I agree.", pageUrl: null, detail: note, createdAt: since + 1 },
    ],
  });
  line("This number asked to stop texts on");
  line("Texts stay off for 239-555-0101. Only a text saying START from that number could turn them back on, and that does not work here yet.");
  fireEvent.click(screen.getByRole("button", { name: "Show record" }));
  line("Did not count: ticked the texting box on your contact form (239-555-0101)");
  line(`Note: ${note}`);
  expect(screen.queryByText(/Agreed/)).not.toBeInTheDocument();
  tick.unmount();

  // Marked as agreed before its number was stopped on another contact: never shown as agreed, and nothing to press.
  const other = show({ status: "granted", stopped: { numbers: ["239-555-0101"], since, all: true, own: false } });
  line("This number asked to stop texts on");
  expect(screen.queryByText(/Agreed/)).not.toBeInTheDocument();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  other.unmount();

  const both = show({ blockedReason: "This contact asked not to be texted.", stopped: { numbers: ["239-555-0101", "239-555-0102"], since, all: true, own: true } });
  line("Asked not to be texted on");
  line("Texts stay off for both numbers, 239-555-0101 and 239-555-0102. Only a text saying START from those numbers could turn them back on, and that does not work here yet.");
  both.unmount();

  show({ stopped: { numbers: ["239-555-0102"], since, all: false, own: true } });
  line("The number that was stopped is 239-555-0102. Texts stay off for this whole contact.");
});

it("explains why a contact cannot be texted yet, with no way to tick consent for them", () => {
  render(
    <ContactTextingConsent
      contactId={"contact" as Id<"contacts">}
      consent={{ status: "none", since: null, blockedReason: "This contact has not agreed to receive texts yet.", records: [] }}
      canEdit
    />,
  );
  expect(screen.getByText("Has not agreed to texts")).toBeInTheDocument();
  expect(screen.getByText(/has not agreed to receive texts yet/)).toBeInTheDocument();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

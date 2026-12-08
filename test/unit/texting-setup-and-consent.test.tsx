import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { TextingSetup, splitAddress } from "@/components/dashboard/texting-setup";
import { SmsConsentCheckbox } from "@/components/portal/sms-consent-checkbox";
import { ContactTextingConsent } from "@/components/dashboard/contact-texting-consent";
import type { Id } from "../../convex/_generated/dataModel";

const baseSetup = {
  stage: "not_started",
  canEdit: true,
  rejectionReason: null,
  submittedAt: null,
  carrierConnected: false,
  fields: {
    businessType: "sole_proprietor",
    legalName: "",
    ein: "",
    street: "",
    city: "",
    state: "FL",
    zip: "",
    website: "https://palm.realplatform.com",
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
  expect(screen.getByLabelText("Website")).toHaveValue("https://palm.realplatform.com");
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

it("sends the answers, and shows what is missing in plain words when the check fails", async () => {
  state.setup = baseSetup;
  state.submit.mockRejectedValueOnce(
    new Error("[CONVEX M(smsRegistration:submit)] Uncaught Error: Add your full legal name.\n    at handler (../convex/smsRegistration.ts:1:1)"),
  );
  render(<TextingSetup />);
  fireEvent.click(screen.getByRole("button", { name: "Check and finish" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Add your full legal name.");
  expect(screen.getByRole("alert")).not.toHaveTextContent("CONVEX");

  fireEvent.change(screen.getByLabelText("Your full legal name"), { target: { value: "Jennifer Ruiz" } });
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  state.submit.mockResolvedValueOnce(null);
  fireEvent.click(screen.getByRole("button", { name: "Check and finish" }));
  await waitFor(() => expect(state.submit).toHaveBeenCalledTimes(2));
  expect(state.submit.mock.calls[1][0]).toMatchObject({
    businessType: "sole_proprietor",
    legalName: "Jennifer Ruiz",
    street: "12 Palm Way",
    state: "FL",
    ein: undefined,
  });
});

it("locks the form while the application is waiting, and says honestly that carriers are not connected yet", () => {
  state.setup = { ...baseSetup, stage: "waiting" };
  render(<TextingSetup />);
  expect(screen.getByRole("status")).toHaveTextContent("as soon as texting opens on this platform");
  expect(screen.getByLabelText("Street address")).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Check and finish" })).not.toBeInTheDocument();
});

it("shows the reason when the carriers reject an application, and lets it be corrected", () => {
  state.setup = { ...baseSetup, stage: "rejected", rejectionReason: "Name does not match tax records" };
  render(<TextingSetup />);
  expect(screen.getByRole("alert")).toHaveTextContent("Name does not match tax records");
  expect(screen.getByRole("button", { name: "Check and finish" })).toBeEnabled();
});

it("keeps the form read-only for someone who is not an owner or admin", () => {
  state.setup = { ...baseSetup, canEdit: false };
  render(<TextingSetup />);
  expect(screen.getByText(/Only the account owner or an admin/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Check and finish" })).not.toBeInTheDocument();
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

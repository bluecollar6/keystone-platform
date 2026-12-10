import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import UnsubscribePage from "@/app/unsubscribe/[token]/page";
import EmailAgainPage from "@/app/unsubscribe/again/[token]/page";
import { MailingAddressSettings } from "@/components/dashboard/mailing-address-settings";

const state = vi.hoisted(() => ({
  page: undefined as unknown,
  settings: undefined as unknown,
  personalize: undefined as unknown,
  calls: [] as { name: string; args: unknown }[],
  answer: undefined as unknown,
  fail: null as string | null,
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// The bot check hands over a token at once.
vi.mock("@/components/shared/bot-challenge", async () => {
  const { useEffect } = await import("react");
  return {
    BotChallenge: ({ onToken, resetKey }: { onToken: (token: string) => void; resetKey?: number }) => {
      useEffect(() => onToken("challenge-ok"), [onToken, resetKey]);
      return null;
    },
  };
});
vi.mock("convex/react", () => {
  const call = (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    state.calls.push({ name: getFunctionName(ref), args });
    if (state.fail) throw new Error(state.fail);
    return state.answer;
  };
  return { useQuery: () => state.page, useMutation: call, useAction: call };
});
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => (getFunctionName(ref) === "personalize:get" ? state.personalize : state.settings),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  state.page = undefined;
  state.settings = undefined;
  state.personalize = undefined;
  state.calls = [];
  state.answer = undefined;
  state.fail = null;
});

async function open(Page: typeof UnsubscribePage, token = "tok.en.pa.rt") {
  await act(async () => {
    render(
      <Suspense fallback={null}>
        <Page params={Promise.resolve({ token })} />
      </Suspense>,
    );
  });
}
const noPlaceholders = () => expect(document.querySelectorAll("[placeholder]")).toHaveLength(0);

describe("the unsubscribe page", () => {
  it("asks first; opening it calls nothing; the button stops with the link's token", async () => {
    state.page = { state: "subscribed", orgName: "Sunrise Realty", address: "d•••@example.com" };
    await open(UnsubscribePage);
    expect(screen.getByText("Stop newsletters and other marketing emails from Sunrise Realty to d•••@example.com?")).toBeInTheDocument();
    // Only what is true through the product: an agent cannot email a stopped contact from it.
    expect(screen.getByText("This lasts until you ask to get them again.")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/reply to you/i);
    expect(state.calls).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Unsubscribe" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "unsubscribe:stop", args: { token: "tok.en.pa.rt" } }]));
    noPlaceholders();
  });

  it("says plainly when the link did not work, never to reply to the email", async () => {
    state.page = { state: "invalid" };
    await open(UnsubscribePage);
    expect(screen.getByRole("heading", { name: "This link did not work" })).toBeInTheDocument();
    expect(screen.getByText("Open it again from the unsubscribe link at the bottom of the email.")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/reply/i);
  });

  it("for an address no longer on file: nothing changed, and the workspace's own email only when it has one", async () => {
    state.page = { state: "moved", orgName: "Sunrise Realty", contactEmail: "sam@sunrise.test" };
    await open(UnsubscribePage);
    expect(screen.getByText(/This link is for an address that is no longer on file\. Nothing was changed\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "sam@sunrise.test" })).toHaveAttribute("href", "mailto:sam@sunrise.test");
    expect(screen.queryByRole("button")).toBeNull();
    cleanup();
    state.page = { state: "moved", orgName: "Sunrise Realty", contactEmail: null };
    await open(UnsubscribePage);
    expect(screen.queryByRole("link")).toBeNull();
    expect(document.body).not.toHaveTextContent(/write to/);
  });

  it("after a spam complaint: says why, and offers no way back", async () => {
    state.page = { state: "spam", orgName: "Sunrise Realty", address: "d•••@example.com", fromThisAddress: true };
    await open(UnsubscribePage);
    expect(screen.getByText("You reported one of these emails as spam, so Sunrise Realty cannot email this address.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says 'this address was reported' when the complaint came from another address in the household", async () => {
    state.page = { state: "spam", orgName: "Sunrise Realty", address: "d•••@example.com", fromThisAddress: false };
    await open(UnsubscribePage);
    expect(screen.getByText("An email address on your record with Sunrise Realty was reported as spam, so Sunrise Realty cannot email you.")).toBeInTheDocument();
  });

  it("when the agent stopped them too: who can switch them back on, and how; no email me again", async () => {
    state.page = { state: "agent", orgName: "Sunrise Realty", address: "d•••@example.com", linkOnTop: true, contactEmail: "sam@sunrise.test" };
    await open(UnsubscribePage);
    expect(screen.getByText(/Sunrise Realty had also stopped these emails, so they cannot be switched back on from here\./)).toHaveTextContent(
      "If you want them again, contact Sunrise Realty at sam@sunrise.test: they can send you an email with a button to confirm.",
    );
    expect(screen.queryByRole("button", { name: "Email me again" })).toBeNull();
  });

  it("when only the agent stopped them: says unsubscribing too means it starts again only on their confirmation", async () => {
    state.page = { state: "agent", orgName: "Sunrise Realty", address: "d•••@example.com", linkOnTop: false, contactEmail: null };
    await open(UnsubscribePage);
    expect(
      screen.getByText(
        "Sunrise Realty has already stopped these emails. If you unsubscribe here as well, they can only start again when you confirm from your email.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Unsubscribe" })).toBeEnabled();
  });

  it("unsubscribed by the link: email me again sends after the bot check, with a hidden field only bots fill", async () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-key-test");
    state.page = { state: "unsubscribed", orgName: "Sunrise Realty", address: "d•••@example.com", canAskAgain: true, againWorks: true };
    state.answer = { ok: true, message: "We sent a link to that address. Open it within a day and press Email me again." };
    await open(UnsubscribePage);
    expect(screen.getByText("Sunrise Realty will not send marketing emails to d•••@example.com.")).toBeInTheDocument();
    expect(state.calls).toEqual([]);
    noPlaceholders();
    const hidden = document.getElementById("again-website") as HTMLInputElement;
    expect(hidden.tabIndex).toBe(-1);
    expect(hidden.closest("[aria-hidden='true']")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Email me again" }));
    await waitFor(() =>
      expect(state.calls).toEqual([
        { name: "unsubscribeActions:requestAgain", args: { token: "tok.en.pa.rt", challenge: "challenge-ok", website: undefined } },
      ]),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("We sent a link to that address.");
  });

  it("when email me again cannot work here: a calm line, no warning box and no dead button", async () => {
    const line = "Getting these emails again by link is not available right now. To get them again, contact Sunrise Realty.";
    // The server cannot send it (no email service or bot check), with the page's key set.
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-key-test");
    state.page = { state: "unsubscribed", orgName: "Sunrise Realty", address: "d•••@example.com", canAskAgain: true, againWorks: false };
    await open(UnsubscribePage);
    expect(screen.getByText("Sunrise Realty will not send marketing emails to d•••@example.com.")).toBeInTheDocument();
    expect(screen.getByText(line)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Email me again" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.body).not.toHaveTextContent(/temporarily unavailable/);
    cleanup();
    // The page has no bot-check key.
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "");
    state.page = { state: "unsubscribed", orgName: "Sunrise Realty", address: "d•••@example.com", canAskAgain: true, againWorks: true };
    await open(UnsubscribePage);
    expect(screen.getByText(line)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Email me again" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("offers no email me again for a deleted contact", async () => {
    state.page = { state: "unsubscribed", orgName: "Sunrise Realty", address: "d•••@example.com", canAskAgain: false, againWorks: true };
    await open(UnsubscribePage);
    expect(screen.queryByRole("button", { name: "Email me again" })).toBeNull();
  });
});

describe("the email-me-again page", () => {
  it("opening it changes nothing; the button switches emails back on", async () => {
    state.page = { state: "ready", orgName: "Sunrise Realty", address: "d•••@example.com" };
    state.answer = "restarted";
    await open(EmailAgainPage, "a.b.c.d.e.f");
    expect(screen.getByText("Get emails from Sunrise Realty again?")).toBeInTheDocument();
    expect(state.calls).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Email me again" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "unsubscribe:confirmAgain", args: { token: "a.b.c.d.e.f" } }]));
    expect(await screen.findByText("Sunrise Realty can send you marketing emails again.")).toBeInTheDocument();
  });

  it.each([
    [{ state: "invalid" }, "Open it again from the email. Nothing was changed."],
    [{ state: "expired", orgName: "Sunrise Realty" }, /Use the unsubscribe link at the bottom of any email from Sunrise Realty/],
    [{ state: "used", orgName: "Sunrise Realty" }, /already been used/],
    [{ state: "moved", orgName: "Sunrise Realty" }, "This link is for an address that is no longer on file. Nothing was changed."],
  ])("says why nothing changed: %o", async (page, text) => {
    state.page = page;
    await open(EmailAgainPage, "a.b.c.d.e.f");
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("the mailing address box", () => {
  it("has a label, help, an example under the box and no placeholder, and saves", async () => {
    state.settings = { physicalAddress: null };
    render(<MailingAddressSettings />);
    const box = screen.getByLabelText("Mailing address");
    expect(box).not.toHaveAttribute("placeholder");
    expect(box).toHaveAccessibleDescription(
      expect.stringContaining("a P.O. box registered with USPS, or a private mailbox at a commercial mail receiving agency"),
    );
    expect(box).toHaveAccessibleDescription(expect.stringContaining("For example: 123 Main St, Suite 4, Fort Myers, FL 33901"));
    expect(screen.getByRole("status")).toHaveTextContent("Until this is filled in, no newsletter or follow-up email is sent.");
    expect(screen.getByRole("button", { name: "Save mailing address" })).toBeDisabled();
    fireEvent.change(box, { target: { value: "PO Box 12, Fort Myers, FL 33902" } });
    fireEvent.click(screen.getByRole("button", { name: "Save mailing address" }));
    await waitFor(() =>
      expect(state.calls).toEqual([
        { name: "websiteSettings:updateMailingAddress", args: { physicalAddress: "PO Box 12, Fort Myers, FL 33902" } },
      ]),
    );
  });

  it("tells a member who is not an admin who can change it", async () => {
    const { toast } = await import("sonner");
    state.settings = { physicalAddress: null };
    state.fail = "[CONVEX M(websiteSettings:updateMailingAddress)] Server Error Uncaught Error: Only the owner or an admin can change the mailing address.";
    render(<MailingAddressSettings />);
    fireEvent.change(screen.getByLabelText("Mailing address"), { target: { value: "1 Main St" } });
    fireEvent.click(screen.getByRole("button", { name: "Save mailing address" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Only the owner or an admin can change the mailing address."));
  });

  it("offers the office address from Personalize while the box is empty; it fills the box and is saved only on Save", async () => {
    state.settings = { physicalAddress: null };
    state.personalize = { officeAddress: "2200 Main St, Suite 4, Fort Myers, FL 33901" };
    render(<MailingAddressSettings />);
    fireEvent.click(screen.getByRole("button", { name: "Use your office address: 2200 Main St, Suite 4, Fort Myers, FL 33901" }));
    expect(screen.getByLabelText("Mailing address")).toHaveValue("2200 Main St, Suite 4, Fort Myers, FL 33901");
    expect(state.calls).toEqual([]);
    expect(screen.queryByRole("button", { name: /^Use your office address/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save mailing address" }));
    await waitFor(() =>
      expect(state.calls).toEqual([
        { name: "websiteSettings:updateMailingAddress", args: { physicalAddress: "2200 Main St, Suite 4, Fort Myers, FL 33901" } },
      ]),
    );
  });

  it("does not offer the office address when there is none, or once an address is saved", () => {
    state.settings = { physicalAddress: null };
    state.personalize = { officeAddress: "" };
    const view = render(<MailingAddressSettings />);
    expect(screen.queryByRole("button", { name: /^Use your office address/ })).toBeNull();
    view.unmount();
    state.settings = { physicalAddress: "100 Test Way, Fort Myers, FL 33901" };
    state.personalize = { officeAddress: "2200 Main St, Fort Myers, FL 33901" };
    render(<MailingAddressSettings />);
    expect(screen.queryByRole("button", { name: /^Use your office address/ })).toBeNull();
  });

  it("shows the saved address with no warning", () => {
    state.settings = { physicalAddress: "100 Test Way, Fort Myers, FL 33901" };
    render(<MailingAddressSettings />);
    expect(screen.getByLabelText("Mailing address")).toHaveValue("100 Test Way, Fort Myers, FL 33901");
    expect(screen.getByRole("status")).toHaveTextContent("");
  });
});

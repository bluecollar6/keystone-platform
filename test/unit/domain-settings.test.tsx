import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ConvexError } from "convex/values";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DomainSettingsPage from "@/app/(dashboard)/dashboard/settings/domain/page";

const state = vi.hoisted(() => ({
  settings: undefined as unknown,
  websiteOn: true,
  calls: [] as Array<{ name: string; args: unknown }>,
  answers: {} as Record<string, () => unknown>,
}));
const call = vi.hoisted(() => (name: string) => async (args: unknown) => {
  state.calls.push({ name, args });
  return await state.answers[name]?.();
});
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => call(getFunctionName(ref)),
  useAction: (ref: Parameters<typeof getFunctionName>[0]) => call(getFunctionName(ref)),
}));
vi.mock("@/hooks/use-authed-query", () => ({ useAuthedQuery: () => state.settings }));
vi.mock("@/lib/feature-readiness", async (original) => ({
  ...(await original<object>()),
  featureOn: (key: string) => key === "agentWebsite" && state.websiteOn,
}));

const base = {
  canEdit: true, subdomain: "sam", customDomain: null as string | null, customDomainVerified: false, websiteStarted: false,
  emailStarted: false, resendDomainVerified: false, emailDnsRecords: [] as { type: string; name: string; value: string; priority?: number }[],
  cnameTarget: "sites.platform.test", canConnect: true, canSendFrom: true,
};
const SAVED = { customDomain: "www.sam.test", websiteStarted: true };
const CONNECTED = { ...SAVED, customDomainVerified: true };
const RECORDS = [
  { type: "MX", name: "send.www", value: "feedback.mail.test" },
  { type: "TXT", name: "key.www", value: "p=MIGf".repeat(30) },
];
const open = (change: Partial<typeof base> = {}) => {
  state.settings = { ...base, ...change };
  return render(<DomainSettingsPage />);
};
const button = (name: string) => screen.getByRole("button", { name });
const press = async (name: string) => act(async () => fireEvent.click(button(name)));
const names = () => state.calls.map((one) => one.name);

beforeEach(() => {
  Object.assign(state, { settings: undefined, websiteOn: true, calls: [], answers: {} });
  vi.clearAllMocks();
});
afterEach(() => {
  // On every state: no server words, no grey example text, no address nobody can open.
  expect(document.body.textContent).not.toMatch(/realplatform|cloudflare|resend|provider|administrator|configur|undefined|\$/i);
  expect(document.querySelectorAll("[placeholder]")).toHaveLength(0);
  cleanup();
});

describe("Settings → Domain, before it can be used", () => {
  it("says it cannot be done yet and why, with nothing to type in or press", () => {
    state.websiteOn = false;
    open({ canConnect: false, canSendFrom: false });
    expect(
      screen.getByText("You cannot connect your own web address yet. Your website is not on the internet yet. There is nothing for you to do here for now."),
    ).toBeInTheDocument();
    for (const role of ["button", "textbox", "link"]) expect(screen.queryAllByRole(role)).toEqual([]);
  });

  it.each([
    ["the website is off", false, true],
    ["the accounts behind it are missing", true, false],
    ["the backend does not say", true, undefined],
  ])("stays closed when %s", (_why, websiteOn, canConnect) => {
    state.websiteOn = websiteOn;
    open({ canConnect } as Partial<typeof base>);
    expect(screen.getByText(/You cannot connect your own web address yet\./)).toBeInTheDocument();
    expect(screen.queryByText(/not on the internet/) === null).toBe(websiteOn);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("an address saved earlier but never proven is shown as not in use, and can be removed", () => {
    state.websiteOn = false;
    open({ ...SAVED, canConnect: false, canSendFrom: false });
    expect(screen.getByText("www.sam.test")).toBeInTheDocument();
    expect(screen.getByText(/^Saved, but not in use\./)).toBeInTheDocument();
    expect(screen.getAllByRole("button").map((one) => one.textContent)).toEqual(["Remove this address"]);
  });

  it.each([
    [true, "Connected when it was last checked. It opens your website.", /It stops opening your website\. Links and QR codes made with it stop working\. Emails stop going out from it\./],
    [false, "Connected when it was last checked. Your links and QR codes use it. Your website is not on the internet yet.", /^Links and QR codes made with it stop working\. Emails stop going out from it\./],
  ])("a proven address stays in use when something goes missing later (website on: %s), and Remove says what stops", async (websiteOn, says, stops) => {
    state.websiteOn = websiteOn;
    open({ ...CONNECTED, emailStarted: true, resendDomainVerified: true, emailDnsRecords: RECORDS, canConnect: false, canSendFrom: false });
    expect(screen.getByText(says)).toBeInTheDocument();
    expect(screen.queryByText(/not in use/)).toBeNull();
    expect(screen.getByText("noreply@www.sam.test")).toBeInTheDocument();
    expect(screen.getAllByRole("button").map((one) => one.textContent)).toEqual(["Remove this address"]);
    await press("Remove this address");
    expect(within(screen.getByRole("alertdialog")).getByText(stops)).toBeInTheDocument();
    expect(screen.getByRole("alertdialog")).not.toHaveTextContent("nothing stops working");
    // Nobody can connect one now, so it is not promised.
    expect(screen.getByRole("alertdialog")).toHaveTextContent("You cannot connect it again here for now.");
    expect(screen.getByRole("alertdialog")).not.toHaveTextContent("You can connect it again");
  });

  it("someone who cannot change it sees nothing to press, and while it loads nothing is claimed", () => {
    const { unmount } = open({ ...SAVED, canEdit: false });
    expect(screen.getByText("Only the workspace’s owner or an admin can see or change this.")).toBeInTheDocument();
    expect(screen.queryAllByRole("button")).toEqual([]);
    unmount();
    state.settings = undefined;
    render(<DomainSettingsPage />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading your web address…");
  });
});

describe("Settings → Domain, connecting an address", () => {
  const box = () => screen.getByRole("textbox", { name: "The address you own" });

  it("takes what the browser's bar shows, and gives the example under the box", async () => {
    open();
    expect(box()).toHaveAccessibleDescription(/For example: www\.yourname\.com/);
    fireEvent.change(box(), { target: { value: " https://WWW.Sam.test/about?x=1 " } });
    await press("Connect this address");
    expect(state.calls).toEqual([{ name: "domainActions:configureWebsite", args: { domain: "www.sam.test" } }]);
  });

  it("says what is wrong beside the box and keeps what was typed", async () => {
    open();
    await press("Connect this address");
    expect(screen.getByRole("alert")).toHaveTextContent("Type your web address first.");
    expect(state.calls).toEqual([]);
    state.answers["domainActions:configureWebsite"] = () => {
      throw new ConvexError("Another workspace already uses that web address.");
    };
    fireEvent.change(box(), { target: { value: "www.taken.test" } });
    await press("Connect this address");
    expect(box()).toHaveAccessibleDescription(/Another workspace already uses that web address\./);
    expect(box()).toHaveValue("www.taken.test");
    // A live backend hides the words of any other error.
    state.answers["domainActions:configureWebsite"] = () => {
      throw new Error("[CONVEX A(domainActions:configureWebsite)] [Request ID: 1] Server Error");
    };
    await press("Connect this address");
    expect(screen.getByRole("alert")).toHaveTextContent("That address could not be connected. Try again.");
  });

  it("a failure after the address was saved is still said, beside the button that tries again, and goes with the next press", async () => {
    const words = "The address could not be connected just now. Try again in a few minutes.";
    const view = open();
    const saves = (change: Partial<typeof base>) => {
      state.settings = { ...base, ...change };
      view.rerender(<DomainSettingsPage />);
    };
    state.answers["domainActions:configureWebsite"] = () => {
      // Saved first, so the page already shows the steps when the refusal arrives.
      saves({ customDomain: "www.sam.test" });
      throw new ConvexError(words);
    };
    fireEvent.change(box(), { target: { value: "www.sam.test" } });
    await press("Connect this address");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(words);

    state.answers["domainActions:configureWebsite"] = () => undefined;
    state.answers["domainActions:verifyWebsite"] = () => ({ verified: false });
    await press("Check the address");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText(/^Not ready yet\./)).toBeInTheDocument();
  });

  it("removing an address clears what was said about it and what was typed; the question keeps its name to the end", async () => {
    const view = open();
    state.answers["domainActions:configureWebsite"] = () => {
      state.settings = { ...base, customDomain: "www.sam.test" };
      view.rerender(<DomainSettingsPage />);
      throw new ConvexError("The address could not be connected just now. Try again in a few minutes.");
    };
    fireEvent.change(box(), { target: { value: "www.sam.test" } });
    await press("Connect this address");
    await press("Remove this address");
    let titleWhenGone: string | null = null;
    state.answers["domains:removeCustomDomain"] = () => {
      state.settings = base;
      act(() => view.rerender(<DomainSettingsPage />));
      titleWhenGone = screen.getByRole("alertdialog").querySelector("h2")!.textContent;
    };
    await press("Remove it");
    expect(titleWhenGone).toBe("Remove www.sam.test?");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(box()).toHaveValue("");
  });

  it("what was said about an address goes when another tab removes it", async () => {
    const view = open();
    const now = (change: Partial<typeof base>) => {
      state.settings = { ...base, ...change };
      view.rerender(<DomainSettingsPage />);
    };
    state.answers["domainActions:configureWebsite"] = () => {
      now({ customDomain: "www.sam.test" });
      throw new ConvexError("The address could not be connected just now. Try again in a few minutes.");
    };
    fireEvent.change(box(), { target: { value: "www.sam.test" } });
    await press("Connect this address");
    expect(screen.getByRole("alert")).toBeInTheDocument();
    act(() => now({}));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(box()).toHaveValue("");
    expect(box()).not.toHaveAttribute("aria-invalid");

    // The same for "Not ready yet", when another tab put a different address there.
    state.answers["domainActions:verifyWebsite"] = () => ({ verified: false });
    act(() => now(SAVED));
    await press("Check the address");
    expect(screen.getByText(/^Not ready yet\./)).toBeInTheDocument();
    act(() => now({ ...SAVED, customDomain: "www.other.test" }));
    expect(screen.queryByText(/^Not ready yet\./)).toBeNull();
  });

  it("shows the whole record to add, each part with its own Copy", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: write } });
    open(SAVED);
    expect(screen.getByText("Not connected yet. Two steps are left.")).toBeInTheDocument();
    await press("Copy the name of the record");
    await press("Copy the value of the record");
    expect(write.mock.calls).toEqual([["www.sam.test"], ["sites.platform.test"]]);
    write.mockRejectedValue(new Error("blocked"));
    await press("Copy the value of the record");
    expect(toast.error).toHaveBeenCalledWith("It could not be copied. Select it and copy it yourself.");
    vi.unstubAllGlobals();
  });

  it("a check that finds nothing says so without claiming more; a half-finished address is finished first", async () => {
    state.answers["domainActions:verifyWebsite"] = () => ({ verified: false });
    const { unmount } = open(SAVED);
    await press("Check the address");
    expect(names()).toEqual(["domainActions:verifyWebsite"]);
    expect(screen.getByText(/^Not ready yet\./)).toBeInTheDocument();
    unmount();
    state.calls = [];
    open({ ...SAVED, websiteStarted: false });
    await press("Check the address");
    expect(names()).toEqual(["domainActions:configureWebsite", "domainActions:verifyWebsite"]);
  });
});

describe("Settings → Domain, email and removing", () => {
  it("email is only offered once the address is connected, and shows its records whole", async () => {
    const first = open(SAVED);
    expect(screen.queryByRole("heading", { name: "Email from your address" })).toBeNull();
    first.unmount();
    const second = open(CONNECTED);
    expect(screen.getByText("Connected when it was last checked. It opens your website.")).toBeInTheDocument();
    await press("Show me the records");
    expect(names()).toEqual(["domainActions:configureEmail"]);
    second.unmount();
    state.answers["domainActions:verifyEmail"] = () => ({ verified: false });
    open({ ...CONNECTED, emailStarted: true, emailDnsRecords: RECORDS });
    for (const record of RECORDS) expect(screen.getByText(record.value)).toBeInTheDocument();
    await press("Check the email records");
    expect(screen.getByText(/^Not ready yet\./)).toBeInTheDocument();
  });

  it("a mail record shows the priority its domain host asks for, with its own Copy; other records have none", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: write } });
    open({ ...CONNECTED, emailStarted: true, emailDnsRecords: [{ ...RECORDS[0], priority: 10 }, RECORDS[1]] });
    const [mail, key] = screen.getAllByRole("listitem").filter((item) => /record$/.test(item.querySelector("p")?.textContent ?? ""));
    expect(within(mail).getAllByRole("term").map((term) => term.textContent)).toEqual(["Name", "Value", "Priority"]);
    expect(within(mail).getByText("10")).toBeInTheDocument();
    expect(within(key).getAllByRole("term").map((term) => term.textContent)).toEqual(["Name", "Value"]);
    await press("Copy the priority of record 1");
    expect(write).toHaveBeenCalledWith("10");
    vi.unstubAllGlobals();
  });

  it("names the address emails go out from only once its records are proven", () => {
    const done = { ...CONNECTED, emailStarted: true, resendDomainVerified: true, emailDnsRecords: RECORDS };
    const first = open(done);
    expect(screen.getByText("noreply@www.sam.test")).toBeInTheDocument();
    first.unmount();
    open({ ...done, resendDomainVerified: false, canSendFrom: false });
    expect(screen.queryByText("noreply@www.sam.test")).toBeNull();
    expect(screen.getByText(/^Emails cannot be sent from your own address yet\./)).toBeInTheDocument();
  });

  it("Remove asks first and says what stops; Keep it changes nothing", async () => {
    open({ ...CONNECTED, emailStarted: true, resendDomainVerified: true });
    await press("Remove this address");
    const box = within(screen.getByRole("alertdialog", { name: "Remove www.sam.test?" }));
    expect(box.getByText(/It stops opening your website\. Links and QR codes made with it stop working\. Emails stop going out from it\./)).toBeInTheDocument();
    await act(async () => fireEvent.click(box.getByRole("button", { name: "Keep it" })));
    expect(state.calls).toEqual([]);
    await press("Remove this address");
    await press("Remove it");
    expect(names()).toEqual(["domains:removeCustomDomain"]);
  });

  it("removing one that is not in use says nothing stops, and a refusal is said in plain words", async () => {
    state.answers["domains:removeCustomDomain"] = () => {
      throw new Error("[CONVEX M(domains:removeCustomDomain)] [Request ID: 1] Server Error");
    };
    open(SAVED);
    await press("Remove this address");
    expect(screen.getByRole("alertdialog")).toHaveTextContent("It is not in use, so nothing stops working. You can connect it again later, with new records. Any records");
    await press("Remove it");
    expect(toast.error).toHaveBeenCalledWith("The address was not removed. Try again.");
  });
});

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { OpenHouseSection } from "@/components/dashboard/property-open-house";
import { ONLINE_WORDS, type SignInProperty } from "@/components/dashboard/property-open-house-page";
import { openHouseSignText, signFileName } from "@/components/dashboard/property-open-house-sign-pdf";
import type * as SignPdf from "@/components/dashboard/property-open-house-sign-pdf";
import type { Id } from "../../convex/_generated/dataModel";

/** The property's Open house screen and the online sign-in page: with its switch off, and on. */

const state = vi.hoisted(() => ({
  on: true,
  list: undefined as unknown,
  code: null as string | null | undefined,
  org: undefined as unknown,
  /** Every query asked for, but not the ones skipped. */
  asked: [] as { name: string; args: unknown }[],
  calls: [] as { name: string; args: unknown }[],
  answer: null as unknown,
  fail: null as string | null,
  sign: vi.fn(async (_input: unknown) => {}),
}));
vi.mock("@/lib/feature-readiness", () => ({ featureOn: (key: string) => key === "openHouseSignIn" && state.on }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "agent-1" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    state.calls.push({ name: getFunctionName(ref), args });
    if (state.fail) throw new Error(`[CONVEX M(x)] Server Error\nUncaught Error: ${state.fail}\n    at handler`);
    return state.answer;
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    const name = getFunctionName(ref);
    if (args !== "skip") state.asked.push({ name, args });
    return { "openHouseVisits:list": state.list, "openHouseSignIn:codeFor": state.code, "organizations:getCurrent": state.org }[name];
  },
}));
vi.mock("@/components/dashboard/property-open-house-sign-pdf", async (original) => ({
  ...(await original<typeof SignPdf>()),
  downloadOpenHouseSignPdf: state.sign,
}));

const NO_VISITORS = { visitors: [], full: false, textingSetUp: false };
const REAL = { subdomain: "gulf", customDomain: "gulfhomes.test", customDomainVerified: true };
const writeText = vi.fn(async (_text: string) => {});

beforeEach(() => {
  // Tuesday, December 15, 2026 on the agent's calendar.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 15, 10, 0) });
  Object.assign(state, { on: true, list: NO_VISITORS, code: null, org: REAL, asked: [], calls: [], answer: null, fail: null });
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

const house: SignInProperty = { _id: "p1" as Id<"properties">, address: "7 Egret Court", city: "Cape Coral", state: "FL", zip: "33904", stage: "live" };
const agent = { name: "Sam Agent", phone: "239-555-0100", email: "sam@example.com" };
const open = ({ canEdit = true, property = house, date = "2026-12-19" } = {}) => {
  if (date) window.localStorage.setItem("realplatform.openHouseSheetDate.v1:agent-1:p1", date);
  return render(<OpenHouseSection property={property} agent={agent} canEdit={canEdit} />);
};
const button = (name: string) => screen.queryByRole("button", { name });
const press = (name: string) => act(async () => void fireEvent.click(button(name)!));
const visitor = (extra: Record<string, unknown> = {}) => ({
  _id: "v1", visitedOn: "2026-12-12", contactId: "c-ana", name: "Ana Ruiz", sheetName: null, email: "ana@example.com", phone: "239-555-0101",
  sheetEmail: null, sheetPhone: null, texting: "notAgreed", ...extra,
});
const online = (extra: Record<string, unknown> = {}) => ({ timeline: null, preApproved: false, emailTicked: false, smsTicked: false, askWho: false, ...extra });

describe("with the switch off, the screen is as it was, word for word", () => {
  beforeEach(() => {
    state.on = false;
  });

  it("the cards and their words for someone who may edit, with a date picked and a code made", () => {
    state.code = "aB3dE6gH";
    const { container } = open();
    expect(screen.getAllByRole("heading").map((heading) => heading.textContent)).toEqual([
      "Open house", "Sign-in sheet", "Sign with a scan code", "Type in the paper sign-ins", "Who came",
    ]);
    for (const words of [
      "Print the sign-in sheet for the table. After the open house, type in who signed it: each visitor goes into your contacts.",
      "A sign with a scan code is not available yet: the page visitors would open is not ready. There is nothing for you to switch on. For now, print the paper sheet.",
      "Each visitor goes into your contacts, or joins the contact they already are. Nothing is sent to them.",
      "Agreeing to texts has to come from the visitor, on a form: a tick on paper does not count.",
      "Nobody added yet. Print the sheet, then type the sign-ins in here after the open house.",
    ]) {
      expect(screen.getByText(words)).toBeInTheDocument();
    }
    expect(screen.getAllByRole("button").map((one) => one.textContent)).toEqual(["Download sign-in sheet", "Add visitor"]);
    expect(container.textContent).not.toMatch(/online/i);
    expect(screen.queryByRole("link", { name: "See the page" })).toBeNull();
    // Nothing new is asked of the server either.
    expect([...new Set(state.asked.map((one) => one.name))]).toEqual(["openHouseVisits:list"]);
  });

  it("the words for someone who may only look", () => {
    open({ canEdit: false });
    for (const words of ["Who came to the open houses at this property.", "Only agents and owners can add visitors.", "Nobody added yet."]) expect(screen.getByText(words)).toBeInTheDocument();
  });

  it("the texting lines, and a visitor from paper", () => {
    state.list = { ...NO_VISITORS, visitors: [visitor({ sheetName: "A. Ruiz", sheetPhone: "239-555-0177" })] };
    const { unmount } = open();
    const item = () => [...screen.getByRole("listitem").querySelectorAll("a, p")].map((one) => one.textContent);
    expect(
      screen.getByText("Nobody on this list can be texted yet. Texting is not switched on, and a visitor has to agree on the online sign-in form, which is not available yet: a tick on paper does not count."),
    ).toBeInTheDocument();
    const said = ["Ana Ruiz", "Signed the sheet as A. Ruiz.", "ana@example.com · (239) 555-0101", "The sheet has a different phone: (239) 555-0177. Open Ana Ruiz to update the contact if it is new.", "Open Ana Ruiz"];
    expect(item()).toEqual(said);
    unmount();
    state.list = { visitors: [visitor()], full: false, textingSetUp: true };
    open();
    expect(item()).toEqual(["Ana Ruiz", "ana@example.com · (239) 555-0101", "Cannot be texted: they have not agreed. Agreeing happens on the online sign-in form, which is not available yet."]);
  });
});

describe("the sign-in page's card", () => {
  it("no page yet: made for the house and the day picked for the sheet", async () => {
    open();
    expect(screen.getByRole("heading", { name: "Sign-in page for this open house" })).toBeInTheDocument();
    expect(state.asked).toContainEqual({ name: "openHouseSignIn:codeFor", args: { propertyId: "p1", openHouseOn: "2026-12-19" } });
    await press("Make the sign-in page");
    expect(state.calls).toEqual([{ name: "openHouseSignIn:makeCode", args: { propertyId: "p1", openHouseOn: "2026-12-19" } }]);
  });

  it.each([["before the page is made", null], ["once it is made", "aB3dE6gH"]])("the screen has one filled button, Add visitor, %s", (_, code) => {
    state.code = code;
    open();
    const filled = screen.getAllByRole("button").filter((one) => one.getAttribute("data-variant") === "default" || one.classList.contains("bg-primary"));
    expect(filled.map((one) => one.textContent)).toEqual(["Add visitor"]);
  });

  it("a refusal is said under the button", async () => {
    state.fail = "This property is archived.";
    open();
    await press("Make the sign-in page");
    expect(screen.getByRole("alert")).toHaveTextContent("This property is archived.");
  });

  it.each([
    ["no date", { date: "" }, ONLINE_WORDS.pickDate],
    ["a date too far to print", { date: "2028-01-08" }, ONLINE_WORDS.pickDate],
    ["a day that has passed", { date: "2026-12-14" }, ONLINE_WORDS.passed],
    ["an archived property", { property: { ...house, archivedAt: 5 } }, ONLINE_WORDS.archived],
    ["a closed property", { property: { ...house, stage: "closed" } }, ONLINE_WORDS.closed],
  ])("%s: says why there is no page, and offers nothing that would not work", (_, how, words) => {
    state.code = "aB3dE6gH";
    open(how);
    expect(screen.getByText(words)).toBeInTheDocument();
    for (const name of ["Make the sign-in page", "Download the sign", "Copy the address"]) expect(button(name)).toBeNull();
    expect(state.asked.map((one) => one.name)).not.toContain("openHouseSignIn:codeFor");
  });

  it("made: the address to copy, one for the tablet, the sign, and a look at it", async () => {
    state.code = "aB3dE6gH";
    open();
    expect(screen.getByText("The page for Saturday, December 19, 2026 is ready.")).toBeInTheDocument();
    const url = "https://gulfhomes.test/open-house/aB3dE6gH";
    expect(screen.getByText(url)).toBeInTheDocument();
    await press("Copy the address");
    await press("Copy the tablet address");
    expect(writeText.mock.calls).toEqual([[url], [`${url}?tablet=1`]]);
    await press("Download the sign");
    expect(state.sign).toHaveBeenCalledWith({ address: "7 Egret Court", city: "Cape Coral", state: "FL", zip: "33904", date: "2026-12-19", url, agent });
    expect(screen.getByRole("link", { name: "See the page" })).toHaveAttribute("href", "/open-house/aB3dE6gH");
    expect(screen.getByText(ONLINE_WORDS.tablet)).toBeInTheDocument();
  });

  it("a copy the browser refuses, and a sign that could not be made, are said", async () => {
    state.code = "aB3dE6gH";
    writeText.mockRejectedValueOnce(new Error("no"));
    state.sign.mockRejectedValueOnce(new Error("no"));
    open();
    await press("Copy the address");
    expect(screen.getByRole("alert")).toHaveTextContent(ONLINE_WORDS.copyRefused);
    await press("Download the sign");
    expect(screen.getByRole("alert")).toHaveTextContent(ONLINE_WORDS.signFailed);
  });

  it("while the website address is only the stand-in, no address is given out and no sign is printed, and it says why", () => {
    Object.assign(state, { code: "aB3dE6gH", org: { subdomain: "gulf", customDomain: "gulfhomes.test", customDomainVerified: false } });
    const { container } = open();
    for (const name of ["Download the sign", "Copy the address", "Copy the tablet address"]) {
      expect(button(name)).toBeDisabled();
      expect(button(name)).toHaveAccessibleDescription(ONLINE_WORDS.noAddress);
    }
    expect(container.textContent).not.toContain("realplatform.com");
    // It can still be looked at, and says that signing in there is real.
    expect(screen.getByRole("link", { name: "See the page" })).toHaveAccessibleDescription(
      "“See the page” opens the real page. Anyone who signs in there is added to your visitors and your contacts, so use it to look only.",
    );
  });

  it("someone who may only look sees the page that is there, and cannot make one", () => {
    const { unmount } = open({ canEdit: false });
    expect(screen.getByText(ONLINE_WORDS.viewerNone)).toBeInTheDocument();
    expect(button("Make the sign-in page")).toBeNull();
    unmount();
    state.code = "aB3dE6gH";
    open({ canEdit: false });
    expect(button("Download the sign")).toBeEnabled();
  });

  it("the screen no longer says that the online page is not available", () => {
    state.list = { visitors: [visitor()], full: false, textingSetUp: true };
    const { container, unmount } = open();
    expect(screen.getByText(ONLINE_WORDS.intro)).toBeInTheDocument();
    expect(screen.getByText(ONLINE_WORDS.notAgreed)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/not available yet/);
    unmount();
    state.list = { ...NO_VISITORS, visitors: [visitor()] };
    const again = open();
    expect(screen.getByText(ONLINE_WORDS.textingOff)).toBeInTheDocument();
    expect(again.container.textContent).not.toMatch(/not available yet/);
    again.unmount();
    state.list = NO_VISITORS;
    open();
    expect(screen.getByText(ONLINE_WORDS.empty)).toBeInTheDocument();
  });
});

describe("visitors who signed in online", () => {
  const item = () => screen.getByRole("listitem");

  it("says what they answered, and that a box they ticked does not count", () => {
    state.list = { ...NO_VISITORS, visitors: [visitor({ sheetPhone: "239-555-0177", online: online({ timeline: "3-6 months", preApproved: true, emailTicked: true, smsTicked: true }) })] };
    open();
    expect(item()).toHaveTextContent("Signed in online · Buying timeline: 3-6 months · Says they are pre-approved");
    expect(item()).toHaveTextContent("They ticked the box for marketing emails and for texts. It does not count, because the email or phone they typed was already in your contacts and anyone can type it.");
    expect(item()).toHaveTextContent("They typed a different phone: (239) 555-0177.");
    expect(item()).not.toHaveTextContent(/sheet/i);
  });

  it("nothing about boxes when none was left uncounted", () => {
    state.list = { ...NO_VISITORS, visitors: [visitor({ online: online() })] };
    open();
    expect(item()).toHaveTextContent("Signed in online");
    expect(item()).not.toHaveTextContent(/ticked/);
  });

  const LUIS = visitor({ sheetName: "Luis Ruiz", sheetPhone: "239-555-0177", online: online({ askWho: true }) });

  it.each([
    ["Yes, they are Ana Ruiz", "same", "Ana Ruiz"],
    ["No, add Luis Ruiz as a new contact", "new", "Luis Ruiz"],
  ])("signed in with a contact's details under another name: asked, and answered '%s'", async (label, answer, name) => {
    Object.assign(state, { list: { ...NO_VISITORS, visitors: [LUIS] }, answer: { contactId: "c", name } });
    open();
    const question = within(item()).getByRole("group", { name: "Who is Luis Ruiz?" });
    expect(question).toHaveTextContent("Luis Ruiz signed in with an email or phone number that is on Ana Ruiz in your contacts. Are they the same person?");
    expect(question).toHaveTextContent("They also typed: (239) 555-0177");
    // Ana's own email and phone are not shown as his.
    expect(item()).not.toHaveTextContent("ana@example.com");
    expect(item()).not.toHaveTextContent(/texted/);
    await press(label);
    expect(state.calls).toEqual([{ name: "openHouseVisits:sayWho", args: { id: "v1", answer } }]);
    expect(toast.success).toHaveBeenCalledWith(`Done. ${name} is on the list for this open house.`);
  });

  it("an answer that was refused is said there; someone who may only look is not asked", async () => {
    Object.assign(state, { list: { ...NO_VISITORS, visitors: [LUIS] }, fail: "That contact was removed." });
    const { unmount } = open();
    await press("Yes, they are Ana Ruiz");
    expect(within(item()).getByRole("alert")).toHaveTextContent("That contact was removed.");
    unmount();
    open({ canEdit: false });
    expect(within(item()).queryByRole("button")).toBeNull();
    expect(item()).toHaveTextContent("An agent or owner can answer this.");
  });

  it("taking them off the list names them, not the contact, and never says they are in the contacts", async () => {
    state.list = { ...NO_VISITORS, visitors: [LUIS] };
    open();
    await press("Take Luis Ruiz off the list");
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("Take Luis Ruiz off this list?");
    expect(dialog).not.toHaveTextContent("stays in your contacts");
    await press("Take off the list");
    expect(toast.success).toHaveBeenCalledWith("Taken off the list.");
  });
});

describe("the sign", () => {
  it("says the house, the day, how to sign in and the address in words, and nothing they agree to", () => {
    const text = openHouseSignText({ ...house, date: "2026-12-19", url: "https://gulfhomes.test/open-house/aB3dE6gH", agent });
    expect(text).toMatchObject({
      title: "Open house", address: "7 Egret Court", place: "Cape Coral, FL 33904", date: "Saturday, December 19, 2026", scan: "Scan to sign in",
      url: "gulfhomes.test/open-house/aB3dE6gH",
    });
    expect(text.agentLines.join(" ")).toContain("Sam Agent");
    expect(JSON.stringify(text)).not.toMatch(/agree|consent|realplatform/i);
    expect(signFileName("7 Egret Court", "2026-12-19")).toBe("open-house-sign-7-egret-court-2026-12-19.pdf");
  });
});

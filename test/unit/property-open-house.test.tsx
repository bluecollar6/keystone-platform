import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { OPEN_HOUSE_WORDS, OpenHouseSection } from "@/components/dashboard/property-open-house";
import { forgetOpenHouseDrafts, openHouseDraftAt, readOpenHouseDraft } from "@/lib/open-house-drafts";
import {
  AGREED_TEXTING_OFF,
  TEXTING_OFF_LINE,
  VISITOR_MESSAGES,
  VISITOR_TEXTING,
  VISITOR_TEXTING_LINES,
} from "../../convex/lib/openHouseVisits";
import type { Id } from "../../convex/_generated/dataModel";

const state = vi.hoisted(() => ({
  list: { visitors: [], full: false, textingSetUp: true } as unknown,
  calls: [] as { name: string; args: unknown }[],
  answer: null as unknown,
  /** Answers for the next calls in turn, before `answer`. */
  answers: [] as unknown[],
  fail: null as string | null,
  hold: null as Promise<void> | null,
  pdf: vi.fn(async (_input: unknown) => {}),
}));

vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "agent-1" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() } }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    state.calls.push({ name: getFunctionName(ref), args });
    if (state.hold) await state.hold;
    if (state.fail) throw new Error(`[CONVEX M(x)] Server Error\nUncaught Error: ${state.fail}\n    at handler`);
    return state.answers.length ? state.answers.shift() : state.answer;
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => (getFunctionName(ref) === "openHouseVisits:list" ? state.list : undefined),
}));
vi.mock("@/components/dashboard/property-open-house-pdf", () => ({ downloadOpenHouseSheetPdf: state.pdf }));

beforeEach(() => {
  // A fixed day on the agent's calendar: Tuesday, December 15, 2026.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 15, 10, 0) });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
  state.list = { visitors: [], full: false, textingSetUp: true };
  state.calls = [];
  state.answer = null;
  state.answers = [];
  state.fail = null;
  state.hold = null;
  window.sessionStorage.clear();
  window.localStorage.clear();
});

const house = { _id: "p1" as Id<"properties">, address: "7 Egret Court", city: "Cape Coral", state: "FL", zip: "33904" };
const agent = { name: "Sam Agent", phone: "239-555-0100", email: "sam@example.com" };
const open = (canEdit = true, withAgent: typeof agent | null = agent) => render(<OpenHouseSection property={house} agent={withAgent} canEdit={canEdit} />);
const box = (label: RegExp) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: RegExp, value: string) => fireEvent.change(box(label), { target: { value } });
const visitor = (id: string, name: string, visitedOn: string, extra: Record<string, unknown> = {}) => ({
  _id: id,
  visitedOn,
  contactId: `c-${id}`,
  name,
  sheetName: null,
  email: `${name.toLowerCase().split(" ")[0]}@example.com`,
  phone: null,
  sheetEmail: null,
  sheetPhone: null,
  texting: "notAgreed",
  ...extra,
});

describe("open house tool: the sheet and the sign", () => {
  it("downloads the sheet with the date picked, the property and the agent", async () => {
    open();
    type(/^Open house date$/, "2026-12-12");
    fireEvent.click(screen.getByRole("button", { name: "Download sign-in sheet" }));
    await waitFor(() => expect(state.pdf).toHaveBeenCalledTimes(1));
    expect(state.pdf.mock.calls[0][0]).toMatchObject({ address: "7 Egret Court", city: "Cape Coral", date: "2026-12-12", agent });
  });

  it("a sheet for an open house still to come downloads with that date: no 'after today' refusal on the sheet", async () => {
    open();
    type(/^Open house date$/, "2026-12-19");
    fireEvent.blur(box(/^Open house date$/));
    expect(screen.queryByText(VISITOR_MESSAGES.dateFuture)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Download sign-in sheet" }));
    await waitFor(() => expect(state.pdf).toHaveBeenCalledTimes(1));
    expect(state.pdf.mock.calls[0][0]).toMatchObject({ date: "2026-12-19" });
  });

  it("a sheet date more than a year ahead is refused under the box, with the focus on it: never a silent nothing", async () => {
    open();
    type(/^Open house date$/, "2028-01-08");
    fireEvent.click(screen.getByRole("button", { name: "Download sign-in sheet" }));
    expect(screen.getByText(OPEN_HOUSE_WORDS.sheetDateFar)).toBeTruthy();
    expect(box(/^Open house date$/).getAttribute("aria-invalid")).toBe("true");
    expect(box(/^Open house date$/).getAttribute("aria-describedby")).toContain("open-house-sheet-date-error");
    expect(document.activeElement).toBe(box(/^Open house date$/));
    expect(state.pdf).not.toHaveBeenCalled();
    // A year ahead to the day is fine.
    type(/^Open house date$/, "2027-12-15");
    expect(screen.queryByText(OPEN_HOUSE_WORDS.sheetDateFar)).toBeNull();
  });

  it("a PDF that could not be made is said under the button, not only in a passing message", async () => {
    state.pdf.mockRejectedValueOnce(new Error("no"));
    open();
    fireEvent.click(screen.getByRole("button", { name: "Download sign-in sheet" }));
    expect((await screen.findByRole("alert")).textContent).toBe(OPEN_HOUSE_WORDS.pdfFailed);
    expect(toast.error).toHaveBeenCalledWith(OPEN_HOUSE_WORDS.pdfFailed);
  });

  it("the sheet's date is kept across windows, to come back to after the open house, and forgotten on sign-out", () => {
    const first = open();
    type(/^Open house date$/, "2026-12-19");
    first.unmount();
    // A new window: this tab's storage is gone, the sheet's date is not.
    window.sessionStorage.clear();
    expect(window.localStorage.getItem("realplatform.openHouseSheetDate.v1:agent-1:p1")).toBe("2026-12-19");
    const second = open();
    expect(box(/^Open house date$/).value).toBe("2026-12-19");
    // Not a visitor being typed: nothing holds the page.
    expect(openHouseDraftAt("agent-1", "p1")).toBeNull();
    second.unmount();
    forgetOpenHouseDrafts();
    expect(window.localStorage.getItem("realplatform.openHouseSheetDate.v1:agent-1:p1")).toBeNull();
    open();
    expect(box(/^Open house date$/).value).toBe("");
  });

  it("says what the sheet's contact block is missing, and still downloads", async () => {
    open(true, { name: "Sam Agent", phone: "", email: "" });
    expect(screen.getByText(/Not on the sheet yet: your phone number, your email\. Add them in/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Personalize" }).getAttribute("href")).toBe("/dashboard/personalize");
    expect((screen.getByRole("button", { name: "Download sign-in sheet" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("says plainly that the sign with a scan code is not available yet", () => {
    open();
    expect(
      screen.getByText(
        "A sign with a scan code is not available yet: the page visitors would open is not ready. There is nothing for you to switch on. For now, print the paper sheet.",
      ),
    ).toBeTruthy();
  });

  it("offers no sign with a code, only the honest line", () => {
    open();
    expect(screen.getByText(OPEN_HOUSE_WORDS.sign)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /code|qr|scan/i })).toBeNull();
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Download sign-in sheet", "Add visitor"]);
  });

  it("uses no grey example text inside any box: examples sit under the box and are read with it", () => {
    const { container } = open();
    expect(container.querySelectorAll("[placeholder]")).toHaveLength(0);
    for (const [label, help] of [
      [/^Name$/, OPEN_HOUSE_WORDS.nameHelp],
      [/^Email$/, OPEN_HOUSE_WORDS.emailHelp],
      [/^Phone$/, OPEN_HOUSE_WORDS.phoneHelp],
      [/^Open house date$/, OPEN_HOUSE_WORDS.sheetDateHelp],
      [/^Date they came$/, `${OPEN_HOUSE_WORDS.visitDateHelp} ${OPEN_HOUSE_WORDS.visitDateToday}`],
    ] as const) {
      const described = box(label).getAttribute("aria-describedby")!.split(" ");
      expect(described.map((id) => document.getElementById(id)?.textContent)).toContain(help);
    }
  });
});

describe("open house tool: typing in the paper sign-ins", () => {
  it("adds a visitor under today when no date is picked, then clears the boxes for the next line and puts the focus back", async () => {
    state.answer = { contactId: "c1", name: "Ana Ruiz", outcome: "new", sheetEmail: null, sheetPhone: null };
    open();
    // No sheet date picked: the visitors are added under today.
    expect(box(/^Date they came$/).value).toBe("2026-12-15");
    type(/^Name$/, "Ana Ruiz");
    type(/^Email$/, "ana@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    expect(await screen.findByText(/to your contacts\./)).toBeTruthy();
    expect(state.calls).toEqual([
      {
        name: "openHouseVisits:addFromPaper",
        // The agent's own today goes with it: whether the open house has happened is their calendar's call.
        args: { propertyId: "p1", name: "Ana Ruiz", email: "ana@example.com", phone: "", visitedOn: "2026-12-15", today: "2026-12-15" },
      },
    ]);
    expect(screen.getByRole("link", { name: "Ana Ruiz" }).getAttribute("href")).toBe("/dashboard/contacts/c1");
    // Nothing was ticked: nothing said about the checklist.
    expect(screen.queryByText(/First open house held/)).toBeNull();
    expect(box(/^Name$/).value).toBe("");
    await waitFor(() => expect(document.activeElement).toBe(box(/^Name$/)));
  });

  it("an existing contact: says so, keeps their details, and points out what the sheet says differently", async () => {
    state.answer = { contactId: "c9", name: "Cara Diaz", outcome: "matched", sheetEmail: null, sheetPhone: "239 555 0111" };
    open();
    type(/^Open house date$/, "2026-12-12");
    type(/^Name$/, "Cara D");
    type(/^Email$/, "cara@example.com");
    type(/^Phone$/, "239 555 0111");
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    const status = await screen.findByRole("status", { name: "" });
    await waitFor(() => expect(status.textContent).toContain("Already in your contacts: Cara Diaz. They are now on this open house's list; their contact page is not changed."));
    expect(status.textContent).toContain("The sheet has a different phone: (239) 555-0111. Open Cara Diaz to update the contact if it is new.");
    // Somewhere to go to put it right: the contact, in this tab (the half-typed row is kept).
    expect(within(status).getByRole("link", { name: "Open Cara Diaz" }).getAttribute("href")).toBe("/dashboard/contacts/c9");
    expect((state.calls[0].args as { visitedOn: string }).visitedOn).toBe("2026-12-12");
    // The date stays for the next line of the same sheet.
    expect(box(/^Open house date$/).value).toBe("2026-12-12");
  });

  it("typed twice: says they are already on the list for that day", async () => {
    state.answer = { contactId: "c9", name: "Cara Diaz", outcome: "already", sheetEmail: null, sheetPhone: null };
    open();
    type(/^Name$/, "Cara");
    type(/^Phone$/, "2395550199");
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    expect(await screen.findByText(/is already on the list for Tuesday, December 15, 2026\./)).toBeTruthy();
  });

  it("says what is wrong under the box when it is left, and on a refused add moves the focus to the first box wrong", async () => {
    open();
    type(/^Email$/, "ana@example");
    fireEvent.blur(box(/^Email$/));
    expect(screen.getByText(VISITOR_MESSAGES.email)).toBeTruthy();
    expect(box(/^Email$/).getAttribute("aria-invalid")).toBe("true");
    // The name was never touched: its problem waits for the add.
    expect(screen.queryByText(VISITOR_MESSAGES.nameMissing)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    expect(screen.getByText(VISITOR_MESSAGES.nameMissing)).toBeTruthy();
    expect(document.activeElement).toBe(box(/^Name$/));
    expect(toast.error).toHaveBeenCalledWith(OPEN_HOUSE_WORDS.fix);
    expect(state.calls).toHaveLength(0);
  });

  it("a visitor cannot be added under a date after today: refused at the type-in date box", () => {
    open();
    type(/^Date they came$/, "2026-12-20");
    type(/^Name$/, "Ana");
    type(/^Email$/, "ana@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    expect(screen.getByText(VISITOR_MESSAGES.dateFuture)).toBeTruthy();
    expect(document.activeElement).toBe(box(/^Date they came$/));
    expect(state.calls).toHaveLength(0);
  });

  it("the type-in date starts at the sheet's date once that day has come, and at today while it is still to come, and says which", () => {
    const helpOf = () => document.getElementById("open-house-date-help")?.textContent;
    const first = open();
    expect(helpOf()).toBe(`${OPEN_HOUSE_WORDS.visitDateHelp} Today: change it if the open house was another day.`);
    type(/^Open house date$/, "2026-12-12");
    expect(box(/^Date they came$/).value).toBe("2026-12-12");
    expect(helpOf()).toBe(`${OPEN_HOUSE_WORDS.visitDateHelp} From the date on your sheet.`);
    expect(screen.queryByText(/has not happened yet/)).toBeNull();
    type(/^Open house date$/, "2026-12-15");
    expect(box(/^Date they came$/).value).toBe("2026-12-15");
    type(/^Open house date$/, "2026-12-19");
    expect(box(/^Date they came$/).value).toBe("2026-12-15");
    expect(helpOf()).toBe(`${OPEN_HOUSE_WORDS.visitDateHelp} Today: change it if the open house was another day.`);
    // Picked by the agent: no rule to explain.
    type(/^Date they came$/, "2026-12-13");
    expect(helpOf()).toBe(OPEN_HOUSE_WORDS.visitDateHelp);
    first.unmount();
  });

  it("Saturday's sheet typed in on Monday in a new window: the visitors go under Saturday, and it says so", () => {
    window.localStorage.setItem("realplatform.openHouseSheetDate.v1:agent-1:p1", "2026-12-12");
    open();
    expect(box(/^Date they came$/).value).toBe("2026-12-12");
    expect(screen.getByText(`${OPEN_HOUSE_WORDS.visitDateHelp} From the date on your sheet.`)).toBeTruthy();
  });

  it("when adding the visitor ticked \"First open house held\", says so under them, with how to untick it", async () => {
    state.answer = { contactId: "c1", name: "Ana Ruiz", outcome: "new", sheetEmail: null, sheetPhone: null, heldTicked: true };
    open();
    type(/^Name$/, "Ana Ruiz");
    type(/^Email$/, "ana@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    expect(
      await screen.findByText("\u201cFirst open house held\u201d is now ticked on this property's checklist. You can untick it there."),
    ).toBeTruthy();
  });

  it("while the sheet's open house is still to come, says so plainly, and visitors can still be added under an earlier day", async () => {
    state.answer = { contactId: "c1", name: "Ana Ruiz", outcome: "new", sheetEmail: null, sheetPhone: null };
    open();
    type(/^Open house date$/, "2026-12-19");
    expect(screen.getByText("The open house on Saturday, December 19, 2026 has not happened yet. Type the sign-ins in here afterwards.")).toBeTruthy();
    expect(screen.getByText(OPEN_HOUSE_WORDS.notYet("2026-12-19"))).toBeTruthy();
    type(/^Date they came$/, "2026-12-12");
    type(/^Name$/, "Ana Ruiz");
    type(/^Email$/, "ana@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    await screen.findByText(/to your contacts\./);
    expect((state.calls[0].args as { visitedOn: string }).visitedOn).toBe("2026-12-12");
  });

  it("while adding, the boxes and the button are locked and the button says what is happening; a refusal is said and keeps the boxes", async () => {
    let release = () => {};
    state.hold = new Promise((resolve) => (release = resolve));
    state.fail = "A property holds up to 500 visitors. Remove one to add another.";
    open();
    type(/^Name$/, "Ana");
    type(/^Email$/, "ana@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    const button = await screen.findByRole("button", { name: "Adding…" });
    // Locked through the form's fieldset, as a browser does it: the date they came too, as it is part of what is sent.
    expect(button.matches(":disabled")).toBe(true);
    expect(box(/^Name$/).matches(":disabled")).toBe(true);
    expect(box(/^Date they came$/).matches(":disabled")).toBe(true);
    await act(async () => release());
    expect((await screen.findByRole("alert")).textContent).toBe("A property holds up to 500 visitors. Remove one to add another.");
    expect(box(/^Name$/).value).toBe("Ana");
    await waitFor(() => expect(document.activeElement).toBe(box(/^Name$/)));
  });

  it("a name on the sheet that is not the contact's: asks who this is, writes nothing, then adds as answered", async () => {
    const asked = { outcome: "ask", sheetName: "Luis Delgado", candidates: [{ contactId: "c-rosa", name: "Rosa Delgado" }], holds: "email", more: false };
    state.answers = [asked, asked, { contactId: "c-luis", name: "Luis Delgado", outcome: "new", sheetEmail: null, sheetPhone: null }];
    open();
    type(/^Name$/, "Luis Delgado");
    type(/^Email$/, "delgados@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    const question = await screen.findByText("The sheet says Luis Delgado. This email belongs to Rosa Delgado in your contacts.");
    await waitFor(() => expect(document.activeElement).toBe(question));
    // Nothing added: the boxes keep what was typed, and no "added" line.
    expect(box(/^Name$/).value).toBe("Luis Delgado");
    expect(screen.getByRole("status").textContent).toBe("");
    expect(screen.getByRole("button", { name: "It is the same person: add the visit to Rosa Delgado" }).className).toContain("min-h-11");
    // Typing something else answers the question: it goes.
    type(/^Phone$/, "239");
    expect(screen.queryByText(/The sheet says/)).toBeNull();
    type(/^Phone$/, "");
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add Luis Delgado as a new contact" }));
    expect(await screen.findByText(/to your contacts\./)).toBeTruthy();
    expect(state.calls.map((call) => (call.args as { choice?: unknown }).choice)).toEqual([undefined, undefined, { kind: "new" }]);
    expect(screen.queryByText(/The sheet says/)).toBeNull();
  });

  it("answered 'the same person': the visit goes to that contact", async () => {
    state.answers = [
      { outcome: "ask", sheetName: "Teo Ruiz", candidates: [{ contactId: "c-ana", name: "Ana Ruiz" }], holds: "phone", more: false },
      { contactId: "c-ana", name: "Ana Ruiz", outcome: "matched", sheetEmail: null, sheetPhone: null },
    ];
    open();
    type(/^Name$/, "Teo Ruiz");
    type(/^Phone$/, "239 555 0150");
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    expect(await screen.findByText("The sheet says Teo Ruiz. This phone number belongs to Ana Ruiz in your contacts.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "It is the same person: add the visit to Ana Ruiz" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Already in your contacts: Ana Ruiz. They are now on this open house's list; their contact page is not changed."));
    expect((state.calls[1].args as { choice: unknown }).choice).toEqual({ kind: "same", contactId: "c-ana" });
  });

  it("several contacts share the email: one button per contact (up to 5, as the server ordered them), the rest counted, and 'new' last", async () => {
    const names = ["Ana Ruiz", "Cat Ruiz", "Ben Ruiz", "Dee Ruiz", "Eli Ruiz", "Fay Ruiz", "Gus Ruiz"];
    state.answers = [
      { outcome: "ask", sheetName: "Ana", candidates: names.map((name, at) => ({ contactId: `c${at}`, name })), holds: "email", more: false },
      { contactId: "c0", name: "Ana Ruiz", outcome: "matched", sheetEmail: null, sheetPhone: null },
    ];
    open();
    type(/^Name$/, "Ana");
    type(/^Email$/, "fam@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    expect(await screen.findByText("The sheet says Ana. This email is shared by 7 of your contacts.")).toBeTruthy();
    const group = screen.getByRole("group", { name: /The sheet says Ana/ });
    expect(within(group).getAllByRole("button").map((button) => button.textContent)).toEqual([
      "It is Ana Ruiz: add the visit to them",
      "It is Cat Ruiz: add the visit to them",
      "It is Ben Ruiz: add the visit to them",
      "It is Dee Ruiz: add the visit to them",
      "It is Eli Ruiz: add the visit to them",
      "Add Ana as a new contact",
    ]);
    expect(within(group).getByText(/and 2 more: open/).textContent).toBe("and 2 more: open Contacts to find them.");
    expect(within(group).getByRole("link", { name: "Contacts" }).getAttribute("href")).toBe("/dashboard/contacts");
    fireEvent.click(within(group).getByRole("button", { name: "It is Ana Ruiz: add the visit to them" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Already in your contacts: Ana Ruiz."));
    expect((state.calls[1].args as { choice: unknown }).choice).toEqual({ kind: "same", contactId: "c0" });
  });

  it("when more may hold them than were read, says 'at least'", async () => {
    state.answer = {
      outcome: "ask",
      sheetName: "Front Desk",
      candidates: Array.from({ length: 25 }, (_, at) => ({ contactId: `c${at}`, name: `Office ${at}` })),
      holds: "both",
      more: true,
    };
    open();
    type(/^Name$/, "Front Desk");
    type(/^Email$/, "office@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    expect(await screen.findByText("The sheet says Front Desk. The email and the phone number are shared by at least 25 of your contacts.")).toBeTruthy();
    expect(screen.getByText(/and at least 20 more: open/)).toBeTruthy();
  });

  it("no email or phone: never refused, the agent is asked in place to add the name only, and can go back", async () => {
    state.answer = { contactId: "c-tn", name: "T. Nguyen", outcome: "new", sheetEmail: null, sheetPhone: null };
    open();
    type(/^Name$/, "T. Nguyen");
    fireEvent.blur(box(/^Email$/));
    fireEvent.blur(box(/^Phone$/));
    // No "enter an email or a phone" refusal under the boxes.
    expect(screen.queryByText(VISITOR_MESSAGES.neither)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    const ask = await screen.findByText("No email or phone you can read? Add T. Nguyen with the name only.");
    await waitFor(() => expect(document.activeElement).toBe(ask));
    expect(screen.queryByText(VISITOR_MESSAGES.neither)).toBeNull();
    expect(state.calls).toHaveLength(0);
    // Go back: to the email box, nothing added.
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(screen.queryByText(/No email or phone you can read/)).toBeNull();
    expect(document.activeElement).toBe(box(/^Email$/));
    expect(state.calls).toHaveLength(0);
    // Asked again, and this time added with the name only.
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    expect(screen.getByRole("button", { name: "Add with the name only" }).className).toContain("min-h-11");
    fireEvent.click(screen.getByRole("button", { name: "Add with the name only" }));
    await screen.findByText(/^Added/);
    expect(state.calls).toEqual([
      { name: "openHouseVisits:addFromPaper", args: { propertyId: "p1", name: "T. Nguyen", email: "", phone: "", visitedOn: "2026-12-15", nameOnly: true, today: "2026-12-15" } },
    ]);
    expect(screen.queryByText(/No email or phone you can read/)).toBeNull();
  });

  it("a name-only line whose name is a contact's: asked who it is, each told apart by email or phone, and answered with the name only", async () => {
    state.answers = [
      {
        outcome: "ask",
        sheetName: "Helen Parks",
        holds: "name",
        more: false,
        candidates: [
          { contactId: "c-h1", name: "Helen Parks", detail: "helen@example.com" },
          { contactId: "c-h2", name: "Helen Parks", detail: "(239) 555-0144" },
          { contactId: "c-h3", name: "Helen Parks", detail: null },
        ],
      },
      { contactId: "c-h2", name: "Helen Parks", outcome: "matched", sheetEmail: null, sheetPhone: null },
    ];
    open();
    type(/^Name$/, "Helen Parks");
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add with the name only" }));
    const ask = await screen.findByText("You have 3 contacts named Helen Parks. Is it one of them?");
    await waitFor(() => expect(document.activeElement).toBe(ask));
    expect(screen.getByRole("button", { name: "It is Helen Parks (helen@example.com): add the visit to them" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "It is Helen Parks (no email or phone): add the visit to them" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add Helen Parks as a new contact" })).toBeTruthy();
    // The boxes are kept while the question is open: still not saved.
    expect(screen.getByText("These details are not saved yet.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "It is Helen Parks ((239) 555-0144): add the visit to them" }));
    await screen.findByText(/Already in your contacts/);
    expect(state.calls.map((call) => call.args)).toEqual([
      { propertyId: "p1", name: "Helen Parks", email: "", phone: "", visitedOn: "2026-12-15", nameOnly: true, today: "2026-12-15" },
      { propertyId: "p1", name: "Helen Parks", email: "", phone: "", visitedOn: "2026-12-15", choice: { kind: "same", contactId: "c-h2" }, nameOnly: true, today: "2026-12-15" },
    ]);
    expect(screen.queryByText("These details are not saved yet.")).toBeNull();
  });

  it("one contact of that name: the same person, or a new contact; more than three: says so, with Contacts", async () => {
    state.answers = [
      { outcome: "ask", sheetName: "Helen Parks", holds: "name", more: false, candidates: [{ contactId: "c-h1", name: "Helen Parks", detail: "helen@example.com" }] },
      { contactId: "c-new", name: "Helen Parks", outcome: "new", sheetEmail: null, sheetPhone: null },
    ];
    open();
    type(/^Name$/, "Helen Parks");
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add with the name only" }));
    expect(await screen.findByRole("button", { name: "It is the same person: add the visit to Helen Parks (helen@example.com)" })).toBeTruthy();
    // One contact of the name: today's words.
    expect(screen.getByText("You have Helen Parks in your contacts. Same person?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add Helen Parks as a new contact" }));
    await screen.findByText(/^Added/);
    expect(state.calls[1].args).toMatchObject({ choice: { kind: "new" }, nameOnly: true });
    cleanup();

    state.calls = [];
    state.answers = [
      {
        outcome: "ask",
        sheetName: "Ana Ruiz",
        holds: "name",
        more: true,
        candidates: [1, 2, 3].map((at) => ({ contactId: `c-a${at}`, name: "Ana Ruiz", detail: `ana${at}@example.com` })),
      },
    ];
    open();
    type(/^Name$/, "Ana Ruiz");
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add with the name only" }));
    await screen.findByText("You have more than 3 contacts named Ana Ruiz. Is it one of them?");
    expect(screen.getAllByRole("button", { name: /^It is Ana Ruiz \(ana\d@example\.com\): add the visit to them$/ })).toHaveLength(3);
    const more = screen.getByText(/More of your contacts have this name/);
    expect(more.textContent).toBe("More of your contacts have this name: open Contacts to find them.");
    expect(within(more).getByRole("link", { name: "Contacts" }).getAttribute("href")).toBe("/dashboard/contacts");
  });

  it("says the typed boxes are not saved yet, as Showings does, until the visitor is added", () => {
    open();
    expect(screen.queryByText("These details are not saved yet.")).toBeNull();
    type(/^Phone$/, "239");
    expect(screen.getByText("These details are not saved yet.")).toBeTruthy();
    type(/^Phone$/, "");
    expect(screen.queryByText("These details are not saved yet.")).toBeNull();
  });

  it("a question open when the page is left: the typed boxes come back (this tab's draft), the question need not", async () => {
    state.answer = { outcome: "ask", sheetName: "Jonas Berg", holds: "email", more: false, candidates: [{ contactId: "c-k", name: "Kim Berg" }] };
    const first = open();
    type(/^Name$/, "Jonas Berg");
    type(/^Email$/, "bergs@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    await screen.findByText(/This email belongs to Kim Berg/);
    first.unmount();
    open();
    expect(box(/^Name$/).value).toBe("Jonas Berg");
    expect(box(/^Email$/).value).toBe("bergs@example.com");
  });

  it("a half-typed email says how to get past it: clear it, and add with a phone or the name only", () => {
    open();
    type(/^Name$/, "T. Nguyen");
    type(/^Email$/, "tn@exa");
    fireEvent.blur(box(/^Email$/));
    expect(screen.getByText("That email does not look complete. Check the sheet, or clear it: a visitor can be added with a phone, or with the name only.")).toBeTruthy();
  });

  it("a full list locks the form and says why", () => {
    state.list = { visitors: [], full: true, textingSetUp: true };
    open();
    expect(screen.getByRole("button", { name: "Add visitor" }).matches(":disabled")).toBe(true);
    expect(screen.getByText(OPEN_HOUSE_WORDS.full)).toBeTruthy();
  });

  it("a half-typed visitor is kept for this tab and comes back; it is forgotten once added, and on sign-out", async () => {
    const first = open();
    type(/^Name$/, "Half Typed");
    expect(readOpenHouseDraft("agent-1", "p1")).toMatchObject({ name: "Half Typed" });
    expect(openHouseDraftAt("agent-1", "p1")).not.toBeNull();
    first.unmount();
    open();
    expect(box(/^Name$/).value).toBe("Half Typed");
    forgetOpenHouseDrafts();
    expect(readOpenHouseDraft("agent-1", "p1")).toBeNull();
    type(/^Email$/, "half@example.com");
    state.answer = { contactId: "c1", name: "Half Typed", outcome: "new", sheetEmail: null, sheetPhone: null };
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    await screen.findByText(/to your contacts\./);
    expect(readOpenHouseDraft("agent-1", "p1")).toBeNull();
  });
});

describe("open house tool: who came", () => {
  it("groups the visitors by open house, newest first, with a count line, in the order of the sheet", () => {
    state.list = {
      visitors: [
        visitor("v3", "Cara Diaz", "2026-12-12", { phone: "239 555 0103" }),
        visitor("v2", "Bo Lee", "2026-12-12", { texting: "agreed", phone: "239 555 0102" }),
        visitor("v1", "Ana Ruiz", "2026-12-05", { texting: "askedNot" }),
      ],
      full: false, textingSetUp: true,
    };
    open();
    const headings = screen.getAllByRole("heading", { level: 4 }).map((heading) => heading.textContent);
    expect(headings).toEqual(["Saturday, December 12, 2026: 2 visitors", "Saturday, December 5, 2026: 1 visitor"]);
    const firstGroup = screen.getAllByRole("list")[0];
    expect(within(firstGroup).getAllByRole("link").map((link) => link.textContent)).toEqual(["Bo Lee", "Cara Diaz"]);
    // Whether each one can be texted, and why, per visitor.
    expect(within(firstGroup).getByText(VISITOR_TEXTING_LINES.notAgreed)).toBeTruthy();
    expect(within(firstGroup).getByText(VISITOR_TEXTING_LINES.agreed)).toBeTruthy();
    expect(screen.getByText(VISITOR_TEXTING_LINES.askedNot)).toBeTruthy();
  });

  it("when the workspace cannot text yet, says so once above the list, and those who agreed read only that they agreed", () => {
    state.list = {
      visitors: [
        visitor("v1", "Ana Ruiz", "2026-12-12", { texting: "agreed", phone: "239 555 0101" }),
        visitor("v2", "Bo Lee", "2026-12-12", { texting: "agreed", phone: "239 555 0102" }),
      ],
      full: false,
      textingSetUp: false,
    };
    open();
    expect(screen.getAllByText(TEXTING_OFF_LINE)).toHaveLength(1);
    expect(screen.getAllByText(AGREED_TEXTING_OFF)).toHaveLength(2);
    expect(screen.queryByText(VISITOR_TEXTING_LINES.agreed)).toBeNull();
  });

  it("texting off: one true statement above the list, and under a visitor only a line that adds to it", () => {
    state.list = {
      visitors: [
        visitor("v1", "Ana Ruiz", "2026-12-12", { phone: "239 555 0101" }),
        visitor("v2", "Bo Lee", "2026-12-12", { phone: "239 555 0102", texting: "askedNot" }),
        visitor("v3", "Cy Park", "2026-12-12", { phone: "239 555 0103", texting: "marketingStopped" }),
        visitor("v4", "Di Ross", "2026-12-12", { texting: "agreed" }),
      ],
      full: false,
      textingSetUp: false,
    };
    open();
    expect(
      screen.getAllByText(
        "Nobody on this list can be texted yet. Texting is not switched on, and a visitor has to agree on the online sign-in form, which is not available yet: a tick on paper does not count.",
      ),
    ).toHaveLength(1);
    // No promise of a Settings section that is not there.
    expect(screen.queryByText(/Settings/)).toBeNull();
    expect(screen.getByText("Asked not to be texted.")).toBeTruthy();
    expect(screen.getByText("Marketing is stopped for them, so texts are off too.")).toBeTruthy();
    // Nothing for one who simply has not agreed, nothing about agreeing for one with no phone.
    const items = screen.getAllByRole("listitem");
    expect(items[3].textContent).not.toMatch(/text/i);
    expect(items[0].textContent).not.toMatch(/text/i);
    expect(screen.queryByText(/Cannot be texted/)).toBeNull();
    // The page says once that paper does not count: the type-in card does not repeat it.
    expect(screen.getAllByText(/a tick on paper does not count/)).toHaveLength(1);
    expect(screen.queryByText(OPEN_HOUSE_WORDS.textingWhy)).toBeNull();
  });

  it("with nobody on the list yet, the type-in card is where it says that paper does not count", () => {
    open();
    expect(screen.getByText(OPEN_HOUSE_WORDS.textingWhy)).toBeTruthy();
    expect(screen.getAllByText(/a tick on paper does not count/)).toHaveLength(1);
  });

  it("texting on: every visitor with a phone has a texting line, whatever their state", () => {
    state.list = {
      visitors: VISITOR_TEXTING.map((texting, at) =>
        visitor(`v${at}`, `Person ${at}`, "2026-12-12", { texting, phone: texting === "removed" ? null : `239 555 010${at}` }),
      ),
      full: false,
      textingSetUp: true,
    };
    open();
    for (const texting of VISITOR_TEXTING) expect(screen.getByText(VISITOR_TEXTING_LINES[texting])).toBeTruthy();
    expect(VISITOR_TEXTING_LINES.notAgreed).toBe("Cannot be texted: they have not agreed. Agreeing happens on the online sign-in form, which is not available yet.");
    expect(screen.getAllByRole("listitem")).toHaveLength(VISITOR_TEXTING.length);
  });

  it("someone who cannot edit sees what the sheet says differently, and is not told to update the contact", () => {
    state.list = {
      visitors: [visitor("v1", "Bao Tran", "2026-12-12", { phone: "239.555.0188", sheetPhone: "239 555 0177", sheetEmail: "bao.new@example.com" })],
      full: false,
      textingSetUp: true,
    };
    open(false);
    const [bao] = screen.getAllByRole("listitem");
    expect(within(bao).getByText("The sheet has a different phone: (239) 555-0177.")).toBeTruthy();
    expect(within(bao).getByText("The sheet has a different email: bao.new@example.com.")).toBeTruthy();
    expect(bao.textContent).not.toMatch(/Open Bao Tran|update the contact/);
  });

  it("shows phones in one US form, and the sheet's different phone or email under the visitor while it still differs", () => {
    state.list = {
      visitors: [
        visitor("v1", "Bao Tran", "2026-12-12", { phone: "239.555.0188", sheetPhone: "239 555 0177" }),
        visitor("v2", "Cara Diaz", "2026-12-12", { phone: "+44 20 7946 0958", sheetEmail: "cara.new@example.com" }),
        visitor("v3", "Dev Shah", "2026-12-12", { phone: "1-239-555-0199" }),
      ],
      full: false,
      textingSetUp: true,
    };
    open();
    expect(screen.getByText("bao@example.com · (239) 555-0188")).toBeTruthy();
    expect(screen.getByText("cara@example.com · +44 20 7946 0958")).toBeTruthy();
    expect(screen.getByText("dev@example.com · (239) 555-0199")).toBeTruthy();
    // In the order of the sheet: the list comes newest first.
    const [dev, cara, bao] = screen.getAllByRole("listitem");
    expect(bao.textContent).toContain("The sheet has a different phone: (239) 555-0177. Open Bao Tran to update the contact if it is new.");
    expect(within(bao).getByRole("link", { name: "Open Bao Tran" }).getAttribute("href")).toBe("/dashboard/contacts/c-v1");
    expect(cara.textContent).toContain("The sheet has a different email: cara.new@example.com. Open Cara Diaz to update the contact if it is new.");
    expect(dev.textContent).not.toContain("The sheet has");
  });

  it("shows the name written on the sheet when the contact goes by another", () => {
    state.list = { visitors: [visitor("v1", "Rosa Delgado", "2026-12-12", { sheetName: "Luis Delgado" }), visitor("v2", "Bo Lee", "2026-12-12")], full: false, textingSetUp: true };
    open();
    expect(screen.getByText(OPEN_HOUSE_WORDS.signedAs("Luis Delgado"))).toBeTruthy();
    expect(screen.getAllByText(/Signed the sheet as/)).toHaveLength(1);
  });

  it("a removed contact stays on the list without a link or details", () => {
    state.list = { visitors: [visitor("v1", "Removed contact", "2026-12-12", { contactId: null, email: null, texting: "removed" })], full: false, textingSetUp: true };
    open();
    expect(screen.getByText("Removed contact").closest("a")).toBeNull();
    expect(screen.getByText(VISITOR_TEXTING_LINES.removed)).toBeTruthy();
  });

  it("taking a visitor off the list asks first, says the contact stays, and is locked while it goes", async () => {
    state.list = { visitors: [visitor("v1", "Ana Ruiz", "2026-12-12")], full: false, textingSetUp: true };
    let release = () => {};
    state.hold = new Promise((resolve) => (release = resolve));
    open();
    fireEvent.click(screen.getByRole("button", { name: "Take Ana Ruiz off the list" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("The contact stays in your contacts.")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Take off the list" }));
    await waitFor(() => expect((within(dialog).getByRole("button", { name: "Keep them" }) as HTMLButtonElement).disabled).toBe(true));
    await act(async () => release());
    expect(state.calls).toEqual([{ name: "openHouseVisits:remove", args: { id: "v1" } }]);
    // Said when it is done.
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Taken off the list. Ana Ruiz is still in your contacts."));
  });

  it("an empty list says what to do", () => {
    open();
    expect(screen.getByText(OPEN_HOUSE_WORDS.empty)).toBeTruthy();
  });

  it("a member who may not edit can print the sheet and read the list, but cannot add or remove", () => {
    state.list = { visitors: [visitor("v1", "Ana Ruiz", "2026-12-12")], full: false, textingSetUp: true };
    open(false);
    expect(screen.getByText(OPEN_HOUSE_WORDS.introViewer)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Download sign-in sheet" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add visitor" })).toBeNull();
    expect(screen.queryByRole("button", { name: /off the list/ })).toBeNull();
    expect(screen.getByText(OPEN_HOUSE_WORDS.viewerCannotAdd)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ana Ruiz" })).toBeTruthy();
  });

  it("every button is at least 44 pixels high on a phone", () => {
    state.list = { visitors: [visitor("v1", "Ana Ruiz", "2026-12-12")], full: false, textingSetUp: true };
    open();
    for (const name of ["Download sign-in sheet", "Add visitor", "Take Ana Ruiz off the list"]) {
      expect(screen.getByRole("button", { name }).className).toContain("min-h-11");
    }
  });
});

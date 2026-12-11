import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OpenHouseSignInPage from "@/app/open-house/[code]/page";
import { IDLE_MS, IDLE_WARNING_MS, NEXT_PERSON_MS, SEND_MS, SLOW_MS } from "@/components/open-house/sign-in-form";
import { OPEN_HOUSE_EMAIL_WORDING } from "../../convex/lib/emailConsent";
import { SIGNED_IN, SIGN_IN_CLOSED, SIGN_IN_FULL, SIGN_IN_MESSAGES } from "../../convex/lib/openHouseSignIn";
import { smsConsentDisclosure } from "@/lib/sms-consent";

/** The public sign-in page of an open house. Nothing is sent anywhere: callPublic is a stub. */

const TEXTING = smsConsentDisclosure("Gulf Homes");
const PAGE = {
  address: "7 Egret Court", openHouseOn: "2026-12-12", day: "Saturday, December 12, 2026", agentName: "Rosa Delgado" as string | null, company: "Gulf Homes",
  emailWording: OPEN_HOUSE_EMAIL_WORDING, textingWording: TEXTING,
};
const state = vi.hoisted(() => ({
  page: undefined as unknown,
  asked: [] as unknown[],
  signedIn: false,
  /** Whether the bot check finishes by itself. */
  challenge: true,
  calls: [] as { path: string; body: Record<string, unknown> }[],
  answers: [] as unknown[],
  /** The openHouseSignIn switch. */
  on: true,
  reloadPage: vi.fn(),
}));
vi.mock("@/lib/feature-readiness", () => ({ featureOn: (key: string) => key === "openHouseSignIn" && state.on }));
vi.mock("@/lib/open-page", () => ({ reloadPage: state.reloadPage }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("convex/react", () => ({
  useQuery: (_: unknown, args: unknown) => {
    state.asked.push(args);
    return state.page;
  },
}));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ isSignedIn: state.signedIn }) }));
vi.mock("@/lib/public-endpoint", () => ({
  callPublic: async (path: string, body: Record<string, unknown>) => {
    state.calls.push({ path, body });
    return state.answers.shift() ?? { ok: true };
  },
}));
vi.mock("@/components/shared/bot-challenge", async () => {
  const { useEffect } = await import("react");
  return {
    BotChallenge: ({ onToken, resetKey }: { onToken: (token: string) => void; resetKey?: number }) => {
      useEffect(() => {
        if (state.challenge) onToken(`token-${resetKey}`);
      }, [onToken, resetKey]);
      return null;
    },
  };
});

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-12T18:00:00Z") });
  Object.assign(state, { page: PAGE, asked: [], signedIn: false, challenge: true, calls: [], answers: [], on: true });
  state.reloadPage.mockReset();
  vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "a-key");
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const open = async (search: Record<string, string> = {}) => {
  const element = await OpenHouseSignInPage({ params: Promise.resolve({ code: "aB3dE6gH" }), searchParams: Promise.resolve(search) });
  return render(element);
};
const box = (name: string | RegExp) => screen.getByRole("textbox", { name }) as HTMLInputElement;
const tick = (name: string) => screen.getByRole("checkbox", { name });
const type = (name: string, value: string) => fireEvent.change(box(name), { target: { value } });
const send = () => act(async () => void fireEvent.submit(screen.getByRole("form", { name: "Sign in" })));
const pass = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
/** The next sign-in gets its answer only when the test says so. */
const held = () => {
  let land = (_: unknown) => {};
  state.answers.push(new Promise((resolve) => { land = resolve; }));
  return (answer: unknown) => act(async () => land(answer));
};
const TOO_LONG = "This is taking too long. Please try again, or give your name to the agent at the open house.";
const fill = () => {
  type("Name", "Ana Ruiz");
  type("Email", "ana@example.test");
  type("Phone", "239-555-0101");
};
const emptyForm = () => {
  for (const name of ["Name", "Email", "Phone"]) expect(box(name).value).toBe("");
  for (const one of screen.getAllByRole("checkbox")) expect(one).not.toBeChecked();
  expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe("");
  expect(document.body.innerHTML).not.toContain("ana@example.test");
};

describe("what the page shows", () => {
  it("the house, the day, the agent and the two agreements in exactly the words that are stored, unticked", async () => {
    await open();
    expect(state.asked[0]).toEqual({ code: "aB3dE6gH" });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("7 Egret Court");
    expect(screen.getByText("Open house, Saturday, December 12, 2026")).toBeInTheDocument();
    expect(screen.getByText("Rosa Delgado, Gulf Homes")).toBeInTheDocument();
    for (const words of [OPEN_HOUSE_EMAIL_WORDING, TEXTING]) expect(tick(words)).not.toBeChecked();
    // Signing in is no agreement to anything: the page never says it is.
    expect(document.body.textContent).not.toMatch(/by (registering|signing in)/i);
    expect(document.querySelectorAll("[placeholder]")).toHaveLength(0);
  });

  it("the company alone when nobody is named for it", async () => {
    state.page = { ...PAGE, agentName: null };
    await open();
    expect(screen.getByText("Gulf Homes")).toBeInTheDocument();
  });

  it("a link that leads nowhere, and an open house on another day, offer no form", async () => {
    state.page = null;
    const { unmount } = await open();
    expect(screen.getByRole("heading")).toHaveTextContent("This open house link is unavailable.");
    expect(screen.queryByRole("form")).toBeNull();
    unmount();
    state.page = { ...PAGE, openHouseOn: "2026-12-05", day: "Saturday, December 5, 2026" };
    const past = await open();
    expect(screen.getByText(SIGN_IN_CLOSED)).toBeInTheDocument();
    expect(screen.queryByRole("form")).toBeNull();
    past.unmount();
    state.page = { ...PAGE, openHouseOn: "2026-12-19", day: "Saturday, December 19, 2026" };
    await open();
    expect(screen.getByText("Sign-in is not open yet. This open house is on Saturday, December 19, 2026.")).toBeInTheDocument();
    expect(screen.queryByText(SIGN_IN_CLOSED)).toBeNull();
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("without the bot check's key it says so in place of a form nobody could send", async () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "");
    await open();
    expect(screen.getByText("Online sign-in is not available right now.")).toBeInTheDocument();
    expect(screen.getByText("Please give your name to the agent at the open house.")).toBeInTheDocument();
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("with no answer after a while it says what to do; the page that still comes is shown", async () => {
    state.page = undefined;
    const { rerender } = await open();
    await pass(SLOW_MS - 1);
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    await pass(1);
    expect(screen.getByRole("alert")).toHaveTextContent("This page is taking too long to load. Check the internet connection and try again, or give your name to the agent at the open house.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.reloadPage).toHaveBeenCalledTimes(1);
    state.page = PAGE;
    rerender(await OpenHouseSignInPage({ params: Promise.resolve({ code: "aB3dE6gH" }), searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("form")).toBeInTheDocument();
  });

  it("while its switch is off there is no such page, whatever the address ends in", async () => {
    state.on = false;
    await expect(OpenHouseSignInPage({ params: Promise.resolve({ code: "x.png" }), searchParams: Promise.resolve({}) })).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("left open the evening before, it opens by itself when the day comes", async () => {
    vi.setSystemTime(new Date("2026-12-11T09:59:30Z"));
    await open();
    expect(screen.getByText("Sign-in is not open yet. This open house is on Saturday, December 12, 2026.")).toBeInTheDocument();
    await pass(60_000);
    expect(screen.getByRole("form")).toBeInTheDocument();
  });
});

describe("what is sent", () => {
  it("everything they gave, with both agreements and the page they were made on", async () => {
    await open();
    fill();
    fireEvent.change(screen.getByRole("combobox", { name: "When are you looking to buy? (optional)" }), { target: { value: "3-6 months" } });
    for (const name of ["I am pre-approved for a mortgage.", OPEN_HOUSE_EMAIL_WORDING, TEXTING]) fireEvent.click(tick(name));
    await send();
    expect(state.calls).toEqual([
      {
        path: "/public/open-house",
        body: {
          code: "aB3dE6gH", name: "Ana Ruiz", email: "ana@example.test", phone: "239-555-0101", challengeToken: "token-0",
          buyingTimeline: "3-6 months", preApproved: true, marketingConsent: true, smsConsent: true,
          pageUrl: window.location.href, userAgent: window.navigator.userAgent, honeypot: undefined,
          formKey: expect.stringMatching(/^[0-9a-f]{32}$/), formPress: 1,
        },
      },
    ]);
  });

  it.each([
    ["Email", "ana@example.test"],
    ["Phone", "239-555-0101"],
  ])("a name and the %s alone are enough, and agree to nothing", async (name, value) => {
    await open();
    type("Name", "Ana Ruiz");
    type(name, value);
    await send();
    expect(state.calls[0].body).toMatchObject({ marketingConsent: false, smsConsent: false, preApproved: false });
    expect(state.calls[0].body).not.toHaveProperty("pageUrl");
    expect(screen.getByRole("status")).toHaveTextContent(SIGNED_IN);
  });

  it("nothing on it can change while it is being sent, so no agreement is sent that the page then shows as unticked", async () => {
    const boxes = ["I am pre-approved for a mortgage.", OPEN_HOUSE_EMAIL_WORDING, TEXTING];
    const land = held();
    await open();
    fill();
    fireEvent.click(tick(OPEN_HOUSE_EMAIL_WORDING));
    await send();
    expect(state.calls[0].body).toMatchObject({ marketingConsent: true, smsConsent: false, preApproved: false });
    // Pressed on the box itself, and on its words: looked at after each, since two presses would undo each other.
    for (const press of [tick, (name: string) => screen.getByText(name)]) {
      for (const name of boxes) fireEvent.click(press(name));
      expect(boxes.map((name) => tick(name).getAttribute("aria-checked"))).toEqual(["false", "true", "false"]);
    }
    for (const name of ["Name", "Email", "Phone"]) expect(box(name)).toHaveAttribute("readonly");
    expect(screen.getByRole("combobox")).toBeDisabled();
    // Refused, it is theirs to change again, and only what it then shows is sent.
    await land({ ok: false, message: SIGN_IN_FULL });
    for (const name of ["Name", "Email", "Phone"]) expect(box(name)).not.toHaveAttribute("readonly");
    expect(screen.getByRole("combobox")).toBeEnabled();
    fireEvent.click(tick(OPEN_HOUSE_EMAIL_WORDING));
    await send();
    expect(state.calls[1].body).toMatchObject({ marketingConsent: false, smsConsent: false });
  });

  it("each sending of one form is numbered under its own key, which is never on the page; the next person's form has another", async () => {
    state.answers.push({ ok: false, message: SIGN_IN_FULL });
    await open({ tablet: "1" });
    fill();
    await send();
    await send();
    fireEvent.click(screen.getByRole("button", { name: "Sign in the next person" }));
    // A press that sends nothing is not counted.
    await send();
    fill();
    await send();
    const steps = state.calls.map(({ body }) => [body.formKey, body.formPress]);
    expect(steps.map(([, press]) => press)).toEqual([1, 2, 1]);
    expect(steps[1][0]).toBe(steps[0][0]);
    expect(steps[2][0]).not.toBe(steps[0][0]);
    for (const [key] of steps) expect(document.documentElement.outerHTML).not.toContain(key);
  });

  it("a tick without the email or number it is about says so, and is not sent", async () => {
    await open();
    type("Name", "Ana Ruiz");
    type("Email", "ana@example.test");
    fireEvent.click(tick(TEXTING));
    expect(tick(TEXTING)).toHaveAccessibleDescription("This counts only with your phone number, above.");
    fireEvent.click(tick(OPEN_HOUSE_EMAIL_WORDING));
    expect(tick(OPEN_HOUSE_EMAIL_WORDING)).not.toHaveAccessibleDescription();
    await send();
    expect(state.calls[0].body).toMatchObject({ marketingConsent: true, smsConsent: false });
  });

  it("what is missing is said beside its box, which gets the cursor, and nothing is sent", async () => {
    await open();
    await send();
    expect(box("Name")).toHaveFocus();
    expect(box("Name")).toHaveAccessibleDescription(SIGN_IN_MESSAGES.name);
    expect(box("Email")).toBeInvalid();
    expect(screen.getByText(SIGN_IN_MESSAGES.neither)).toBeInTheDocument();
    // A phone number answers "one of the two" as well.
    type("Phone", "239-555-0101");
    expect(screen.queryByText(SIGN_IN_MESSAGES.neither)).toBeNull();
    expect(state.calls).toEqual([]);
  });

  it("a refusal is said, what they typed stays, and they can try again with a new check", async () => {
    state.answers.push({ ok: false, message: SIGN_IN_FULL });
    await open();
    fill();
    fireEvent.click(tick(OPEN_HOUSE_EMAIL_WORDING));
    await send();
    expect(screen.getByRole("alert")).toHaveTextContent(SIGN_IN_FULL);
    expect([box("Name").value, box("Email").value, box("Phone").value]).toEqual(["Ana Ruiz", "ana@example.test", "239-555-0101"]);
    expect(tick(OPEN_HOUSE_EMAIL_WORDING)).toBeChecked();
    await send();
    expect(state.calls.map((call) => call.body.challengeToken)).toEqual(["token-0", "token-1"]);
    expect(screen.getByRole("status")).toHaveTextContent(SIGNED_IN);
  });

  it("the button says why it cannot be pressed until the check is done", async () => {
    state.challenge = false;
    await open();
    const button = screen.getByRole("button", { name: "Sign in" });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription("You can press this once the check above is done. If it does not finish, give your name to the agent.");
    fill();
    await send();
    expect(state.calls).toEqual([]);
  });
});

describe("nothing one person typed is left for the next", () => {
  it("on their own phone it is gone as soon as they are signed in, and the thank-you stays, also after leaving and coming back", async () => {
    await open();
    fill();
    await send();
    expect(document.body.innerHTML).not.toContain("Ana Ruiz");
    await pass(10 * NEXT_PERSON_MS);
    window.dispatchEvent(new Event("pagehide"));
    expect(screen.getByRole("status")).toHaveTextContent(SIGNED_IN);
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("on the agent's tablet the page is ready again after a while by itself", async () => {
    await open({ tablet: "1" });
    fill();
    await send();
    expect(screen.queryByRole("form")).toBeNull();
    expect(document.body.innerHTML).not.toContain("Ana Ruiz");
    await pass(NEXT_PERSON_MS - 1);
    expect(screen.getByRole("status")).toHaveTextContent(SIGNED_IN);
    await pass(1);
    emptyForm();
  });

  it("the next person can start at once, with the cursor in Name", async () => {
    await open({ tablet: "1" });
    fill();
    await send();
    fireEvent.click(screen.getByRole("button", { name: "Sign in the next person" }));
    emptyForm();
    expect(box("Name")).toHaveFocus();
    // The first person's timer does not empty the second person's form.
    type("Name", "Bo Lee");
    await pass(NEXT_PERSON_MS);
    expect(box("Name").value).toBe("Bo Lee");
  });

  const WARNING = "Are you still there? This form will be emptied in 20 seconds. Touch the screen to keep what you typed.";

  it.each([["half filled", false], ["after a refusal", true]])("left alone on the agent's tablet, a form %s is emptied, with a warning first", async (_, refusal) => {
    if (refusal) state.answers.push({ ok: false, message: SIGN_IN_FULL });
    await open({ tablet: "1" });
    fill();
    if (refusal) await send();
    await pass(IDLE_MS - IDLE_WARNING_MS - 1);
    expect(screen.queryByText(WARNING)).toBeNull();
    await pass(1);
    expect(screen.getByText(WARNING)).toHaveAttribute("role", "alert");
    expect(box("Name").value).toBe("Ana Ruiz");
    await pass(IDLE_WARNING_MS);
    emptyForm();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a touch or a key keeps what was typed, and the time starts again", async () => {
    await open({ tablet: "1" });
    fill();
    for (const touch of [() => fireEvent.pointerDown(document.body), () => fireEvent.keyDown(box("Name"), { key: "Tab" })]) {
      await pass(IDLE_MS - 1);
      expect(screen.getByText(WARNING)).toBeInTheDocument();
      act(() => void touch());
      expect(screen.queryByText(WARNING)).toBeNull();
    }
    await pass(IDLE_MS - 1);
    expect(box("Name").value).toBe("Ana Ruiz");
    await pass(1);
    emptyForm();
  });

  it("a tablet whose screen was off for longer than that shows an empty form when it is on again", async () => {
    await open({ tablet: "1" });
    fill();
    // The clock goes on; the timers do not.
    vi.setSystemTime(Date.now() + IDLE_MS);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    emptyForm();
  });

  it("an untouched form on the tablet is left as it is, and so is anyone's on their own phone", async () => {
    const { unmount } = await open({ tablet: "1" });
    await pass(2 * IDLE_MS);
    expect(screen.queryByText(WARNING)).toBeNull();
    unmount();
    await open();
    fill();
    await pass(2 * IDLE_MS);
    expect(screen.queryByText(WARNING)).toBeNull();
    expect(box("Name").value).toBe("Ana Ruiz");
  });

  it.each([["sign-in", { ok: true }], ["refusal", { ok: false, message: SIGN_IN_FULL }]])("an answer (%s) that lands after the form went to the next person says nothing to them", async (_, answer) => {
    const land = held();
    await open({ tablet: "1" });
    fill();
    await send();
    window.dispatchEvent(new Event("pagehide"));
    type("Name", "Bo Lee");
    await land(answer);
    expect(screen.queryByText(SIGNED_IN)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(box("Name").value).toBe("Bo Lee");
    // Bo's own sign-in is thanked.
    type("Phone", "239-555-0102");
    await send();
    expect(screen.getByRole("status")).toHaveTextContent(SIGNED_IN);
  });

  it.each([["sign-in", { ok: true }], ["refusal", { ok: false, message: SIGN_IN_FULL }]])("an answer (%s) for the person before never takes away the next one's thank-you", async (_, answer) => {
    const land = held();
    await open({ tablet: "1" });
    fill();
    await send();
    window.dispatchEvent(new Event("pagehide"));
    type("Name", "Bo Lee");
    type("Phone", "239-555-0102");
    await send();
    expect(screen.getByRole("status")).toHaveTextContent(SIGNED_IN);
    await land(answer);
    expect(screen.getByRole("status")).toHaveTextContent(SIGNED_IN);
    expect(screen.queryByRole("form")).toBeNull();
    // And Bo's still goes after its own time.
    await pass(NEXT_PERSON_MS);
    emptyForm();
    // Nor is an untouched form on the tablet thanked for someone who left.
    const late = held();
    fill();
    await send();
    window.dispatchEvent(new Event("pagehide"));
    await late(answer);
    emptyForm();
  });

  it("on their own phone, whoever left while it was being sent is thanked when they come back; someone typing there since is not", async () => {
    const land = held();
    const { unmount } = await open();
    fill();
    await send();
    window.dispatchEvent(new Event("pagehide"));
    emptyForm();
    await land({ ok: true });
    expect(screen.getByRole("status")).toHaveTextContent(SIGNED_IN);
    unmount();
    const late = held();
    await open();
    fill();
    await send();
    window.dispatchEvent(new Event("pagehide"));
    type("Name", "Bo Lee");
    await late({ ok: true });
    expect(box("Name").value).toBe("Bo Lee");
  });

  it("a sign-in with no answer becomes a refusal: never a warning while it is sent, what was typed stays, and it can be sent again", async () => {
    const land = held();
    await open({ tablet: "1" });
    fill();
    // Almost left alone when they press it: the time does not go on while it is sent.
    await pass(IDLE_MS - IDLE_WARNING_MS - 1);
    await send();
    await pass(SEND_MS - 1);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "Signing in…" })).toBeDisabled();
    await pass(1);
    expect(screen.getByRole("alert")).toHaveTextContent(TOO_LONG);
    expect(box("Name").value).toBe("Ana Ruiz");
    // The answer that comes after all changes nothing: they were told to try again.
    await land({ ok: true });
    expect(screen.getByRole("alert")).toHaveTextContent(TOO_LONG);
    await send();
    expect(state.calls.map((call) => call.body.challengeToken)).toEqual(["token-0", "token-1"]);
    expect(screen.getByRole("status")).toHaveTextContent(SIGNED_IN);
  });

  it("after such a refusal the tablet's form is emptied as any other, and at once when its screen was off meanwhile", async () => {
    held();
    await open({ tablet: "1" });
    fill();
    await send();
    await pass(SEND_MS);
    await pass(IDLE_MS - 1);
    expect(screen.getByText(WARNING)).toBeInTheDocument();
    await pass(1);
    emptyForm();
    held();
    fill();
    await send();
    // The clock goes on; the timers do not.
    vi.setSystemTime(Date.now() + IDLE_MS);
    await pass(SEND_MS);
    emptyForm();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a refusal, or the time limit, of a form already gone never empties the next person's form, however late", async () => {
    const land = held();
    const view = await open({ tablet: "1" });
    fill();
    await send();
    window.dispatchEvent(new Event("pagehide"));
    vi.setSystemTime(Date.now() + IDLE_MS);
    type("Name", "Bo Lee");
    // Ana's time limit would have come now.
    await pass(SEND_MS);
    expect(box("Name").value).toBe("Bo Lee");
    await land({ ok: false, message: SIGN_IN_FULL });
    expect(box("Name").value).toBe("Bo Lee");
    expect(screen.queryByRole("alert")).toBeNull();
    // A page closed while it is sending leaves no timer running.
    held();
    type("Phone", "239-555-0102");
    await send();
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("leaving the page empties a half-filled form before the browser keeps a copy of it", async () => {
    await open();
    fill();
    for (const one of screen.getAllByRole("checkbox")) fireEvent.click(one);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "immediately" } });
    // Outside act, so only what is drawn before the event returns counts.
    window.dispatchEvent(new Event("pagehide"));
    emptyForm();
  });

  it("on the agent's tablet the browser is told neither to keep nor to offer anything; on a visitor's own phone it may help", async () => {
    const { unmount } = await open({ tablet: "1" });
    expect(screen.getByRole("form")).toHaveAttribute("autocomplete", "off");
    for (const name of ["Name", "Email", "Phone"]) {
      expect(box(name)).toHaveAttribute("autocomplete", "off");
      expect(box(name)).toHaveAttribute("spellcheck", "false");
    }
    unmount();
    await open();
    expect(["Name", "Email", "Phone"].map((name) => box(name).getAttribute("autocomplete"))).toEqual(["name", "email", "tel"]);
  });

  it("an agent signed in on the tablet is told to use a private window; a visitor's own phone says nothing of it", async () => {
    state.signedIn = true;
    const { unmount } = await open({ tablet: "1" });
    expect(screen.getByRole("alert")).toHaveTextContent("you are signed in to your account in this browser");
    unmount();
    await open();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

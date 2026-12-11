import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OpenHouseSignInPage from "@/app/open-house/[code]/page";
import { NEXT_PERSON_MS } from "@/components/open-house/sign-in-form";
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
  Object.assign(state, { page: PAGE, asked: [], signedIn: false, challenge: true, calls: [], answers: [] });
});
afterEach(() => {
  cleanup();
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
    state.page = { ...PAGE, openHouseOn: "2026-12-19" };
    await open();
    expect(screen.getByText(SIGN_IN_CLOSED)).toBeInTheDocument();
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("left open the evening before, it opens by itself when the day comes", async () => {
    vi.setSystemTime(new Date("2026-12-11T09:59:30Z"));
    await open();
    expect(screen.getByText(SIGN_IN_CLOSED)).toBeInTheDocument();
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

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import OpenHousePage from "@/app/(portal)/portal/open-house/[code]/page";
import ContactPage from "@/app/(portal)/portal/contact/page";
import SearchPage from "@/app/(portal)/portal/search/page";
import ListingPage from "@/app/(portal)/portal/listings/[id]/page";
import { getFunctionName } from "convex/server";

// The public forms and the portal search go through the per-address limit routes (convex/http.ts); these check
// what the pages send and what a visitor sees at the limit. Nothing is sent anywhere: callPublic is a stub.

const state = vi.hoisted(() => ({
  calls: [] as { path: string; body: Record<string, unknown>; token?: string | null }[],
  answers: [] as unknown[],
}));

vi.mock("@/lib/public-endpoint", () => ({
  callPublic: vi.fn(async (path: string, body: Record<string, unknown>, token?: string | null) => {
    state.calls.push({ path, body, token });
    return state.answers.shift() ?? { ok: true };
  }),
}));
vi.mock("@/components/shared/bot-challenge", async () => {
  const { useEffect } = await import("react");
  return {
    BotChallenge: ({ onToken, resetKey }: { onToken: (token: string) => void; resetKey?: number }) => {
      useEffect(() => onToken("challenge-ok"), [onToken, resetKey]);
      return null;
    },
  };
});
vi.mock("@/components/portal/sms-consent-checkbox", () => ({
  SmsConsentCheckbox: ({ checked, onCheckedChange }: { checked: boolean; onCheckedChange: (checked: boolean) => void }) => (
    <input type="checkbox" aria-label="Text me" checked={checked} onChange={(event) => onCheckedChange(event.target.checked)} />
  ),
  consentPageDetails: () => ({}),
}));
vi.mock("@/components/providers/portal-tenant-provider", () => ({ usePortalOrganizationId: () => "org_site" }));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ getToken: async () => null }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    // The open-house page's lookup by code.
    if (name === "openHouse:getRegistrationContext") return { organizationId: "org_from_code", qrCodeId: "qr_1", propertyAddress: "1 Shore Rd" };
    if (name === "listings:portalGet") return { _id: "listing_1", address: "1 Shore Rd", price: 500000, mlsStatus: "active", mlsId: "M1" };
    return undefined;
  },
  useMutation: () => async () => null,
  useAction: () => async () => null,
}));

afterEach(() => {
  cleanup();
  state.calls = [];
  state.answers = [];
});

const LIMIT = "A lot of people just signed in from this device. Please wait a minute and try again.";

describe("open-house sign-in page", () => {
  const open = async () => {
    const params = Promise.resolve({ code: "oh-1" });
    await act(async () => {
      render(
        <Suspense fallback={null}>
          <OpenHousePage params={params} />
        </Suspense>,
      );
    });
  };
  const fill = async () => {
    fireEvent.change(await screen.findByLabelText(/Name/), { target: { value: "Ana Ruiz" } });
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: "ana@example.test" } });
    fireEvent.change(screen.getByLabelText(/Phone/), { target: { value: "555-0100" } });
  };

  it("sends the open-house code (the route finds the workspace from it), not a workspace from the page", async () => {
    await open();
    await fill();
    fireEvent.submit(screen.getByLabelText(/Name/).closest("form")!);
    await waitFor(() => expect(state.calls).toHaveLength(1));
    expect(state.calls[0].path).toBe("/public/open-house");
    expect(state.calls[0].body).toMatchObject({ code: "oh-1", name: "Ana Ruiz", email: "ana@example.test", phone: "555-0100", challengeToken: "challenge-ok" });
    expect(state.calls[0].body.organizationId).toBeUndefined();
    expect(state.calls[0].body.qrCodeId).toBeUndefined();
  });

  it("nothing agreed to can change while it is being sent; refused, it can again", async () => {
    let land = (_: unknown) => {};
    state.answers.push(new Promise((resolve) => (land = resolve)));
    await open();
    await fill();
    const ticks = () => ["Text me", /marketing emails/, /pre-approved/].map((name) => screen.getByRole("checkbox", { name }));
    const shown = () => ticks().map((box) => (box instanceof HTMLInputElement ? box.checked : box.getAttribute("aria-checked") === "true"));
    ticks().forEach((box) => fireEvent.click(box));
    expect(shown()).toEqual([true, true, true]);
    await act(async () => void fireEvent.submit(screen.getByLabelText(/Name/).closest("form")!));
    expect(state.calls[0].body).toMatchObject({ smsConsent: true, marketingConsent: true, preApproved: true });
    ticks().forEach((box) => fireEvent.click(box));
    expect(shown()).toEqual([true, true, true]);
    for (const name of [/Name/, /Email/, /Phone/]) expect(screen.getByLabelText(name)).toHaveAttribute("readonly");
    await act(async () => land({ ok: false, message: LIMIT }));
    expect(screen.getByLabelText(/Name/)).not.toHaveAttribute("readonly");
    ticks().forEach((box) => fireEvent.click(box));
    expect(shown()).toEqual([false, false, false]);
  });

  it("at the limit says so in plain words and keeps what was typed", async () => {
    state.answers.push({ ok: false, message: LIMIT });
    await open();
    await fill();
    fireEvent.submit(screen.getByLabelText(/Name/).closest("form")!);
    expect(await screen.findByText(LIMIT)).toBeTruthy();
    expect((screen.getByLabelText(/Name/) as HTMLInputElement).value).toBe("Ana Ruiz");
    expect((screen.getByLabelText(/Email/) as HTMLInputElement).value).toBe("ana@example.test");
  });
});

describe("agent-site contact form", () => {
  const MESSAGE = "Too many messages from this connection just now. Please wait a minute and try again.";

  it("goes through the contact route and, at the limit, says so and keeps what was typed", async () => {
    state.answers.push({ ok: false, message: MESSAGE });
    const { container } = render(<ContactPage />);
    const [name, email] = Array.from(container.querySelectorAll("input")).filter((input) => input.id !== "website");
    fireEvent.change(name, { target: { value: "Ana Ruiz" } });
    fireEvent.change(email, { target: { value: "ana@example.test" } });
    await waitFor(() => expect((screen.getByRole("button", { name: /send/i }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.submit(name.closest("form")!);
    expect(await screen.findByText(MESSAGE)).toBeTruthy();
    expect(state.calls[0]).toMatchObject({ path: "/public/contact", body: { organizationId: "org_site", name: "Ana Ruiz", email: "ana@example.test" } });
    expect(name.value).toBe("Ana Ruiz");
    expect(email.value).toBe("ana@example.test");
  });

  it("nothing agreed to can change while it is being sent; refused, it can again", async () => {
    let land = (_: unknown) => {};
    state.answers.push(new Promise((resolve) => (land = resolve)));
    const { container } = render(<ContactPage />);
    const boxes = () => Array.from(container.querySelectorAll<HTMLInputElement>("input:not(#website):not([type=checkbox]), textarea"));
    for (const [index, value] of ["Ana Ruiz", "ana@example.test", "555-0100", "Hello"].entries()) fireEvent.change(boxes()[index], { target: { value } });
    const texts = () => screen.getByRole("checkbox", { name: "Text me" });
    fireEvent.click(texts());
    await waitFor(() => expect(screen.getByRole("button", { name: /send/i })).toBeEnabled());
    await act(async () => void fireEvent.submit(boxes()[0].closest("form")!));
    expect(state.calls[0].body).toMatchObject({ smsConsent: true, message: "Hello" });
    fireEvent.click(texts());
    expect(texts()).toBeChecked();
    expect(boxes()).toHaveLength(4);
    for (const box of boxes()) expect(box).toHaveAttribute("readonly");
    await act(async () => land({ ok: false, message: MESSAGE }));
    for (const box of boxes()) expect(box).not.toHaveAttribute("readonly");
    fireEvent.click(texts());
    expect(texts()).not.toBeChecked();
    await act(async () => void fireEvent.submit(boxes()[0].closest("form")!));
    expect(state.calls[1].body).not.toHaveProperty("smsConsent");
  });
});

describe("portal search", () => {
  const results = (total: number) => ({ ok: true, results: { listings: [], total, page: 0, pageSize: 20 } });

  it("searches once after the typing stops, not on every keystroke", async () => {
    state.answers.push(results(4));
    const { container } = render(<SearchPage />);
    const keywords = container.querySelector('input[placeholder="Search description..."]') as HTMLInputElement;
    for (const value of ["p", "po", "poo", "pool"]) fireEvent.change(keywords, { target: { value } });
    expect(await screen.findByText("4 listings found")).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(state.calls).toHaveLength(1);
    expect(state.calls[0]).toMatchObject({ path: "/public/search", body: { keywords: "pool" } });
  });

  it("at the limit keeps the last results on screen and says why nothing changed", async () => {
    const MESSAGE = "Too many searches just now. Please wait a minute and try again.";
    state.answers.push(results(4), { ok: false, message: MESSAGE });
    const { container } = render(<SearchPage />);
    expect(await screen.findByText("4 listings found")).toBeTruthy();
    const keywords = container.querySelector('input[placeholder="Search description..."]') as HTMLInputElement;
    fireEvent.change(keywords, { target: { value: "dock" } });
    expect(await screen.findByText(MESSAGE)).toBeTruthy();
    expect(screen.getByText("4 listings found")).toBeTruthy();
  });
});

describe("portal search answers", () => {
  it("shows the newest search's answer even when an older one arrives after it", async () => {
    let answerFirst: (value: unknown) => void = () => undefined;
    state.answers.push(new Promise((resolve) => (answerFirst = resolve)), { ok: true, results: { listings: [], total: 7, page: 0, pageSize: 20 } });
    const { container } = render(<SearchPage />);
    await waitFor(() => expect(state.calls).toHaveLength(1));
    const keywords = container.querySelector('input[placeholder="Search description..."]') as HTMLInputElement;
    fireEvent.change(keywords, { target: { value: "dock" } });
    expect(await screen.findByText("7 listings found")).toBeTruthy();
    await act(async () => answerFirst({ ok: true, results: { listings: [], total: 3, page: 0, pageSize: 20 } }));
    expect(screen.getByText("7 listings found")).toBeTruthy();
    expect(screen.queryByText("3 listings found")).toBeNull();
  });
});

describe("listing page", () => {
  const open = async () => {
    const params = Promise.resolve({ id: "listing_1" });
    await act(async () => {
      render(
        <Suspense fallback={null}>
          <ListingPage params={params} />
        </Suspense>,
      );
    });
  };

  it("gets similar listings through the limited route, four of them, for this site's workspace", async () => {
    state.answers.push({ ok: true, results: [{ _id: "listing_2", address: "2 Shore Rd", price: 510000 }] });
    await open();
    expect(await screen.findByText("Similar Listings")).toBeTruthy();
    expect(state.calls[0]).toEqual({ path: "/public/similar", body: { id: "listing_1", limit: 4, organizationId: "org_site" }, token: undefined });
  });

  it("at the limit leaves the similar section out and still shows the listing", async () => {
    state.answers.push({ ok: false, message: "Too many searches just now. Please wait a minute and try again." });
    await open();
    await waitFor(() => expect(state.calls).toHaveLength(1));
    expect(screen.getAllByText(/1 Shore Rd/).length).toBeGreaterThan(0);
    expect(screen.queryByText("Similar Listings")).toBeNull();
  });
});

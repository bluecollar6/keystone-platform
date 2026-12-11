import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { isFeatureRouteAvailable } from "@/lib/feature-readiness";
import { GET } from "@/app/(dashboard)/dashboard/transactions/files/[id]/route";
import proxy from "@/proxy";

const state = vi.hoisted(() => ({ userId: "u1" as string | null, token: "person-token" as string | null, asked: [] as unknown[], protect: vi.fn() }));
vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: state.userId, getToken: async (how: unknown) => { state.asked.push(how); return state.token; } }),
  // The app's own part of the proxy, with a sign-in check that turns people away as Clerk's does: by throwing.
  clerkMiddleware: (handler: (auth: unknown, request: NextRequest) => unknown) => (request: NextRequest) =>
    handler(Object.assign(async () => ({ sessionClaims: null }), { protect: state.protect }), request),
  createRouteMatcher: (paths: string[]) => (request: NextRequest) => paths.some((path) => new RegExp(`^${path}$`).test(request.nextUrl.pathname)),
}));

const ADDRESS = "/dashboard/transactions/files/doc1";
const fetched = vi.fn();
const open = (id = "doc1") =>
  GET(new Request(`http://localhost${ADDRESS}?organizationId=org_b`, { headers: { cookie: "session=secret", "x-forwarded-for": "1.2.3.4" } }), { params: Promise.resolve({ id }) });

beforeEach(() => {
  Object.assign(state, { userId: "u1", token: "person-token", asked: [] });
  state.protect.mockReset().mockResolvedValue(undefined);
  vi.stubEnv("NEXT_PUBLIC_CONVEX_SITE_URL", "https://site.test");
  fetched.mockReset().mockImplementation(async () => new Response("the contract", {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="a.pdf"', "Set-Cookie": "x=y", "X-Other": "1" },
  }));
  vi.stubGlobal("fetch", fetched);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("the address an uploaded deal file opens at", () => {
  it("sends Convex the person's token and the document's id, and nothing else of the request", async () => {
    await open();
    expect(state.asked).toEqual([{ template: "convex" }]);
    expect(fetched).toHaveBeenCalledExactlyOnceWith("https://site.test/deal-file?id=doc1", { headers: { Authorization: "Bearer person-token", "Accept-Encoding": "identity" }, cache: "no-store", redirect: "error" });
  });

  it("gives the browser the file with its name, never to be kept, and no other header of the answer", async () => {
    const answer = await open();
    expect(await answer.text()).toBe("the contract");
    expect(Object.fromEntries(answer.headers)).toEqual({
      "cache-control": "private, no-store", "content-disposition": 'inline; filename="a.pdf"', "content-type": "application/pdf", "x-content-type-options": "nosniff", "x-deal-file": "1",
    });
  });

  it("passes on the length only of a file that came as it is", async () => {
    for (const [encoding, length] of [[null, "12"], ["identity", "12"], ["gzip", null]]) {
      fetched.mockResolvedValueOnce(new Response("the contract", { headers: { "Content-Length": "12", ...(encoding ? { "Content-Encoding": encoding } : {}) } }));
      const answer = await open();
      expect([answer.headers.get("content-length"), answer.headers.get("content-encoding")]).toEqual([length, null]);
    }
  });

  it("asks nothing of Convex for someone not signed in, or an id that is none", async () => {
    state.userId = null;
    expect((await open()).status).toBe(401);
    Object.assign(state, { userId: "u1", token: null });
    expect((await open()).status).toBe(401);
    state.token = "person-token";
    for (const id of ["a.png", "../x", "a&b=c", ""]) expect((await open(id)).status).toBe(404);
    expect(fetched).not.toHaveBeenCalled();
  });

  it("says in plain words why it did not open", async () => {
    for (const [status, shown, words] of [
      [404, 404, "This file was not found. It may have been deleted, or it belongs to another workspace."],
      [429, 429, "You have opened a lot of files in the last minute. Wait a minute, then try again."],
      [401, 401, "Sign in to open this file."],
      [500, 502, "This file could not be opened right now. Try again in a minute."],
    ] as const) {
      fetched.mockResolvedValueOnce(new Response("inner words", { status }));
      const answer = await open();
      expect([answer.status, await answer.text()]).toEqual([shown, words]);
      // Marked as its own, so the screen can tell it from the sign-in check's "not found".
      expect(answer.headers.get("x-deal-file")).toBe("1");
    }
    fetched.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect((await open()).status).toBe(502);
  });

  it("is hidden with Deals while that is switched off, and open when it is on", () => {
    const switches = (on: boolean) => ({ transactions: on }) as Parameters<typeof isFeatureRouteAvailable>[2];
    expect(isFeatureRouteAvailable(ADDRESS, false, switches(false))).toBe(false);
    expect(isFeatureRouteAvailable(ADDRESS, false, switches(true))).toBe(true);
  });

  it("asks for a sign-in before anything else", async () => {
    const request = () => new NextRequest(`http://localhost${ADDRESS}`, { headers: { host: "localhost" } });
    state.protect.mockRejectedValueOnce(new Error("NEXT_REDIRECT to the sign-in"));
    await expect(proxy(request(), {} as never)).rejects.toThrow("NEXT_REDIRECT");
    await proxy(request(), {} as never);
    expect(state.protect).toHaveBeenCalledTimes(2);
  });
});

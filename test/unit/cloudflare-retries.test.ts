import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { checkHostnameStatus, createCustomHostname, deleteCustomHostname } from "@/lib/cloudflare";

/**
 * Rule 3 for the web address service: busy (429), down (5xx) or unreachable is tried up to three times with a growing
 * wait; a wrong request (400, 401, 404…) is not tried again. A stand-in answers every request: nothing reaches
 * Cloudflare, and the made-up key below is never in any error.
 */

const KEY = "made-up-key-for-tests";
const host = { id: "h1", hostname: "agent.example.test", status: "pending", ssl: { status: "pending" } };
const ok = (result: unknown) => new Response(JSON.stringify({ success: true, errors: [], result }), { status: 200 });
const failed = (status: number, message = "Something went wrong") =>
  new Response(JSON.stringify({ success: false, errors: [{ code: 1000, message }] }), { status });
const page = (status: number) => new Response("<html>Bad gateway</html>", { status, headers: { "Content-Type": "text/html" } });

let fetch: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("CLOUDFLARE_API_TOKEN", KEY);
  vi.stubEnv("CLOUDFLARE_ZONE_ID", "zone");
  fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Runs the call through its waits; the result, or the error it ended with. */
async function settle<T>(call: Promise<T>): Promise<{ value?: T; error?: Error }> {
  const settled = call.then(
    (value) => ({ value }),
    (error: Error) => ({ error }),
  );
  await vi.runAllTimersAsync();
  return settled;
}
const asked = () => fetch.mock.calls.map(([url, init]) => `${(init as RequestInit | undefined)?.method ?? "GET"} ${String(url)}`);

it("tries again when busy, down or unreachable, and gives the answer that came", async () => {
  fetch.mockResolvedValueOnce(failed(503)).mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce(ok({ ...host, status: "active" }));
  const { value } = await settle(checkHostnameStatus("h1"));
  expect(value?.status).toBe("active");
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(new Set(asked())).toEqual(new Set(["GET https://api.cloudflare.com/client/v4/zones/zone/custom_hostnames/h1"]));
});

it("waits longer before each new try", async () => {
  // No random spread, so the waits are exactly half a second, then a second.
  vi.spyOn(Math, "random").mockReturnValue(0);
  fetch.mockResolvedValueOnce(failed(429)).mockResolvedValueOnce(failed(502)).mockResolvedValueOnce(ok(host));
  const call = checkHostnameStatus("h1");
  await vi.advanceTimersByTimeAsync(0);
  expect(fetch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(450);
  expect(fetch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(100);
  expect(fetch).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(850);
  expect(fetch).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(200);
  expect(fetch).toHaveBeenCalledTimes(3);
  await expect(call).resolves.toMatchObject({ id: "h1" });
});

it("stops after three tries, saying it was busy, and a page that is not the service's answer counts as down", async () => {
  fetch.mockResolvedValueOnce(page(502)).mockResolvedValueOnce(failed(500)).mockResolvedValueOnce(failed(429, "Rate limited"));
  const { error } = await settle(checkHostnameStatus("h1"));
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(error?.message).toBe("Failed to check hostname status: Cloudflare is busy or down (429): Rate limited");
});

it.each([400, 401, 403, 404, 409, 422])("does not try again a request it refused (%i)", async (status) => {
  fetch.mockResolvedValue(failed(status, "Not allowed"));
  const { error } = await settle(checkHostnameStatus("h1"));
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(error?.message).toBe(`Failed to check hostname status: Cloudflare refused it (${status}): Not allowed`);
});

it("an answer of 200 that says it failed is not tried again", async () => {
  fetch.mockResolvedValue(failed(200, "Invalid hostname"));
  const { error } = await settle(createCustomHostname("agent.example.test"));
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(error?.message).toBe("Failed to create custom hostname: Cloudflare refused it (200): Invalid hostname");
});

it("never puts the key in an error, nor anywhere but the request's own header", async () => {
  fetch.mockRejectedValue(new TypeError(`fetch failed`));
  const { error } = await settle(createCustomHostname("agent.example.test"));
  expect(error?.message).toBe("Failed to create custom hostname: Cloudflare could not be reached");
  expect(JSON.stringify(error)).not.toContain(KEY);
  expect(String(error?.stack)).not.toContain(KEY);
  for (const [url, init] of fetch.mock.calls) {
    expect(String(url)).not.toContain(KEY);
    expect(String((init as RequestInit).body ?? "")).not.toContain(KEY);
    expect((init as RequestInit).headers).toMatchObject({ Authorization: `Bearer ${KEY}` });
  }
});

it("creating: when a try went wrong, it first looks whether the address was made after all, and takes that one", async () => {
  fetch.mockResolvedValueOnce(failed(502)).mockResolvedValueOnce(ok([{ ...host, hostname: "AGENT.example.test" }]));
  const { value } = await settle(createCustomHostname("agent.example.test"));
  expect(value?.id).toBe("h1");
  expect(asked()).toEqual([
    "POST https://api.cloudflare.com/client/v4/zones/zone/custom_hostnames",
    "GET https://api.cloudflare.com/client/v4/zones/zone/custom_hostnames?hostname=agent.example.test",
  ]);
});

it("creating: when it was not made, it tries again; when the look itself fails, it tries again too", async () => {
  fetch
    .mockResolvedValueOnce(failed(503))
    .mockResolvedValueOnce(ok([]))
    .mockResolvedValueOnce(failed(503))
    .mockRejectedValueOnce(new TypeError("fetch failed"))
    .mockResolvedValueOnce(ok(host));
  const { value } = await settle(createCustomHostname("agent.example.test"));
  expect(value?.id).toBe("h1");
  expect(asked().filter((line) => line.startsWith("POST"))).toHaveLength(3);
  expect(asked().filter((line) => line.startsWith("GET"))).toHaveLength(2);
});

it("creating: another address in the look is never taken", async () => {
  fetch.mockResolvedValueOnce(failed(502)).mockResolvedValueOnce(ok([{ ...host, id: "other", hostname: "someone-else.example.test" }])).mockResolvedValueOnce(ok(host));
  const { value } = await settle(createCustomHostname("agent.example.test"));
  expect(value?.id).toBe("h1");
  expect(asked().filter((line) => line.startsWith("POST"))).toHaveLength(2);
});

it("removing: one already gone is done, also when an earlier try did it", async () => {
  fetch.mockResolvedValueOnce(failed(404, "Not found"));
  await expect(settle(deleteCustomHostname("h1"))).resolves.toEqual({ value: undefined });
  fetch.mockReset();
  fetch.mockResolvedValueOnce(failed(500)).mockResolvedValueOnce(failed(404, "Not found"));
  await expect(settle(deleteCustomHostname("h1"))).resolves.toEqual({ value: undefined });
  expect(asked()).toEqual([
    "DELETE https://api.cloudflare.com/client/v4/zones/zone/custom_hostnames/h1",
    "DELETE https://api.cloudflare.com/client/v4/zones/zone/custom_hostnames/h1",
  ]);
});

it("a refusal that comes as a page, not the service's answer, is still not tried again", async () => {
  fetch.mockResolvedValue(page(403));
  const { error } = await settle(checkHostnameStatus("h1"));
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(error?.message).toBe("Failed to check hostname status: Cloudflare refused it (403): Unknown Cloudflare error");
});

/** A request that never answers until it is called off, as a hung connection. */
const hangs = (_url: unknown, init?: RequestInit) =>
  new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new DOMException("The operation was aborted.", "AbortError")));
  });

it("gives each request ten seconds; one that hangs counts as unreachable and is tried again", async () => {
  vi.spyOn(Math, "random").mockReturnValue(0);
  fetch.mockImplementationOnce(hangs).mockResolvedValueOnce(ok(host));
  const call = checkHostnameStatus("h1");
  await vi.advanceTimersByTimeAsync(9_999);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect((fetch.mock.calls[0][1] as RequestInit).signal).toBeInstanceOf(AbortSignal);
  await vi.advanceTimersByTimeAsync(1 + 500);
  expect(fetch).toHaveBeenCalledTimes(2);
  await expect(call).resolves.toMatchObject({ id: "h1" });
});

it("requests that all hang end within their limits, saying it could not be reached", async () => {
  vi.spyOn(Math, "random").mockReturnValue(0);
  fetch.mockImplementation(hangs);
  const call = createCustomHostname("agent.example.test").then(
    () => null,
    (error: Error) => error,
  );
  // Three tries and two looks, ten seconds at most each, and the two waits between: well under the minute.
  await vi.advanceTimersByTimeAsync(5 * 10_000 + 500 + 1_000);
  const error = await call;
  expect(error?.message).toBe("Failed to create custom hostname: Cloudflare could not be reached");
  expect(fetch).toHaveBeenCalledTimes(5);
});

it("a 200 that is not the service's answer is tried again", async () => {
  fetch.mockResolvedValueOnce(page(200)).mockResolvedValueOnce(ok(host));
  const { value } = await settle(checkHostnameStatus("h1"));
  expect(value?.id).toBe("h1");
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("an id with odd characters stays one part of the address", async () => {
  fetch.mockResolvedValue(ok(host));
  await settle(checkHostnameStatus("a/b?c#d"));
  expect(asked()).toEqual(["GET https://api.cloudflare.com/client/v4/zones/zone/custom_hostnames/a%2Fb%3Fc%23d"]);
});

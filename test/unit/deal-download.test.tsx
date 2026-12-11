import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { DealDownload } from "@/components/dashboard/deal-download";
import { freeName, MB, partsOf, ZIP_BYTES, ZIP_FILES, zipOf, type ZipFile } from "@/lib/deal-zip";

const file = (id: string, more: Partial<ZipFile> = {}): ZipFile => ({ _id: id, name: id, uploaded: true, url: "", size: 2 * MB, ...more });
const link = (id: string): ZipFile => ({ _id: id, name: id, uploaded: false, url: "https://a.com" });
/** Answers of the route a single file opens at, which marks them as its own; and one given before it was reached. */
const sent = (text: string, type = "application/pdf") => new Response(text, { headers: { "Content-Type": type, "X-Deal-File": "1" } });
const refused = (status: number) => new Response("words", { status, headers: { "X-Deal-File": "1" } });
const notReached = () => new Response("Not found", { status: 404 });
const token = vi.fn<() => Promise<string | null>>();
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ getToken: () => token() }) }));

const fetched = vi.fn<(address: string, how: RequestInit) => Promise<Response>>();
const saved: { name: string; blob: Blob }[] = [];
const contents = async (zip: Blob) =>
  Object.entries(unzipSync(new Uint8Array(await zip.arrayBuffer()))).map(([name, bytes]) => [name, strFromU8(bytes)]);

beforeEach(() => {
  fetched.mockReset().mockImplementation(async (address) => sent(`in ${address.split("/").pop()}`));
  vi.stubGlobal("fetch", fetched);
  saved.length = 0;
  token.mockReset().mockResolvedValue(null);
  let last: Blob;
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => { last = blob as Blob; return "blob:1"; });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { saved.push({ name: this.download, blob: last }); });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("the parts of a deal's files", () => {
  const sizes = (parts: { size?: number }[][]) => parts.map((part) => part.length);
  it("splits only past 50 files or 100 MB, and keeps every file once, in order", () => {
    const many = (count: number, size?: number) => Array.from({ length: count }, (_, n) => ({ n, size }));
    expect(sizes(partsOf(many(ZIP_FILES, 1)))).toEqual([50]);
    expect(sizes(partsOf(many(ZIP_FILES + 1, 1)))).toEqual([50, 1]);
    expect(sizes(partsOf(many(5, ZIP_BYTES / 5)))).toEqual([5]);
    expect(sizes(partsOf([...many(5, ZIP_BYTES / 5), { n: 5, size: 1 }]))).toEqual([5, 1]);
    // One of unknown size counts as 20 MB.
    expect(sizes(partsOf(many(6)))).toEqual([5, 1]);
    expect(sizes(partsOf([{ size: 300 * MB }, { size: 1 }]))).toEqual([1, 1]);
    expect(partsOf([])).toEqual([]);
    const all = many(173, 3 * MB);
    expect(partsOf(all).flat()).toEqual(all);
  });

  it("gives two files of one name their own, also when only capitals differ", () => {
    const used = new Set<string>();
    expect(["Contract.pdf", "contract.PDF", "Contract.pdf", "Contract (2).pdf", "None", "None"].map((name) => freeName(name, used))).toEqual([
      "Contract.pdf", "contract (2).PDF", "Contract (3).pdf", "Contract (2) (2).pdf", "None", "None (2)",
    ]);
    // The two ways an accent is stored are one name on a Mac; and what follows a dot in the middle is no ending.
    expect(["\u00e9t\u00e9.pdf", "e\u0301te\u0301.pdf", "v1.2 final", "v1.2 final", "v1.2", "v1.2"].map((name) => freeName(name, used))).toEqual([
      "\u00e9t\u00e9.pdf", "e\u0301te\u0301 (2).pdf", "v1.2 final", "v1.2 final (2)", "v1.2", "v1.2 (2)",
    ]);
  });
});

describe("a deal's files in one ZIP", () => {
  const make = (files: ZipFile[], signal = new AbortController().signal) => zipOf(files, { signal, at: () => {}, token });
  it("holds each file as it is, under its safe name, asked for at the address a single one opens at", async () => {
    fetched.mockImplementation(async (address) => sent(`in ${address.split("/").pop()}`, address.endsWith("3") ? "image/png" : "application/pdf"));
    const made = await make([file("d1", { name: "Contrat d'été" }), file("d2", { name: "../Offer" }), file("d3", { name: "Roof" }), file("d4", { name: "Offer.pdf" })]);
    if (made.is !== "made") throw new Error(made.is);
    expect(await contents(made.zip)).toEqual([["Contrat d'été.pdf", "in d1"], ["Offer.pdf", "in d2"], ["Roof.png", "in d3"], ["Offer (2).pdf", "in d4"]]);
    expect(made.missing).toEqual([]);
    expect(fetched.mock.calls.map(([address]) => address)).toEqual(["d1", "d2", "d3", "d4"].map((id) => `/dashboard/transactions/files/${id}`));
    expect(fetched.mock.calls[0][1]).toMatchObject({ cache: "no-store", redirect: "manual" });
  });

  it("goes on past one that cannot be had and names it, also when a page comes in its place", async () => {
    fetched.mockResolvedValueOnce(refused(404)).mockRejectedValueOnce(new TypeError("offline")).mockResolvedValueOnce(new Response("<html>"));
    const made = await make([file("d1"), file("d2"), file("d3"), file("d4")]);
    if (made.is !== "made") throw new Error(made.is);
    expect(made.missing).toEqual(["d1", "d2", "d3"]);
    expect(await contents(made.zip)).toEqual([["d4.pdf", "in d4"]]);
  });

  it("makes none when every file fails, and does not call that a sign-in that has ended", async () => {
    for (const answer of [() => refused(404), () => refused(502), () => new Response("the host", { status: 504 })]) {
      fetched.mockReset().mockImplementation(async () => answer());
      expect(await make([file("d1"), file("d2")])).toEqual({ is: "none" });
    }
    expect(token).not.toHaveBeenCalled();
  });

  it("makes none when the sign-in has ended, from the start or in the middle, however it is turned away", async () => {
    const elsewhere = () => Object.defineProperty(new Response(), "type", { value: "opaqueredirect" });
    for (const away of [notReached, () => refused(401), elsewhere]) {
      fetched.mockReset().mockImplementation(async () => away());
      expect(await make([file("d1"), file("d2"), file("d3")])).toEqual({ is: "signedOut" });
      expect(fetched).toHaveBeenCalledTimes(1);
      fetched.mockReset().mockResolvedValueOnce(sent("one")).mockImplementation(async () => away());
      expect(await make([file("d1"), file("d2"), file("d3")])).toEqual({ is: "signedOut" });
      expect(fetched).toHaveBeenCalledTimes(2);
    }
    // Turned away with a present one too: that is not a sign-in that has ended.
    token.mockResolvedValue("fresh");
    fetched.mockReset().mockImplementation(async () => notReached());
    expect(await make([file("d1"), file("d2")])).toEqual({ is: "turnedAway" });
    expect(fetched).toHaveBeenCalledTimes(2);
    // It ends between the two.
    token.mockResolvedValueOnce("fresh").mockResolvedValue(null);
    expect(await make([file("d1"), file("d2")])).toEqual({ is: "signedOut" });
  });

  it("puts no id in an address that is not a plain one: the file is missing, and nothing is asked", async () => {
    const odd = ["../../settings", "d1?x=1", "//evil.test/a", "d1/../d2", ""];
    const made = await make([...odd.map((id, n) => file(id, { name: `Odd ${n}` })), file("d9")]);
    expect(made).toMatchObject({ is: "made", missing: odd.map((_, n) => `Odd ${n}`) });
    expect(fetched.mock.calls.map(([address]) => address)).toEqual(["/dashboard/transactions/files/d9"]);
  });

  it("goes on when only the browser's copy of the sign-in was out of date, asking again with the present one", async () => {
    token.mockResolvedValue("fresh");
    const shown = (how: RequestInit) => (how.headers as Record<string, string> | undefined)?.Authorization;
    fetched.mockImplementation(async (address, how) => (address.endsWith("d1") || shown(how) ? sent(`in ${address.split("/").pop()}`) : notReached()));
    const made = await make([file("d1"), file("d2"), file("d3")]);
    if (made.is !== "made") throw new Error(made.is);
    expect((await contents(made.zip)).map(([name]) => name)).toEqual(["d1.pdf", "d2.pdf", "d3.pdf"]);
    // Nothing is shown before it is needed, and only our own address ever gets it.
    expect(fetched.mock.calls.map(([address, how]) => [address.startsWith("/dashboard/"), shown(how)])).toEqual([[true, undefined], [true, undefined], [true, "Bearer fresh"], [true, "Bearer fresh"]]);
    // Also if a link were handed in by mistake.
    fetched.mockClear();
    await make([link("l1")]);
    expect(fetched.mock.calls.map(([address]) => address)).toEqual(["/dashboard/transactions/files/l1", "/dashboard/transactions/files/l1"]);
    // With no connection to ask for it, the file is missing; it is not a sign-in that has ended.
    token.mockRejectedValue(new TypeError("offline"));
    fetched.mockReset().mockResolvedValueOnce(sent("one")).mockImplementation(async () => notReached());
    expect(await make([file("d1"), file("d2")])).toMatchObject({ is: "made", missing: ["d2"] });
  });

  it("waits a minute when there were too many, then goes on with the same file; and stops at once when told", async () => {
    vi.useFakeTimers();
    fetched.mockResolvedValueOnce(sent("one")).mockResolvedValueOnce(refused(429));
    const steps: unknown[] = [];
    const making = zipOf([file("d1"), file("d2")], { signal: new AbortController().signal, at: (step) => steps.push(step), token });
    await vi.advanceTimersByTimeAsync(59_000);
    expect(steps[steps.length - 1]).toEqual({ file: 2, waiting: true });
    expect(fetched).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1_000);
    const made = await making;
    if (made.is !== "made") throw new Error(made.is);
    expect(made.missing).toEqual([]);
    // Never for ever: a third refusal of one file leaves it out.
    fetched.mockReset().mockImplementation(async (address) => (address.endsWith("d1") ? refused(429) : sent("two")));
    const another = make([file("d1"), file("d2")]);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(await another).toMatchObject({ is: "made", missing: ["d1"] });
    // Stopped in the middle of a wait.
    const control = new AbortController();
    const stopping = make([file("d1"), file("d2")], control.signal);
    await vi.advanceTimersByTimeAsync(1_000);
    control.abort();
    expect(await stopping).toEqual({ is: "stopped" });
  });
});

describe("the button on a deal", () => {
  const show = (documents: ZipFile[], address = "12 Palm St") => render(<DealDownload address={address} documents={documents} />);
  const button = (name: string) => screen.getByRole("button", { name });

  it("is there for two files or more, with how many and how large, and says that links are left out", () => {
    const { container } = show([file("d1"), link("l1"), link("l2")]);
    expect(container).toBeEmptyDOMElement();
    cleanup();
    show([file("d1"), file("d2", { size: 5 * MB }), link("l1")]);
    expect(button("Download all 2 files (7 MB)")).toBeEnabled();
    expect(screen.getByText("1 link is left out of the ZIP file. Open it from the list above.")).toBeInTheDocument();
    cleanup();
    show([file("d1", { size: 10 }), file("d2", { size: 10 })]);
    expect(button("Download all 2 files (under 1 MB)")).toBeInTheDocument();
    cleanup();
    show([file("d1"), file("d2", { size: undefined })]);
    expect(button("Download all 2 files")).toBeInTheDocument();
    expect(screen.queryByText(/left out/)).toBeNull();
  });

  it("saves one ZIP named after the address, and names what is not in it", async () => {
    fetched.mockResolvedValueOnce(refused(404));
    show([file("d1", { name: "Old offer" }), file("d2"), file("d3")], "12/14 Palm St");
    fireEvent.click(button("Download all 3 files (6 MB)"));
    expect(screen.getByRole("status")).toHaveTextContent("Getting 1 of 3… Keep this page open.");
    expect(await screen.findByText("Your browser is saving “12 14 Palm St documents.zip”.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("1 file is not in it, because it could not be downloaded:");
    expect(within(screen.getByRole("status")).getByRole("listitem")).toHaveTextContent("Old offer");
    expect(saved.map(({ name }) => name)).toEqual(["12 14 Palm St documents.zip"]);
    expect(await contents(saved[0].blob)).toEqual([["d2.pdf", "in d2"], ["d3.pdf", "in d3"]]);
  });

  it("comes in parts when there is too much, each with its own files, and keeps them while one is made", async () => {
    const many = Array.from({ length: 51 }, (_, n) => file(`d${n}`, { size: MB }));
    const { rerender } = show(many);
    expect(screen.getByText("There is too much here for one ZIP file. Download it in 2 parts:")).toBeInTheDocument();
    expect(button("Part 1 (50 files, 50 MB)")).toBeInTheDocument();
    let letGo: (answer: Response) => void = () => {};
    fetched.mockImplementationOnce(() => new Promise((resolve) => { letGo = resolve; }));
    fireEvent.click(button("Part 2 (1 file, 1 MB)"));
    expect(button("Part 1 (50 files, 50 MB)")).toBeDisabled();
    expect(button("Part 1 (50 files, 50 MB)")).toHaveAccessibleDescription("Getting 1 of 1… Keep this page open.");
    rerender(<DealDownload address="12 Palm St" documents={many.slice(0, 3)} />);
    expect(button("Stop")).toBeEnabled();
    letGo(sent("the last"));
    await waitFor(() => expect(saved.map(({ name }) => name)).toEqual(["12 Palm St documents, part 2 of 2.zip"]));
    expect(await contents(saved[0].blob)).toEqual([["d50.pdf", "the last"]]);
    expect(await screen.findByRole("button", { name: "Download all 3 files (3 MB)" })).toBeEnabled();
  });

  it("stops when told, or when the page is left, and saves nothing", async () => {
    const asked: AbortSignal[] = [];
    fetched.mockImplementation((_, how) => new Promise((_resolve, reject) => {
      asked.push(how.signal!);
      how.signal!.addEventListener("abort", () => reject(new DOMException("stopped", "AbortError")));
    }));
    const now = vi.spyOn(performance, "now").mockReturnValue(1_000);
    const { unmount } = show([file("d1"), file("d2")]);
    fireEvent.click(button("Download all 2 files (4 MB)"));
    // The second press of a double press is not a Stop.
    now.mockReturnValue(1_499);
    fireEvent.click(button("Stop"));
    expect(asked[0].aborted).toBe(false);
    now.mockReturnValue(1_500);
    fireEvent.click(button("Stop"));
    expect(await screen.findByText("Stopped. Nothing was saved.")).toBeInTheDocument();
    fireEvent.click(button("Download all 2 files (4 MB)"));
    unmount();
    expect(asked.map((signal) => signal.aborted)).toEqual([true, true]);
    expect(saved).toEqual([]);
  });

  it("a double press saves one ZIP, also when it is made at once", async () => {
    show([file("d1"), file("d2")]);
    fireEvent.click(button("Download all 2 files (4 MB)"));
    await screen.findByText(/^Your browser is saving/);
    fireEvent.click(button("Download all 2 files (4 MB)"));
    await new Promise((done) => setTimeout(done, 20));
    expect(saved).toHaveLength(1);
  });

  it("says that the sign-in has ended, and saves nothing", async () => {
    fetched.mockResolvedValueOnce(sent("one")).mockImplementation(async () => notReached());
    show([file("d1"), file("d2"), file("d3")]);
    fireEvent.click(button("Download all 3 files (6 MB)"));
    expect(await screen.findByText("Your sign-in has ended, so nothing was saved. Reload this page, sign in and try again.")).toBeInTheDocument();
    expect(saved).toEqual([]);
  });

  it("does not call it an ended sign-in when there is one and the files are turned away all the same", async () => {
    token.mockResolvedValue("present");
    fetched.mockImplementation(async () => notReached());
    show([file("d1"), file("d2")]);
    fireEvent.click(button("Download all 2 files (4 MB)"));
    expect(await screen.findByText("The files could not be opened, so nothing was saved. Reload this page and try again.")).toBeInTheDocument();
    expect(screen.queryByText(/sign-in has ended/)).toBeNull();
    expect(saved).toEqual([]);
  });

  it("goes when there is one file left, though what was said of the last ZIP stays", async () => {
    const { rerender } = show([file("d1"), file("d2"), link("l1")], "CON");
    fireEvent.click(button("Download all 2 files (4 MB)"));
    expect(await screen.findByText("Your browser is saving “CON documents.zip”.")).toBeInTheDocument();
    rerender(<DealDownload address="CON" documents={[file("d1"), link("l1")]} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText(/left out/)).toBeNull();
    expect(screen.getByText(/^Your browser is saving/)).toBeInTheDocument();
  });
});

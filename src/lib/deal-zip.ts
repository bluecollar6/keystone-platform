import { Zip, ZipPassThrough } from "fflate";
import { DOCUMENT_FILE_MB, documentFileName } from "../../convex/lib/deals";
import { documentAddress, OWN_ANSWER } from "./deal-words";

/** What one ZIP holds at most: the browser keeps all of it in memory while it is made. */
export const ZIP_FILES = 50;
export const MB = 1024 * 1024;
export const ZIP_BYTES = 100 * MB;
/** Opening files is counted by the minute (documents.fileToOpen), so after this long there is room again. */
const FULL_WAIT_MS = 60_000;
/** Waits for one file before it counts as missing. */
const FULL_WAITS = 2;

export type ZipFile = { _id: string; name: string; uploaded: boolean; url: string; size?: number };

/** The files in their order, in as many parts as the limits need. One of unknown size counts as the largest there can be. */
export function partsOf<File extends { size?: number }>(files: File[]): File[][] {
  const parts: File[][] = [];
  let bytes = 0;
  for (const file of files) {
    const size = file.size ?? DOCUMENT_FILE_MB * MB;
    const part = parts[parts.length - 1];
    if (part && part.length < ZIP_FILES && bytes + size <= ZIP_BYTES) {
      part.push(file);
      bytes += size;
    } else {
      parts.push([file]);
      bytes = size;
    }
  }
  return parts;
}

/**
 * A name not used in the ZIP yet: "Contract (2).pdf". Compared as Windows and Mac do: without capitals, and an accent is
 * the same whichever of the two ways it is stored.
 */
export function freeName(name: string, used: Set<string>): string {
  const key = (text: string) => text.normalize("NFC").toLowerCase();
  // ".2 final" of "v1.2 final" is no ending.
  const end = /\.[a-z][a-z0-9]{1,4}$/i.exec(name)?.[0] ?? "";
  const stem = name.slice(0, name.length - end.length);
  let free = name;
  for (let n = 2; used.has(key(free)); n++) free = `${stem} (${n})${end}`;
  used.add(key(free));
  return free;
}

/** Wait, unless stopped first. */
const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    signal.addEventListener("abort", done);
  });

export type Zipped =
  | { is: "made"; zip: Blob; missing: string[] }
  /**
   * Stopped, the sign-in has ended, turned away though signed in, or not one of them could be had. Nothing is saved.
   */
  | { is: "stopped" | "signedOut" | "turnedAway" | "none" };

/**
 * The files in one ZIP, made in the browser. Each is asked for at the address a single one opens at, one at a time,
 * so each passes the same check of who is asking. One that cannot be had is left out and named.
 *
 * `token` gives the person's present sign-in, or null when there is none. It is asked only after the sign-in check has
 * turned a file away. That can also be a page left in the background, where the browser's own copy is out of date: then
 * the file is asked for once more with it.
 */
export async function zipOf(
  files: ZipFile[],
  { signal, at, token }: { signal: AbortSignal; at: (step: { file: number; waiting: boolean }) => void; token: () => Promise<string | null> },
): Promise<Zipped> {
  const packed: Uint8Array<ArrayBuffer>[] = [];
  // They are added as they are: PDFs and photos do not get smaller.
  const zip = new Zip((problem, bytes) => {
    if (problem) throw problem;
    packed.push(bytes as Uint8Array<ArrayBuffer>);
  });
  const used = new Set<string>();
  const missing: string[] = [];
  let shown: string | null = null;

  for (const [index, file] of files.entries()) {
    // Always our own address, whatever is handed in: the sign-in may go with it.
    const address = documentAddress({ ...file, uploaded: true });
    if (!address) {
      missing.push(file.name);
      continue;
    }
    let got: { bytes: Uint8Array; type: string } | null = null;
    let waits = 0;
    let renewed = false;
    for (;;) {
      at({ file: index + 1, waiting: false });
      let next: "wait" | "renew" | null = null;
      try {
        const answer = await fetch(address, {
          signal,
          cache: "no-store",
          redirect: "manual",
          ...(shown ? { headers: { Authorization: `Bearer ${shown}` } } : {}),
        });
        const own = answer.headers.has(OWN_ANSWER);
        if (own && answer.ok) got = { bytes: new Uint8Array(await answer.arrayBuffer()), type: answer.headers.get("Content-Type") ?? "" };
        else if (own && answer.status === 429) next = "wait";
        else if (answer.status === 401 || (!own && (answer.status === 404 || answer.type === "opaqueredirect"))) next = "renew";
        if (next === "renew") {
          shown = await token();
          if (signal.aborted) return { is: "stopped" };
          if (!shown) return { is: "signedOut" };
          if (renewed) return { is: "turnedAway" };
          renewed = true;
          continue;
        }
      } catch {
        // No connection, or one that broke: this file is missing.
      }
      if (signal.aborted) return { is: "stopped" };
      if (next !== "wait" || waits === FULL_WAITS) break;
      waits++;
      at({ file: index + 1, waiting: true });
      await pause(FULL_WAIT_MS, signal);
      if (signal.aborted) return { is: "stopped" };
    }
    if (!got) {
      missing.push(file.name);
      continue;
    }
    const entry = new ZipPassThrough(freeName(documentFileName(file.name, got.type), used));
    zip.add(entry);
    entry.push(got.bytes, true);
  }
  if (missing.length === files.length) return { is: "none" };
  zip.end();
  return { is: "made", zip: new Blob(packed, { type: "application/zip" }), missing };
}

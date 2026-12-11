"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { Download } from "lucide-react";
import { safeFileName } from "../../../convex/lib/deals";
import { Button } from "@/components/ui/button";
import { MB, partsOf, zipOf, type ZipFile } from "@/lib/deal-zip";

/** A second press this soon after the first was meant as one: it neither stops nor starts again. */
const ONE_PRESS_MS = 500;

/** "84 MB", or nothing when one of them is of unknown size. */
function sizeOf(files: ZipFile[]): string | null {
  let bytes = 0;
  for (const { size } of files) {
    if (size === undefined) return null;
    bytes += size;
  }
  return bytes < MB ? "under 1 MB" : `${Math.round(bytes / MB)} MB`;
}

/** Hand a file made here to the browser to save. */
function save(file: Blob, name: string) {
  const address = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = address;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Not at once: some browsers read it only after the click is over.
  setTimeout(() => URL.revokeObjectURL(address), 60_000);
}

/** Every file uploaded to a deal as one ZIP, or as a few when there is too much for one. */
export function DealDownload({ address, documents }: { address: string; documents: ZipFile[] }) {
  const files = documents.filter((doc) => doc.uploaded);
  const links = documents.length - files.length;
  const [step, setStep] = useState<{ parts: ZipFile[][]; part: number; file: number; waiting: boolean } | null>(null);
  // While one is made the parts stay as they were, whatever is added or deleted meanwhile.
  const parts = step?.parts ?? partsOf(files);
  const [said, setSaid] = useState<{ words: string; missing: string[] } | null>(null);
  const going = useRef<AbortController | null>(null);
  const pressedAt = useRef(-ONE_PRESS_MS);
  const { getToken } = useAuth();
  // Leaving the page stops it.
  useEffect(() => () => going.current?.abort(), []);

  const offered = files.length > 1 || step !== null;
  if (!offered && said === null) return null;

  async function start(part: number) {
    const wanted = parts[part];
    const name = safeFileName(address, ` documents${parts.length > 1 ? `, part ${part + 1} of ${parts.length}` : ""}.zip`);
    const control = new AbortController();
    going.current = control;
    setSaid(null);
    setStep({ parts, part, file: 1, waiting: false });
    try {
      const made = await zipOf(wanted, { signal: control.signal, at: (now) => setStep({ parts, part, ...now }), token: () => getToken() });
      if (made.is === "made") {
        save(made.zip, name);
        setSaid({ words: `Your browser is saving “${name}”.`, missing: made.missing });
      } else {
        setSaid({
          words: {
            stopped: "Stopped. Nothing was saved.",
            signedOut: "Your sign-in has ended, so nothing was saved. Reload this page, sign in and try again.",
            turnedAway: "The files could not be opened, so nothing was saved. Reload this page and try again.",
            none: "None of the files could be downloaded, so nothing was saved. Check your connection, reload this page and try again.",
          }[made.is],
          missing: [],
        });
      }
    } catch {
      setSaid({ words: "The files could not be put together, so nothing was saved. Open them one at a time from the list above.", missing: [] });
    } finally {
      setStep(null);
    }
  }

  const of = step?.parts[step.part].length;
  return (
    <div className="space-y-2 text-sm text-muted-foreground">
      {offered && parts.length > 1 ? <p>There is too much here for one ZIP file. Download it in {parts.length} parts:</p> : null}
      <div className="flex flex-wrap gap-3">
        {(offered ? parts : []).map((part, at) => {
          const size = sizeOf(part);
          const count = `${part.length} file${part.length === 1 ? "" : "s"}`;
          const label = parts.length > 1 ? `Part ${at + 1} (${count}${size ? `, ${size}` : ""})` : `Download all ${count}${size ? ` (${size})` : ""}`;
          // The button pressed becomes Stop, so the keyboard's place is not lost.
          const own = step?.part === at;
          return (
            <Button
              key={at}
              type="button"
              variant="outline"
              disabled={step !== null && !own}
              aria-describedby={step ? "deal-download-step" : undefined}
              onClick={() => {
                const now = performance.now();
                if (now - pressedAt.current < ONE_PRESS_MS) return;
                if (own) return going.current?.abort();
                pressedAt.current = now;
                void start(at);
              }}
            >
              {own ? null : <Download className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />}
              {own ? "Stop" : label}
            </Button>
          );
        })}
      </div>
      {step ? (
        <p id="deal-download-step" role="status">
          {step.waiting
            ? `That is a lot of files in one minute. Waiting a minute, then going on with ${step.file} of ${of}. Keep this page open.`
            : `Getting ${step.file} of ${of}… Keep this page open.`}
        </p>
      ) : null}
      {said ? (
        <div role="status" className="break-words text-foreground">
          <p>{said.words}</p>
          {said.missing.length > 0 ? (
            <>
              <p className="mt-1">
                {said.missing.length === 1 ? "1 file is not in it, because it could not be downloaded:" : `${said.missing.length} files are not in it, because they could not be downloaded:`}
              </p>
              <ul className="list-disc pl-5">
                {said.missing.map((name, at) => (
                  <li key={at}>{name}</li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}
      {offered && links > 0 ? (
        <p>
          {links === 1 ? "1 link is left out of the ZIP file. Open it from the list above." : `${links} links are left out of the ZIP file. Open them from the list above.`}
        </p>
      ) : null}
    </div>
  );
}

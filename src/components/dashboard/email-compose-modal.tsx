"use client";

import { useRef, useState } from "react";
import { useAction } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { composeProblem } from "../../../convex/lib/marketingReady";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { RichTextEditor } from "@/components/shared/rich-text-editor";
import { bouncedLine } from "@/lib/email-bounce";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";

export type ComposeDetails = NonNullable<FunctionReturnType<typeof api.communications.composeDetails>>;

const escaped = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** An empty line to write on, then the agent's own lines. */
const startingBody = (signature: string[]) => (signature.length ? `<p></p><p>${signature.map(escaped).join("<br>")}</p>` : "");
/** The words of the editor's HTML, to tell whether anything was written. */
const words = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

const LOST = "We could not tell whether this email went. Press Send email again today without changing it: it will not go twice.";
const CHANGED = "You have changed it since. Sending it now sends a new email, even if the first one went.";

/** One email to one contact, from their page. The window stays open, with everything typed, until the email has gone. */
export function EmailComposeModal({
  contactId,
  contactName,
  to,
  copyTo,
  copyProblem,
  details,
  onClose,
}: {
  contactId: Id<"contacts">;
  contactName: string;
  to: string;
  /** The household address, when there is another one. */
  copyTo?: string;
  /** Why the household address cannot be copied in. */
  copyProblem?: string;
  details: ComposeDetails;
  onClose: () => void;
}) {
  const [start] = useState(() => startingBody(details.signature));
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState(start);
  const [copy, setCopy] = useState(false);
  const [sending, setSending] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The email as it was when nobody could tell whether it went. */
  const [unsure, setUnsure] = useState<string | null>(null);
  // One key per written email: the same for every press on the same words, a new one once anything in it changes.
  const keyed = useRef<{ email: string; key: string } | null>(null);
  const sendEmail = useAction(api.communicationActions.sendEmail);

  const cc = copy && copyTo && !copyProblem ? copyTo : undefined;
  const email = JSON.stringify([subject.trim(), body, to, cc ?? null, details.from, details.replyTo]);
  const written = subject.trim() !== "" || words(body) !== words(start);

  const close = () => {
    if (sending) return;
    if (written) setLeaving(true);
    else onClose();
  };

  const send = async () => {
    const problem = composeProblem(subject, words(body) === words(start) ? "" : body);
    if (problem || !details.replyTo) {
      setError(problem ?? "Add your email address in Personalize first, so their reply reaches you.");
      return;
    }
    if (keyed.current?.email !== email) keyed.current = { email, key: crypto.randomUUID() };
    setSending(true);
    setError(null);
    try {
      const result = await sendEmail({ contactId, to, cc, subject, body, repliesTo: details.replyTo, key: keyed.current.key });
      if (result.ok) {
        toast.success(
          result.unrecorded ? `Email sent to ${contactName}. It could not be added to their Timeline.` : `Email sent to ${contactName}.`,
        );
        onClose();
        return;
      }
      // A clear no: nothing went under this key, so the next press is a fresh try.
      if (!result.unsure) keyed.current = null;
      setUnsure(result.unsure ? email : null);
      // A bounced address is said with its date formatted here, the same way the contact page shows it.
      setError(result.bouncedAt ? bouncedLine(result.bouncedAt) : result.message);
    } catch {
      // The answer never came back, so it may have gone: the key is kept.
      setUnsure(email);
      setError(LOST);
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Email to {contactName}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1 break-words rounded-md bg-muted/60 px-3 py-2.5 text-sm leading-6">
            <p>To {to}</p>
            <p>From {details.from.name}</p>
            <p>
              Replies go to <span className="font-medium">{details.replyTo ?? "nobody yet"}</span>.{" "}
              <a
                href="/dashboard/personalize"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                Change it in Personalize (opens in a new tab)
              </a>
            </p>
          </div>

          {copyTo ? (
            <div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="compose-copy"
                  checked={copy && !copyProblem}
                  disabled={sending || Boolean(copyProblem)}
                  aria-describedby={copyProblem ? "compose-copy-why" : undefined}
                  onCheckedChange={(checked) => setCopy(checked === true)}
                />
                <Label htmlFor="compose-copy" className="min-w-0 break-all text-sm">
                  Also copy in {copyTo}
                </Label>
              </div>
              {copyProblem ? (
                <p id="compose-copy-why" className="mt-1 text-sm text-muted-foreground">
                  {copyProblem}
                </p>
              ) : null}
            </div>
          ) : null}

          <div>
            <Label htmlFor="compose-subject">Subject</Label>
            <Input id="compose-subject" value={subject} autoFocus onChange={(event) => setSubject(event.target.value)} className="mt-1.5" />
          </div>

          <div>
            <Label id="compose-body-label">Your email</Label>
            <div className="mt-1.5">
              <RichTextEditor content={start} onChange={setBody} ariaLabelledBy="compose-body-label" />
            </div>
          </div>

          {error ? (
            <p role="alert" className="rounded-lg bg-error-container px-4 py-3 text-sm text-error">
              {unsure !== null && unsure !== email ? `We could not tell whether this email went. ${CHANGED}` : error}
            </p>
          ) : null}
        </div>

        {leaving ? (
          <DialogFooter className="items-center">
            <p className="mr-auto text-sm font-medium">Throw this email away? It is not kept.</p>
            <Button variant="outline" autoFocus onClick={() => setLeaving(false)}>
              Keep writing
            </Button>
            <Button variant="destructive" onClick={onClose}>
              Throw it away
            </Button>
          </DialogFooter>
        ) : (
          <DialogFooter>
            <Button variant="ghost" onClick={close} disabled={sending}>
              Cancel
            </Button>
            <Button onClick={() => void send()} disabled={sending}>
              {sending ? "Sending…" : "Send email"}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

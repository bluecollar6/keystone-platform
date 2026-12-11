"use client";

import { useMemo, useRef, useState } from "react";
import { useAction } from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "../../../convex/_generated/api";
import { type Id } from "../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { serverMessage } from "@/lib/server-message";
import { estimateSegments } from "@/lib/twilio-utils";
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"

interface SMSComposePanelProps {
  contactId: Id<"contacts">;
  contactPhone: string;
  spousePhone?: string;
  contactName: string;
  onClose: () => void;
}

const UNSURE = "We could not confirm whether that text went. Check with them before you send it again.";

/** What a refusal from the server carries besides its words (smsActions.sendSMS, sms.reserveText). */
function detail(cause: unknown, name: "nextAt" | "unsure"): unknown {
  const data: unknown = cause instanceof ConvexError ? cause.data : null;
  return typeof data === "object" && data !== null && name in data ? (data as Record<string, unknown>)[name] : undefined;
}

/** The text may have gone: the server says so, or it gave no answer of its own at all. */
const mayHaveGone = (cause: unknown) => !(cause instanceof ConvexError) || detail(cause, "unsure") === true;

/** When a refused text could go, on the agent's own clock, up to the next minute. */
function fromWhen(cause: unknown): string {
  const at = detail(cause, "nextAt");
  if (typeof at !== "number") return "";
  const when = new Date(Math.ceil(at / 60_000) * 60_000).toLocaleString("en-US", {
    weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  });
  return ` You can send it from ${when}, your time.`;
}

export function SMSComposePanel({
  contactId,
  contactPhone,
  spousePhone,
  contactName,
  onClose,
}: SMSComposePanelProps) {
  const [body, setBody] = useState("");
  const [sendToSpouse, setSendToSpouse] = useState(false);
  const [sending, setSending] = useState(false);
  const atWork = useRef(false);
  // The contact's own text has gone and only the spouse's is left: the first is never sent again.
  const [firstGone, setFirstGone] = useState(false);
  // The last one may have gone. The warning stays up, and sending it again has to be asked for by name.
  const [unsure, setUnsure] = useState(false);
  // Everything has gone, with something to say about it: there is nothing left to send.
  const [allGone, setAllGone] = useState("");
  const [error, setError] = useState<string | null>(null);
  // The texts that went but could not be put on the Timeline.
  const offTimeline = useRef({ first: false, spouse: false });

  const sendSMS = useAction(api.smsActions.sendSMS);

  const segmentInfo = useMemo(() => estimateSegments(body), [body]);

  const sendTo = async (to: string, who: "first" | "spouse") => {
    const { onTimeline } = await sendSMS({ contactId, to, body });
    if (onTimeline === false) offTimeline.current[who] = true;
  };

  /** Once everything has gone: which of it is not on the Timeline, if any. With two texts, it says which one. */
  const notOnTimeline = (both: boolean): string => {
    const { first, spouse } = offTimeline.current;
    if (!first && !spouse) return "";
    if (!both) return "The text has gone, but it could not be added to their Timeline.";
    const which = first && spouse ? "neither" : `the one to ${first ? contactName : "their spouse"}`;
    return `Both texts have gone, but ${which} could ${first && spouse ? "" : "not "}be added to ${contactName}’s Timeline.`;
  };

  const handleSend = async () => {
    if (atWork.current) return;
    if (!body.trim()) {
      setError("Type a message first.");
      return;
    }

    atWork.current = true;
    setSending(true);
    if (!unsure) setError(null);

    let gone = firstGone;
    try {
      if (!gone) {
        await sendTo(contactPhone, "first");
        gone = true;
        setFirstGone(true);
      }
      const both = sendToSpouse && !!spousePhone;
      if (both) await sendTo(spousePhone, "spouse");
      const notice = notOnTimeline(both);
      if (notice) {
        setError(null);
        setAllGone(notice);
      } else {
        onClose();
      }
    } catch (cause) {
      // A clear no now says nothing about an earlier try to the same phone: that one may still have gone.
      const earlier = unsure && gone === firstGone;
      const again = earlier && !mayHaveGone(cause) ? " An earlier try may already have gone." : "";
      const said = serverMessage(cause, UNSURE) + fromWhen(cause) + again;
      const first = `The text to ${contactName} has gone${offTimeline.current.first ? ", but it could not be added to their Timeline" : ""}.`;
      setUnsure(earlier || mayHaveGone(cause));
      setError(gone ? `${first} About the one to their spouse: ${said}` : said);
    } finally {
      atWork.current = false;
      setSending(false);
    }
  };

  return (
    <Dialog open={true} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Send Text</DialogTitle>
        </DialogHeader>

        {allGone ? (
          <p role="status" className="text-sm leading-6">{allGone}</p>
        ) : (
          <div className="space-y-4">
            <div>
              <p className="text-sm font-medium">To</p>
              <div className="mt-1.5 break-words rounded-md border bg-muted/60 px-3 py-2.5 text-sm text-muted-foreground">
                {firstGone ? `${contactName}’s spouse (${spousePhone})` : `${contactName} (${contactPhone})`}
              </div>
            </div>

            {spousePhone && !firstGone && (
              <div className="flex items-center gap-2">
                <Checkbox
                  id="sendToSpouse"
                  checked={sendToSpouse}
                  disabled={sending}
                  onCheckedChange={(checked) => setSendToSpouse(checked === true)}
                />
                <Label htmlFor="sendToSpouse" className="text-sm">Also send to spouse ({spousePhone})</Label>
              </div>
            )}

            <div>
              <Label htmlFor="text-message">Message</Label>
              <Textarea
                id="text-message"
                aria-describedby="text-message-help"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="mt-1.5 w-full"
                rows={4}
              />
              <div className="mt-1.5 flex justify-between gap-3 text-xs tabular-nums text-muted-foreground">
                <span>
                  {body.length} chars &middot; {segmentInfo.segments} segment
                  {segmentInfo.segments !== 1 ? "s" : ""} &middot;{" "}
                  {segmentInfo.encoding}
                </span>
                <span>{segmentInfo.charsRemaining} remaining</span>
              </div>
              <p id="text-message-help" className="mt-1.5 text-sm text-muted-foreground">
                Texts only go between 8 am and 8 pm where they are, and at most 3 to one number in 24 hours.
              </p>
            </div>

            {error && <p role="alert" className="rounded-lg bg-error-container px-4 py-3 text-sm text-error">{error}</p>}
          </div>
        )}

        <DialogFooter>
          <Button variant={allGone ? "default" : "ghost"} onClick={onClose} disabled={sending}>
            {allGone || firstGone || unsure ? "Close" : "Cancel"}
          </Button>
          {allGone ? null : (
            <Button variant={unsure ? "outline" : "default"} onClick={handleSend} disabled={sending}>
              {sending ? "Sending..." : unsure ? "Send it again anyway" : firstGone ? "Send to their spouse" : "Send Text"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

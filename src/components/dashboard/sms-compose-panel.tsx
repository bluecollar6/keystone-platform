"use client";

import { useState, useMemo } from "react";
import { useAction } from "convex/react";
import { api as _api } from "../../../convex/_generated/api";
import { type Id } from "../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { estimateSegments } from "@/lib/twilio-utils";
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

interface SMSComposePanelProps {
  contactId: Id<"contacts">;
  contactPhone: string;
  spousePhone?: string;
  contactName: string;
  onClose: () => void;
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
  const [error, setError] = useState<string | null>(null);

  const sendSMS = useAction(api.smsActions.sendSMS);

  const segmentInfo = useMemo(() => estimateSegments(body), [body]);

  const handleSend = async () => {
    if (!body.trim()) {
      setError("Message body is required");
      return;
    }

    setSending(true);
    setError(null);

    try {
      await sendSMS({
        contactId,
        to: contactPhone,
        body,
      });

      if (sendToSpouse && spousePhone) {
        await sendSMS({
          contactId,
          to: spousePhone,
          body,
        });
      }

      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send SMS");
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={true} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Send Text</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label>To</Label>
            <div className="mt-1.5 break-words rounded-md border bg-muted/60 px-3 py-2.5 text-sm text-muted-foreground">
              {contactName} ({contactPhone})
            </div>
          </div>

          {spousePhone && (
            <div className="flex items-center gap-2">
              <Checkbox
                id="sendToSpouse"
                checked={sendToSpouse}
                onCheckedChange={(checked) => setSendToSpouse(checked === true)}
              />
              <Label htmlFor="sendToSpouse" className="text-sm">Also send to spouse ({spousePhone})</Label>
            </div>
          )}

          <div>
            <Label>Message</Label>
            <Textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="mt-1.5 w-full"
              rows={4}
              placeholder="Type your message..."
            />
            <div className="mt-1.5 flex justify-between gap-3 text-xs tabular-nums text-muted-foreground">
              <span>
                {body.length} chars &middot; {segmentInfo.segments} segment
                {segmentInfo.segments !== 1 ? "s" : ""} &middot;{" "}
                {segmentInfo.encoding}
              </span>
              <span>{segmentInfo.charsRemaining} remaining</span>
            </div>
          </div>

          {error && <p className="rounded-lg bg-error-container px-4 py-3 text-sm text-error">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={sending}>
            Cancel
          </Button>
          <Button onClick={handleSend} disabled={sending || !body.trim()}>
            {sending ? "Sending..." : "Send Text"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

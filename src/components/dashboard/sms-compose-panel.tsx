"use client";

import { useState, useMemo } from "react";
import { useAction } from "convex/react";
import { api as _api } from "../../../convex/_generated/api";
import { Id } from "../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { estimateSegments } from "@/lib/twilio-utils";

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="w-full max-w-md rounded-lg bg-background p-6 shadow-lg">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Send Text</h2>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground"
          >
            &times;
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <label className="text-sm font-medium">To</label>
            <div className="mt-1 rounded-md border bg-muted/40 px-3 py-2 text-sm">
              {contactName} ({contactPhone})
            </div>
          </div>

          {spousePhone && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={sendToSpouse}
                onChange={(e) => setSendToSpouse(e.target.checked)}
                className="rounded"
              />
              Also send to spouse ({spousePhone})
            </label>
          )}

          <div>
            <label className="text-sm font-medium">Message</label>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
              rows={4}
              placeholder="Type your message..."
            />
            <div className="mt-1 flex justify-between text-xs text-muted-foreground">
              <span>
                {body.length} chars &middot; {segmentInfo.segments} segment
                {segmentInfo.segments !== 1 ? "s" : ""} &middot;{" "}
                {segmentInfo.encoding}
              </span>
              <span>{segmentInfo.charsRemaining} remaining</span>
            </div>
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose} disabled={sending}>
              Cancel
            </Button>
            <Button onClick={handleSend} disabled={sending || !body.trim()}>
              {sending ? "Sending..." : "Send Text"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

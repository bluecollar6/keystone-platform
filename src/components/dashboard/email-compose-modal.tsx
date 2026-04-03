"use client";

import { useState } from "react";
import { useAction } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Id } from "../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { RichTextEditor } from "@/components/shared/rich-text-editor";

interface EmailComposeModalProps {
  contactId: Id<"contacts">;
  contactEmail: string;
  spouseEmail?: string;
  contactName: string;
  onClose: () => void;
}

export function EmailComposeModal({
  contactId,
  contactEmail,
  spouseEmail,
  contactName,
  onClose,
}: EmailComposeModalProps) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [ccSpouse, setCcSpouse] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendEmail = useAction(api.communicationActions.sendEmail as any);

  const handleSend = async () => {
    if (!subject.trim() || !body.trim()) {
      setError("Subject and body are required");
      return;
    }

    setSending(true);
    setError(null);

    try {
      await sendEmail({
        contactId,
        to: contactEmail,
        cc: ccSpouse && spouseEmail ? spouseEmail : undefined,
        subject,
        body,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to send email"
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="w-full max-w-2xl rounded-lg bg-background p-6 shadow-lg">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Send Email</h2>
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
              {contactName} &lt;{contactEmail}&gt;
            </div>
          </div>

          {spouseEmail && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={ccSpouse}
                onChange={(e) => setCcSpouse(e.target.checked)}
                className="rounded"
              />
              CC spouse ({spouseEmail})
            </label>
          )}

          <div>
            <label className="text-sm font-medium">Subject</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
              placeholder="Email subject"
            />
          </div>

          <div>
            <label className="text-sm font-medium">Body</label>
            <div className="mt-1">
              <RichTextEditor content={body} onChange={setBody} />
            </div>
          </div>

          {error && (
            <p className="text-sm text-red-600">{error}</p>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose} disabled={sending}>
              Cancel
            </Button>
            <Button onClick={handleSend} disabled={sending}>
              {sending ? "Sending..." : "Send Email"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

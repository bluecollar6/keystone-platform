"use client";

import { useState } from "react";
import { useAction } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { type Id } from "../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { RichTextEditor } from "@/components/shared/rich-text-editor";
import { bouncedLine } from "@/lib/email-bounce";
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"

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

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sendEmail = useAction(api.communicationActions.sendEmail as any);

  const handleSend = async () => {
    if (!subject.trim() || !body.trim()) {
      setError("Subject and body are required");
      return;
    }

    setSending(true);
    setError(null);

    try {
      const result = (await sendEmail({
        contactId,
        to: contactEmail,
        cc: ccSpouse && spouseEmail ? spouseEmail : undefined,
        subject,
        body,
      })) as { ok: boolean; message?: string; bouncedAt?: number } | null;
      // Not sent: stay open with the subject and body as typed, and say why. A bounced address is said with
      // its date formatted here, the same way the contact page shows it.
      if (result && !result.ok) {
        setError(result.bouncedAt ? bouncedLine(result.bouncedAt) : (result.message ?? "The email was not sent. Try again."));
        return;
      }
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
    // Escape, a click outside and the X are ignored while sending, so a refusal
    // can still be shown with the message as typed.
    <Dialog open={true} onOpenChange={(open) => !open && !sending && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Send Email</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label>To</Label>
            <div className="mt-1.5 break-words rounded-md border bg-muted/60 px-3 py-2.5 text-sm text-muted-foreground">
              {contactName} &lt;{contactEmail}&gt;
            </div>
          </div>

          {spouseEmail && (
            <div className="flex items-center gap-2">
              <Checkbox
                id="ccSpouse"
                checked={ccSpouse}
                onCheckedChange={(checked) => setCcSpouse(checked === true)}
              />
              <Label htmlFor="ccSpouse" className="text-sm">CC spouse ({spouseEmail})</Label>
            </div>
          )}

          <div>
            <Label>Subject</Label>
            <Input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="mt-1.5"
              placeholder="Email subject"
            />
          </div>

          <div>
            <Label>Body</Label>
            <div className="mt-1.5">
              <RichTextEditor content={body} onChange={setBody} />
            </div>
          </div>

          {error && (
            <p className="rounded-lg bg-error-container px-4 py-3 text-sm text-error">{error}</p>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={sending}>
            Cancel
          </Button>
          <Button onClick={handleSend} disabled={sending}>
            {sending ? "Sending..." : "Send Email"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

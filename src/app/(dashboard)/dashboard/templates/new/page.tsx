"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { useRouter } from "next/navigation";
import { api } from "../../../../../../convex/_generated/api";
import { RichTextEditor } from "@/components/shared/rich-text-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function NewTemplatePage() {
  const router = useRouter();
  const create = useMutation(api.templates.create);
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  return <form className="mx-auto max-w-3xl space-y-6" onSubmit={async (event) => {
    event.preventDefault();
    if (!name.trim() || !subject.trim() || !body.trim()) { setError("Name, subject, and body are required"); return; }
    setSaving(true); setError("");
    try {
      const id = await create({ name: name.trim(), subject: subject.trim(), body, category: "general" });
      router.push(`/dashboard/templates/${id}`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save the template"); }
    finally { setSaving(false); }
  }}>
    <h1 className="text-2xl text-primary">New Email Template</h1>
    <div className="space-y-1.5"><Label htmlFor="template-name">Name</Label><Input id="template-name" value={name} onChange={(event) => setName(event.target.value)} required /></div>
    <div className="space-y-1.5"><Label htmlFor="template-subject">Subject</Label><Input id="template-subject" value={subject} onChange={(event) => setSubject(event.target.value)} required /></div>
    <RichTextEditor content={body} onChange={setBody} />
    {error ? <p role="alert" className="rounded-lg border border-error/30 bg-error-container p-3 text-sm text-on-error-container">{error}</p> : null}
    <div className="flex gap-3"><Button type="submit" disabled={saving}>{saving ? "Saving…" : "Create Template"}</Button><Button type="button" variant="ghost" onClick={() => router.push("/dashboard/templates")}>Cancel</Button></div>
  </form>;
}

"use client";

import { useCanEdit } from "@/hooks/use-can-edit";
import { useState } from "react";
import { useMutation } from "convex/react";
import Link from "next/link";
import { toast } from "sonner";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { TagBadge } from "@/components/shared/tag-badge";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";

export default function TagManagerPage() {
  const canEdit = useCanEdit();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const tagList = useAuthedQuery(api.tags.list) as
    | { tags: { name: string; count: number }[]; complete: boolean }
    | undefined;
  const tags = tagList?.tags;
  // Past 4,000 contacts the counts stop at the first 4,000 by name, so they are "at least".
  const counted = tagList?.complete !== false;
  const renameMutation = useMutation(api.tags.rename);
  const removeMutation = useMutation(api.tags.remove);

  const [editingTag, setEditingTag] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [deletingTag, setDeletingTag] = useState<string | null>(null);
  const [reassignTo, setReassignTo] = useState("none");

  const handleRename = async (oldName: string) => {
    if (!newName.trim() || newName === oldName) {
      setEditingTag(null);
      return;
    }
    setSaving(true);
    setError("");
    try {
      await renameMutation({ oldName, newName: newName.trim() });
      toast.success(`Renamed to ${newName.trim()}`);
      setEditingTag(null);
      setNewName("");
    } catch {
      setError("The tag could not be renamed. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (tagName: string) => {
    setSaving(true);
    setError("");
    try {
      await removeMutation({
        tagName,
        reassignTo: reassignTo !== "none" ? reassignTo : undefined,
      });
      toast.success(
        reassignTo !== "none"
          ? `${tagName} removed. Those contacts are now tagged ${reassignTo}.`
          : `${tagName} removed`,
      );
      setDeletingTag(null);
      setReassignTo("none");
    } catch {
      setError("The tag could not be removed. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  if (!tags) {
    return (
      <div className="max-w-3xl">
        <h1 className="text-xl">
          Tags
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">Loading...</p>
      </div>
    );
  }

  return (
    <div className="max-w-3xl">
      <h1 className="text-xl">Tags</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
        Tags are labels for groups of people, like Buyer or Past Client. To
        make a new one, open a contact and type it under Tags. Here you can
        rename a tag or remove it everywhere.{" "}
        <Link href="/dashboard/contacts" className="font-medium text-primary underline decoration-gold/60">
          Go to contacts
        </Link>
      </p>

      {error && (
        <p role="alert" className="mt-5 rounded-lg bg-error-container px-4 py-3 text-sm text-error">
          {error}
        </p>
      )}
      {!canEdit && (
        <p className="mt-5 text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Read-only access</p>
      )}
      {!counted && (
        <p className="mt-5 max-w-2xl text-sm leading-6 text-muted-foreground">
          You have more than 4,000 contacts, so these counts stop at the first
          4,000 by name. A tag used only further down is not listed here.
        </p>
      )}
      <fieldset disabled={!canEdit || saving} className="mt-8 min-w-0 divide-y divide-border overflow-hidden rounded-xl bg-card shadow-soft ring-1 ring-foreground/[0.07] empty:hidden">
        {tags.map((tag: { name: string; count: number }) => (
          <div
            key={tag.name}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 py-3.5 sm:px-6"
          >
            <div className="flex min-w-0 items-center gap-3">
              <TagBadge name={tag.name} />
              <span className="text-sm tabular-nums text-muted-foreground">
                {`${counted ? "" : "At least "}${tag.count} ${tag.count === 1 ? "contact" : "contacts"}`}
              </span>
            </div>

            <div className="ml-auto flex min-w-0 gap-1">
              {editingTag === tag.name ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    type="text"
                    aria-label="New tag name" value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="h-9 w-44"
                    placeholder="New name"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleRename(tag.name);
                      if (e.key === "Escape") setEditingTag(null);
                    }}
                  />
                  <Button size="sm" onClick={() => handleRename(tag.name)}>
                    Save
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setEditingTag(null)}
                  >
                    Cancel
                  </Button>
                </div>
              ) : deletingTag === tag.name ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-muted-foreground">
                    Move these contacts to another tag?
                  </span>
                  <Select
                    value={reassignTo}
                    onValueChange={(v) => v !== null && setReassignTo(v)}
                  >
                    <SelectTrigger>
                      <SelectValue>{reassignTo === "none" ? "Just remove it" : reassignTo}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Just remove it</SelectItem>
                      {tags
                        .filter((t: { name: string }) => t.name !== tag.name)
                        .map((t: { name: string }) => (
                          <SelectItem key={t.name} value={t.name}>
                            {t.name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => handleDelete(tag.name)}
                  >
                    Delete
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDeletingTag(null)}
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditingTag(tag.name);
                      setNewName(tag.name);
                    }}
                  >
                    Rename
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => { setReassignTo("none"); setDeletingTag(tag.name); }}
                  >
                    Delete
                  </Button>
                </>
              )}
            </div>
          </div>
        ))}
      </fieldset>
    </div>
  );
}

"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { TagBadge } from "@/components/shared/tag-badge";

export default function TagManagerPage() {
  const tags = useAuthedQuery(api.tags.list);
  const renameMutation = useMutation(api.tags.rename);
  const removeMutation = useMutation(api.tags.remove);

  const [editingTag, setEditingTag] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [deletingTag, setDeletingTag] = useState<string | null>(null);
  const [reassignTo, setReassignTo] = useState("");

  const handleRename = async (oldName: string) => {
    if (!newName.trim() || newName === oldName) {
      setEditingTag(null);
      return;
    }
    await renameMutation({ oldName, newName: newName.trim() });
    setEditingTag(null);
    setNewName("");
  };

  const handleDelete = async (tagName: string) => {
    await removeMutation({
      tagName,
      reassignTo: reassignTo.trim() || undefined,
    });
    setDeletingTag(null);
    setReassignTo("");
  };

  if (!tags) {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold">Tags</h1>
        <p className="mt-2 text-muted-foreground">Loading...</p>
      </div>
    );
  }

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold">Tags</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Manage tags used to categorize contacts.
      </p>

      <div className="mt-6 space-y-2">
        {tags.map((tag: { name: string; count: number }) => (
          <div
            key={tag.name}
            className="flex items-center justify-between rounded-lg border p-3"
          >
            <div className="flex items-center gap-3">
              <TagBadge name={tag.name} />
              <span className="text-sm text-muted-foreground">
                {tag.count} {tag.count === 1 ? "contact" : "contacts"}
              </span>
            </div>

            <div className="flex gap-2">
              {editingTag === tag.name ? (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="rounded border px-2 py-1 text-sm"
                    placeholder="New name"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleRename(tag.name);
                      if (e.key === "Escape") setEditingTag(null);
                    }}
                  />
                  <Button
                    size="sm"
                    onClick={() => handleRename(tag.name)}
                  >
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
                <div className="flex items-center gap-2">
                  <select
                    value={reassignTo}
                    onChange={(e) => setReassignTo(e.target.value)}
                    className="rounded border px-2 py-1 text-sm"
                  >
                    <option value="">No reassignment</option>
                    {tags
                      .filter((t: { name: string }) => t.name !== tag.name)
                      .map((t: { name: string }) => (
                        <option key={t.name} value={t.name}>
                          {t.name}
                        </option>
                      ))}
                  </select>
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
                    onClick={() => setDeletingTag(tag.name)}
                  >
                    Delete
                  </Button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

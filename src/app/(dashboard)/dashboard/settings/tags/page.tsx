"use client";

import { useCanEdit } from "@/hooks/use-can-edit";
import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import Link from "next/link";
import { toast } from "sonner";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { featureOn } from "@/lib/feature-readiness";
import { api } from "../../../../../../convex/_generated/api";
import type { Id } from "../../../../../../convex/_generated/dataModel";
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
import { Label } from "@/components/ui/label";
import { OPEN_HOUSE_TAG, TAG_RENAME, renameTarget, tagNameProblem, type StartingTagChange } from "../../../../../../convex/lib/tagText";

type TagChange = { kind: "rename" | "remove"; from: string; to?: string };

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
  // A rename or removal still going through the contacts (past 500 of them it carries on in the background).
  const running = useAuthedQuery(api.tags.changeInProgress) as TagChange | null | undefined;
  // The usual message, kept until the change has gone through every contact.
  const whenDone = useRef<string | null>(null);
  const [background, setBackground] = useState<{ changeId: Id<"tagChanges"> } | null>(null);
  // Why that change was given up part way, if it was: then it is said, and never the usual message.
  const stopped = useAuthedQuery(api.tags.changeStopped, background ?? "skip") as string | null | undefined;
  const givenUp = background && running === null ? stopped : null;
  useEffect(() => {
    if (running !== null || !background || stopped === undefined || !whenDone.current) return;
    if (stopped === null) toast.success(whenDone.current);
    whenDone.current = null;
  }, [running, background, stopped]);
  // What the last change did to the campaigns that start from the tag: on the page, not in a message that goes away.
  const [campaignsSaid, setCampaignsSaid] = useState<string[]>([]);
  /** What was said of the change before: not of the next one, which may fail. */
  const startAfresh = () => {
    setBackground(null);
    setCampaignsSaid([]);
  };
  const finished = (result: { done: boolean; changeId?: Id<"tagChanges">; campaigns?: StartingTagChange[] }, change: TagChange, message: string) => {
    setCampaignsSaid(TAG_RENAME.campaigns(result.campaigns ?? [], change.from, change.to));
    if (!result.changeId) return void toast.success(message);
    whenDone.current = message;
    setBackground({ changeId: result.changeId });
  };

  const [editingTag, setEditingTag] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [deletingTag, setDeletingTag] = useState<string | null>(null);
  const [reassignTo, setReassignTo] = useState("none");

  // The name the rename gives, worked out as the person types: why it cannot be one, or the tag it joins.
  const target = editingTag !== null && tags ? renameTarget(newName, editingTag, tags) : null;

  const handleRename = async (oldName: string) => {
    if (!target || target.problem !== null) return;
    if (target.name === oldName) {
      setEditingTag(null);
      return;
    }
    setSaving(true);
    setError("");
    try {
      startAfresh();
      const result = await renameMutation({ oldName, newName: target.name });
      finished(
        result,
        { kind: "rename", from: oldName, to: target.name },
        target.joins
          ? TAG_RENAME.moved(target.name)
          : result.done && result.updated === 0
            ? TAG_RENAME.noContactYet(target.name)
            : TAG_RENAME.renamed(target.name),
      );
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
      startAfresh();
      const to = reassignTo !== "none" ? reassignTo : undefined;
      const result = await removeMutation({ tagName, reassignTo: to });
      finished(
        result,
        { kind: "remove", from: tagName, ...(to ? { to } : {}) },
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
        <h1 className="text-display-lg">
          Tags
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">Loading...</p>
      </div>
    );
  }

  // Only the screens this agent can see are named.
  const newslettersOn = featureOn("newsletters");
  const campaignsLine = featureOn("campaigns") ? campaignsSaid.join(" ") : "";

  return (
    <div className="max-w-3xl">
      <h1 className="text-display-lg">Tags</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
        Tags are labels for groups of people, like Buyer or Past Client. To
        make a new one, open a contact and type it under Tags. Here you can
        rename a tag or remove it everywhere.{" "}
        <Link href="/dashboard/contacts" className="font-medium text-primary underline decoration-gold/60">
          Go to contacts
        </Link>
      </p>

      {(error || givenUp) && (
        <p role="alert" className="mt-5 rounded-lg bg-error-container px-4 py-3 text-sm text-error">
          {error || givenUp}
        </p>
      )}
      {!canEdit && (
        <p className="mt-5 text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Read-only access</p>
      )}
      {running && (
        <p role="status" className="mt-5 max-w-2xl text-sm leading-6 text-muted-foreground">
          {running.kind === "rename"
            ? "Renaming on all your contacts. This can take a minute when you have many."
            : `Removing ${running.from} from all your contacts. This can take a minute when you have many.`}
        </p>
      )}
      {campaignsLine && (
        <p role="status" className="mt-5 max-w-2xl text-sm leading-6 text-foreground">{campaignsLine}</p>
      )}
      {!counted && (
        <p className="mt-5 max-w-2xl text-sm leading-6 text-muted-foreground">
          You have more than 4,000 contacts, so these counts stop at the first
          4,000 by name. A tag used only further down is not listed here.
        </p>
      )}
      <fieldset disabled={!canEdit || saving || Boolean(running)} className="mt-8 min-w-0 divide-y divide-border overflow-hidden rounded-xl bg-card shadow-soft ring-1 ring-foreground/[0.07] empty:hidden">
        {tags.map((tag: { name: string; count: number }, index) => {
          // Ids by row: a tag's name can hold spaces, which an id cannot, and aria-describedby would split.
          const boxId = `rename-box-${index}`;
          const saidId = `rename-said-${index}`;
          const returnsId = `open-house-returns-${index}`;
          const joins = target?.problem === null && target.joins;
          const said =
            target?.problem ??
            (joins
              ? [TAG_RENAME.joins(target.name, tag.name, tag.count, counted), newslettersOn ? TAG_RENAME.newslettersJoin(tag.name, target.name) : ""].filter(Boolean).join(" ")
              : null);
          const removing = !newslettersOn ? null : reassignTo === "none" ? TAG_RENAME.newslettersNobody(tag.name) : TAG_RENAME.newslettersJoin(tag.name, reassignTo);
          const removingId = `remove-said-${index}`;
          const opensAgain = tag.name === OPEN_HOUSE_TAG;
          return (
            <div
              key={tag.name}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 py-3.5 sm:px-6"
            >
              <div className="flex min-w-32 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                <TagBadge name={tag.name} />
                <span className="text-sm tabular-nums text-muted-foreground">
                  {`${counted ? "" : "At least "}${tag.count} ${tag.count === 1 ? "contact" : "contacts"}`}
                </span>
              </div>

              <div className="ml-auto flex min-w-0 gap-1">
                {editingTag === tag.name ? (
                  <div className="flex max-w-md flex-wrap items-center gap-2">
                    {/* A visible name, not grey words in the box: those were read as a saved value. */}
                    <Label htmlFor={boxId}>New tag name</Label>
                    <Input
                      type="text"
                      id={boxId}
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      className="h-9 w-44"
                      autoFocus
                      aria-describedby={[said ? saidId : "", opensAgain ? returnsId : ""].filter(Boolean).join(" ") || undefined}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleRename(tag.name);
                        if (e.key === "Escape") setEditingTag(null);
                      }}
                    />
                    <Button
                      size="sm"
                      disabled={Boolean(target?.problem)}
                      aria-describedby={target?.problem ? saidId : undefined}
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
                    {/* Under the box, before Save: why it cannot be the name, or the tag it joins. */}
                    {said ? (
                      <p id={saidId} className={`basis-full text-sm ${target?.problem ? "text-destructive" : "text-muted-foreground"}`}>
                        {said}
                      </p>
                    ) : null}
                    {opensAgain ? (
                      <p id={returnsId} className="basis-full text-sm text-muted-foreground">
                        {TAG_RENAME.openHouseReturns}
                      </p>
                    ) : null}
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
                        {/* Only names a tag may have: an old comma tag or one over 60 characters is not offered. */}
                        {tags
                          .filter((t: { name: string }) => t.name !== tag.name && tagNameProblem(t.name) === null)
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
                      aria-describedby={[removing ? removingId : "", opensAgain ? returnsId : ""].filter(Boolean).join(" ") || undefined}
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
                    {removing ? (
                      <p id={removingId} className="basis-full text-sm text-muted-foreground">
                        {removing}
                      </p>
                    ) : null}
                    {opensAgain ? (
                      <p id={returnsId} className="basis-full text-sm text-muted-foreground">
                        {TAG_RENAME.openHouseReturns}
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="min-h-11"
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
                      className="min-h-11"
                      onClick={() => { setReassignTo("none"); setDeletingTag(tag.name); }}
                    >
                      Delete
                    </Button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </fieldset>
    </div>
  );
}

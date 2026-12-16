"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { CalendarDays, Plus } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import { PLANNED_FULL, dayLabel, placeNames, plannedVersion } from "../../../convex/lib/plannedPosts";
import { PlannedMonth } from "@/components/dashboard/planned-month";
import { PlannedPostForm, type ToChange } from "@/components/dashboard/planned-post-form";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useEditAccess } from "@/hooks/use-edit-access";
import { localToday, useLocalToday } from "@/hooks/use-local-today";
import { useRun } from "@/hooks/use-run";

type Planned = FunctionReturnType<typeof api.social.planned>;
type Post = Planned["toPost"][number];

/** The day it is planned for, on this device's calendar for one that only has a time. */
export const dayOf = (post: Post) => post.day ?? (post.at === null ? null : localToday(new Date(post.at)));

/**
 * Late: still to be put up (only those are given in `toPost`; a post marked as posted never is) and planned for a day
 * before today. One with no day yet is never late. Today's line uses this too, so the two screens cannot disagree.
 */
export const isLate = (post: Post, today: string) => (dayOf(post) ?? today) < today;

/** The day somebody said they posted it; for one from before days were kept, the day of its time. */
const postedDay = (post: Post) => post.posted?.day ?? (post.posted?.at ? localToday(new Date(post.posted.at)) : null);

function postedLine(post: Post, today: string): string {
  const day = postedDay(post);
  const who = post.posted?.byYou ? "You marked this as posted" : "Marked as posted";
  return day ? `${who} on ${dayLabel(day, today)}` : who;
}

/** Whether the window is as wide as Tailwind's `md`, kept current as it is turned or resized. */
const WIDE = "(min-width: 768px)";
const onWidth = (changed: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};
const useWide = () => useSyncExternalStore(onWidth, () => window.matchMedia(WIDE).matches, () => false);

/** Posts to put on social pages by hand: what is late, due today and coming up, and what was posted. */
export function PlannedPosts() {
  const planned = useAuthedQuery(api.social.planned, {}) as Planned | undefined;
  const access = useEditAccess();
  const today = useLocalToday();
  /** The form that is open: a new post (for the day picked in the month), or the one being changed. */
  const [open, setOpen] = useState<"new" | ToChange | null>(null);
  const [startDay, setStartDay] = useState<string | undefined>(undefined);
  /** Phones always get the list: a month does not fit. */
  const [month, setMonth] = useState(false);
  const wide = useWide();
  const [deleting, setDeleting] = useState<Post | null>(null);
  const remove = useMutation(api.social.remove);
  const { busy, run } = useRun();
  const changing = open === null || open === "new" ? null : open;
  // Not among those shown any more: deleted, or marked as posted long enough ago that newer ones are shown instead.
  const missing = changing !== null && planned !== undefined && ![...planned.toPost, ...planned.posted].some((post) => post._id === changing._id);
  const gone = useAuthedQuery(api.social.exists, missing ? { id: changing._id } : "skip") === false;

  if (!planned || access === undefined) return <p role="status" className="text-sm text-muted-foreground">Loading your planned posts…</p>;

  const inOrder = [...planned.toPost].sort((one, two) => (dayOf(one) ?? "").localeCompare(dayOf(two) ?? ""));
  const groups = [
    { title: "Late", posts: inOrder.filter((post) => isLate(post, today)) },
    { title: "Today", posts: inOrder.filter((post) => dayOf(post) === today) },
    { title: "Coming up", posts: inOrder.filter((post) => (dayOf(post) ?? "") > today) },
    { title: "No day yet", posts: inOrder.filter((post) => dayOf(post) === null) },
    { title: "Posted", posts: planned.posted },
  ].filter((group) => group.posts.length > 0);

  const planFor = (day?: string) => {
    setStartDay(day);
    setOpen("new");
  };
  const change = (post: Post) =>
    setOpen({
      _id: post._id, words: post.words, places: post.places, day: dayOf(post) ?? "", propertyId: post.property?._id,
      version: plannedVersion({ words: post.words, places: post.places, day: post.day ?? "" }),
    });
  const show = (post: Post) => (
    <PostRow
      key={post._id}
      post={post}
      today={today}
      canEdit={access}
      changing={changing?._id === post._id}
      formOpen={open !== null}
      full={planned.full}
      onChange={() => change(post)}
      onDelete={() => setDeleting(post)}
    />
  );
  const onDays = [
    ...inOrder.map((post) => ({ day: dayOf(post), post })),
    ...planned.posted.map((post) => ({ day: postedDay(post), post })),
  ];
  const noDay = onDays.filter((one) => one.day === null).length;

  async function deleteIt(post: Post) {
    if (await run(() => remove({ id: post._id }), "The post could not be deleted. Try again.")) {
      setDeleting(null);
      toast.success("Deleted.");
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl text-primary">Planned posts</h1>
          <p className="mt-1.5 max-w-xl text-sm leading-6 text-muted-foreground">
            Nothing is posted for you. On the day, copy the words and paste them yourself.
          </p>
        </div>
        {access && open === null && groups.length > 0 ? (
          <Button type="button" className="gap-2" disabled={planned.full} aria-describedby={planned.full ? "planned-full" : undefined} onClick={() => planFor()}>
            <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            Plan a post
          </Button>
        ) : null}
      </div>
      {access ? null : <p className="text-sm text-muted-foreground">Only people who can edit can plan posts or mark them as posted.</p>}
      {planned.full && access ? (
        <p id="planned-full" className="text-sm text-muted-foreground">
          {PLANNED_FULL}
        </p>
      ) : null}
      {/* Always here, never in the list: a teammate may move, post or delete what is being changed, and its words must stay. */}
      {open === null ? null : (
        <div className="space-y-2">
          <PlannedPostForm key={changing?._id ?? "new"} post={changing ?? undefined} gone={gone} today={today} startDay={startDay} onDone={() => setOpen(null)} />
          <p id="planned-one-open" className="text-xs text-muted-foreground">
            Save or cancel this one before you open another.
          </p>
        </div>
      )}

      {groups.length === 0 && open === null ? (
        <div className="flex flex-col items-center px-4 py-16 text-center">
          <div aria-hidden="true" className="mb-5 rounded-full bg-gold-wash p-4 ring-1 ring-gold-bright/50">
            <CalendarDays className="h-7 w-7 text-gold-deep" strokeWidth={1.25} />
          </div>
          <h2 className="font-display text-xl font-normal">No posts planned</h2>
          <p className="mt-1.5 max-w-sm text-sm leading-6 text-muted-foreground">
            {access ? "Choose one you wrote for a property, or type your own, and pick the day." : "When somebody in this workspace plans one, it is shown here."}
          </p>
          {access ? (
            <Button type="button" className="mt-6" onClick={() => planFor()}>
              Plan a post
            </Button>
          ) : null}
        </div>
      ) : null}

      {groups.length > 0 ? (
        <div role="group" aria-label="Show as" className="hidden gap-x-7 border-b border-border md:flex">
          {[["List", false] as const, ["Month", true] as const].map(([word, value]) => (
            <button
              key={word}
              type="button"
              aria-pressed={month === value}
              onClick={() => setMonth(value)}
              className={`-mb-px min-h-10 border-b-2 px-0.5 text-sm font-medium transition-colors ${
                month === value ? "border-gold text-primary" : "border-transparent text-muted-foreground hover:text-primary"
              }`}
            >
              {word}
            </button>
          ))}
        </div>
      ) : null}

      {month && wide && groups.length > 0 ? (
        <>
          <PlannedMonth today={today} posts={onDays} show={show} onPlan={access && !planned.full && open === null ? planFor : undefined} />
          {noDay > 0 ? <p className="text-sm text-muted-foreground">{noDay === 1 ? "1 post has no day, so it is" : `${noDay} posts have no day, so they are`} only in the list.</p> : null}
          {planned.morePosted ? <p className="text-xs text-muted-foreground">Only the newest {planned.posted.length} posted ones are shown.</p> : null}
        </>
      ) : (
        groups.map((group) => (
          <section key={group.title} aria-label={group.title} className="space-y-3">
            <h2 className="font-display text-xl font-normal">{group.title}</h2>
            <ul className="space-y-3">{group.posts.map(show)}</ul>
            {group.title === "Posted" && planned.morePosted ? <p className="text-xs text-muted-foreground">Only the newest {planned.posted.length} are shown.</p> : null}
          </section>
        ))
      )}

      <AlertDialog open={deleting !== null} onOpenChange={(now) => (now || busy ? undefined : setDeleting(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this planned post?</AlertDialogTitle>
            <AlertDialogDescription>
              Its words go too. This cannot be undone. A post written for a property stays with that property.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                if (deleting) void deleteIt(deleting);
              }}
            >
              {busy ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** More than this is folded until it is opened. */
const FOLDED_CHARACTERS = 220;

function PostRow({
  post,
  today,
  canEdit,
  changing,
  formOpen,
  full,
  onChange,
  onDelete,
}: {
  post: Post;
  today: string;
  canEdit: boolean;
  /** It is the one in the form above. */
  changing: boolean;
  formOpen: boolean;
  /** There is no room for one more to post, so none can be put back. */
  full: boolean;
  onChange: () => void;
  onDelete: () => void;
}) {
  const markPosted = useMutation(api.social.markPosted);
  const undoPosted = useMutation(api.social.undoPosted);
  const { busy, run } = useRun();
  const [whole, setWhole] = useState(false);
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const day = dayOf(post);
  const where = placeNames(post.places);
  const long = post.words.length > FOLDED_CHARACTERS || post.words.split("\n").length > 4;
  // Names the post for someone who hears the buttons one by one.
  const about = `${where}${day ? `, ${dayLabel(day, today)}` : ""}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(post.words);
      setCopied("yes");
    } catch {
      setWhole(true);
      setCopied("no");
    }
  }
  const undo = () => run(() => undoPosted({ id: post._id }), "That could not be undone. Try again.");
  const posted = () =>
    run(async () => {
      await markPosted({ id: post._id, day: today });
      toast.success("Marked as posted.");
    }, "The post could not be marked. Try again.");

  return (
    <li className="rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:px-6">
      <p className="text-sm font-medium">{post.posted ? postedLine(post, today) : day ? dayLabel(day, today) : "No day chosen"}</p>
      <p className="mt-0.5 text-sm text-muted-foreground">
        {where}
        {post.property ? (
          <>
            {" · "}
            <Link href={`/dashboard/properties/${post.property._id}${post.property.toolOpen ? "?show=social" : ""}`} className="underline underline-offset-2 hover:text-primary">
              {post.property.address}
            </Link>
          </>
        ) : null}
      </p>
      <p className={`mt-3 whitespace-pre-wrap break-words text-sm leading-6 ${long && !whole ? "line-clamp-4" : ""}`}>{post.words}</p>
      {long ? (
        <button type="button" aria-expanded={whole} className="mt-1 min-h-8 text-xs font-medium text-primary underline underline-offset-2" onClick={() => setWhole(!whole)}>
          {whole ? "Show less" : "Show all the words"}
        </button>
      ) : null}
      {post.sourceChanged ? <p className="mt-2 text-xs font-medium">This property&apos;s post has been changed since you planned this one. These are the words from before.</p> : null}
      {post.posted ? (
        canEdit ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-4"
              disabled={busy || full}
              aria-label={`Undo: ${about} is not posted`}
              aria-describedby={full ? `no-undo-${post._id}` : undefined}
              onClick={() => void undo()}
            >
              Undo
            </Button>
            {full ? (
              <p id={`no-undo-${post._id}`} className="mt-2 text-xs text-muted-foreground">
                This cannot be undone while your list of planned posts is full.
              </p>
            ) : null}
          </>
        ) : null
      ) : (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" aria-label={`Copy the words: ${about}`} onClick={() => void copy()}>
              Copy the words
            </Button>
            {canEdit && !changing ? (
              <>
                <Button type="button" variant="outline" size="sm" disabled={busy} aria-label={`I posted it: ${about}`} onClick={() => void posted()}>
                  {busy ? "Saving…" : "I posted it"}
                </Button>
                <Button type="button" variant="ghost" size="sm" aria-label={`Change: ${about}`} disabled={formOpen} aria-describedby={formOpen ? "planned-one-open" : undefined} onClick={onChange}>
                  Change
                </Button>
                <Button type="button" variant="ghost" size="sm" aria-label={`Delete: ${about}`} onClick={onDelete}>
                  Delete
                </Button>
              </>
            ) : null}
          </div>
          {changing ? <p className="mt-2 text-xs font-medium">You are changing this post above.</p> : null}
          <p role="status" className="mt-2 text-xs text-muted-foreground empty:hidden">
            {copied === "yes" ? `Copied. Paste it into ${where}.` : copied === "no" ? "This browser did not let us copy. Select the words above and copy them yourself." : ""}
          </p>
          {post.property?.toolOpen ? (
            // A house may have no picture post yet: this says where one would be, not that there is one.
            <p className="mt-2 text-xs text-muted-foreground">
              If you made a picture post for this home, it is in{" "}
              <Link href={`/dashboard/properties/${post.property._id}?show=social`} className="font-medium text-primary underline underline-offset-2">
                this property&apos;s posts
              </Link>
              .
            </p>
          ) : null}
        </>
      )}
    </li>
  );
}

"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useConvexAuth, useMutation, usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ConvexError } from "convex/values";
import { Newspaper, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../../../convex/_generated/api";
import { POST_CHANGED, STILL_PUBLISHED } from "../../../../../convex/lib/blogWords";
import { BLOG, BlogStatus, ONLY_ADMINS_WRITE } from "@/components/dashboard/blog-status";
import { Button } from "@/components/ui/button";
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
import { useAdminAccess } from "@/hooks/use-admin-access";
import { useRun } from "@/hooks/use-run";
import { featureOn } from "@/lib/feature-readiness";
import { serverMessage } from "@/lib/server-message";

type Row = FunctionReturnType<typeof api.blog.list>["page"][number];
/** The most the server gives at a time. */
const POSTS_SHOWN = 20;
const day = (time: number) => new Date(time).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
const clock = (time: number) => new Date(time).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

export default function BlogPage() {
  const { isAuthenticated } = useConvexAuth();
  const posts = usePaginatedQuery(api.blog.list, isAuthenticated ? {} : "skip", { initialNumItems: POSTS_SHOWN });
  const access = useAdminAccess();
  const removePost = useMutation(api.blog.remove);
  const { busy, run } = useRun();
  const websiteOn = featureOn("agentWebsite");
  // Days two or more listed posts were changed on: those show the time too, so they can be told apart.
  const sharedDays = new Set<string>();
  const seenDays = new Set<string>();
  for (const post of posts.results) {
    const on = day(post.savedAt);
    if (seenDays.has(on)) sharedDays.add(on);
    seenDays.add(on);
  }
  const changed = (time: number) => (sharedDays.has(day(time)) ? `${day(time)} at ${clock(time)}` : day(time));

  // The post as it was when Delete was pressed, and as it is now: it can change, or go, while the question is open.
  const [asking, setAsking] = useState<Row | null>(null);
  const current = asking ? posts.results.find((post) => post._id === asking._id) : undefined;
  const changedSince = asking !== null && current !== undefined && current.savedAt !== asking.savedAt;
  const opener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  async function remove(row: Row) {
    const deleted = await run(
      async () => {
        try {
          await removePost({ id: row._id, savedAt: row.savedAt });
        } catch (cause) {
          // The server's words for this are about a save.
          if (serverMessage(cause, "") !== POST_CHANGED) throw cause;
          throw new ConvexError("This post was changed somewhere else just now, so it was not deleted.");
        }
      },
      "The post could not be deleted. Try again.",
    );
    if (!deleted) return;
    toast.success(`Deleted "${row.title}"`);
    setAsking(null);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 ref={heading} tabIndex={-1} className="text-2xl text-primary outline-none">
            Blog
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Posts you write for your website.</p>
        </div>
        {access ? (
          <Link
            href={`${BLOG}/new`}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm transition-all hover:bg-forest-soft hover:shadow-md"
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            New post
          </Link>
        ) : null}
      </div>
      {access === false ? <p className="text-sm text-muted-foreground">{ONLY_ADMINS_WRITE}</p> : null}
      {websiteOn ? null : (
        <p className="text-sm text-muted-foreground">
          Your website is not on the internet yet. Opening it is ours to do, not yours. You can write posts now, and the ones marked ready go on it when it opens.
        </p>
      )}

      {posts.status === "LoadingFirstPage" ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading your posts…
        </p>
      ) : posts.results.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-4 py-16 text-center">
          <div aria-hidden className="mb-5 rounded-full bg-gold-wash p-4 ring-1 ring-gold-bright/50">
            <Newspaper className="h-7 w-7 text-gold-deep" strokeWidth={1.25} />
          </div>
          <h2 className="font-display text-xl font-normal">No posts yet</h2>
          <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">
            {access ? "Write your first one with New post." : "None have been written yet."}
          </p>
        </div>
      ) : (
        <ul aria-label="Posts" className="divide-y divide-border rounded-xl bg-card shadow-soft ring-1 ring-foreground/[0.07]">
          {posts.results.map((post) => (
            <li key={post._id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <h2 className="break-words font-display text-lg font-normal text-primary">
                  {access ? (
                    <Link href={`${BLOG}/${post._id}`} className="inline-flex min-h-10 items-center hover:underline sm:min-h-0">
                      {post.title}
                    </Link>
                  ) : (
                    post.title
                  )}
                </h2>
                <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <BlogStatus isPublished={post.isPublished} websiteOn={websiteOn} />
                  <span>Last changed {changed(post.savedAt)}</span>
                </p>
              </div>
              {access ? (
                <div className="flex shrink-0 gap-2">
                  <Link
                    href={`${BLOG}/${post._id}`}
                    aria-label={`Edit ${post.title}`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-[0.8rem] font-medium text-primary transition-colors hover:border-gold/60 hover:bg-muted"
                  >
                    <Pencil className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                    Edit
                  </Link>
                  {post.isPublished ? (
                    // Where Delete would be: only a draft can be deleted (blog.remove).
                    <p className="self-center text-xs text-muted-foreground">
                      {websiteOn ? "Take it off your website to delete it." : "Open it and press Back to draft to delete it."}
                    </p>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-9"
                      aria-label={`Delete ${post.title}`}
                      onClick={(event) => {
                        opener.current = event.currentTarget;
                        setAsking(post);
                      }}
                    >
                      <Trash2 className="mr-1.5 h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                      Delete
                    </Button>
                  )}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {posts.status === "CanLoadMore" || posts.status === "LoadingMore" ? (
        <Button variant="outline" disabled={posts.status === "LoadingMore"} onClick={() => posts.loadMore(POSTS_SHOWN)}>
          {posts.status === "LoadingMore" ? "Loading…" : "Show more posts"}
        </Button>
      ) : null}

      <AlertDialog open={current !== undefined} onOpenChange={(open) => (open || busy ? undefined : setAsking(null))}>
        {/* Back to the button that asked; once its post is gone, to the top of the list. */}
        <AlertDialogContent finalFocus={() => (opener.current?.isConnected ? opener.current : heading.current)}>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &ldquo;{(current ?? asking)?.title}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              {current?.isPublished
                ? STILL_PUBLISHED
                : changedSince
                  ? "This post was changed somewhere else since you pressed Delete. The whole post goes as it is now, and this cannot be undone."
                  : "The whole post goes, and this cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="default" disabled={busy}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy || current?.isPublished}
              onClick={(event) => {
                // Closed by hand once deleted, so a refusal stays readable.
                event.preventDefault();
                // As it is now: the question above says so when it has changed.
                if (current) void remove(current);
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

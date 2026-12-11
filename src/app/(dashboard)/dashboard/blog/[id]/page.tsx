"use client";

import { use, useState } from "react";
import { api } from "../../../../../../convex/_generated/api";
import type { Id } from "../../../../../../convex/_generated/dataModel";
import { BlogForm, BlogNotAllowed, PostGone, type SavedPost } from "@/components/dashboard/blog-form";
import { useAdminAccess } from "@/hooks/use-admin-access";
import { useAuthedQuery } from "@/hooks/use-authed-query";

export default function EditPostPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ made?: string | string[] }>;
}) {
  const { id } = use(params);
  const { made } = use(searchParams);
  const access = useAdminAccess();
  // The server gives a post's text only to the owner and admins, so nobody else asks for it.
  const post = useAuthedQuery(api.blog.get, access ? { id: id as Id<"blogPosts"> } : "skip") as SavedPost | null | undefined;
  // Once open, the form stays with what was typed in it: also when the post is deleted somewhere else, or while the
  // sign-in is being checked again.
  const [opened, setOpened] = useState<SavedPost | null>(null);
  if (post && post !== opened) setOpened(post);

  if (access === false) return <BlogNotAllowed />;
  if (!opened && !post) {
    if (post === null) return <PostGone />;
    return (
      <p role="status" className="mx-auto max-w-3xl text-sm text-muted-foreground">
        Loading the post…
      </p>
    );
  }
  // Keyed by the address, so opening another one starts the form afresh.
  return <BlogForm key={id} post={post === undefined ? opened : post} made={made === "1"} />;
}

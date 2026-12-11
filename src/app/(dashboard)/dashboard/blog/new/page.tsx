"use client";

import { BlogForm, BlogNotAllowed } from "@/components/dashboard/blog-form";
import { useAdminAccess } from "@/hooks/use-admin-access";

export default function NewPostPage() {
  const access = useAdminAccess();
  if (access === undefined) {
    return (
      <p role="status" className="mx-auto max-w-3xl text-sm text-muted-foreground">
        Loading…
      </p>
    );
  }
  return access ? <BlogForm /> : <BlogNotAllowed />;
}

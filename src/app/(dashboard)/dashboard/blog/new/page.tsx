"use client";

import { useState } from "react";
import { BlogForm, BlogNotAllowed } from "@/components/dashboard/blog-form";
import { useAdminAccess } from "@/hooks/use-admin-access";

export default function NewPostPage() {
  const access = useAdminAccess();
  // Once open, the form stays while the sign-in is being checked again: nothing typed in it is saved yet.
  const [opened, setOpened] = useState(false);
  if (access && !opened) setOpened(true);

  if (access === false) return <BlogNotAllowed />;
  if (!access && !opened) {
    return (
      <p role="status" className="mx-auto max-w-3xl text-sm text-muted-foreground">
        Loading…
      </p>
    );
  }
  return <BlogForm />;
}

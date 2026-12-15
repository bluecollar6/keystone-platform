import type { ReactNode } from "react";
import { fetchQuery } from "convex/nextjs";
import { api } from "../../../../../../convex/_generated/api";
import { pageMetadata, siteForRequest } from "@/lib/portal-site";

/** A post by its title. Only a published post of this site's own workspace is read: anything else is not found. */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const [{ slug }, { org }] = await Promise.all([params, siteForRequest()]);
  const post = org ? await fetchQuery(api.blog.getBySlug, { organizationId: org._id, slug }).catch(() => null) : null;
  return post ? pageMetadata(post.title) : pageMetadata("Post not found", { hidden: true });
}

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}

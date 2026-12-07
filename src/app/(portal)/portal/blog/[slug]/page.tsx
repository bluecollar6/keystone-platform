"use client";

import { usePortalOrganizationId } from "@/components/providers/portal-tenant-provider";

import { safeHtml } from "@/lib/safe-html";
import { useQuery } from "convex/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { api as _api } from "../../../../../../convex/_generated/api";
import Image from "next/image";
import { Button } from "@/components/ui/button";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

// TODO: orgId resolved by middleware in production

export default function PortalBlogPostPage() {
  const DEMO_ORG_ID = usePortalOrganizationId();
  const params = useParams();
  const slug = params?.slug as string;

  const shouldQuery = Boolean(DEMO_ORG_ID && slug);
  const post = useQuery(
    api.blog.getBySlug,
    shouldQuery
      ? { organizationId: DEMO_ORG_ID as string, slug }
      : "skip"
  );

  if (shouldQuery && post === undefined) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-16 sm:py-24">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  if (shouldQuery && post === null) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-16 sm:py-24 text-center">
        <h1 className="text-2xl">Post Not Found</h1>
        <p className="mt-2 text-muted-foreground">
          This blog post does not exist or is not published.
        </p>
        <Link href="/portal/blog">
          <Button variant="outline" className="mt-4">
            Back to Blog
          </Button>
        </Link>
      </div>
    );
  }

  // When no org is configured, show a placeholder
  if (!DEMO_ORG_ID) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-16 sm:py-24">
        <Link
          href="/portal/blog"
          className="text-sm text-muted-foreground transition-colors hover:text-primary"
        >
          &larr; Back to Blog
        </Link>
        <h1 className="mt-6 text-display-lg">Blog Post: {slug}</h1>
        <p className="mt-4 text-muted-foreground">
          Blog post content will appear here once the organization is
          configured and posts are published.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-16 sm:py-24">
      <Link
        href="/portal/blog"
        className="text-sm text-muted-foreground transition-colors hover:text-primary"
      >
        &larr; Back to Blog
      </Link>

      {post?.featuredImageUrl && (
        <Image
          src={post.featuredImageUrl}
          alt={post.title}
          width={800}
          height={400}
          className="mt-8 w-full rounded-md object-cover shadow-soft"
          style={{ maxHeight: 400 }}
        />
      )}

      <h1 className="mt-8 text-display-lg">{post?.title}</h1>

      {post?.publishedAt && (
        <p className="mt-3 text-sm tabular-nums text-muted-foreground">
          Published {new Date(post.publishedAt).toLocaleDateString()}
        </p>
      )}

      <div
        className="prose prose-neutral mt-10 max-w-none border-t border-border pt-10"
        dangerouslySetInnerHTML={{ __html: safeHtml(post?.content ?? "") }}
      />
    </div>
  );
}

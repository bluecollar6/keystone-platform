"use client";

import { usePortalOrganizationId } from "@/components/providers/portal-tenant-provider";

import { useQuery } from "convex/react";
import { api as _api } from "../../../../../convex/_generated/api";
import Image from "next/image";
import { PLATFORM_NAME } from "@/lib/constants";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

// TODO: orgId resolved by middleware in production

export default function PortalBlogPage() {
  const DEMO_ORG_ID = usePortalOrganizationId();
  const posts = useQuery(
    api.blog.listPublished,
    DEMO_ORG_ID ? { organizationId: DEMO_ORG_ID } : "skip"
  );

  return (
    <div className="mx-auto max-w-4xl px-6 py-12">
      <h1 className="text-3xl font-bold">Blog</h1>
      <p className="mt-2 text-muted-foreground">
        News, tips, and market insights from {PLATFORM_NAME}.
      </p>

      <div className="mt-8 space-y-6">
        {!posts || posts.length === 0 ? (
          <p className="text-muted-foreground">
            No blog posts published yet. Check back soon!
          </p>
        ) : (
          posts.map(
            (post: {
              _id: string;
              title: string;
              slug: string;
              featuredImageUrl?: string | null;
              content: string;
              publishedAt?: number | null;
            }) => (
              <a
                key={post._id}
                href={`/portal/blog/${post.slug}`}
                className="block rounded-lg border p-6 transition-colors hover:bg-muted/30"
              >
                <div className="flex gap-6">
                  {post.featuredImageUrl && (
                    <Image
                      src={post.featuredImageUrl}
                      alt={post.title}
                      width={192}
                      height={128}
                      className="h-32 w-48 shrink-0 rounded object-cover"
                    />
                  )}
                  <div>
                    <h2 className="text-xl font-semibold">{post.title}</h2>
                    {post.publishedAt && (
                      <p className="mt-1 text-sm text-muted-foreground">
                        {new Date(post.publishedAt).toLocaleDateString()}
                      </p>
                    )}
                    <p className="mt-2 text-sm text-muted-foreground line-clamp-2">
                      {post.content.replace(/<[^>]+>/g, "").slice(0, 200)}...
                    </p>
                  </div>
                </div>
              </a>
            )
          )
        )}
      </div>
    </div>
  );
}

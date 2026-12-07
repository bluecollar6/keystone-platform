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
    <div className="mx-auto max-w-4xl px-6 py-16 sm:py-24">
      <span aria-hidden className="gold-rule mb-6" />
      <h1 className="text-display-lg">Blog</h1>
      <p className="mt-3 text-muted-foreground">
        News, tips, and market insights from {PLATFORM_NAME}.
      </p>

      <div className="mt-12 space-y-6">
        {!posts || posts.length === 0 ? (
          <p className="border-t border-border pt-8 text-sm text-muted-foreground">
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
                className="block rounded-xl bg-card p-6 shadow-soft ring-1 ring-foreground/[0.07] transition-shadow hover:shadow-md"
              >
                <div className="flex flex-col gap-6 sm:flex-row">
                  {post.featuredImageUrl && (
                    <Image
                      src={post.featuredImageUrl}
                      alt={post.title}
                      width={192}
                      height={128}
                      className="h-44 w-full shrink-0 rounded-md object-cover sm:h-32 sm:w-48"
                    />
                  )}
                  <div>
                    <h2 className="text-xl">{post.title}</h2>
                    {post.publishedAt && (
                      <p className="mt-1.5 text-xs tabular-nums text-muted-foreground">
                        {new Date(post.publishedAt).toLocaleDateString()}
                      </p>
                    )}
                    <p className="mt-3 text-sm leading-relaxed text-muted-foreground line-clamp-2">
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

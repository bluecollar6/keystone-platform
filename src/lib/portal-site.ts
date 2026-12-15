import { cache } from "react";
import { headers } from "next/headers";
import { fetchQuery } from "convex/nextjs";
import type { Metadata } from "next";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { PLATFORM_DOMAIN } from "@/lib/constants";

/**
 * The agent website a request is for, found from the address it came to: a subdomain of the platform, or the agent's
 * own proven domain (off the live site, the preview workspace too). Never from the link's path. Once per request: the
 * layout and the page titles share it.
 */
export type PortalSite = { org: { _id: Id<"organizations">; name: string } | null; indexable: boolean };

export const siteForRequest = cache(async (): Promise<PortalSite> => {
  const hostname = (await headers()).get("host")?.split(":")[0].toLowerCase() ?? "";
  const platform = process.env.NEXT_PUBLIC_PLATFORM_DOMAIN ?? PLATFORM_DOMAIN;
  const subdomain = hostname.endsWith(`.${platform}`) ? hostname.slice(0, -(platform.length + 1)) : null;
  const live = process.env.NODE_ENV === "production";
  const previewSubdomain = !live ? process.env.PORTAL_PREVIEW_SUBDOMAIN : undefined;
  let org: PortalSite["org"] = null;
  if (process.env.NEXT_PUBLIC_CONVEX_URL) {
    const tenant = subdomain || previewSubdomain;
    org = tenant
      ? await fetchQuery(api.subdomains.getBySubdomain, { subdomain: tenant })
      : await fetchQuery(api.subdomains.getByCustomDomain, { domain: hostname });
  }
  // Only a real workspace's site, on the live site, is for search engines: on Vercel a preview or staging build is
  // a production build too, so there only the production deployment is live.
  const vercel = process.env.VERCEL_ENV;
  return { org, indexable: org !== null && live && (!vercel || vercel === "production") };
});

/** Not for search engines, nor anything they would follow from it. */
export const NOT_INDEXED = { index: false, follow: false } as const;

/**
 * A page's own name, with the agent's name after it. Joined here and given whole (`absolute`): a template would read
 * "$$" in a post's title, or "%s" in a workspace's name, as its own marks. `hidden`: a page for one signed-in client,
 * a visitor's form, or one that is not found, which search engines leave out.
 */
export async function pageMetadata(title: string, options: { description?: string; hidden?: boolean } = {}): Promise<Metadata> {
  const { org } = await siteForRequest();
  return {
    title: { absolute: org ? `${title} · ${org.name}` : title },
    ...(options.description && org ? { description: options.description } : {}),
    ...(options.hidden || !org ? { robots: NOT_INDEXED } : {}),
  };
}

/** About as long as search engines show: longer text is cut at the last word that fits, with "…". */
export function shortDescription(text: string, most = 160): string {
  const words = text.trim().replace(/\s+/g, " ");
  if (words.length <= most) return words;
  const cut = words.slice(0, most);
  const end = cut.lastIndexOf(" ");
  return `${(end > 0 ? cut.slice(0, end) : cut).trimEnd()}…`;
}

import type { Metadata } from "next";
import { fetchQuery } from "convex/nextjs";
import { api } from "../../../convex/_generated/api";
import { PortalTenantProvider } from "@/components/providers/portal-tenant-provider";
import { ConvexClientProvider } from "@/components/providers/convex-client-provider";
import Link from "next/link";
import { PLATFORM_NAME } from "@/lib/constants";
import { Brand } from "@/components/shared/brand";
import { NOT_INDEXED, shortDescription, siteForRequest } from "@/lib/portal-site";

/**
 * What a browser tab and a search engine are told: the agent's name (each page puts its own name before it, whole:
 * pageMetadata) and the agent's own line from the home page. Never the platform's sales line, and nothing indexed but
 * a real, live site.
 */
export async function generateMetadata(): Promise<Metadata> {
  const { org, indexable } = await siteForRequest();
  if (!org) return { title: { absolute: PLATFORM_NAME }, description: null, robots: NOT_INDEXED };
  const settings = await fetchQuery(api.portalData.getWebsiteSettings, { organizationId: org._id }).catch(() => null);
  return {
    title: { absolute: org.name },
    description: shortDescription(settings?.heroSubheadline?.trim() || `Homes for sale and how to reach ${org.name}.`),
    robots: indexable ? { index: true, follow: true } : NOT_INDEXED,
  };
}

export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { org } = await siteForRequest();
  return (
    <ConvexClientProvider>
      <PortalTenantProvider organizationId={org?._id ?? null}>
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-border bg-background px-5 py-5 sm:px-8">
        <nav className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-8 gap-y-4">
          <Brand href="/portal" label={org?.name ?? `${PLATFORM_NAME} Portal`} />
          <div className="flex flex-wrap gap-x-7 gap-y-2 text-sm text-muted-foreground">
            <Link href="/portal/search" className="transition-colors hover:text-primary">
              Search
            </Link>
            <Link href="/portal/account/favorites" className="transition-colors hover:text-primary">
              Favorites
            </Link>
            <Link href="/portal/account" className="transition-colors hover:text-primary">
              Account
            </Link>
            <Link href="/portal/register" className="transition-colors hover:text-primary">
              Sign Up
            </Link>
          </div>
        </nav>
      </header>
      <main id="main-content" className="min-w-0 flex-1">{children}</main>
    </div>
      </PortalTenantProvider>
    </ConvexClientProvider>
  );
}

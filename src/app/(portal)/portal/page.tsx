"use client";

import { usePortalOrganizationId } from "@/components/providers/portal-tenant-provider";

import { useQuery } from "convex/react";
import Link from "next/link";
import { api as _api } from "../../../../convex/_generated/api";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { PLATFORM_NAME } from "@/lib/constants";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

// TODO: In production, orgId would come from middleware resolution (subdomain or custom domain).
// For now, this is a placeholder that will need to be wired up via context/params.
// Set to a valid organization ID string to enable live data, or leave null for placeholder mode.

export default function PortalHomePage() {
  const DEMO_ORG_ID = usePortalOrganizationId();
  // In a full implementation, the org ID is resolved by middleware and passed via context.
  // useQuery with "skip" avoids calling the hook conditionally.
  const org = useQuery(
    api.portalData.getWebsiteSettings,
    DEMO_ORG_ID ? { organizationId: DEMO_ORG_ID } : "skip"
  );

  const agentName = org?.name ?? PLATFORM_NAME;
  const headline = org?.heroHeadline ?? "Your Dream Home Awaits";
  const subheadline =
    org?.heroSubheadline ??
    "Expert guidance through every step of your real estate journey.";
  const heroImage = org?.heroImageUrl ?? null;
  const bio = org?.agentBio ?? null;
  const agentPhoto = org?.agentPhoto ?? null;
  const testimonials = org?.testimonials ?? [];
  const primaryColor = org?.primaryColor ?? "#173e38";

  return (
    <div className="flex flex-col">
      {/* Hero Section */}
      <section
        className="relative flex min-h-[460px] items-center justify-center text-primary-foreground sm:min-h-[560px]"
        style={{
          backgroundColor: primaryColor,
          backgroundImage: heroImage ? `url(${heroImage})` : undefined,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      >
        {heroImage && (
          <div className="absolute inset-0 bg-forest-deep/55" />
        )}
        <div className="relative z-10 mx-auto max-w-3xl px-6 py-24 text-center sm:py-32">
          <h1 className="text-display-xl">{headline}</h1>
          <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed opacity-90">{subheadline}</p>
          <div className="mt-10 flex justify-center gap-4">
            <Link href="/portal/contact">
              <Button size="lg" className="bg-card px-7 text-foreground hover:bg-cream">
                Get in Touch
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Featured Listings Placeholder */}
      <section className="mx-auto w-full max-w-7xl px-6 py-20 sm:py-28">
        <span aria-hidden className="gold-rule mx-auto mb-6" />
        <h2 className="text-display-lg mb-12 text-center">
          Featured Listings
        </h2>
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="overflow-hidden rounded-md bg-card pb-5 text-center shadow-soft ring-1 ring-foreground/[0.07]"
            >
              <div className="mb-5 h-48 w-full bg-muted" />
              <p className="text-sm text-muted-foreground">
                Listing placeholder {i}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-10 text-center text-sm text-muted-foreground">
          Property listings will appear here once MLS integration is active.
        </p>
      </section>

      {/* Agent Bio Section */}
      {(bio || agentPhoto) && (
        <section className="border-y border-border bg-muted/50 py-20 sm:py-28">
          <div className="mx-auto flex max-w-4xl flex-col items-center gap-10 px-6 sm:flex-row sm:gap-14">
            {agentPhoto && (
              <Image
                src={agentPhoto}
                alt={agentName}
                width={192}
                height={192}
                className="h-48 w-48 shrink-0 rounded-full object-cover ring-1 ring-gold-bright/60 ring-offset-4 ring-offset-background"
              />
            )}
            <div>
              <h2 className="text-display-lg">About {agentName}</h2>
              {bio && (
                <p className="mt-5 text-base leading-relaxed text-muted-foreground">
                  {bio}
                </p>
              )}
              <Link href="/portal/about" className="mt-6 inline-block text-sm font-medium text-primary underline decoration-gold underline-offset-4">
                Learn more
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* Testimonials */}
      {testimonials.length > 0 && (
        <section className="mx-auto w-full max-w-4xl px-6 py-20 sm:py-28">
          <span aria-hidden className="gold-rule mx-auto mb-6" />
          <h2 className="text-display-lg mb-12 text-center">
            What Clients Say
          </h2>
          <div className="grid gap-6 sm:grid-cols-2">
            {testimonials.map(
              (t: { name: string; text: string }, i: number) => (
                <blockquote key={i} className="rounded-xl bg-card p-7 shadow-soft ring-1 ring-foreground/[0.07]">
                  <p className="font-display text-lg leading-relaxed text-foreground">
                    &ldquo;{t.text}&rdquo;
                  </p>
                  <p className="mt-5 text-sm font-medium text-muted-foreground">— {t.name}</p>
                </blockquote>
              )
            )}
          </div>
        </section>
      )}

      {/* Contact CTA */}
      <section
        className="py-24 text-center text-primary-foreground sm:py-32"
        style={{ backgroundColor: primaryColor }}
      >
        <div className="mx-auto max-w-2xl px-6">
          <h2 className="text-display-lg">Ready to Get Started?</h2>
          <p className="mt-4 text-lg opacity-90">
            Reach out today and let&apos;s find your perfect property.
          </p>
          <Link href="/portal/contact">
            <Button
              size="lg"
              className="mt-8 bg-card px-7 text-foreground hover:bg-cream"
            >
              Contact Me
            </Button>
          </Link>
        </div>
      </section>
    </div>
  );
}

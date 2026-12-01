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
        className="relative flex min-h-[400px] items-center justify-center text-white"
        style={{
          backgroundColor: primaryColor,
          backgroundImage: heroImage ? `url(${heroImage})` : undefined,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      >
        {heroImage && (
          <div className="absolute inset-0 bg-black/40" />
        )}
        <div className="relative z-10 mx-auto max-w-3xl px-6 py-16 text-center">
          <h1 className="text-4xl font-bold sm:text-3xl">{headline}</h1>
          <p className="mt-4 text-lg opacity-90">{subheadline}</p>
          <div className="mt-8 flex justify-center gap-4">
            <Link href="/portal/contact">
              <Button size="lg" className="bg-white text-black hover:bg-gray-100">
                Get in Touch
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Featured Listings Placeholder */}
      <section className="mx-auto max-w-7xl px-6 py-16">
        <h2 className="text-2xl font-bold text-center mb-8">
          Featured Listings
        </h2>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="rounded-lg border bg-muted/20 p-6 text-center"
            >
              <div className="mx-auto mb-4 h-40 w-full rounded bg-muted" />
              <p className="text-sm text-muted-foreground">
                Listing placeholder {i}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-6 text-center text-sm text-muted-foreground">
          Property listings will appear here once MLS integration is active.
        </p>
      </section>

      {/* Agent Bio Section */}
      {(bio || agentPhoto) && (
        <section className="bg-muted/30 py-16">
          <div className="mx-auto flex max-w-4xl flex-col items-center gap-8 px-6 sm:flex-row">
            {agentPhoto && (
              <Image
                src={agentPhoto}
                alt={agentName}
                width={192}
                height={192}
                className="h-48 w-48 shrink-0 rounded-full object-cover"
              />
            )}
            <div>
              <h2 className="text-2xl font-bold">About {agentName}</h2>
              {bio && (
                <p className="mt-3 text-muted-foreground leading-relaxed">
                  {bio}
                </p>
              )}
              <Link href="/portal/about" className="mt-4 inline-block text-sm font-medium underline">
                Learn more
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* Testimonials */}
      {testimonials.length > 0 && (
        <section className="mx-auto max-w-4xl px-6 py-16">
          <h2 className="text-2xl font-bold text-center mb-8">
            What Clients Say
          </h2>
          <div className="grid gap-6 sm:grid-cols-2">
            {testimonials.map(
              (t: { name: string; text: string }, i: number) => (
                <blockquote key={i} className="rounded-lg border p-6">
                  <p className="text-muted-foreground ">
                    &ldquo;{t.text}&rdquo;
                  </p>
                  <p className="mt-3 font-medium">— {t.name}</p>
                </blockquote>
              )
            )}
          </div>
        </section>
      )}

      {/* Contact CTA */}
      <section
        className="py-16 text-center text-white"
        style={{ backgroundColor: primaryColor }}
      >
        <div className="mx-auto max-w-2xl px-6">
          <h2 className="text-3xl font-bold">Ready to Get Started?</h2>
          <p className="mt-3 opacity-90">
            Reach out today and let&apos;s find your perfect property.
          </p>
          <Link href="/portal/contact">
            <Button
              size="lg"
              className="mt-6 bg-white text-black hover:bg-gray-100"
            >
              Contact Me
            </Button>
          </Link>
        </div>
      </section>
    </div>
  );
}

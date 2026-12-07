"use client";

import { usePortalOrganizationId } from "@/components/providers/portal-tenant-provider";

import { useQuery } from "convex/react";
import Link from "next/link";
import { api as _api } from "../../../../../convex/_generated/api";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { PLATFORM_NAME } from "@/lib/constants";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

// TODO: orgId resolved by middleware in production

export default function PortalAboutPage() {
  const DEMO_ORG_ID = usePortalOrganizationId();
  const org = useQuery(
    api.portalData.getWebsiteSettings,
    DEMO_ORG_ID ? { organizationId: DEMO_ORG_ID } : "skip"
  );

  const agentName = org?.name ?? PLATFORM_NAME;
  const bio = org?.agentBio ?? "Information about the agent will appear here once configured.";
  const agentPhoto = org?.agentPhoto ?? null;
  const license = org?.agentLicense ?? null;
  const brokerage = org?.agentBrokerage ?? null;
  const socialLinks = org?.socialLinks ?? null;
  const primaryColor = org?.primaryColor ?? "#173e38";

  return (
    <div className="mx-auto max-w-4xl px-6 py-16 sm:py-24">
      <span aria-hidden className="gold-rule mb-6" />
      <h1 className="text-display-lg">About {agentName}</h1>

      <div className="mt-10 flex flex-col gap-10 sm:flex-row sm:gap-14">
        {agentPhoto && (
          <Image
            src={agentPhoto}
            alt={agentName}
            width={256}
            height={256}
            className="h-64 w-64 shrink-0 rounded-md object-cover shadow-soft"
          />
        )}

        <div className="space-y-6">
          <p className="text-base leading-relaxed text-muted-foreground">{bio}</p>

          {(license || brokerage) && (
            <div className="space-y-1.5 border-y border-border py-4 text-sm">
              {license && (
                <p>
                  <span className="font-medium">License:</span> {license}
                </p>
              )}
              {brokerage && (
                <p>
                  <span className="font-medium">Brokerage:</span> {brokerage}
                </p>
              )}
            </div>
          )}

          {socialLinks && (
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
              {socialLinks.facebook && (
                <a
                  href={socialLinks.facebook}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground underline-offset-4 transition-colors hover:text-primary hover:underline"
                >
                  Facebook
                </a>
              )}
              {socialLinks.instagram && (
                <a
                  href={socialLinks.instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground underline-offset-4 transition-colors hover:text-primary hover:underline"
                >
                  Instagram
                </a>
              )}
              {socialLinks.linkedin && (
                <a
                  href={socialLinks.linkedin}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground underline-offset-4 transition-colors hover:text-primary hover:underline"
                >
                  LinkedIn
                </a>
              )}
              {socialLinks.youtube && (
                <a
                  href={socialLinks.youtube}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground underline-offset-4 transition-colors hover:text-primary hover:underline"
                >
                  YouTube
                </a>
              )}
              {socialLinks.twitter && (
                <a
                  href={socialLinks.twitter}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground underline-offset-4 transition-colors hover:text-primary hover:underline"
                >
                  Twitter
                </a>
              )}
            </div>
          )}

          <Link href="/portal/contact">
            <Button style={{ backgroundColor: primaryColor }}>
              Get in Touch
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

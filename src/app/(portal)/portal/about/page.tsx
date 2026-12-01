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
    <div className="mx-auto max-w-4xl px-6 py-12">
      <h1 className="text-3xl font-bold">About {agentName}</h1>

      <div className="mt-8 flex flex-col gap-8 sm:flex-row">
        {agentPhoto && (
          <Image
            src={agentPhoto}
            alt={agentName}
            width={256}
            height={256}
            className="h-64 w-64 shrink-0 rounded-lg object-cover"
          />
        )}

        <div className="space-y-4">
          <p className="text-muted-foreground leading-relaxed">{bio}</p>

          {(license || brokerage) && (
            <div className="space-y-1 text-sm">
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
            <div className="flex gap-4 text-sm">
              {socialLinks.facebook && (
                <a
                  href={socialLinks.facebook}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground hover:text-foreground"
                >
                  Facebook
                </a>
              )}
              {socialLinks.instagram && (
                <a
                  href={socialLinks.instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground hover:text-foreground"
                >
                  Instagram
                </a>
              )}
              {socialLinks.linkedin && (
                <a
                  href={socialLinks.linkedin}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground hover:text-foreground"
                >
                  LinkedIn
                </a>
              )}
              {socialLinks.youtube && (
                <a
                  href={socialLinks.youtube}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground hover:text-foreground"
                >
                  YouTube
                </a>
              )}
              {socialLinks.twitter && (
                <a
                  href={socialLinks.twitter}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground hover:text-foreground"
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

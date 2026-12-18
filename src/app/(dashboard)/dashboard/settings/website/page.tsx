"use client";

import { api } from "../../../../../../convex/_generated/api";
import { WebsiteEditor, type Website } from "@/components/dashboard/website-editor";
import { useAuthedQuery } from "@/hooks/use-authed-query";

export default function WebsiteSettingsPage() {
  const website = useAuthedQuery(api.websiteSettings.preview, {}) as Website | undefined;
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-display-lg">Website</h1>
        <p className="mt-1 text-sm text-muted-foreground">Only people in your workspace can see this. It is not on the internet yet.</p>
      </div>
      {website === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading your website…
        </p>
      ) : (
        <WebsiteEditor website={website} />
      )}
    </div>
  );
}

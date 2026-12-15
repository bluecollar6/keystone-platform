import { Badge } from "@/components/ui/badge";

export const BLOG = "/dashboard/blog";
export const ONLY_ADMINS_WRITE = "Only the owner or an admin can write posts.";
export const WEBSITE_NOT_OPEN = "Your website is not on the internet yet, so nobody can read this there. Opening it is ours to do, not yours. Posts marked ready go on it when it opens.";

/** Where a post stands. While the agent's website is not open, a post cannot be on it: it can only be ready. */
export function BlogStatus({ isPublished, websiteOn }: { isPublished: boolean; websiteOn: boolean }) {
  if (!isPublished) return <Badge variant="secondary">Draft</Badge>;
  return <Badge className="bg-success-container text-success">{websiteOn ? "On your website" : "Ready"}</Badge>;
}

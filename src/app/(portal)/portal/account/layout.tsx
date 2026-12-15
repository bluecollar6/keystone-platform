import { AuthenticatedContent } from "@/components/providers/authenticated-content";
import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/portal-site";

/** A signed-in client's own pages (favorites, showings): not for search engines. */
export const generateMetadata = () => pageMetadata("Your account", { hidden: true });

export default function AccountLayout({ children }: { children: ReactNode }) {
  return <AuthenticatedContent>{children}</AuthenticatedContent>;
}

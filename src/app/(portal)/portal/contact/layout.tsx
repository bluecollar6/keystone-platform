import type { ReactNode } from "react";
import { pageMetadata, siteForRequest } from "@/lib/portal-site";

export async function generateMetadata() {
  const { org } = await siteForRequest();
  return pageMetadata("Contact", { description: org ? `Send ${org.name} a message.` : undefined });
}

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}

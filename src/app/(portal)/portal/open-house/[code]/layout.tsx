import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/portal-site";

/** A visitor's sign-in form at one open house: not for search engines. */
export const generateMetadata = () => pageMetadata("Open house sign-in", { hidden: true });

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}

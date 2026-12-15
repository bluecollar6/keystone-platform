import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/portal-site";

/** One person's sign-up: not for search engines. */
export const generateMetadata = () => pageMetadata("Sign up", { hidden: true });

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}

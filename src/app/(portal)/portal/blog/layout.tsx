import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/portal-site";

export const generateMetadata = () => pageMetadata("Blog");

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}

import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/portal-site";

export const generateMetadata = () => pageMetadata("Homes for sale");

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}

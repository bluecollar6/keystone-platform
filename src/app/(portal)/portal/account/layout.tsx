import { AuthenticatedContent } from "@/components/providers/authenticated-content";
import type { ReactNode } from "react";
export default function AccountLayout({ children }: { children: ReactNode }) {
  return <AuthenticatedContent>{children}</AuthenticatedContent>;
}

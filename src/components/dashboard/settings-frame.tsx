"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { DashboardPage } from "@/components/dashboard/page-shell";

/**
 * Settings in the page shell. "Settings" stays an h2 (each tab has its own h1); on a tab it is a small label over the
 * tab's large title, and on the overview, which has no h1 of its own, it stays large.
 */
export function SettingsFrame({ description, children }: { description: string; children: ReactNode }) {
  const onTab = usePathname() !== "/dashboard/settings";
  return (
    <DashboardPage title="Settings" titleAs="h2" titleSize={onTab ? "label" : "page"} description={description}>
      {children}
    </DashboardPage>
  );
}

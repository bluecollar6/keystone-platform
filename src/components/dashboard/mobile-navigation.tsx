"use client";

import { useRef } from "react";
import { Menu } from "lucide-react";
import { SidebarNav } from "./sidebar-nav";

export function MobileNavigation() {
  const menu = useRef<HTMLDetailsElement>(null);
  return (
    <details ref={menu} className="shrink-0 lg:hidden">
      <summary aria-label="Open navigation" className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-md text-primary hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden"><Menu className="h-5 w-5" /></summary>
      <div className="absolute inset-x-0 top-full max-h-[75dvh] overflow-y-auto border-b border-outline-variant bg-surface-container-low py-4" onClick={(event) => { if ((event.target as HTMLElement).closest("a") && menu.current) menu.current.open = false; }}>

        <SidebarNav />
      </div>
    </details>
  );
}

"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CORE_NAVIGATION, NAVIGATION_GROUPS, isNavigationActive } from "@/lib/navigation";
export function SidebarNav() {
  const pathname=usePathname();
  return <nav aria-label="Mobile navigation" className="space-y-4 px-4">
    {[{ label: "Workspace", links: CORE_NAVIGATION }, ...NAVIGATION_GROUPS].map((group) => <div key={group.label}>
      <p className="mb-1 px-3 text-xs font-medium text-muted-foreground">{group.label}</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">{group.links.map((item) => <Link key={item.href} href={item.href} aria-current={isNavigationActive(pathname,item.href)?"page":undefined} className="rounded-md px-3 py-2.5 text-sm text-foreground hover:bg-accent aria-[current=page]:bg-accent aria-[current=page]:font-semibold aria-[current=page]:text-primary">{item.label}</Link>)}</div>
    </div>)}
  </nav>;
}

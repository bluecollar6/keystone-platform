"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Calendar,
  FileText,
  CheckSquare,
  Megaphone,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard/contacts", label: "Contacts", icon: Users },
  { href: "/dashboard/showings", label: "Showings", icon: Calendar },
  { href: "/dashboard/transactions", label: "Transactions", icon: FileText },
  { href: "/dashboard/tasks", label: "Tasks", icon: CheckSquare },
  { href: "/dashboard/campaigns", label: "Marketing", icon: Megaphone },
];

export function SidebarNav() {
  const pathname = usePathname();

  return (
    <nav className="flex-1 flex flex-col gap-1 px-3" aria-label="Main navigation">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive =
          item.href === "/dashboard"
            ? pathname === "/dashboard"
            : pathname.startsWith(item.href);

        return (
          <Link
            key={item.href}
            href={item.href}
            className={`group flex items-center gap-4 rounded-2xl px-5 py-3 transition-all duration-200 ${
              isActive
                ? "border-r-4 border-primary-gold font-bold text-primary-gold"
                : "text-on-surface-variant hover:bg-surface-container hover:text-primary-gold"
            }`}
          >
            <Icon
              className="h-5 w-5"
              strokeWidth={isActive ? 2 : 1.5}
            />
            <span className="text-label-lg">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

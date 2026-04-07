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
  Mail,
  Newspaper,
  QrCode,
  Share2,
  UsersRound,
  FileImage,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: "Core",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/dashboard/contacts", label: "Contacts", icon: Users },
    ],
  },
  {
    title: "Sales",
    items: [
      { href: "/dashboard/showings", label: "Showings", icon: Calendar },
      { href: "/dashboard/transactions", label: "Transactions", icon: FileText },
      { href: "/dashboard/tasks", label: "Task Manager", icon: CheckSquare },
    ],
  },
  {
    title: "Marketing",
    items: [
      { href: "/dashboard/campaigns", label: "Campaigns", icon: Megaphone },
      { href: "/dashboard/templates", label: "Templates", icon: Mail },
      { href: "/dashboard/newsletters", label: "Newsletters", icon: Newspaper },
      { href: "/dashboard/qrcodes", label: "QR Codes", icon: QrCode },
      { href: "/dashboard/social", label: "Social", icon: Share2 },
      { href: "/dashboard/audiences", label: "Audiences", icon: UsersRound },
      { href: "/dashboard/flyers", label: "Flyers", icon: FileImage },
    ],
  },
];

export function SidebarNav() {
  const pathname = usePathname();

  return (
    <nav
      className="flex-1 flex flex-col gap-6 overflow-y-auto px-3 pb-4"
      aria-label="Main navigation"
    >
      {NAV_GROUPS.map((group) => (
        <div key={group.title}>
          {/* Section header */}
          <p className="mb-2 px-5 text-[10px] font-bold uppercase tracking-[0.15em] text-on-surface-variant/60">
            {group.title}
          </p>

          {/* Nav items */}
          <div className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === "/dashboard"
                  ? pathname === "/dashboard"
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`group flex items-center gap-4 rounded-2xl px-5 py-2.5 transition-all duration-200 ${
                    isActive
                      ? "border-r-4 border-primary-gold font-bold text-primary-gold"
                      : "text-on-surface-variant hover:bg-surface-container hover:text-primary-gold"
                  }`}
                >
                  <Icon
                    className="h-[18px] w-[18px]"
                    strokeWidth={isActive ? 2 : 1.5}
                  />
                  <span className="text-label-lg">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

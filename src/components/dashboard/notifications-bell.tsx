"use client";

import Link from "next/link";
import { Bell } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import { useAuthedQuery } from "@/hooks/use-authed-query";

/** The header bell: opens Notifications, with how many are unread ("99+" past 99) and no number at none. */
export function NotificationsBell() {
  const unread = useAuthedQuery(api.alerts.unreadCount, {}) as { count: number; more: boolean } | undefined;
  const shown = unread && unread.count > 0 ? (unread.more ? "99+" : String(unread.count)) : null;
  return (
    <Link
      href="/dashboard/alerts"
      aria-label={shown ? `Notifications, ${shown} unread` : "Notifications"}
      className="relative rounded-md p-2 text-cream/70 transition-colors hover:bg-white/10 hover:text-cream"
    >
      <Bell className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
      {shown ? (
        <span
          aria-hidden="true"
          className="absolute -right-0.5 -top-0.5 inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-gold-bright px-1 font-sans text-[10px] font-semibold tabular-nums leading-none text-forest"
        >
          {shown}
        </span>
      ) : null}
    </Link>
  );
}

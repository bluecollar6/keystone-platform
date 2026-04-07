"use client";

import Link from "next/link";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import {
  Bell,
  CheckCheck,
  X,
  Zap,
  Activity,
  Info,
  User,
} from "lucide-react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

const TYPE_CONFIG: Record<string, { label: string; style: string; icon: typeof Zap }> = {
  system: { label: "System", style: "bg-surface-container-highest text-on-surface-variant", icon: Info },
  activity: { label: "Activity", style: "bg-info-container text-info", icon: Activity },
  behavioral: { label: "Behavioral", style: "bg-tertiary-container text-on-tertiary-container", icon: Zap },
};

function formatRelative(ts: number): string {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

export default function AlertsPage() {
  const alerts = useAuthedQuery(api.alerts.list, { limit: 100 });
  const unreadCount = useAuthedQuery(api.alerts.unreadCount);
  const markAsRead = useMutation(api.alerts.markAsRead);
  const markAllAsRead = useMutation(api.alerts.markAllAsRead);
  const dismissAlert = useMutation(api.alerts.dismiss);

  return (
    <div className="mx-auto max-w-4xl space-y-10">
      {/* Header */}
      <div className="flex items-end justify-between">
        <div>
          <h2 className="font-heading text-5xl font-bold italic text-primary-gold">
            Alerts
            {unreadCount !== undefined && unreadCount > 0 && (
              <span className="ml-3 inline-flex h-8 min-w-8 items-center justify-center rounded-full bg-tertiary-container px-2 font-metric text-base font-bold text-on-tertiary-container align-middle">
                {unreadCount}
              </span>
            )}
          </h2>
          <p className="mt-1 text-on-surface-variant">
            Stay informed about lead activity and system updates.
          </p>
        </div>
        {unreadCount !== undefined && unreadCount > 0 && (
          <Button variant="ghost" onClick={() => markAllAsRead({})} className="rounded-full gap-2 text-sm text-primary-gold">
            <CheckCheck className="h-4 w-4" strokeWidth={1.5} /> Mark All Read
          </Button>
        )}
      </div>

      {/* Alert List */}
      <div className="space-y-3">
        {alerts === undefined && <p className="py-12 text-center text-on-surface-variant">Loading...</p>}

        {alerts?.length === 0 && (
          <div className="flex flex-col items-center py-20 text-center">
            <Bell className="h-12 w-12 text-on-surface-variant/30 mb-4" strokeWidth={1} />
            <h3 className="font-heading text-2xl font-bold text-primary-gold">All Clear</h3>
            <p className="mt-2 text-on-surface-variant">No alerts right now. Activity notifications will appear here.</p>
          </div>
        )}

        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        {alerts?.map((alert: any) => {
          const config = TYPE_CONFIG[alert.type] ?? TYPE_CONFIG.system;
          const Icon = config.icon;

          return (
            <div
              key={alert._id}
              className={`group flex items-start gap-4 rounded-xl px-6 py-5 transition-colors ${
                !alert.isRead
                  ? "bg-surface-container-lowest border border-primary-gold/20 shadow-soft"
                  : "bg-surface-container-low/50"
              }`}
            >
              {/* Icon */}
              <div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${config.style}`}>
                <Icon className="h-4 w-4" strokeWidth={1.5} />
              </div>

              {/* Content */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3">
                  <span className={`rounded-full px-3 py-0.5 text-[10px] font-bold uppercase tracking-widest ${config.style}`}>
                    {config.label}
                  </span>
                  <span className="text-label text-on-surface-variant">{formatRelative(alert.createdAt)}</span>
                  {!alert.isRead && <span className="h-2 w-2 rounded-full bg-primary-gold" />}
                </div>
                <p className="mt-2 text-sm leading-relaxed text-on-surface">{alert.message}</p>
                {alert.contactId && (
                  <Link href={`/dashboard/contacts/${alert.contactId}`} className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary-gold hover:underline">
                    <User className="h-3 w-3" strokeWidth={1.5} /> View Contact
                  </Link>
                )}
              </div>

              {/* Actions */}
              <div className="flex gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                {!alert.isRead && (
                  <Button size="sm" variant="ghost" onClick={() => markAsRead({ id: alert._id })} className="rounded-full p-2 text-primary-gold">
                    <CheckCheck className="h-4 w-4" strokeWidth={1.5} />
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => dismissAlert({ id: alert._id })} className="rounded-full p-2 text-on-surface-variant/40 hover:text-error">
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

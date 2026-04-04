"use client";

import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

const TYPE_LABELS: Record<string, string> = {
  system: "System",
  activity: "Activity",
  behavioral: "Behavioral",
};

const TYPE_COLORS: Record<string, string> = {
  system: "bg-gray-100 text-gray-800",
  activity: "bg-blue-100 text-blue-800",
  behavioral: "bg-orange-100 text-orange-800",
};

export default function AlertsPage() {
  const alerts = useAuthedQuery(api.alerts.list, { limit: 100 });
  const unreadCount = useAuthedQuery(api.alerts.unreadCount);
  const markAsRead = useMutation(api.alerts.markAsRead);
  const markAllAsRead = useMutation(api.alerts.markAllAsRead);
  const dismissAlert = useMutation(api.alerts.dismiss);

  const formatDate = (ts: number) => {
    const d = new Date(ts);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return "Just now";
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    return d.toLocaleDateString();
  };

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">
          Alerts
          {unreadCount !== undefined && unreadCount > 0 && (
            <Badge className="ml-2 bg-red-100 text-red-800 text-sm">
              {unreadCount}
            </Badge>
          )}
        </h1>
        {unreadCount !== undefined && unreadCount > 0 && (
          <Button variant="outline" size="sm" onClick={() => markAllAsRead({})}>
            Mark All as Read
          </Button>
        )}
      </div>

      <div className="mt-4 space-y-2">
        {alerts === undefined && (
          <p className="text-muted-foreground">Loading...</p>
        )}

        {alerts?.length === 0 && (
          <p className="py-8 text-center text-muted-foreground">
            No alerts yet. You will see notifications here when contacts show
            engagement activity.
          </p>
        )}

        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        {alerts?.map((alert: any) => (
          <Card
            key={alert._id}
            className={`p-4 transition-colors ${
              !alert.isRead ? "border-blue-200 bg-blue-50/30" : ""
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <Badge
                    className={`rounded ${TYPE_COLORS[alert.type] ?? ""}`}
                  >
                    {TYPE_LABELS[alert.type] ?? alert.type}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {formatDate(alert.createdAt)}
                  </span>
                  {!alert.isRead && (
                    <span className="h-2 w-2 rounded-full bg-blue-500" />
                  )}
                </div>
                <p className="mt-1 text-sm">{alert.message}</p>
                {alert.contactId && (
                  <a
                    href={`/dashboard/contacts/${alert.contactId}`}
                    className="mt-1 inline-block text-xs text-blue-600 hover:underline"
                  >
                    View Contact
                  </a>
                )}
              </div>
              <div className="flex gap-1">
                {!alert.isRead && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => markAsRead({ id: alert._id })}
                  >
                    Read
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => dismissAlert({ id: alert._id })}
                >
                  Dismiss
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

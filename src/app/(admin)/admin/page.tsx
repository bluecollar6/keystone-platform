"use client";

import { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { PLATFORM_NAME } from "@/lib/constants";

function StatCard({ label, value, detail }: { label: string; value: number; detail?: string }) {
  return (
    <div className="rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07]">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-2 font-display text-3xl tabular-nums text-primary">{value.toLocaleString()}</dd>
      {detail && <dd className="mt-1 text-xs text-muted-foreground">{detail}</dd>}
    </div>
  );
}

export default function AdminDashboard() {
  // The server is told the time: where a trial stands depends on it.
  const [now] = useState(() => Date.now());
  const stats = useQuery(api.adminApi.platformStats, { now });

  return (
    <div>
      <h1 className="text-2xl text-primary">{PLATFORM_NAME} overview</h1>
      {!stats ? (
        <p role="status" className="mt-4 text-sm text-muted-foreground">Loading…</p>
      ) : (
        <>
          <dl className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <StatCard label="Workspaces" value={stats.total} />
            <StatCard label="New in the last 30 days" value={stats.newIn30Days} />
            <StatCard label="On trial" value={stats.trial} />
            <StatCard label="Trial ended" value={stats.ended} detail="Never charged" />
            <StatCard label="Paying" value={stats.paying} detail="With a subscription" />
            <StatCard label="Canceled" value={stats.canceled} />
          </dl>
          {stats.other > 0 && (
            <p className="mt-6 max-w-2xl text-sm leading-6 text-muted-foreground">
              {stats.other === 1 ? "1 more workspace is" : `${stats.other.toLocaleString()} more workspaces are`} in none of these: a late payment, or
              marked active with no subscription.
            </p>
          )}
          {!stats.complete && (
            <p className="mt-6 max-w-2xl text-sm leading-6 text-muted-foreground">
              These counts are of the newest {stats.total.toLocaleString()} workspaces. There are more.
            </p>
          )}
        </>
      )}
    </div>
  );
}

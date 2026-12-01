"use client";

import { useQuery } from "convex/react";
import { api as _api } from "../../../../convex/_generated/api";
import { PLATFORM_NAME } from "@/lib/constants";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

function StatCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: string | number;
  detail?: string;
}) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {detail && (
        <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
      )}
    </div>
  );
}

export default function AdminDashboard() {
  const stats = useQuery(api.adminApi.platformStats);

  if (!stats) {
    return (
      <div>
        <h1 className="text-2xl font-semibold">{PLATFORM_NAME} Admin</h1>
        <p className="mt-4 text-muted-foreground">Loading platform stats...</p>
      </div>
    );
  }

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 0,
    }).format(amount);

  return (
    <div>
      <h1 className="text-2xl font-semibold">{PLATFORM_NAME} Admin</h1>
      <p className="mt-1 text-muted-foreground">Platform overview</p>

      {/* Subscriber Metrics */}
      <h2 className="mt-6 text-lg font-semibold">Subscriber Metrics</h2>
      <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Organizations"
          value={stats.totalOrgs}
          detail={`${stats.activeOrgs} active, ${stats.trialingOrgs} trialing`}
        />
        <StatCard
          label="MRR"
          value={formatCurrency(stats.mrr)}
          detail="Monthly recurring revenue (base prices)"
        />
        <StatCard
          label="By Tier"
          value={`${stats.soloCount} / ${stats.teamCount} / ${stats.brokerageCount}`}
          detail="Solo / Team / Brokerage"
        />
        <StatCard
          label="Past Due / Canceled"
          value={`${stats.pastDueOrgs} / ${stats.canceledOrgs}`}
          detail="Orgs needing attention"
        />
      </div>

      {/* Activity */}
      <h2 className="mt-6 text-lg font-semibold">Recent Activity (30 days)</h2>
      <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="New Signups" value={stats.recentSignups} />
        <StatCard label="Cancellations" value={stats.recentCancellations} />
        <StatCard label="Active Users" value={stats.activeUsers} />
        <StatCard
          label="System Errors (24h)"
          value={stats.recentErrors}
          detail="Alert-type system events"
        />
      </div>

      {/* Usage Totals */}
      <h2 className="mt-6 text-lg font-semibold">Platform Totals</h2>
      <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Contacts" value={stats.totalContacts.toLocaleString()} />
        <StatCard
          label="Listings"
          value={stats.totalListings.toLocaleString()}
          detail={`${stats.activeListings.toLocaleString()} active`}
        />
      </div>
    </div>
  );
}

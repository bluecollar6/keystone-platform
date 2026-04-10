"use client";

import Link from "next/link";
import {
  Building2,
  DollarSign,
  UserPlus,
  Sparkles,
  Award,
  Clock,
  Eye,
  Mail,
  MessageSquare,
  Search,
  Heart,
  Home,
  MousePointerClick,
  QrCode,
  CalendarCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { ActivationCard } from "@/components/dashboard/activation-card";
import { QRNotificationPrompt } from "@/components/dashboard/qr-notification-prompt";
import { api as _api } from "../../../../convex/_generated/api";
import type { LucideIcon } from "lucide-react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

/* ─── Types for dashboard stats ─── */
interface UpcomingShowing {
  _id: string;
  preferredDateTime: number;
  status: string;
  contactName: string;
  listingAddress: string;
}

interface HotLead {
  _id: string;
  name: string;
  score: number;
  source?: string;
  lastContactedAt?: number;
}

interface ActivityItem {
  _id: string;
  activityType: string;
  timestamp: number;
  contactName: string;
  contactId: string;
  metadata?: Record<string, unknown>;
}

/* ─── Activity type display config ─── */
const ACTIVITY_CONFIG: Record<
  string,
  { icon: LucideIcon; label: string; color: string }
> = {
  listing_view: {
    icon: Eye,
    label: "viewed a listing",
    color: "text-primary-gold",
  },
  search: {
    icon: Search,
    label: "ran a property search",
    color: "text-secondary-purple",
  },
  favorite: {
    icon: Heart,
    label: "saved a listing",
    color: "text-tertiary",
  },
  showing_request: {
    icon: CalendarCheck,
    label: "requested a showing",
    color: "text-primary-gold",
  },
  page_view: {
    icon: Home,
    label: "visited your site",
    color: "text-on-surface-variant",
  },
  email_open: {
    icon: Mail,
    label: "opened an email",
    color: "text-secondary-purple",
  },
  email_click: {
    icon: MousePointerClick,
    label: "clicked an email link",
    color: "text-tertiary",
  },
  open_house_visit: {
    icon: Building2,
    label: "visited an open house",
    color: "text-primary-gold",
  },
  qr_scan: {
    icon: QrCode,
    label: "scanned a QR code",
    color: "text-secondary-purple",
  },
};

/* ─── Helpers ─── */

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatCurrency(value: number): string {
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(0)}K`;
  return `$${value.toLocaleString()}`;
}

function formatShowingTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function formatShowingDate(timestamp: number): string {
  const date = new Date(timestamp);
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);

  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === tomorrow.toDateString()) return "Tomorrow";
  return date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function formatRelativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function getScoreLabel(score: number): { text: string; style: string } {
  if (score >= 80)
    return {
      text: "Urgent",
      style: "bg-error-container text-error",
    };
  if (score >= 50)
    return {
      text: "High",
      style: "bg-tertiary-container text-on-tertiary-container",
    };
  if (score >= 25)
    return {
      text: "Medium",
      style: "bg-primary-container text-on-primary-container",
    };
  return {
    text: "Low",
    style: "bg-surface-container-high text-on-surface-variant",
  };
}

/* ─── Loading skeleton ─── */

function StatSkeleton() {
  return (
    <div className="animate-pulse rounded-xl bg-surface-container-low p-8">
      <div className="h-3 w-24 rounded bg-surface-container-high" />
      <div className="mt-4 h-10 w-16 rounded bg-surface-container-high" />
    </div>
  );
}

function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="overflow-hidden rounded-xl bg-surface-container-lowest p-2 shadow-soft">
      <ul className="divide-y divide-surface-container-low">
        {Array.from({ length: rows }).map((_, i) => (
          <li key={i} className="flex animate-pulse items-center gap-4 p-6">
            <div className="h-12 w-12 rounded-lg bg-surface-container-high" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-32 rounded bg-surface-container-high" />
              <div className="h-3 w-24 rounded bg-surface-container-high" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ─── Page Component ─── */

export default function DashboardHome() {
  const greeting = getGreeting();

  // Calculate "today" boundaries in the user's local timezone
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date();
  todayEnd.setHours(23, 59, 59, 999);

  const stats = useAuthedQuery(api.dashboardStats.get, {
    todayStart: todayStart.getTime(),
    todayEnd: todayEnd.getTime(),
  });
  const org = useAuthedQuery(api.organizations.getCurrent);

  const STAT_CARDS = [
    {
      label: "Today's Showings",
      value: stats?.todayShowingsCount?.toString() ?? "—",
      icon: Clock,
      href: "/dashboard/showings",
    },
    {
      label: "Active Transactions",
      value: stats?.activeTransactionCount?.toString() ?? "—",
      icon: Building2,
      href: "/dashboard/transactions",
    },
    {
      label: "Pending Transactions",
      value: stats
        ? stats.pendingTransactionValue > 0
          ? formatCurrency(stats.pendingTransactionValue)
          : stats.pendingTransactionCount.toString()
        : "—",
      icon: DollarSign,
      href: "/dashboard/transactions",
    },
    {
      label: "New Leads (7d)",
      value: stats?.newLeadsCount?.toString() ?? "—",
      icon: UserPlus,
      href: "/dashboard/contacts",
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-12">
      {/* ─── Editorial Welcome ─── */}
      <section>
        <h2 className="font-heading text-5xl font-bold italic text-primary-gold">
          {greeting}, Agent.
        </h2>
        <p className="mt-1 text-on-surface-variant">
          Here is the heartbeat of your business today.
        </p>
      </section>

      {/* ─── Activation Card (first week) ─── */}
      {org && (
        <ActivationCard
          progress={org.onboardingProgress}
          orgCreatedAt={org.createdAt}
        />
      )}

      {/* ─── QR Notification Pre-Prompt ─── */}
      <QRNotificationPrompt />

      {/* ─── 4-Column Stat Cards ─── */}
      <section className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {stats === undefined
          ? Array.from({ length: 4 }).map((_, i) => <StatSkeleton key={i} />)
          : STAT_CARDS.map((stat) => {
              const Icon = stat.icon;
              return (
                <Link
                  key={stat.label}
                  href={stat.href}
                  className="group block rounded-xl border-b-2 border-transparent bg-surface-container-low p-8 shadow-soft transition-all duration-300 hover:border-primary-gold hover:bg-surface-container-highest"
                >
                  <p className="text-label text-on-surface-variant">
                    {stat.label}
                  </p>
                  <div className="mt-4 flex items-baseline gap-2">
                    <span className="font-metric text-5xl text-primary-container">
                      {stat.value}
                    </span>
                    <Icon
                      className="h-5 w-5 text-primary-gold opacity-0 transition-opacity group-hover:opacity-100"
                      strokeWidth={1.5}
                    />
                  </div>
                </Link>
              );
            })}
      </section>

      {/* ─── Two-Column Detail ─── */}
      <section className="grid grid-cols-1 gap-12 lg:grid-cols-2">
        {/* Upcoming Showings */}
        <div className="space-y-6">
          <div className="flex items-end justify-between">
            <h3 className="font-heading text-2xl font-bold text-on-surface">
              Upcoming Showings
            </h3>
            <Link
              href="/dashboard/showings"
              className="font-heading text-sm italic text-primary-gold hover:underline"
            >
              View All
            </Link>
          </div>

          {stats === undefined ? (
            <ListSkeleton />
          ) : stats.upcomingShowings.length === 0 ? (
            <div className="flex flex-col items-center rounded-xl bg-surface-container-lowest py-16 text-center shadow-soft">
              <Clock
                className="h-10 w-10 text-on-surface-variant/40"
                strokeWidth={1.5}
              />
              <p className="mt-3 font-heading text-lg font-bold text-on-surface">
                No upcoming showings
              </p>
              <p className="mt-1 text-sm text-on-surface-variant">
                Schedule showings from the{" "}
                <Link
                  href="/dashboard/showings"
                  className="text-primary-gold hover:underline"
                >
                  Showings page
                </Link>
                .
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl bg-surface-container-lowest p-2 shadow-soft">
              <ul className="divide-y divide-surface-container-low">
                {stats.upcomingShowings.map((showing: UpcomingShowing) => (
                  <li
                    key={showing._id}
                    className="flex items-center justify-between rounded-lg p-6 transition-colors hover:bg-surface-container-low"
                  >
                    <div className="flex items-center gap-4">
                      <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-surface-container-high">
                        <Building2
                          className="h-6 w-6 text-on-surface-variant"
                          strokeWidth={1.5}
                        />
                      </div>
                      <div>
                        <p className="font-semibold text-on-surface">
                          {showing.listingAddress}
                        </p>
                        <p className="text-sm text-on-surface-variant">
                          Client: {showing.contactName}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-heading font-bold text-primary-gold">
                        {formatShowingTime(showing.preferredDateTime)}
                      </p>
                      <p className="text-label text-on-surface-variant/60">
                        {formatShowingDate(showing.preferredDateTime)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Hot Leads */}
        <div className="space-y-6">
          <div className="flex items-end justify-between">
            <h3 className="font-heading text-2xl font-bold text-on-surface">
              Hot Leads
            </h3>
            <Link
              href="/dashboard/contacts"
              className="font-heading text-sm italic text-primary-gold hover:underline"
            >
              View All
            </Link>
          </div>

          {stats === undefined ? (
            <ListSkeleton rows={4} />
          ) : stats.hotLeads.length === 0 ? (
            <div className="flex flex-col items-center rounded-xl bg-surface-container-lowest py-16 text-center shadow-soft">
              <UserPlus
                className="h-10 w-10 text-on-surface-variant/40"
                strokeWidth={1.5}
              />
              <p className="mt-3 font-heading text-lg font-bold text-on-surface">
                No hot leads yet
              </p>
              <p className="mt-1 text-sm text-on-surface-variant">
                Leads with behavioral scores will appear here as contacts
                engage.
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-soft">
              <ul className="divide-y divide-surface-container-low">
                {stats.hotLeads.map((lead: HotLead) => {
                  const score = getScoreLabel(lead.score);
                  return (
                    <li key={lead._id}>
                      <Link
                        href={`/dashboard/contacts/${lead._id}`}
                        className="flex items-center gap-4 px-6 py-5 transition-colors hover:bg-surface-container-low"
                      >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary-container text-xs font-bold text-secondary-purple">
                          {getInitials(lead.name)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-on-surface">
                            {lead.name}
                          </p>
                          {lead.source && (
                            <p className="text-xs capitalize text-on-surface-variant">
                              {lead.source}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-3">
                          <span
                            className={`rounded-full px-3 py-1 text-xs font-bold ${score.style}`}
                          >
                            {score.text}
                          </span>
                          <span className="font-metric text-lg font-bold text-primary-gold">
                            {lead.score}
                          </span>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </section>

      {/* ─── Bento Highlight Section ─── */}
      <section className="grid grid-cols-1 gap-8 md:grid-cols-3">
        {/* Market Insight — spans 2 columns */}
        <div className="relative flex min-h-[320px] flex-col justify-end overflow-hidden rounded-xl bg-secondary p-10 text-on-primary md:col-span-2">
          <div
            className="absolute inset-0 opacity-10"
            style={{
              backgroundImage:
                "radial-gradient(circle at 20% 80%, rgba(255,255,255,0.3) 0%, transparent 50%), radial-gradient(circle at 80% 20%, rgba(255,255,255,0.2) 0%, transparent 50%)",
            }}
          />
          <div className="relative z-10">
            <h4 className="font-heading text-4xl font-bold">Market Insight</h4>
            <p className="mt-2 max-w-md opacity-90">
              {stats && stats.activeTransactionCount > 0
                ? `You have ${stats.activeTransactionCount} active transaction${stats.activeTransactionCount !== 1 ? "s" : ""} and ${stats.pendingTransactionCount} pending. ${stats.newLeadsCount > 0 ? `${stats.newLeadsCount} new lead${stats.newLeadsCount !== 1 ? "s" : ""} came in this week.` : "Focus on driving new leads this week."}`
                : "Add your first transaction and start tracking your pipeline here."}
            </p>
            <Button
              type="button"
              variant="ghost"
              className="mt-6 flex items-center gap-2 rounded-full bg-surface-container-lowest px-8 py-3 font-bold text-secondary-purple transition-transform hover:scale-105"
            >
              Generate Report
              <Sparkles className="h-4 w-4" strokeWidth={2} />
            </Button>
          </div>
        </div>

        {/* Achievement Card */}
        <div className="flex flex-col items-start justify-between rounded-xl bg-primary p-10 text-on-primary">
          <Award className="h-12 w-12" strokeWidth={1.5} />
          <div className="mt-auto">
            <p className="text-label opacity-70">Pipeline Health</p>
            <h4 className="mt-2 font-heading text-3xl font-bold">
              {stats
                ? stats.pendingTransactionCount > 0
                  ? `${stats.pendingTransactionCount} Pending`
                  : "Get Started"
                : "—"}
            </h4>
            {stats && stats.pendingTransactionValue > 0 && (
              <p className="mt-1 text-sm opacity-70">
                {formatCurrency(stats.pendingTransactionValue)} in pipeline
              </p>
            )}
            <div className="mt-4 h-1 w-full rounded-full bg-white/20">
              <div
                className="h-full rounded-full bg-primary-container transition-all duration-500"
                style={{
                  width: stats
                    ? `${Math.min(
                        ((stats.pendingTransactionCount +
                          stats.activeTransactionCount) /
                          10) *
                          100,
                        100
                      )}%`
                    : "0%",
                }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* ─── Recent Activity Feed ─── */}
      <section className="space-y-6">
        <div className="flex items-end justify-between">
          <h3 className="font-heading text-2xl font-bold text-on-surface">
            Recent Activity
          </h3>
          <Link
            href="/dashboard/alerts"
            className="font-heading text-sm italic text-primary-gold hover:underline"
          >
            View All
          </Link>
        </div>

        {stats === undefined ? (
          <ListSkeleton rows={4} />
        ) : stats.recentActivity.length === 0 ? (
          <div className="flex flex-col items-center rounded-xl bg-surface-container-lowest py-16 text-center shadow-soft">
            <MessageSquare
              className="h-10 w-10 text-on-surface-variant/40"
              strokeWidth={1.5}
            />
            <p className="mt-3 font-heading text-lg font-bold text-on-surface">
              No recent activity
            </p>
            <p className="mt-1 text-sm text-on-surface-variant">
              Activity from your contacts will appear here as they engage with
              your portal.
            </p>
          </div>
        ) : (
          <div className="rounded-xl bg-surface-container-lowest p-2 shadow-soft">
            <ul className="divide-y divide-surface-container-low">
              {stats.recentActivity.map((item: ActivityItem) => {
                const config = ACTIVITY_CONFIG[item.activityType] ?? {
                  icon: Eye,
                  label: item.activityType.replace(/_/g, " "),
                  color: "text-on-surface-variant",
                };
                const Icon = config.icon;
                const meta = item.metadata;
                const rawDetail =
                  meta?.address ?? meta?.listingAddress ?? meta?.query ?? "";
                const detail = typeof rawDetail === "string" ? rawDetail : "";

                return (
                  <li
                    key={item._id}
                    className="flex items-center gap-4 rounded-lg px-6 py-4 transition-colors hover:bg-surface-container-low"
                  >
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-full bg-surface-container-high ${config.color}`}
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.5} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-on-surface">
                        <Link
                          href={`/dashboard/contacts/${item.contactId}`}
                          className="font-medium text-primary-gold hover:underline"
                        >
                          {item.contactName}
                        </Link>{" "}
                        {config.label}
                        {detail ? (
                          <span className="text-on-surface-variant">
                            {" "}
                            — {detail}
                          </span>
                        ) : null}
                      </p>
                    </div>
                    <span className="shrink-0 text-label text-on-surface-variant/60">
                      {formatRelativeTime(item.timestamp)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}

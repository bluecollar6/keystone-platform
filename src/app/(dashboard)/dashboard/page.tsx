"use client";
import { developmentFeaturesEnabled } from "@/lib/feature-readiness";
import { TestWorkspaceHome } from "@/components/dashboard/test-workspace-home";

import Link from "next/link";
import {
  Building2,
  DollarSign,
  UserPlus,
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
    color: "text-primary",
  },
  search: {
    icon: Search,
    label: "ran a property search",
    color: "text-primary",
  },
  favorite: {
    icon: Heart,
    label: "saved a listing",
    color: "text-gold-deep",
  },
  showing_request: {
    icon: CalendarCheck,
    label: "requested a showing",
    color: "text-primary",
  },
  page_view: {
    icon: Home,
    label: "visited your site",
    color: "text-muted-foreground",
  },
  email_open: {
    icon: Mail,
    label: "opened an email",
    color: "text-primary",
  },
  email_click: {
    icon: MousePointerClick,
    label: "clicked an email link",
    color: "text-gold-deep",
  },
  open_house_visit: {
    icon: Building2,
    label: "visited an open house",
    color: "text-primary",
  },
  qr_scan: {
    icon: QrCode,
    label: "scanned a QR code",
    color: "text-primary",
  },
  open_house_paper_sign_in: { icon: Building2, label: "came to the open house (paper sign-in)", color: "text-primary" },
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
      style: "bg-warning-container text-warning",
    };
  if (score >= 25)
    return {
      text: "Medium",
      style: "bg-info-container text-info",
    };
  return {
    text: "Low",
    style: "bg-muted text-muted-foreground",
  };
}

/* ─── Loading skeleton ─── */

function StatSkeleton() {
  return (
    <div className="animate-pulse rounded-xl bg-card p-6 shadow-soft ring-1 ring-foreground/[0.07]">
      <div className="h-3 w-24 rounded bg-muted" />
      <div className="mt-5 h-10 w-16 rounded bg-muted" />
    </div>
  );
}

function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div>
      <ul className="divide-y divide-border border-b">
        {Array.from({ length: rows }).map((_, i) => (
          <li key={i} className="flex animate-pulse items-center gap-4 py-5">
            <div className="h-10 w-10 rounded-full bg-muted" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-32 rounded bg-muted" />
              <div className="h-3 w-24 rounded bg-muted" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ─── Page Component ─── */

function FullDashboardPage() {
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
  const me = useAuthedQuery(api.users.getCurrent) as
    | { name?: string }
    | null
    | undefined;
  const firstName = (me?.name ?? "").trim().split(/\s+/)[0];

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
      value: stats
        ? `${stats.newLeadsCount.toLocaleString("en-US")}${stats.newLeadsMore ? "+" : ""}`
        : "—",
      icon: UserPlus,
      href: "/dashboard/contacts",
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-10 sm:space-y-14">
      {/* ─── Editorial Welcome ─── */}
      <section className="border-b pb-8 sm:pb-10">
        <p className="eyebrow" aria-hidden="true">
          At a glance
        </p>
        <h1 className="mt-3 text-display-lg">
          {greeting}{firstName ? `, ${firstName}` : ""}.
        </h1>
        <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
          Your upcoming appointments, transactions, and recent activity.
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
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-4">
        {stats === undefined
          ? Array.from({ length: 4 }).map((_, i) => <StatSkeleton key={i} />)
          : STAT_CARDS.map((stat) => {
              const Icon = stat.icon;
              return (
                <Link
                  key={stat.label}
                  href={stat.href}
                  className="group block rounded-xl bg-card p-6 shadow-soft ring-1 ring-foreground/[0.07] transition-shadow hover:ring-gold/50"
                >
                  <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                    {stat.label}
                  </p>
                  <div className="mt-5 flex items-baseline justify-between gap-2">
                    <span className="font-display text-4xl leading-none tabular-nums text-foreground">
                      {stat.value}
                    </span>
                    <Icon
                      className="h-5 w-5 text-gold-deep opacity-0 transition-opacity group-hover:opacity-100"
                      strokeWidth={1.5}
                    />
                  </div>
                </Link>
              );
            })}
      </section>

      {/* ─── Two-Column Detail ─── */}
      <section className="grid grid-cols-1 gap-x-16 gap-y-12 lg:grid-cols-2">
        {/* Upcoming Showings */}
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-4 border-b pb-4">
            <h3 className="text-xl">
              Upcoming Showings
            </h3>
            <Link
              href="/dashboard/showings"
              className="text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              View All
            </Link>
          </div>

          {stats === undefined ? (
            <ListSkeleton />
          ) : stats.upcomingShowings.length === 0 ? (
            <div className="flex flex-col items-center border-b px-4 py-14 text-center">
              <span
                aria-hidden="true"
                className="flex h-14 w-14 items-center justify-center rounded-full bg-gold-wash text-gold-deep"
              >
                <Clock className="h-6 w-6" strokeWidth={1.25} />
              </span>
              <p className="mt-6 font-display text-xl text-foreground">
                No upcoming showings
              </p>
              <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
                Schedule showings from the{" "}
                <Link
                  href="/dashboard/showings"
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  Showings page
                </Link>
                .
              </p>
            </div>
          ) : (
            <div>
              <ul className="divide-y divide-border border-b">
                {stats.upcomingShowings.map((showing: UpcomingShowing) => (
                  <li
                    key={showing._id}
                    className="flex flex-wrap items-center justify-between gap-3 py-5"
                  >
                    <div className="flex items-center gap-4">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gold-wash">
                        <Building2
                          className="h-4 w-4 text-gold-deep"
                          strokeWidth={1.5}
                        />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          {showing.listingAddress}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Client: {showing.contactName}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-display text-lg tabular-nums text-foreground">
                        {formatShowingTime(showing.preferredDateTime)}
                      </p>
                      <p className="text-xs text-muted-foreground">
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
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-4 border-b pb-4">
            <h3 className="text-xl">
              Hot Leads
            </h3>
            <Link
              href="/dashboard/contacts"
              className="text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              View All
            </Link>
          </div>

          {stats === undefined ? (
            <ListSkeleton rows={4} />
          ) : stats.hotLeads.length === 0 ? (
            <div className="flex flex-col items-center border-b px-4 py-14 text-center">
              <span
                aria-hidden="true"
                className="flex h-14 w-14 items-center justify-center rounded-full bg-gold-wash text-gold-deep"
              >
                <UserPlus className="h-6 w-6" strokeWidth={1.25} />
              </span>
              <p className="mt-6 font-display text-xl text-foreground">
                No hot leads yet
              </p>
              <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
                Leads with behavioral scores will appear here as contacts
                engage.
              </p>
            </div>
          ) : (
            <div>
              <ul className="divide-y divide-border border-b">
                {stats.hotLeads.map((lead: HotLead) => {
                  const score = getScoreLabel(lead.score);
                  return (
                    <li key={lead._id}>
                      <Link
                        href={`/dashboard/contacts/${lead._id}`}
                        className="-mx-3 flex items-center gap-4 rounded-lg px-3 py-5 transition-colors hover:bg-accent/60"
                      >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-medium tracking-wide text-primary">
                          {getInitials(lead.name)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-foreground">
                            {lead.name}
                          </p>
                          {lead.source && (
                            <p className="mt-1 text-xs capitalize text-muted-foreground">
                              {lead.source}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-3">
                          <span
                            className={`inline-flex h-5 items-center rounded-3xl px-2.5 text-[0.6875rem] font-medium ${score.style}`}
                          >
                            {score.text}
                          </span>
                          <span className="w-8 text-right font-display text-xl tabular-nums text-gold-deep">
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

      {/* ─── Recent Activity Feed ─── */}
      <section>
        <div className="flex flex-wrap items-baseline justify-between gap-4 border-b pb-4">
          <h3 className="text-xl">
            Recent Activity
          </h3>
          <Link
            href="/dashboard/alerts"
            className="text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            View All
          </Link>
        </div>

        {stats === undefined ? (
          <ListSkeleton rows={4} />
        ) : stats.recentActivity.length === 0 ? (
          <div className="flex flex-col items-center border-b px-4 py-14 text-center">
            <span
              aria-hidden="true"
              className="flex h-14 w-14 items-center justify-center rounded-full bg-gold-wash text-gold-deep"
            >
              <MessageSquare className="h-6 w-6" strokeWidth={1.25} />
            </span>
            <p className="mt-6 font-display text-xl text-foreground">
              No recent activity
            </p>
            <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
              Activity from your contacts will appear here as they engage with
              your portal.
            </p>
          </div>
        ) : (
          <div>
            <ul className="divide-y divide-border border-b">
              {stats.recentActivity.map((item: ActivityItem) => {
                const config = ACTIVITY_CONFIG[item.activityType] ?? {
                  icon: Eye,
                  label: item.activityType.replace(/_/g, " "),
                  color: "text-muted-foreground",
                };
                const Icon = config.icon;
                const meta = item.metadata;
                const rawDetail =
                  meta?.address ?? meta?.listingAddress ?? meta?.query ?? "";
                const detail = typeof rawDetail === "string" ? rawDetail : "";

                return (
                  <li
                    key={item._id}
                    className="flex items-center gap-4 py-4"
                  >
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted ${config.color}`}
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.5} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm leading-6 text-foreground">
                        <Link
                          href={`/dashboard/contacts/${item.contactId}`}
                          className="font-medium text-primary underline-offset-4 hover:underline"
                        >
                          {item.contactName}
                        </Link>{" "}
                        {config.label}
                        {detail ? (
                          <span className="text-muted-foreground">
                            {" "}
                            — {detail}
                          </span>
                        ) : null}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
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

export default function DashboardPage() {
  return developmentFeaturesEnabled ? (
    <FullDashboardPage />
  ) : (
    <TestWorkspaceHome />
  );
}

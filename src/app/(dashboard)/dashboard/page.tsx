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
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";

/* ─── Mock data (will be replaced with Convex queries) ─── */

const STATS = [
  { label: "Today's Showings", value: "4", icon: Clock, href: "/dashboard/showings" },
  { label: "Active Listings", value: "12", icon: Building2, href: "/dashboard/transactions" },
  { label: "Pending Transactions", value: "$1.2M", icon: DollarSign, href: "/dashboard/transactions" },
  { label: "New Leads", value: "8", icon: UserPlus, href: "/dashboard/contacts" },
];

const SHOWINGS = [
  {
    address: "124 Willow Lane",
    client: "Eleanor Vance",
    time: "10:30 AM",
    status: "In 2 hours",
  },
  {
    address: "882 Ridge Crest Drive",
    client: "Julian Thorne",
    time: "01:15 PM",
    status: "Scheduled",
  },
  {
    address: "The Skyline Penthouse",
    client: "Sarah Jenkins",
    time: "04:00 PM",
    status: "Confirmed",
  },
];

const HOT_LEADS = [
  {
    initials: "SM",
    name: "Sophia Moretti",
    interest: "High",
    interestColor: "bg-tertiary-container text-on-tertiary-container",
    activity: "Saved 'Ridge Crest'",
    avatarBg: "bg-secondary-container text-secondary-purple",
  },
  {
    initials: "DG",
    name: "David Goggins",
    interest: "Urgent",
    interestColor: "bg-primary-container text-on-primary-container",
    activity: "Requested Tour",
    avatarBg: "bg-primary-fixed text-primary-gold",
  },
  {
    initials: "EL",
    name: "Elena Lopez",
    interest: "Medium",
    interestColor: "bg-surface-container-high text-on-surface-variant",
    activity: "Viewed 3 properties",
    avatarBg: "bg-surface-container-highest text-on-surface-variant",
  },
  {
    initials: "RK",
    name: "Robert King",
    interest: "High",
    interestColor: "bg-tertiary-container text-on-tertiary-container",
    activity: "Replied to Email",
    avatarBg: "bg-tertiary-fixed text-tertiary",
  },
];

const RECENT_ACTIVITY = [
  { icon: Eye, text: "Sophia Moretti viewed 882 Ridge Crest", time: "12 min ago", color: "text-primary-gold" },
  { icon: Mail, text: "Email delivered to Julian Thorne", time: "1 hour ago", color: "text-secondary-purple" },
  { icon: UserPlus, text: "New lead: Marcus Webb via portal", time: "2 hours ago", color: "text-tertiary" },
  { icon: MessageSquare, text: "SMS reply from Eleanor Vance", time: "3 hours ago", color: "text-primary-gold" },
];

/* ─── Greeting helper ─── */
function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/* ─── Page Component ─── */

export default function DashboardHome() {
  const greeting = getGreeting();

  return (
    <div className="mx-auto max-w-7xl space-y-12">
      {/* ─── Editorial Welcome ─── */}
      <section>
        <h2 className="font-heading text-3xl font-bold italic text-primary-gold">
          {greeting}, Agent.
        </h2>
        <p className="mt-1 text-on-surface-variant">
          Here is the heartbeat of your business today.
        </p>
      </section>

      {/* ─── 4-Column Stat Cards ─── */}
      <section className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {STATS.map((stat) => {
          const Icon = stat.icon;
          return (
            <Link
              key={stat.label}
              href={stat.href}
              className="group block rounded-xl border-b-2 border-transparent bg-surface-container-low p-8 shadow-soft transition-all duration-300 hover:border-primary-gold hover:bg-surface-container-highest"
            >
              <p className="text-label text-on-surface-variant">{stat.label}</p>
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

          <div className="overflow-hidden rounded-xl bg-surface-container-lowest p-2 shadow-soft">
            <ul className="divide-y divide-surface-container-low">
              {SHOWINGS.map((showing) => (
                <li
                  key={showing.address}
                  className="flex items-center justify-between rounded-lg p-6 transition-colors hover:bg-surface-container-low"
                >
                  <div className="flex items-center gap-4">
                    {/* Property thumbnail placeholder */}
                    <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-surface-container-high">
                      <Building2
                        className="h-6 w-6 text-on-surface-variant"
                        strokeWidth={1.5}
                      />
                    </div>
                    <div>
                      <p className="font-semibold text-on-surface">
                        {showing.address}
                      </p>
                      <p className="text-sm text-on-surface-variant">
                        Client: {showing.client}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="font-heading font-bold text-primary-gold">
                      {showing.time}
                    </p>
                    <p className="text-label text-on-surface-variant/60">
                      {showing.status}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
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

          <div className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-soft">
            <Table className="w-full text-left">
              <TableHeader>
                <TableRow className="bg-surface-container-low">
                  <TableHead className="px-6 py-4 text-label text-on-surface-variant font-medium">
                    Lead Name
                  </TableHead>
                  <TableHead className="px-6 py-4 text-label text-on-surface-variant font-medium">
                    Interest
                  </TableHead>
                  <TableHead className="px-6 py-4 text-label text-on-surface-variant font-medium">
                    Activity
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-surface-container-low">
                {HOT_LEADS.map((lead) => (
                  <TableRow
                    key={lead.name}
                    className="transition-colors hover:bg-surface-container-low"
                  >
                    <TableCell className="px-6 py-5">
                      <div className="flex items-center gap-3">
                        <div
                          className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${lead.avatarBg}`}
                        >
                          {lead.initials}
                        </div>
                        <span className="font-medium text-on-surface">
                          {lead.name}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="px-6 py-5">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold ${lead.interestColor}`}
                      >
                        {lead.interest}
                      </span>
                    </TableCell>
                    <TableCell className="px-6 py-5 text-sm text-on-surface-variant">
                      {lead.activity}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      </section>

      {/* ─── Bento Highlight Section ─── */}
      <section className="grid grid-cols-1 gap-8 md:grid-cols-3">
        {/* Market Insight — spans 2 columns */}
        <div className="relative flex min-h-[320px] flex-col justify-end overflow-hidden rounded-xl bg-secondary p-10 text-on-primary md:col-span-2">
          {/* Background pattern */}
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
              Demand for 4-bedroom family homes in your area has risen by 12%
              this month. Time to reach out to your passive sellers.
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
            <p className="text-label opacity-70">Quarterly Progress</p>
            <h4 className="mt-2 font-heading text-3xl font-bold">
              Top 5% Agent
            </h4>
            <div className="mt-4 h-1 w-full rounded-full bg-white/20">
              <div className="h-full w-[85%] rounded-full bg-primary-container" />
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

        <div className="rounded-xl bg-surface-container-lowest p-2 shadow-soft">
          <ul className="divide-y divide-surface-container-low">
            {RECENT_ACTIVITY.map((item, i) => {
              const Icon = item.icon;
              return (
                <li
                  key={i}
                  className="flex items-center gap-4 rounded-lg px-6 py-4 transition-colors hover:bg-surface-container-low"
                >
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-full bg-surface-container-high ${item.color}`}
                  >
                    <Icon className="h-4 w-4" strokeWidth={1.5} />
                  </div>
                  <p className="flex-1 text-sm text-on-surface">{item.text}</p>
                  <span className="text-label text-on-surface-variant/60">
                    {item.time}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </section>
    </div>
  );
}

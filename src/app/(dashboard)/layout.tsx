import Link from "next/link";
import { PLATFORM_NAME } from "@/lib/constants";
import { OrganizationSwitcher, UserButton } from "@clerk/nextjs";
import { Input } from "@/components/ui/input";
import {
  Bell,
  Settings,
  Search,
  Plus,
  Home,
} from "lucide-react";
import { SidebarNav } from "@/components/dashboard/sidebar-nav";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen bg-surface">
      {/* ─── Sidebar ─── */}
      <aside className="fixed left-0 top-0 z-40 flex h-screen w-64 flex-col overflow-hidden rounded-r-[3rem] bg-surface-container-low shadow-[32px_0_64px_rgba(82,69,52,0.06)]">
        {/* Logo */}
        <div className="px-8 pb-6 pt-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full gold-leaf-gradient text-on-primary">
              <Home className="h-5 w-5" strokeWidth={2} />
            </div>
            <div>
              <h1 className="font-heading text-xl font-bold text-primary-gold">
                {PLATFORM_NAME}
              </h1>
              <p className="text-label text-on-surface-variant">
                Agent Suite
              </p>
            </div>
          </div>
        </div>

        {/* Org Switcher */}
        <div className="px-6 pb-6">
          <OrganizationSwitcher
            afterSelectOrganizationUrl="/dashboard"
            appearance={{
              elements: {
                rootBox: "w-full",
                organizationSwitcherTrigger:
                  "w-full rounded-xl bg-surface-container px-3 py-2 text-sm text-on-surface border border-outline-variant hover:bg-surface-container-high transition-colors",
              },
            }}
          />
        </div>

        {/* Primary Nav — client component for active state */}
        <SidebarNav />

        {/* CTA Button */}
        <div className="px-6 pb-8">
          <Link
            href="/dashboard/contacts?new=true"
            className="flex w-full items-center justify-center gap-2 rounded-full gold-leaf-gradient px-6 py-4 font-semibold text-on-primary shadow-lg transition-transform active:scale-95"
          >
            <Plus className="h-5 w-5" strokeWidth={2} />
            <span>New Contact</span>
          </Link>
        </div>
      </aside>

      {/* ─── Main Area ─── */}
      <div className="ml-64 flex flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between bg-surface/80 px-8 py-4 backdrop-blur-md">
          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant" strokeWidth={1.5} />
            <Input
              type="text"
              placeholder="Search contacts, properties, or leads..."
              className="w-80 rounded-full border-none bg-surface-container-low py-2.5 pl-10 pr-6 text-on-surface placeholder:text-on-surface-variant/60 focus:ring-2 focus:ring-primary-gold"
            />
          </div>

          {/* Right actions */}
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard/alerts"
              className="rounded-full p-2.5 text-primary-gold transition-colors hover:bg-surface-container-highest"
              aria-label="Notifications"
            >
              <Bell className="h-5 w-5" strokeWidth={1.5} />
            </Link>
            <Link
              href="/dashboard/settings"
              className="rounded-full p-2.5 text-primary-gold transition-colors hover:bg-surface-container-highest"
              aria-label="Settings"
            >
              <Settings className="h-5 w-5" strokeWidth={1.5} />
            </Link>
            <div className="ml-1">
              <UserButton
                appearance={{
                  elements: {
                    avatarBox: "h-10 w-10 ring-2 ring-primary-container rounded-full",
                  },
                }}
              />
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main id="main-content" className="flex-1 p-8">
          {children}
        </main>
      </div>
    </div>
  );
}

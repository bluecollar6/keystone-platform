import { PLATFORM_NAME } from "@/lib/constants";
import { OrganizationSwitcher, UserButton } from "@clerk/nextjs";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen">
      <aside className="w-64 border-r bg-muted/40 p-6">
        <span className="text-lg font-bold">{PLATFORM_NAME}</span>
        <div className="mt-4">
          <OrganizationSwitcher afterSelectOrganizationUrl="/dashboard" />
        </div>
        <nav className="mt-8 flex flex-col gap-2 text-sm">
          <a href="/dashboard" className="hover:underline">
            Dashboard
          </a>
          <a href="/dashboard/contacts" className="hover:underline">
            Contacts
          </a>
          <a href="/dashboard/showings" className="hover:underline">
            Showings
          </a>
          <a href="/dashboard/transactions" className="hover:underline">
            Transactions
          </a>
          <a href="/dashboard/tasks" className="hover:underline">
            Tasks
          </a>
          <a href="/dashboard/campaigns" className="hover:underline">
            Marketing
          </a>
          <a href="/dashboard/alerts" className="hover:underline">
            Alerts
          </a>
          <a href="/dashboard/settings" className="hover:underline">
            Settings
          </a>
        </nav>
        <div className="mt-auto pt-6">
          <UserButton />
        </div>
      </aside>
      <main className="flex-1 p-6">{children}</main>
    </div>
  );
}

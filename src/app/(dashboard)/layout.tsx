import Link from "next/link";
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
          <Link href="/dashboard" className="hover:underline">
            Dashboard
          </Link>
          <Link href="/dashboard/contacts" className="hover:underline">
            Contacts
          </Link>
          <Link href="/dashboard/showings" className="hover:underline">
            Showings
          </Link>
          <Link href="/dashboard/transactions" className="hover:underline">
            Transactions
          </Link>
          <Link href="/dashboard/tasks" className="hover:underline">
            Tasks
          </Link>
          <Link href="/dashboard/campaigns" className="hover:underline">
            Marketing
          </Link>
          <Link href="/dashboard/alerts" className="hover:underline">
            Alerts
          </Link>
          <Link href="/dashboard/settings" className="hover:underline">
            Settings
          </Link>
        </nav>
        <div className="mt-auto pt-6">
          <UserButton />
        </div>
      </aside>
      <main className="flex-1 p-6">{children}</main>
    </div>
  );
}

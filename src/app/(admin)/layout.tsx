import Link from "next/link";
import { PLATFORM_NAME } from "@/lib/constants";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen">
      <aside className="w-64 border-r bg-muted/40 p-6">
        <span className="text-lg font-bold">{PLATFORM_NAME} Admin</span>
        <nav className="mt-8 flex flex-col gap-2 text-sm">
          <Link href="/admin" className="hover:underline">
            Overview
          </Link>
          <Link href="/admin/organizations" className="hover:underline">
            Organizations
          </Link>
          <Link href="/admin/billing" className="hover:underline">
            Billing
          </Link>
          <Link href="/admin/mls" className="hover:underline">
            MLS Connections
          </Link>
          <Link href="/admin/feature-flags" className="hover:underline">
            Feature Flags
          </Link>
        </nav>
      </aside>
      <main className="flex-1 p-6">{children}</main>
    </div>
  );
}

import Link from "next/link";
import { PLATFORM_NAME } from "@/lib/constants";

export default function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b px-6 py-4">
        <nav className="mx-auto flex max-w-7xl items-center justify-between">
          <span className="text-lg font-bold">{PLATFORM_NAME} Portal</span>
          <div className="flex gap-4 text-sm">
            <Link href="/portal/search" className="hover:underline">
              Search
            </Link>
            <Link href="/portal/account/favorites" className="hover:underline">
              Favorites
            </Link>
            <Link href="/portal/account" className="hover:underline">
              Account
            </Link>
            <Link href="/portal/register" className="hover:underline">
              Sign Up
            </Link>
          </div>
        </nav>
      </header>
      <main className="flex-1">{children}</main>
    </div>
  );
}

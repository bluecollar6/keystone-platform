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
            <a href="/search" className="hover:underline">
              Search
            </a>
            <a href="/favorites" className="hover:underline">
              Favorites
            </a>
            <a href="/account" className="hover:underline">
              Account
            </a>
          </div>
        </nav>
      </header>
      <main className="flex-1">{children}</main>
    </div>
  );
}

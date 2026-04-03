import { PLATFORM_NAME } from "@/lib/constants";

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b px-6 py-4">
        <nav className="mx-auto flex max-w-7xl items-center justify-between">
          <span className="text-xl font-bold">{PLATFORM_NAME}</span>
          <div className="flex gap-4 text-sm">
            <a href="/pricing" className="hover:underline">
              Pricing
            </a>
            <a href="/features" className="hover:underline">
              Features
            </a>
          </div>
        </nav>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t px-6 py-4 text-center text-sm text-muted-foreground">
        &copy; {new Date().getFullYear()} {PLATFORM_NAME}
      </footer>
    </div>
  );
}

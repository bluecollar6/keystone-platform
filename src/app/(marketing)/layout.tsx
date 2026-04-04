import { PLATFORM_NAME } from "@/lib/constants";

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur px-6 py-4">
        <nav className="mx-auto flex max-w-7xl items-center justify-between">
          <a href="/" className="text-xl font-bold">
            {PLATFORM_NAME}
          </a>
          <div className="hidden items-center gap-6 text-sm md:flex">
            <a href="/features" className="text-muted-foreground hover:text-foreground transition-colors">
              Features
            </a>
            <a href="/pricing" className="text-muted-foreground hover:text-foreground transition-colors">
              Pricing
            </a>
            <a href="/#faq" className="text-muted-foreground hover:text-foreground transition-colors">
              FAQ
            </a>
          </div>
          <div className="flex items-center gap-3">
            <a
              href="/dashboard"
              className="inline-flex h-7 items-center justify-center rounded-lg px-2.5 text-sm font-medium hover:bg-muted hover:text-foreground"
            >
              Sign In
            </a>
            <a
              href="/dashboard/onboarding"
              className="inline-flex h-7 items-center justify-center rounded-lg bg-primary px-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/80"
            >
              Start Free Trial
            </a>
          </div>
        </nav>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t bg-muted/30 px-6 py-12">
        <div className="mx-auto max-w-7xl">
          <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
            <div className="col-span-2 md:col-span-1">
              <span className="text-lg font-bold">{PLATFORM_NAME}</span>
              <p className="mt-2 text-sm text-muted-foreground">
                The all-in-one real estate platform for modern agents.
              </p>
            </div>
            <div>
              <h4 className="text-sm font-semibold">Product</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>
                  <a href="/features" className="hover:text-foreground">Features</a>
                </li>
                <li>
                  <a href="/pricing" className="hover:text-foreground">Pricing</a>
                </li>
                <li>
                  <a href="/#faq" className="hover:text-foreground">FAQ</a>
                </li>
              </ul>
            </div>
            <div>
              <h4 className="text-sm font-semibold">Legal</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>
                  <a href="/terms" className="hover:text-foreground">Terms of Service</a>
                </li>
                <li>
                  <a href="/privacy" className="hover:text-foreground">Privacy Policy</a>
                </li>
              </ul>
            </div>
            <div>
              <h4 className="text-sm font-semibold">Support</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>
                  <a href="mailto:support@realplatform.com" className="hover:text-foreground">
                    support@realplatform.com
                  </a>
                </li>
              </ul>
            </div>
          </div>
          <div className="mt-8 border-t pt-6 text-center text-sm text-muted-foreground">
            &copy; {new Date().getFullYear()} {PLATFORM_NAME}. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
}

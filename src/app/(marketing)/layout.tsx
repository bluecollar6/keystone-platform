import Link from "next/link";
import { developmentFeaturesEnabled } from "@/lib/feature-readiness";
import { Brand } from "@/components/shared/brand";
import { PLATFORM_NAME } from "@/lib/constants";
export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-30 border-b bg-background">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-8 gap-y-4 px-5 py-5 sm:px-8">
          <Brand />
          {developmentFeaturesEnabled && (
            <nav
              aria-label="Main navigation"
              className="order-3 flex w-full items-center gap-6 text-sm text-muted-foreground sm:order-2 sm:w-auto"
            >
              <Link href="/features" className="hover:text-primary">
                Features
              </Link>
              <Link href="/pricing" className="hover:text-primary">
                Pricing
              </Link>
              <Link href="/#faq" className="hover:text-primary">
                FAQ
              </Link>
            </nav>
          )}
          <div className="order-2 flex items-center gap-3 sm:order-3">
            <Link
              href="/sign-in"
              className="py-2 text-sm font-medium hover:underline"
            >
              Sign in
            </Link>
            <Link
              href="/sign-up"
              className="rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              {developmentFeaturesEnabled
                ? "Start free trial"
                : "Create account"}
            </Link>
          </div>
        </div>
      </header>
      <main id="main-content" className="min-w-0 flex-1">
        {children}
      </main>
      <footer className="mt-12 border-t bg-surface-container-low">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-12 sm:grid-cols-2 sm:px-8 lg:grid-cols-4">
          <div>
            <Brand />
            <p className="mt-4 max-w-xs text-sm leading-6 text-muted-foreground">
              A connected workspace for your relationships, transactions, and
              client experience.
            </p>
          </div>
          <div>
            <h2 className="text-sm font-semibold">Platform</h2>
            <div className="mt-4 flex flex-col gap-3 text-sm text-muted-foreground">
              {developmentFeaturesEnabled && (
                <>
                  <Link href="/features">Features</Link>
                  <Link href="/pricing">Pricing</Link>
                </>
              )}
              <Link href="/dashboard">Workspace</Link>
            </div>
          </div>
          <div>
            <h2 className="text-sm font-semibold">Legal</h2>
            <div className="mt-4 flex flex-col gap-3 text-sm text-muted-foreground">
              <Link href="/terms">Terms of service</Link>
              <Link href="/privacy">Privacy policy</Link>
            </div>
          </div>
          <div>
            <h2 className="text-sm font-semibold">Support</h2>
            <a
              href="mailto:support@realplatform.com"
              className="mt-4 inline-block break-all text-sm text-muted-foreground hover:underline"
            >
              support@realplatform.com
            </a>
          </div>
        </div>
        <div className="mx-auto max-w-7xl border-t px-5 py-5 text-xs text-muted-foreground sm:px-8">
          © {new Date().getFullYear()} {PLATFORM_NAME}. All rights reserved.
        </div>
      </footer>
    </div>
  );
}

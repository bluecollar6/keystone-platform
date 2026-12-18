import Link from "next/link";
import { featureOn, oldPageShown } from "@/lib/feature-readiness";
import { Brand } from "@/components/shared/brand";
import { PLATFORM_DOMAIN, PLATFORM_NAME } from "@/lib/constants";

// "Start free trial" and the FAQ link go with the old home page (see OLD_PAGES).
const oldHome = oldPageShown("marketingHome");

const footerTitle =
  "text-[0.6875rem] font-semibold uppercase leading-4 tracking-[0.22em] text-gold-bright";
const footerLink =
  "w-fit rounded-sm text-cream/70 transition-colors hover:text-cream";
/** The footer's page links, each a 44px tap target. */
const footerNavLink = `inline-flex min-h-11 items-center ${footerLink}`;

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-30 border-b border-border/80 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-3 gap-y-3 px-4 py-4 sm:gap-x-10 sm:px-8 sm:py-5">
          <Brand className="min-h-11" />
          {(featureOn("features") || featureOn("pricing") || oldHome) && (
            <nav
              aria-label="Main navigation"
              className="order-3 flex w-full items-center gap-8 text-sm text-muted-foreground sm:order-2 sm:ml-auto sm:w-auto"
            >
              {featureOn("features") && (
                <Link
                  href="/features"
                  className="inline-flex min-h-11 items-center rounded-sm transition-colors hover:text-primary"
                >
                  Features
                </Link>
              )}
              {featureOn("pricing") && (
                <Link
                  href="/pricing"
                  className="inline-flex min-h-11 items-center rounded-sm transition-colors hover:text-primary"
                >
                  Pricing
                </Link>
              )}
              {/* The questions are on the old home page. */}
              {oldHome && (
                <Link
                  href="/#faq"
                  className="inline-flex min-h-11 items-center rounded-sm transition-colors hover:text-primary"
                >
                  FAQ
                </Link>
              )}
            </nav>
          )}
          <div className="order-2 flex items-center gap-3 sm:order-3 sm:gap-7">
            <Link
              href="/sign-in"
              className="inline-flex min-h-11 items-center rounded-sm text-sm font-medium text-foreground/80 transition-colors hover:text-primary"
            >
              Sign in
            </Link>
            <Link
              href="/sign-up"
              className="inline-flex min-h-11 items-center rounded-md bg-primary px-3.5 text-sm sm:px-5 font-medium text-primary-foreground shadow-soft transition-colors hover:bg-forest-soft"
            >
              {oldHome
                ? "Start free trial"
                : "Create account"}
            </Link>
          </div>
        </div>
      </header>
      <main id="main-content" className="min-w-0 flex-1">
        {children}
      </main>
      <footer className="surface-forest relative isolate overflow-hidden">
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          <div className="engraved" />
        </div>
        <div className="gold-hairline" aria-hidden="true" />
        <div className="mx-auto grid max-w-7xl gap-x-10 gap-y-12 px-5 pb-14 pt-16 sm:grid-cols-2 sm:px-8 sm:pt-20 lg:grid-cols-[1.6fr_1fr_1fr_1.2fr]">
          <div>
            <Brand tone="dark" className="min-h-11" />
            <span className="gold-rule mt-7" aria-hidden="true" />
            <p className="mt-6 max-w-xs text-sm leading-6 text-cream/70">
              A connected workspace for your relationships, transactions, and
              client experience.
            </p>
          </div>
          <div>
            <h2 className={footerTitle}>Platform</h2>
            <div className="mt-3 flex flex-col text-sm">
              {featureOn("features") && (
                <Link href="/features" className={footerNavLink}>
                  Features
                </Link>
              )}
              {featureOn("pricing") && (
                <Link href="/pricing" className={footerNavLink}>
                  Pricing
                </Link>
              )}
              <Link href="/dashboard" className={footerNavLink}>
                Workspace
              </Link>
            </div>
          </div>
          <div>
            <h2 className={footerTitle}>Legal</h2>
            <div className="mt-3 flex flex-col text-sm">
              <Link href="/terms" className={footerNavLink}>
                Terms of service
              </Link>
              <Link href="/privacy" className={footerNavLink}>
                Privacy policy
              </Link>
            </div>
          </div>
          <div>
            <h2 className={footerTitle}>Support</h2>
            <a
              href={`mailto:support@${PLATFORM_DOMAIN}`}
              className={`mt-5 inline-block break-all text-sm ${footerLink}`}
            >
              support@{PLATFORM_DOMAIN}
            </a>
          </div>
        </div>
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="border-t border-cream/15 py-6 text-xs tracking-wide text-cream/55">
            © {new Date().getFullYear()} {PLATFORM_NAME}. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
}

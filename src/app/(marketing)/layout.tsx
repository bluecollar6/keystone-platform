import Link from "next/link";
import { PLATFORM_NAME } from "@/lib/constants";
import {
  Building2,
  Facebook,
  Instagram,
  Linkedin,
  Twitter,
} from "lucide-react";

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-soft-beige bg-warm-cream/95 backdrop-blur-sm">
        <nav
          className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6"
          aria-label="Main navigation"
        >
          {/* Logo */}
          <Link
            href="/"
            className="flex items-center gap-2 text-xl font-heading font-bold text-near-black"
          >
            <Building2 className="h-6 w-6 text-warm-gold" />
            {PLATFORM_NAME}
          </Link>

          {/* Nav links */}
          <div className="hidden items-center gap-8 text-sm md:flex">
            <Link
              href="/#features"
              className="text-dark-mauve transition-colors hover:text-near-black"
            >
              Features
            </Link>
            <Link
              href="/pricing"
              className="text-dark-mauve transition-colors hover:text-near-black"
            >
              Pricing
            </Link>
            <Link
              href="/#faq"
              className="text-dark-mauve transition-colors hover:text-near-black"
            >
              FAQ
            </Link>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="rounded-lg px-3 py-2 text-sm font-medium text-dark-mauve transition-colors hover:bg-soft-beige/50 hover:text-near-black"
            >
              Sign In
            </Link>
            <Link
              href="/dashboard/onboarding"
              className="rounded-lg bg-warm-gold px-4 py-2 text-sm font-semibold text-near-black shadow-sm transition-all hover:bg-warm-gold/90 hover:shadow-md active:scale-[0.98]"
            >
              Start Free Trial
            </Link>
          </div>
        </nav>
      </header>

      {/* Main content */}
      <main id="main-content" className="flex-1">
        {children}
      </main>

      {/* Footer — Near Black background per spec */}
      <footer className="bg-near-black text-warm-cream">
        <div className="mx-auto max-w-7xl px-6 py-16">
          <div className="grid grid-cols-2 gap-10 md:grid-cols-4">
            {/* Brand column */}
            <div className="col-span-2 md:col-span-1">
              <div className="flex items-center gap-2 font-heading text-lg font-bold">
                <Building2 className="h-5 w-5 text-warm-gold" />
                {PLATFORM_NAME}
              </div>
              <p className="mt-3 text-sm leading-relaxed text-muted-sage">
                The all-in-one real estate platform for modern agents. CRM,
                branded website, IDX search, and marketing automation under your
                brand.
              </p>
              {/* Social icons */}
              <div className="mt-5 flex gap-3">
                {[Facebook, Instagram, Twitter, Linkedin].map((Icon, i) => (
                  <a
                    key={i}
                    href="#"
                    className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-muted-sage transition-colors hover:bg-warm-gold hover:text-near-black"
                    aria-label={Icon.displayName}
                  >
                    <Icon className="h-4 w-4" />
                  </a>
                ))}
              </div>
            </div>

            {/* Product */}
            <div>
              <h4 className="text-sm font-semibold text-white">Product</h4>
              <ul className="mt-4 space-y-3 text-sm text-muted-sage">
                <li>
                  <Link href="/#features" className="transition-colors hover:text-warm-cream">
                    Features
                  </Link>
                </li>
                <li>
                  <Link href="/pricing" className="transition-colors hover:text-warm-cream">
                    Pricing
                  </Link>
                </li>
                <li>
                  <Link href="/#faq" className="transition-colors hover:text-warm-cream">
                    FAQ
                  </Link>
                </li>
              </ul>
            </div>

            {/* Legal */}
            <div>
              <h4 className="text-sm font-semibold text-white">Legal</h4>
              <ul className="mt-4 space-y-3 text-sm text-muted-sage">
                <li>
                  <Link href="/terms" className="transition-colors hover:text-warm-cream">
                    Terms of Service
                  </Link>
                </li>
                <li>
                  <Link href="/privacy" className="transition-colors hover:text-warm-cream">
                    Privacy Policy
                  </Link>
                </li>
              </ul>
            </div>

            {/* Support */}
            <div>
              <h4 className="text-sm font-semibold text-white">Support</h4>
              <ul className="mt-4 space-y-3 text-sm text-muted-sage">
                <li>
                  <a
                    href="mailto:support@realplatform.com"
                    className="transition-colors hover:text-warm-cream"
                  >
                    support@realplatform.com
                  </a>
                </li>
                <li>
                  <Link href="/contact" className="transition-colors hover:text-warm-cream">
                    Contact Us
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          {/* Bottom bar */}
          <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-8 text-sm text-muted-sage sm:flex-row">
            <p>&copy; {new Date().getFullYear()} {PLATFORM_NAME}. All rights reserved.</p>
            <p className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-full bg-success" />
              All systems operational
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}

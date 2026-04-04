import Link from "next/link";
import { PLATFORM_NAME } from "@/lib/constants";
import { Globe, Mail, Phone, MessageCircle, Home } from "lucide-react";

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-outline-variant bg-surface/95 backdrop-blur-sm">
        <nav
          className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6"
          aria-label="Main navigation"
        >
          {/* Logo */}
          <Link
            href="/"
            className="flex items-center gap-2 font-heading text-xl font-bold text-primary-gold"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-full gold-leaf-gradient text-on-primary">
              <Home className="h-4 w-4" strokeWidth={2} />
            </div>
            {PLATFORM_NAME}
          </Link>

          {/* Nav links */}
          <div className="hidden items-center gap-8 text-sm md:flex">
            <Link
              href="/#features"
              className="text-on-surface-variant transition-colors hover:text-on-surface"
            >
              Features
            </Link>
            <Link
              href="/pricing"
              className="text-on-surface-variant transition-colors hover:text-on-surface"
            >
              Pricing
            </Link>
            <Link
              href="/#faq"
              className="text-on-surface-variant transition-colors hover:text-on-surface"
            >
              FAQ
            </Link>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="rounded-full px-4 py-2 text-sm font-medium text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-on-surface"
            >
              Sign In
            </Link>
            <Link
              href="/dashboard/onboarding"
              className="rounded-full gold-leaf-gradient px-5 py-2 text-sm font-semibold text-on-primary shadow-sm transition-all hover:shadow-md active:scale-[0.98]"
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

      {/* Footer — inverse surface */}
      <footer className="bg-inverse-surface text-inverse-on-surface">
        <div className="mx-auto max-w-7xl px-6 py-16">
          <div className="grid grid-cols-2 gap-10 md:grid-cols-4">
            {/* Brand column */}
            <div className="col-span-2 md:col-span-1">
              <div className="flex items-center gap-2 font-heading text-lg font-bold text-inverse-primary">
                <Home className="h-5 w-5" strokeWidth={2} />
                {PLATFORM_NAME}
              </div>
              <p className="mt-3 text-sm leading-relaxed opacity-70">
                The all-in-one real estate platform for modern agents. CRM,
                branded website, IDX search, and marketing automation under your
                brand.
              </p>
              {/* Contact icons */}
              <div className="mt-5 flex gap-3">
                {[
                  { Icon: Globe, label: "Website" },
                  { Icon: Mail, label: "Email" },
                  { Icon: Phone, label: "Phone" },
                  { Icon: MessageCircle, label: "Chat" },
                ].map(({ Icon, label }) => (
                  <a
                    key={label}
                    href="#"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 opacity-70 transition-all hover:bg-inverse-primary hover:text-inverse-surface hover:opacity-100"
                    aria-label={label}
                  >
                    <Icon className="h-4 w-4" strokeWidth={1.5} />
                  </a>
                ))}
              </div>
            </div>

            {/* Product */}
            <div>
              <h4 className="text-label-lg text-inverse-primary">Product</h4>
              <ul className="mt-4 space-y-3 text-sm opacity-70">
                <li>
                  <Link href="/#features" className="transition-opacity hover:opacity-100">
                    Features
                  </Link>
                </li>
                <li>
                  <Link href="/pricing" className="transition-opacity hover:opacity-100">
                    Pricing
                  </Link>
                </li>
                <li>
                  <Link href="/#faq" className="transition-opacity hover:opacity-100">
                    FAQ
                  </Link>
                </li>
              </ul>
            </div>

            {/* Legal */}
            <div>
              <h4 className="text-label-lg text-inverse-primary">Legal</h4>
              <ul className="mt-4 space-y-3 text-sm opacity-70">
                <li>
                  <Link href="/terms" className="transition-opacity hover:opacity-100">
                    Terms of Service
                  </Link>
                </li>
                <li>
                  <Link href="/privacy" className="transition-opacity hover:opacity-100">
                    Privacy Policy
                  </Link>
                </li>
              </ul>
            </div>

            {/* Support */}
            <div>
              <h4 className="text-label-lg text-inverse-primary">Support</h4>
              <ul className="mt-4 space-y-3 text-sm opacity-70">
                <li>
                  <a
                    href="mailto:support@realplatform.com"
                    className="transition-opacity hover:opacity-100"
                  >
                    support@realplatform.com
                  </a>
                </li>
                <li>
                  <Link href="/contact" className="transition-opacity hover:opacity-100">
                    Contact Us
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          {/* Bottom bar */}
          <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-8 text-sm opacity-60 sm:flex-row">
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

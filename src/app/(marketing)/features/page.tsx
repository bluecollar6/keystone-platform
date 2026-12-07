import Link from "next/link";

const FEATURE_SECTIONS = [
  {
    title: "CRM & Contact Management",
    description:
      "Keep your entire network organized with smart contact management built for real estate.",
    details: [
      "Unlimited contacts with full profile management",
      "Spouse/partner tracking and household linking",
      "Behavioral scoring to identify hot leads",
      "Tag system for segmentation (Buyer, Seller, Investor, etc.)",
      "Full communication timeline (emails, SMS, calls, notes)",
      "Contact source attribution and tracking",
      "CSV import from any CRM (Follow Up Boss, kvCORE, Realvolve)",
      "Duplicate detection and merge",
    ],
  },
  {
    title: "Branded Agent Website",
    description:
      "Launch a professional real estate website in minutes with your branding, domain, and content.",
    details: [
      "Customizable templates with your logo and colors",
      "Custom domain with automatic SSL (Team & Brokerage)",
      "Agent bio, testimonials, and area expertise sections",
      "Featured listings display from MLS feed",
      "Blog with SEO-friendly URLs",
      "Mobile-responsive design",
      "Lead capture forms with honeypot spam protection",
      "Property flyer generation (PDF and web)",
    ],
  },
  {
    title: "IDX Property Search Portal",
    description:
      "Give your clients a powerful, branded MLS search experience that keeps them on your site.",
    details: [
      "RESO Web API integration (FGCMLS)",
      "Advanced filters: price, beds, baths, area, type, and more",
      "Saved searches with automated email alerts",
      "Favorite properties with one-click saving",
      "Showing request workflow",
      "Client registration and portal login",
      "Activity tracking to see what clients are viewing",
    ],
  },
  {
    title: "Email & SMS Communication",
    description:
      "Reach your contacts with beautiful emails and instant SMS -- all from your own brand.",
    details: [
      "Rich text email composer with templates",
      "SMS messaging with dedicated phone number",
      "Email open and click tracking",
      "Verified sending domain (via Resend)",
      "10DLC compliant SMS (via Twilio)",
      "Contact unsubscribe management",
      "Delivery status and bounce tracking",
      "Newsletter builder",
    ],
  },
  {
    title: "Drip Campaigns & Automation",
    description:
      "Set up automated follow-up sequences that nurture leads while you focus on closing.",
    details: [
      "Multi-step drip campaigns with email and SMS",
      "Conditional logic and wait steps",
      "Contact enrollment triggers",
      "Performance analytics (open rate, reply rate, conversions)",
      "A/B testing capabilities",
      "Campaign templates for common scenarios",
      "Automated re-engagement for cold leads",
      "Smart send time optimization",
    ],
  },
  {
    title: "Transaction Management",
    description:
      "Track every deal from accepted offer to closing with checklists, deadlines, and documents.",
    details: [
      "Deal pipeline with customizable stages",
      "Checklist templates for buyer and seller transactions",
      "Deadline tracking with automated reminders",
      "Document storage per transaction",
      "Participant management (buyer, seller, lender, title, etc.)",
      "Commission tracking",
      "Calendar integration (Google Calendar, Outlook)",
      "Transaction notes and activity log",
    ],
  },
  {
    title: "QR Codes & Open House",
    description:
      "Generate trackable QR codes and capture open house visitors with automated follow-up.",
    details: [
      "Branded QR code generator for signs and flyers",
      "Scan tracking with attribution",
      "Open house registration forms",
      "Automatic contact creation from registrations",
      "Post-open-house follow-up automation",
      "Visitor analytics and engagement scoring",
      "Property-linked QR codes",
      "Rate-limited public endpoints for security",
    ],
  },
  {
    title: "Behavioral Intelligence & Alerts",
    description:
      "Know when your clients are actively searching so you can reach out at the right moment.",
    details: [
      "Real-time activity tracking on portal searches",
      "Lead scoring based on engagement patterns",
      "Hot lead alerts via email and SMS",
      "Search behavior analysis",
      "Favorite property tracking",
      "Showing request notifications",
      "Configurable alert thresholds",
      "Daily/weekly activity digest",
    ],
  },
];

export default function FeaturesPage() {
  return (
    <div>
      {/* Header */}
      <section className="mx-auto flex max-w-3xl flex-col items-center px-6 pb-16 pt-20 text-center sm:px-8 sm:pb-20 sm:pt-28">
        <p className="eyebrow">The platform</p>
        <span className="gold-rule mt-4" aria-hidden="true" />
        <h1 className="mt-7 text-display-xl text-foreground">Features</h1>
        <p className="mt-6 text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
          Everything you need to run your real estate business — CRM, website, search, marketing,
          and transactions — in one platform.
        </p>
      </section>

      {/* Feature Sections */}
      <section>
        {FEATURE_SECTIONS.map((section, idx) => (
          <div
            key={section.title}
            className={`border-t px-6 py-20 sm:px-8 sm:py-24 ${idx % 2 === 1 ? "bg-card" : "bg-background"}`}
          >
            <div className="mx-auto grid max-w-5xl grid-cols-1 items-center gap-12 lg:grid-cols-2 lg:gap-20">
              <div className={idx % 2 === 1 ? "lg:order-2" : ""}>
                <span className="gold-rule" aria-hidden="true" />
                <h2 className="mt-6 text-display-lg text-foreground">{section.title}</h2>
                <p className="mt-4 text-base leading-7 text-muted-foreground">{section.description}</p>
                <ul className="mt-8 space-y-3 border-t pt-8">
                  {section.details.map((detail) => (
                    <li key={detail} className="flex items-start gap-3 text-sm leading-6 text-foreground">
                      <span className="text-gold-deep" aria-hidden="true">&#10003;</span>
                      {detail}
                    </li>
                  ))}
                </ul>
              </div>
              <div className={`flex min-h-64 items-center justify-center rounded-xl bg-muted p-10 ring-1 ring-border lg:min-h-80 ${idx % 2 === 1 ? "lg:order-1" : ""}`}>
                <div className="text-center text-muted-foreground">
                  <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-gold-wash">
                    <span className="font-display text-2xl tabular-nums text-gold-deep">{idx + 1}</span>
                  </div>
                  <p className="text-sm">Feature preview</p>
                  <p className="mt-1 text-xs">Screenshots coming soon</p>
                </div>
              </div>
            </div>
          </div>
        ))}
      </section>

      {/* CTA */}
      <section className="surface-forest px-6 py-24 sm:px-8 lg:py-32">
        <div className="mx-auto max-w-3xl text-center">
          <span className="gold-rule mx-auto" aria-hidden="true" />
          <h2 className="mt-8 text-display-lg text-cream">See It in Action</h2>
          <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-cream/75 sm:text-lg sm:leading-8">
            Start your 14-day free trial and explore all features with no commitment.
          </p>
          <div className="mt-10 flex flex-wrap justify-center gap-4">
            <Link
              href="/sign-up"
              className="inline-flex h-12 items-center justify-center rounded-md bg-paper px-7 text-base font-medium text-forest shadow-soft transition-colors hover:bg-cream"
            >
              Start Free Trial
            </Link>
            <Link
              href="/pricing"
              className="inline-flex h-12 items-center justify-center rounded-md border border-cream/35 px-7 text-base font-medium text-cream transition-colors hover:border-cream/60 hover:bg-cream/10"
            >
              View Pricing
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

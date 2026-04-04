import { PLATFORM_NAME } from "@/lib/constants";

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
      "Map-based search with Mapbox GL",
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
      <section className="mx-auto max-w-4xl px-6 py-16 text-center">
        <h1 className="text-4xl font-bold">Features</h1>
        <p className="mt-3 text-lg text-muted-foreground">
          Everything you need to run your real estate business — CRM, website, search, marketing,
          and transactions — in one platform.
        </p>
      </section>

      {/* Feature Sections */}
      <section className="mx-auto max-w-5xl px-6 pb-24">
        <div className="space-y-16">
          {FEATURE_SECTIONS.map((section, idx) => (
            <div
              key={section.title}
              className="grid grid-cols-1 gap-8 lg:grid-cols-2"
            >
              <div className={idx % 2 === 1 ? "lg:order-2" : ""}>
                <h2 className="text-2xl font-bold">{section.title}</h2>
                <p className="mt-2 text-muted-foreground">{section.description}</p>
                <ul className="mt-6 space-y-2">
                  {section.details.map((detail) => (
                    <li key={detail} className="flex items-start gap-2 text-sm">
                      <span className="mt-0.5 text-green-600">&#10003;</span>
                      {detail}
                    </li>
                  ))}
                </ul>
              </div>
              <div className={`flex items-center justify-center rounded-lg border bg-muted/30 p-8 ${idx % 2 === 1 ? "lg:order-1" : ""}`}>
                <div className="text-center text-muted-foreground">
                  <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-lg bg-primary/10">
                    <span className="text-2xl text-primary">{idx + 1}</span>
                  </div>
                  <p className="text-sm">Feature preview</p>
                  <p className="text-xs">Screenshots coming soon</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="border-t bg-primary py-16 text-primary-foreground">
        <div className="mx-auto max-w-3xl px-6 text-center">
          <h2 className="text-3xl font-bold">See It in Action</h2>
          <p className="mt-3 text-primary-foreground/80">
            Start your 14-day free trial and explore all features with no commitment.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-4">
            <a
              href="/dashboard/onboarding"
              className="inline-flex h-9 items-center justify-center rounded-lg bg-secondary px-2.5 text-sm font-medium text-secondary-foreground hover:bg-secondary/80"
            >
              Start Free Trial
            </a>
            <a
              href="/pricing"
              className="inline-flex h-9 items-center justify-center rounded-lg border border-primary-foreground/30 px-2.5 text-sm font-medium text-primary-foreground hover:bg-primary-foreground/10"
            >
              View Pricing
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}

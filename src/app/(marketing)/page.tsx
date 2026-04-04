import { PLATFORM_NAME, SUBSCRIPTION_TIERS } from "@/lib/constants";

const FEATURES = [
  {
    title: "CRM & Contact Management",
    description:
      "Track every lead, client, and relationship with behavioral scoring, automated tagging, and full communication history.",
    icon: (
      <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
      </svg>
    ),
  },
  {
    title: "Branded Agent Website",
    description:
      "Launch a professional website under your own domain in minutes. Custom branding, bio, listings, testimonials, and blog.",
    icon: (
      <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 21a9.004 9.004 0 008.716-6.747M12 21a9.004 9.004 0 01-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 017.843 4.582M12 3a8.997 8.997 0 00-7.843 4.582m15.686 0A11.953 11.953 0 0112 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0121 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0112 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 013 12c0-1.605.42-3.113 1.157-4.418" />
      </svg>
    ),
  },
  {
    title: "IDX Property Search Portal",
    description:
      "Give clients a powerful MLS-connected search with map view, saved searches, favorites, and instant alerts.",
    icon: (
      <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
      </svg>
    ),
  },
  {
    title: "Email & SMS Campaigns",
    description:
      "Send beautiful emails and SMS from your brand. Drip campaigns, newsletters, automated follow-ups, and open tracking.",
    icon: (
      <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" />
      </svg>
    ),
  },
  {
    title: "Transaction Management",
    description:
      "Track every deal from contract to close with checklists, deadlines, document storage, and automated reminders.",
    icon: (
      <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15a2.25 2.25 0 012.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25z" />
      </svg>
    ),
  },
  {
    title: "QR Codes & Open House",
    description:
      "Generate trackable QR codes for signs and flyers. Capture open house registrations and automatically follow up.",
    icon: (
      <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3.75 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 013.75 9.375v-4.5zM3.75 14.625c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5a1.125 1.125 0 01-1.125-1.125v-4.5zM13.5 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 0113.5 9.375v-4.5z" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M6.75 6.75h.75v.75h-.75v-.75zM6.75 16.5h.75v.75h-.75v-.75zM16.5 6.75h.75v.75h-.75v-.75zM13.5 13.5h.75v.75h-.75v-.75zM13.5 19.5h.75v.75h-.75v-.75zM19.5 13.5h.75v.75h-.75v-.75zM19.5 19.5h.75v.75h-.75v-.75zM16.5 16.5h.75v.75h-.75v-.75z" />
      </svg>
    ),
  },
  {
    title: "Behavioral Intelligence",
    description:
      "Know when clients are actively searching. Lead scoring, activity tracking, and smart alerts help you focus on hot leads.",
    icon: (
      <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3m0 0l.5 1.5m-.5-1.5h-9.5m0 0l-.5 1.5M9 11.25v-5.5m3 5.5V8.75m3 2.5V10.5" />
      </svg>
    ),
  },
  {
    title: "Everything Under Your Brand",
    description:
      "Custom domain, your logo, your colors. Clients see your brand at every touchpoint, not ours.",
    icon: (
      <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.53 16.122a3 3 0 00-5.78 1.128 2.25 2.25 0 01-2.4 2.245 4.5 4.5 0 008.4-2.245c0-.399-.078-.78-.22-1.128zm0 0a15.998 15.998 0 003.388-1.62m-5.043-.025a15.994 15.994 0 011.622-3.395m3.42 3.42a15.995 15.995 0 004.764-4.648l3.876-5.814a1.151 1.151 0 00-1.597-1.597L14.146 6.32a15.996 15.996 0 00-4.649 4.763m3.42 3.42a6.776 6.776 0 00-3.42-3.42" />
      </svg>
    ),
  },
];

const HOW_IT_WORKS = [
  {
    step: "1",
    title: "Sign Up & Onboard",
    description: "Create your account, choose a plan, and set up your brand in under 30 minutes.",
  },
  {
    step: "2",
    title: "Import & Connect",
    description: "Bring your contacts, connect your MLS, and verify your sending domain.",
  },
  {
    step: "3",
    title: "Grow Your Business",
    description: "Launch your website, start campaigns, and let the platform work for you.",
  },
];

const TESTIMONIALS = [
  {
    quote:
      "This platform replaced three different tools I was paying for. My clients love the property search portal.",
    name: "Sarah Mitchell",
    title: "Top Producer, ABC Realty",
  },
  {
    quote:
      "The drip campaigns and behavioral alerts helped me close 40% more deals in my first year.",
    name: "David Chen",
    title: "Team Lead, Coastal Properties",
  },
  {
    quote:
      "Setting up my branded website took 15 minutes. My clients think I hired a developer.",
    name: "Maria Rodriguez",
    title: "Solo Agent, Sunshine Real Estate",
  },
];

const FAQ_ITEMS = [
  {
    question: "Is there a free trial?",
    answer:
      "Yes! Every plan includes a 14-day free trial. No credit card required to start. You can explore all features before committing.",
  },
  {
    question: "Can I use my own domain?",
    answer:
      "Absolutely. Custom domains are included with Team and Brokerage plans, or available as a $10/mo add-on for Solo agents. We handle SSL and DNS configuration.",
  },
  {
    question: "Which MLS boards do you support?",
    answer:
      "We currently support FGCMLS (Florida Gulf Coast MLS) via the RESO Web API. Additional boards are being added. Contact us if your board isn't listed yet.",
  },
  {
    question: "Can I import my existing contacts?",
    answer:
      "Yes. Upload a CSV from any CRM (Follow Up Boss, kvCORE, Realvolve, etc.) during onboarding or anytime from Settings. We map fields automatically.",
  },
  {
    question: "Is SMS TCPA compliant?",
    answer:
      "Yes. We handle 10DLC registration, opt-in/opt-out management, and provide compliance tools. All SMS is sent through verified Twilio sub-accounts.",
  },
  {
    question: "Can I cancel anytime?",
    answer:
      "Yes. No long-term contracts. Cancel from your billing settings at any time. Your data is available for export for 30 days after cancellation.",
  },
];

export default function MarketingHome() {
  return (
    <div>
      {/* Hero Section */}
      <section className="mx-auto flex max-w-5xl flex-col items-center gap-6 px-6 py-24 text-center">
        <div className="inline-flex rounded-full border bg-muted px-4 py-1.5 text-sm text-muted-foreground">
          14-day free trial &mdash; no credit card required
        </div>
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl">
          The All-in-One Platform for{" "}
          <span className="text-primary">Modern Real Estate Agents</span>
        </h1>
        <p className="max-w-2xl text-lg text-muted-foreground">
          CRM, branded website, IDX property search, transaction management, and automated marketing
          — all under your own brand and domain. Replace 5 tools with one.
        </p>
        <div className="flex flex-wrap justify-center gap-4">
          <a
            href="/dashboard/onboarding"
            className="inline-flex h-9 items-center justify-center rounded-lg bg-primary px-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/80"
          >
            Start Free Trial
          </a>
          <a
            href="/pricing"
            className="inline-flex h-9 items-center justify-center rounded-lg border border-border bg-background px-2.5 text-sm font-medium hover:bg-muted hover:text-foreground"
          >
            View Pricing
          </a>
        </div>
      </section>

      {/* Social Proof Bar */}
      <section className="border-y bg-muted/30 py-6">
        <div className="mx-auto max-w-5xl px-6 text-center">
          <p className="text-sm text-muted-foreground">
            Trusted by agents and teams across Florida &mdash; from solo producers to multi-office brokerages
          </p>
        </div>
      </section>

      {/* Features Section */}
      <section id="features" className="mx-auto max-w-6xl px-6 py-24">
        <div className="text-center">
          <h2 className="text-3xl font-bold">Everything You Need to Win</h2>
          <p className="mt-3 text-muted-foreground">
            One platform that handles your entire real estate business.
          </p>
        </div>
        <div className="mt-12 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((feature) => (
            <div key={feature.title} className="rounded-lg border p-6">
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-md bg-primary/10 text-primary">
                {feature.icon}
              </div>
              <h3 className="font-semibold">{feature.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{feature.description}</p>
            </div>
          ))}
        </div>
        <div className="mt-8 text-center">
          <a
            href="/features"
            className="inline-flex h-8 items-center justify-center rounded-lg border border-border bg-background px-2.5 text-sm font-medium hover:bg-muted hover:text-foreground"
          >
            See All Features
          </a>
        </div>
      </section>

      {/* How It Works */}
      <section className="border-y bg-muted/30 py-24">
        <div className="mx-auto max-w-4xl px-6">
          <h2 className="text-center text-3xl font-bold">How It Works</h2>
          <div className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-3">
            {HOW_IT_WORKS.map((item) => (
              <div key={item.step} className="text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary text-lg font-bold text-primary-foreground">
                  {item.step}
                </div>
                <h3 className="mt-4 text-lg font-semibold">{item.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing Preview */}
      <section id="pricing" className="mx-auto max-w-5xl px-6 py-24">
        <div className="text-center">
          <h2 className="text-3xl font-bold">Simple, Transparent Pricing</h2>
          <p className="mt-3 text-muted-foreground">
            Start free for 14 days. Upgrade, downgrade, or cancel anytime.
          </p>
        </div>
        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
          {/* Solo */}
          <div className="rounded-lg border p-6">
            <h3 className="text-lg font-bold">{SUBSCRIPTION_TIERS.solo.name}</h3>
            <div className="mt-2">
              <span className="text-3xl font-bold">${SUBSCRIPTION_TIERS.solo.price}</span>
              <span className="text-muted-foreground">/mo</span>
            </div>
            <ul className="mt-4 space-y-2 text-sm">
              <li>Unlimited contacts</li>
              <li>Branded subdomain</li>
              <li>500 SMS / 5,000 emails per month</li>
              <li>All core features</li>
            </ul>
            <a href="/dashboard/onboarding" className="mt-6 inline-flex h-8 w-full items-center justify-center rounded-lg border border-border bg-background px-2.5 text-sm font-medium hover:bg-muted hover:text-foreground">
              Start Free Trial
            </a>
          </div>
          {/* Team */}
          <div className="relative rounded-lg border border-primary p-6 ring-1 ring-primary">
            <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-primary px-3 py-0.5 text-xs text-primary-foreground">
              Most Popular
            </span>
            <h3 className="text-lg font-bold">{SUBSCRIPTION_TIERS.team.name}</h3>
            <div className="mt-2">
              <span className="text-3xl font-bold">${SUBSCRIPTION_TIERS.team.basePrice}</span>
              <span className="text-muted-foreground">/mo</span>
              <p className="text-sm text-muted-foreground">+ ${SUBSCRIPTION_TIERS.team.seatPrice}/seat/mo</p>
            </div>
            <ul className="mt-4 space-y-2 text-sm">
              <li>Everything in Solo</li>
              <li>Custom domain included</li>
              <li>Team management & lead routing</li>
              <li>1,500 SMS / 15,000 emails per month</li>
            </ul>
            <a href="/dashboard/onboarding" className="mt-6 inline-flex h-8 w-full items-center justify-center rounded-lg bg-primary px-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/80">
              Start Free Trial
            </a>
          </div>
          {/* Brokerage */}
          <div className="rounded-lg border p-6">
            <h3 className="text-lg font-bold">{SUBSCRIPTION_TIERS.brokerage.name}</h3>
            <div className="mt-2">
              <span className="text-3xl font-bold">${SUBSCRIPTION_TIERS.brokerage.basePrice}</span>
              <span className="text-muted-foreground">/mo</span>
              <p className="text-sm text-muted-foreground">+ ${SUBSCRIPTION_TIERS.brokerage.seatPrice}/seat/mo</p>
            </div>
            <ul className="mt-4 space-y-2 text-sm">
              <li>Everything in Team</li>
              <li>Brokerage-wide reporting</li>
              <li>API access</li>
              <li>5,000 SMS / 50,000 emails per month</li>
            </ul>
            <a href="/dashboard/onboarding" className="mt-6 inline-flex h-8 w-full items-center justify-center rounded-lg border border-border bg-background px-2.5 text-sm font-medium hover:bg-muted hover:text-foreground">
              Start Free Trial
            </a>
          </div>
        </div>
        <div className="mt-6 text-center">
          <a href="/pricing" className="text-sm text-primary hover:underline">
            View full plan comparison &rarr;
          </a>
        </div>
      </section>

      {/* Testimonials */}
      <section className="border-y bg-muted/30 py-24">
        <div className="mx-auto max-w-5xl px-6">
          <h2 className="text-center text-3xl font-bold">What Agents Are Saying</h2>
          <div className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-3">
            {TESTIMONIALS.map((t) => (
              <div key={t.name} className="rounded-lg border bg-background p-6">
                <p className="text-sm italic text-muted-foreground">&ldquo;{t.quote}&rdquo;</p>
                <div className="mt-4">
                  <p className="text-sm font-semibold">{t.name}</p>
                  <p className="text-xs text-muted-foreground">{t.title}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" className="mx-auto max-w-3xl px-6 py-24">
        <h2 className="text-center text-3xl font-bold">Frequently Asked Questions</h2>
        <div className="mt-12 space-y-6">
          {FAQ_ITEMS.map((faq) => (
            <div key={faq.question} className="rounded-lg border p-6">
              <h3 className="font-semibold">{faq.question}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{faq.answer}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Final CTA */}
      <section className="border-t bg-primary py-16 text-primary-foreground">
        <div className="mx-auto max-w-3xl px-6 text-center">
          <h2 className="text-3xl font-bold">Ready to Grow Your Business?</h2>
          <p className="mt-3 text-primary-foreground/80">
            Join hundreds of agents who have simplified their business with {PLATFORM_NAME}.
            Start your free trial today.
          </p>
          <div className="mt-8">
            <a
              href="/dashboard/onboarding"
              className="inline-flex h-9 items-center justify-center rounded-lg bg-secondary px-2.5 text-sm font-medium text-secondary-foreground hover:bg-secondary/80"
            >
              Start Your 14-Day Free Trial
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}

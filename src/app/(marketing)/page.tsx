import Link from "next/link";
import { PLATFORM_NAME, SUBSCRIPTION_TIERS } from "@/lib/constants";
import {
  Users,
  Globe,
  Search,
  Mail,
  FileText,
  QrCode,
  BarChart3,
  Paintbrush,
  Check,
  ArrowRight,
  Star,
  ChevronRight,
} from "lucide-react";
import {
  AnimateIn,
  AnimateStagger,
  AnimateStaggerItem,
} from "@/components/shared/animate-in";

/* ────────────────────── Data ────────────────────── */

const FEATURES = [
  {
    title: "CRM & Contact Management",
    description:
      "Track every lead with behavioral scoring, automated tagging, and full communication history.",
    icon: Users,
    color: "warm-gold" as const,
  },
  {
    title: "Branded Agent Website",
    description:
      "Launch a professional website under your own domain in minutes. Your logo, your colors, your brand.",
    icon: Globe,
    color: "deep-purple" as const,
  },
  {
    title: "IDX Property Search",
    description:
      "Give clients MLS-connected search with map view, saved searches, favorites, and instant alerts.",
    icon: Search,
    color: "warm-gold" as const,
  },
  {
    title: "Email & SMS Campaigns",
    description:
      "Beautiful emails and SMS from your brand. Drip campaigns, newsletters, and open tracking built in.",
    icon: Mail,
    color: "deep-purple" as const,
  },
  {
    title: "Transaction Management",
    description:
      "Track every deal from contract to close with checklists, deadlines, and document storage.",
    icon: FileText,
    color: "warm-gold" as const,
  },
  {
    title: "QR Codes & Open House",
    description:
      "Generate trackable QR codes for signs and flyers. Capture registrations and auto-follow-up.",
    icon: QrCode,
    color: "deep-purple" as const,
  },
  {
    title: "Behavioral Intelligence",
    description:
      "Know when clients are actively searching. Lead scoring and smart alerts for your hottest leads.",
    icon: BarChart3,
    color: "warm-gold" as const,
  },
  {
    title: "Everything Under Your Brand",
    description:
      "Custom domain, your logo, your colors. Clients see your brand at every touchpoint.",
    icon: Paintbrush,
    color: "deep-purple" as const,
  },
];

const STEPS = [
  {
    number: "01",
    title: "Sign Up & Onboard",
    description:
      "Create your account, pick a plan, and set up your brand in under 30 minutes. Our wizard guides you through every step.",
  },
  {
    number: "02",
    title: "Import & Connect",
    description:
      "Bring your contacts via CSV, connect your MLS feed, and verify your sending domain. Everything integrates seamlessly.",
  },
  {
    number: "03",
    title: "Grow Your Business",
    description:
      "Launch your branded website, start automated campaigns, and let behavioral intelligence surface your best opportunities.",
  },
];

const TESTIMONIALS = [
  {
    quote:
      "This platform replaced three different tools I was paying for. My clients love the property search portal.",
    name: "Sarah Mitchell",
    title: "Top Producer, ABC Realty",
    rating: 5,
  },
  {
    quote:
      "The drip campaigns and behavioral alerts helped me close 40% more deals in my first year.",
    name: "David Chen",
    title: "Team Lead, Coastal Properties",
    rating: 5,
  },
  {
    quote:
      "Setting up my branded website took 15 minutes. My clients think I hired a developer.",
    name: "Maria Rodriguez",
    title: "Solo Agent, Sunshine Real Estate",
    rating: 5,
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

const PLAN_FEATURES = {
  solo: [
    "Unlimited contacts",
    "Branded subdomain",
    "500 SMS / 5,000 emails per month",
    "All core features",
    "Property search portal",
  ],
  team: [
    "Everything in Solo",
    "Custom domain included",
    "Team management & lead routing",
    "1,500 SMS / 15,000 emails per month",
    "Priority support",
  ],
  brokerage: [
    "Everything in Team",
    "Brokerage-wide reporting",
    "API access",
    "5,000 SMS / 50,000 emails per month",
    "Dedicated onboarding",
  ],
};

/* ────────────────────── Page ────────────────────── */

export default function MarketingHome() {
  return (
    <div>
      {/* ─── Hero Section ─── */}
      <section className="relative overflow-hidden bg-warm-cream">
        {/* Decorative background curve */}
        <div
          className="pointer-events-none absolute inset-0 opacity-30"
          aria-hidden="true"
        >
          <div className="absolute -right-40 -top-40 h-[600px] w-[600px] rounded-full bg-warm-gold/20 blur-3xl" />
          <div className="absolute -bottom-20 -left-20 h-[400px] w-[400px] rounded-full bg-deep-purple/10 blur-3xl" />
        </div>

        <div className="relative mx-auto flex max-w-6xl flex-col items-center gap-8 px-6 pb-20 pt-20 text-center lg:pt-28">
          {/* Badge */}
          <AnimateIn delay={0}>
            <div className="inline-flex items-center gap-2 rounded-full border border-soft-beige bg-white px-4 py-1.5 text-sm text-dark-mauve shadow-sm">
              <span className="inline-block h-2 w-2 rounded-full bg-success animate-pulse" />
              14-day free trial &mdash; no credit card required
            </div>
          </AnimateIn>

          {/* Headline */}
          <AnimateIn delay={0.1}>
            <h1 className="text-display-xl max-w-4xl text-near-black">
              The All-in-One Platform for{" "}
              <span className="relative inline-block text-deep-purple">
                Modern Real Estate Agents
                <svg
                  className="absolute -bottom-2 left-0 w-full text-warm-gold"
                  viewBox="0 0 400 12"
                  fill="none"
                  aria-hidden="true"
                  preserveAspectRatio="none"
                >
                  <path
                    d="M2 8c80-6 160-6 200-2s120 4 196-2"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
            </h1>
          </AnimateIn>

          {/* Subheadline */}
          <AnimateIn delay={0.2}>
            <p className="max-w-2xl text-lg leading-relaxed text-dark-mauve">
              CRM, branded website, IDX property search, transaction management,
              and automated marketing — all under your own brand and domain.
              Replace 5 tools with one.
            </p>
          </AnimateIn>

          {/* CTAs */}
          <AnimateIn delay={0.3}>
            <div className="flex flex-wrap justify-center gap-4">
              <Link
                href="/dashboard/onboarding"
                className="group inline-flex h-12 items-center gap-2 rounded-xl bg-warm-gold px-6 text-base font-semibold text-near-black shadow-md transition-all hover:bg-warm-gold/90 hover:shadow-lg active:scale-[0.98]"
              >
                Start Your Free Trial
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <Link
                href="/pricing"
                className="inline-flex h-12 items-center gap-2 rounded-xl border border-tan bg-white px-6 text-base font-medium text-near-black shadow-sm transition-all hover:border-soft-beige hover:bg-warm-cream hover:shadow-md"
              >
                View Pricing
              </Link>
            </div>
          </AnimateIn>

          {/* Hero stat cards — Filko-style colored cards */}
          <AnimateStagger className="mt-8 grid w-full max-w-3xl grid-cols-1 gap-4 sm:grid-cols-3">
            {[
              { label: "Active Agents", value: "500+", bg: "bg-warm-gold" },
              { label: "Leads Captured", value: "120K+", bg: "bg-deep-purple text-white" },
              { label: "Deals Closed", value: "$2.1B+", bg: "bg-near-black text-warm-cream" },
            ].map((stat) => (
              <AnimateStaggerItem key={stat.label}>
                <div
                  className={`flex flex-col items-center gap-1 rounded-2xl px-6 py-5 shadow-md ${stat.bg}`}
                >
                  <span className="font-heading text-2xl font-bold">
                    {stat.value}
                  </span>
                  <span className="text-xs font-medium opacity-80">
                    {stat.label}
                  </span>
                </div>
              </AnimateStaggerItem>
            ))}
          </AnimateStagger>
        </div>
      </section>

      {/* ─── Social Proof Bar ─── */}
      <section className="border-y border-soft-beige bg-white py-5">
        <div className="mx-auto max-w-5xl px-6 text-center">
          <p className="text-sm font-medium text-muted-sage">
            Trusted by agents and teams across Florida — from solo producers to
            multi-office brokerages
          </p>
        </div>
      </section>

      {/* ─── Features Section ─── */}
      <section id="features" className="bg-white py-24">
        <div className="mx-auto max-w-6xl px-6">
          <AnimateIn>
            <div className="text-center">
              <h2 className="text-display-lg text-near-black">
                Everything You Need to Win
              </h2>
              <p className="mt-3 text-lg text-dark-mauve">
                One platform that handles your entire real estate business.
              </p>
            </div>
          </AnimateIn>

          <AnimateStagger className="mt-16 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              const isGold = feature.color === "warm-gold";
              return (
                <AnimateStaggerItem key={feature.title}>
                  <div className="group relative flex flex-col gap-4 rounded-2xl border border-soft-beige bg-white p-6 shadow-sm transition-all hover:shadow-md hover:-translate-y-0.5">
                    {/* Icon */}
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-xl ${
                        isGold
                          ? "bg-warm-gold-light text-warm-gold"
                          : "bg-deep-purple-light text-deep-purple"
                      }`}
                    >
                      <Icon className="h-5 w-5" strokeWidth={1.5} />
                    </div>
                    {/* Content */}
                    <h3 className="font-heading text-base font-semibold text-near-black">
                      {feature.title}
                    </h3>
                    <p className="text-sm leading-relaxed text-dark-mauve">
                      {feature.description}
                    </p>
                  </div>
                </AnimateStaggerItem>
              );
            })}
          </AnimateStagger>
        </div>
      </section>

      {/* ─── How It Works ─── */}
      <section className="border-y border-soft-beige bg-warm-cream py-24">
        <div className="mx-auto max-w-4xl px-6">
          <AnimateIn>
            <h2 className="text-center text-display-lg text-near-black">
              Up and Running in 30 Minutes
            </h2>
          </AnimateIn>

          <div className="mt-16 grid grid-cols-1 gap-12 md:grid-cols-3">
            {STEPS.map((step, i) => (
              <AnimateIn key={step.number} delay={i * 0.15}>
                <div className="relative text-center">
                  {/* Step number */}
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-warm-gold font-heading text-xl font-bold text-near-black shadow-md">
                    {step.number}
                  </div>
                  {/* Connector line (hidden on mobile and last item) */}
                  {i < STEPS.length - 1 && (
                    <div className="absolute right-0 top-7 hidden h-px w-[calc(100%-3.5rem)] translate-x-full border-t-2 border-dashed border-soft-beige md:block" />
                  )}
                  <h3 className="mt-5 font-heading text-lg font-semibold text-near-black">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-dark-mauve">
                    {step.description}
                  </p>
                </div>
              </AnimateIn>
            ))}
          </div>
        </div>
      </section>

      {/* ─── Pricing Preview ─── */}
      <section id="pricing" className="bg-white py-24">
        <div className="mx-auto max-w-5xl px-6">
          <AnimateIn>
            <div className="text-center">
              <h2 className="text-display-lg text-near-black">
                Simple, Transparent Pricing
              </h2>
              <p className="mt-3 text-lg text-dark-mauve">
                Start free for 14 days. Upgrade, downgrade, or cancel anytime.
              </p>
            </div>
          </AnimateIn>

          <AnimateStagger className="mt-14 grid grid-cols-1 gap-6 md:grid-cols-3">
            {/* Solo */}
            <AnimateStaggerItem>
              <div className="flex h-full flex-col rounded-2xl border border-soft-beige bg-white p-8 shadow-sm">
                <h3 className="font-heading text-lg font-bold text-near-black">
                  {SUBSCRIPTION_TIERS.solo.name}
                </h3>
                <div className="mt-3">
                  <span className="font-heading text-4xl font-bold text-near-black">
                    ${SUBSCRIPTION_TIERS.solo.price}
                  </span>
                  <span className="text-dark-mauve">/mo</span>
                </div>
                <ul className="mt-6 flex-1 space-y-3">
                  {PLAN_FEATURES.solo.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm text-dark-mauve">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                      {f}
                    </li>
                  ))}
                </ul>
                <Link
                  href="/dashboard/onboarding"
                  className="mt-8 flex h-11 items-center justify-center rounded-xl border border-tan bg-white text-sm font-semibold text-near-black transition-all hover:border-soft-beige hover:bg-warm-cream hover:shadow-md"
                >
                  Start Free Trial
                </Link>
              </div>
            </AnimateStaggerItem>

            {/* Team — highlighted */}
            <AnimateStaggerItem>
              <div className="relative flex h-full flex-col rounded-2xl border-2 border-deep-purple bg-white p-8 shadow-lg">
                <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 rounded-full bg-deep-purple px-4 py-1 text-xs font-semibold text-white">
                  Most Popular
                </span>
                <h3 className="font-heading text-lg font-bold text-near-black">
                  {SUBSCRIPTION_TIERS.team.name}
                </h3>
                <div className="mt-3">
                  <span className="font-heading text-4xl font-bold text-near-black">
                    ${SUBSCRIPTION_TIERS.team.basePrice}
                  </span>
                  <span className="text-dark-mauve">/mo</span>
                  <p className="mt-1 text-sm text-muted-sage">
                    + ${SUBSCRIPTION_TIERS.team.seatPrice}/seat/mo
                  </p>
                </div>
                <ul className="mt-6 flex-1 space-y-3">
                  {PLAN_FEATURES.team.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm text-dark-mauve">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                      {f}
                    </li>
                  ))}
                </ul>
                <Link
                  href="/dashboard/onboarding"
                  className="mt-8 flex h-11 items-center justify-center rounded-xl bg-deep-purple text-sm font-semibold text-white transition-all hover:bg-deep-purple/90 hover:shadow-lg active:scale-[0.98]"
                >
                  Start Free Trial
                </Link>
              </div>
            </AnimateStaggerItem>

            {/* Brokerage */}
            <AnimateStaggerItem>
              <div className="flex h-full flex-col rounded-2xl border border-soft-beige bg-white p-8 shadow-sm">
                <h3 className="font-heading text-lg font-bold text-near-black">
                  {SUBSCRIPTION_TIERS.brokerage.name}
                </h3>
                <div className="mt-3">
                  <span className="font-heading text-4xl font-bold text-near-black">
                    ${SUBSCRIPTION_TIERS.brokerage.basePrice}
                  </span>
                  <span className="text-dark-mauve">/mo</span>
                  <p className="mt-1 text-sm text-muted-sage">
                    + ${SUBSCRIPTION_TIERS.brokerage.seatPrice}/seat/mo
                  </p>
                </div>
                <ul className="mt-6 flex-1 space-y-3">
                  {PLAN_FEATURES.brokerage.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm text-dark-mauve">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                      {f}
                    </li>
                  ))}
                </ul>
                <Link
                  href="/dashboard/onboarding"
                  className="mt-8 flex h-11 items-center justify-center rounded-xl border border-tan bg-white text-sm font-semibold text-near-black transition-all hover:border-soft-beige hover:bg-warm-cream hover:shadow-md"
                >
                  Start Free Trial
                </Link>
              </div>
            </AnimateStaggerItem>
          </AnimateStagger>

          <AnimateIn delay={0.3}>
            <div className="mt-8 text-center">
              <Link
                href="/pricing"
                className="inline-flex items-center gap-1 text-sm font-medium text-deep-purple transition-colors hover:text-deep-purple/80"
              >
                View full plan comparison
                <ChevronRight className="h-4 w-4" />
              </Link>
            </div>
          </AnimateIn>
        </div>
      </section>

      {/* ─── Testimonials ─── */}
      <section className="border-y border-soft-beige bg-warm-cream py-24">
        <div className="mx-auto max-w-5xl px-6">
          <AnimateIn>
            <h2 className="text-center text-display-lg text-near-black">
              What Agents Are Saying
            </h2>
          </AnimateIn>

          <AnimateStagger className="mt-14 grid grid-cols-1 gap-6 md:grid-cols-3">
            {TESTIMONIALS.map((t) => (
              <AnimateStaggerItem key={t.name}>
                <div className="flex h-full flex-col rounded-2xl border border-soft-beige bg-white p-6 shadow-sm">
                  {/* Stars */}
                  <div className="flex gap-0.5">
                    {Array.from({ length: t.rating }).map((_, i) => (
                      <Star
                        key={i}
                        className="h-4 w-4 fill-warm-gold text-warm-gold"
                      />
                    ))}
                  </div>
                  {/* Quote */}
                  <p className="mt-4 flex-1 text-sm italic leading-relaxed text-dark-mauve">
                    &ldquo;{t.quote}&rdquo;
                  </p>
                  {/* Author */}
                  <div className="mt-5 flex items-center gap-3 border-t border-soft-beige pt-4">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-deep-purple-light font-heading text-sm font-bold text-deep-purple">
                      {t.name
                        .split(" ")
                        .map((n) => n[0])
                        .join("")}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-near-black">
                        {t.name}
                      </p>
                      <p className="text-xs text-muted-sage">{t.title}</p>
                    </div>
                  </div>
                </div>
              </AnimateStaggerItem>
            ))}
          </AnimateStagger>
        </div>
      </section>

      {/* ─── FAQ Section ─── */}
      <section id="faq" className="bg-white py-24">
        <div className="mx-auto max-w-3xl px-6">
          <AnimateIn>
            <h2 className="text-center text-display-lg text-near-black">
              Frequently Asked Questions
            </h2>
          </AnimateIn>

          <div className="mt-14 space-y-4">
            {FAQ_ITEMS.map((faq, i) => (
              <AnimateIn key={faq.question} delay={i * 0.05}>
                <details className="group rounded-2xl border border-soft-beige bg-white shadow-sm transition-shadow open:shadow-md">
                  <summary className="flex cursor-pointer items-center justify-between px-6 py-5 text-sm font-semibold text-near-black [&::-webkit-details-marker]:hidden">
                    {faq.question}
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-sage transition-transform group-open:rotate-90" />
                  </summary>
                  <div className="px-6 pb-5">
                    <p className="text-sm leading-relaxed text-dark-mauve">
                      {faq.answer}
                    </p>
                  </div>
                </details>
              </AnimateIn>
            ))}
          </div>
        </div>
      </section>

      {/* ─── Final CTA ─── */}
      <section className="relative overflow-hidden bg-warm-gold py-20">
        {/* Decorative elements */}
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <div className="absolute -right-20 -top-20 h-60 w-60 rounded-full bg-white/10 blur-2xl" />
          <div className="absolute -bottom-10 -left-10 h-40 w-40 rounded-full bg-deep-purple/10 blur-2xl" />
        </div>

        <div className="relative mx-auto max-w-3xl px-6 text-center">
          <AnimateIn>
            <h2 className="text-display-lg text-near-black">
              Ready to Grow Your Business?
            </h2>
            <p className="mt-4 text-lg text-near-black/70">
              Join hundreds of agents who have simplified their business with{" "}
              {PLATFORM_NAME}. Start your free trial today.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-4">
              <Link
                href="/dashboard/onboarding"
                className="group inline-flex h-12 items-center gap-2 rounded-xl bg-near-black px-6 text-base font-semibold text-warm-cream shadow-lg transition-all hover:bg-near-black/90 hover:shadow-xl active:scale-[0.98]"
              >
                Start Your 14-Day Free Trial
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </div>
            <p className="mt-4 text-sm text-near-black/60">
              No credit card required. Cancel anytime.
            </p>
          </AnimateIn>
        </div>
      </section>
    </div>
  );
}

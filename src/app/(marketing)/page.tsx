import { oldPageShown } from "@/lib/feature-readiness";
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
import { EngravedMonogram } from "@/components/shared/engraved";
import {
  ContactPicture,
  ContactsListPicture,
  FlyerLayoutsPicture,
  FlyerPicture,
  StagePicture,
  TasksPicture,
  TodayPicture,
} from "@/components/marketing/product-pictures";

/* ────────────────────── Data ────────────────────── */

const FEATURES = [
  {
    title: "CRM & Contact Management",
    description:
      "Track every lead with behavioral scoring, automated tagging, and full communication history.",
    icon: Users,
    accent: "primary" as const,
  },
  {
    title: "Branded Agent Website",
    description:
      "Launch a professional website under your own domain in minutes. Your logo, your colors, your brand.",
    icon: Globe,
    accent: "secondary" as const,
  },
  {
    title: "IDX Property Search",
    description:
      "Give clients MLS-connected search with saved searches, favorites, and instant alerts.",
    icon: Search,
    accent: "tertiary" as const,
  },
  {
    title: "Email & SMS Campaigns",
    description:
      "Beautiful emails and SMS from your brand. Drip campaigns, newsletters, and open tracking built in.",
    icon: Mail,
    accent: "primary" as const,
  },
  {
    title: "Transaction Management",
    description:
      "Track every deal from contract to close with checklists, deadlines, and document storage.",
    icon: FileText,
    accent: "secondary" as const,
  },
  {
    title: "QR Codes & Open House",
    description:
      "Generate trackable QR codes for signs and flyers. Capture registrations and auto-follow-up.",
    icon: QrCode,
    accent: "tertiary" as const,
  },
  {
    title: "Behavioral Intelligence",
    description:
      "Know when clients are actively searching. Lead scoring and smart alerts for your hottest leads.",
    icon: BarChart3,
    accent: "primary" as const,
  },
  {
    title: "Everything Under Your Brand",
    description:
      "Custom domain, your logo, your colors. Clients see your brand at every touchpoint.",
    icon: Paintbrush,
    accent: "secondary" as const,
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

// TODO: Replace with real customer testimonials before go-to-market launch
const TESTIMONIALS: { quote: string; name: string; title: string }[] = [];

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

/* ────────────────────── Shared presentation ────────────────────── */

const band = "px-6 py-20 sm:px-8 sm:py-24 lg:py-28";
const lead = "text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8";
const onForestPrimary =
  "group inline-flex h-12 items-center justify-center gap-2 rounded-md bg-paper px-7 text-base font-medium text-forest shadow-soft transition-colors hover:bg-cream active:scale-[0.98]";
const onForestOutline =
  "inline-flex h-12 items-center justify-center gap-2 rounded-md border border-cream/35 px-7 text-base font-medium text-cream transition-colors hover:border-cream/60 hover:bg-cream/10";
const planCard =
  "flex h-full flex-col rounded-xl bg-card p-8 shadow-soft ring-1 ring-border";
const planName = "text-display-md text-foreground";
const planPrice = "font-display tabular-nums text-5xl text-foreground";
const planOutlineButton =
  "mt-10 flex h-11 items-center justify-center rounded-md border border-input bg-card text-sm font-medium text-foreground transition-colors hover:border-gold hover:bg-accent";

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
      <p className="eyebrow">{eyebrow}</p>
      <span className="gold-rule mt-4" aria-hidden="true" />
      <h2 className="mt-6 text-display-lg text-foreground">{title}</h2>
      {description && <p className={`mt-4 ${lead}`}>{description}</p>}
    </div>
  );
}

function PlanFeatureList({ items }: { items: string[] }) {
  return (
    <ul className="mt-8 flex-1 space-y-3.5 border-t pt-8">
      {items.map((f) => (
        <li
          key={f}
          className="flex items-start gap-3 text-sm leading-6 text-muted-foreground"
        >
          <Check
            className="mt-1 h-4 w-4 shrink-0 text-gold-deep"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          {f}
        </li>
      ))}
    </ul>
  );
}

/* ────────────────────── Page ────────────────────── */

function FullMarketingHome() {
  return (
    <div>
      {/* ─── Hero Section ─── */}
      <section className="surface-forest relative overflow-hidden">
        <div className="relative mx-auto flex max-w-6xl flex-col items-center px-6 pb-20 pt-24 text-center sm:px-8 sm:pt-28 lg:pb-24 lg:pt-32">
          <AnimateIn>
            <div className="flex flex-col items-center">
              <p className="eyebrow !text-gold-bright">{PLATFORM_NAME}</p>
              <span className="gold-rule mt-5" aria-hidden="true" />
            </div>
          </AnimateIn>

          {/* Headline */}
          <AnimateIn delay={0.1}>
            <h1 className="mt-8 max-w-4xl text-display-xl text-cream">
              The All-in-One Platform for{" "}
              <span className="relative inline-block text-gold-bright">
                Modern Real Estate Agents
              </span>
            </h1>
          </AnimateIn>

          {/* Subheadline */}
          <AnimateIn delay={0.2}>
            <p className="mt-8 max-w-2xl text-base leading-7 text-cream/75 sm:text-lg sm:leading-8">
              CRM, branded website, IDX property search, transaction management,
              and automated marketing — all under your own brand and domain.
              Replace 5 tools with one.
            </p>
          </AnimateIn>

          {/* CTAs */}
          <AnimateIn delay={0.3}>
            <div className="mt-10 flex flex-wrap justify-center gap-4">
              <Link href="/sign-up" className={onForestPrimary}>
                Start Your Free Trial
                <ArrowRight
                  className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                  strokeWidth={1.5}
                />
              </Link>
              <Link href="/pricing" className={onForestOutline}>
                View Pricing
              </Link>
            </div>
          </AnimateIn>

          {/* Hero value props */}
          <AnimateStagger className="mt-20 grid w-full max-w-3xl grid-cols-1 divide-y divide-cream/15 border-t border-cream/15 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            {[
              {
                label: "Replace 5+ Tools",
                value: "All-in-One",
              },
              {
                label: "Setup Time",
                value: "30 min",
              },
              {
                label: "Free Trial",
                value: "14 days",
              },
            ].map((stat) => (
              <AnimateStaggerItem key={stat.label}>
                <div className="flex flex-col items-center gap-2 px-6 py-7">
                  <span className="font-display tabular-nums text-3xl text-cream">
                    {stat.value}
                  </span>
                  <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.22em] text-cream/60">
                    {stat.label}
                  </span>
                </div>
              </AnimateStaggerItem>
            ))}
          </AnimateStagger>
        </div>
        <div className="gold-hairline" aria-hidden="true" />
      </section>

      {/* ─── Social Proof ─── */}
      <section className="border-b bg-card py-7">
        <div className="mx-auto max-w-5xl px-6 text-center">
          <p className="text-sm tracking-wide text-muted-foreground">
            Trusted by agents and teams across Florida — from solo producers to
            multi-office brokerages
          </p>
        </div>
      </section>

      {/* ─── Features ─── */}
      <section id="features" className={`bg-background ${band}`}>
        <div className="mx-auto max-w-6xl">
          <AnimateIn>
            <SectionHeading
              eyebrow="The platform"
              title="Everything You Need to Win"
              description="One platform that handles your entire real estate business."
            />
          </AnimateIn>

          <AnimateStagger className="mt-16 grid grid-cols-1 gap-x-10 gap-y-14 sm:grid-cols-2 lg:mt-20 lg:grid-cols-4">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <AnimateStaggerItem key={feature.title}>
                  <div className="flex flex-col">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gold-wash text-gold-deep">
                      <Icon
                        className="h-5 w-5"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    </div>
                    <h3 className="mt-6 text-xl leading-7 text-foreground">
                      {feature.title}
                    </h3>
                    <p className="mt-3 text-sm leading-6 text-muted-foreground">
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
      <section className={`border-y bg-linen ${band}`}>
        <div className="mx-auto max-w-5xl">
          <AnimateIn>
            <SectionHeading
              eyebrow="Getting started"
              title="Up and Running in 30 Minutes"
            />
          </AnimateIn>

          <div className="mt-16 grid grid-cols-1 gap-12 md:grid-cols-3 md:gap-10 lg:mt-20">
            {STEPS.map((step, i) => (
              <AnimateIn key={step.number} delay={i * 0.15}>
                <div className="border-t border-input pt-7">
                  <div className="font-display tabular-nums text-5xl leading-none text-gold-deep">
                    {step.number}
                  </div>
                  <h3 className="mt-6 text-xl leading-7 text-foreground">
                    {step.title}
                  </h3>
                  <p className="mt-3 text-sm leading-6 text-muted-foreground">
                    {step.description}
                  </p>
                </div>
              </AnimateIn>
            ))}
          </div>
        </div>
      </section>

      {/* ─── Pricing ─── */}
      <section id="pricing" className={`bg-background ${band}`}>
        <div className="mx-auto max-w-5xl">
          <AnimateIn>
            <SectionHeading
              eyebrow="Plans"
              title="Simple, Transparent Pricing"
              description="Start free for 14 days. Upgrade, downgrade, or cancel anytime."
            />
          </AnimateIn>

          <AnimateStagger className="mt-16 grid grid-cols-1 gap-8 md:grid-cols-3 md:gap-6 lg:mt-20">
            {/* Solo */}
            <AnimateStaggerItem className="h-full">
              <div className={planCard}>
                <h3 className={planName}>{SUBSCRIPTION_TIERS.solo.name}</h3>
                <div className="mt-5">
                  <span className={planPrice}>
                    ${SUBSCRIPTION_TIERS.solo.price}
                  </span>
                  <span className="text-muted-foreground">/mo</span>
                </div>
                <PlanFeatureList items={PLAN_FEATURES.solo} />
                <Link href="/sign-up" className={planOutlineButton}>
                  Start Free Trial
                </Link>
              </div>
            </AnimateStaggerItem>

            {/* Team — highlighted */}
            <AnimateStaggerItem className="h-full">
              <div className="relative flex h-full flex-col rounded-xl bg-card p-8 shadow-md ring-1 ring-forest">
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-forest px-3.5 py-1 text-[0.6875rem] font-semibold uppercase tracking-[0.18em] text-gold-bright">
                  Most Popular
                </span>
                <h3 className={planName}>{SUBSCRIPTION_TIERS.team.name}</h3>
                <div className="mt-5">
                  <span className={planPrice}>
                    ${SUBSCRIPTION_TIERS.team.basePrice}
                  </span>
                  <span className="text-muted-foreground">/mo</span>
                  <p className="mt-2 text-sm text-muted-foreground">
                    + ${SUBSCRIPTION_TIERS.team.seatPrice}/seat/mo
                  </p>
                </div>
                <PlanFeatureList items={PLAN_FEATURES.team} />
                <Link
                  href="/sign-up"
                  className="mt-10 flex h-11 items-center justify-center rounded-md bg-primary text-sm font-medium text-primary-foreground transition-colors hover:bg-forest-soft active:scale-[0.98]"
                >
                  Start Free Trial
                </Link>
              </div>
            </AnimateStaggerItem>

            {/* Brokerage */}
            <AnimateStaggerItem className="h-full">
              <div className={planCard}>
                <h3 className={planName}>
                  {SUBSCRIPTION_TIERS.brokerage.name}
                </h3>
                <div className="mt-5">
                  <span className={planPrice}>
                    ${SUBSCRIPTION_TIERS.brokerage.basePrice}
                  </span>
                  <span className="text-muted-foreground">/mo</span>
                  <p className="mt-2 text-sm text-muted-foreground">
                    + ${SUBSCRIPTION_TIERS.brokerage.seatPrice}/seat/mo
                  </p>
                </div>
                <PlanFeatureList items={PLAN_FEATURES.brokerage} />
                <Link href="/sign-up" className={planOutlineButton}>
                  Start Free Trial
                </Link>
              </div>
            </AnimateStaggerItem>
          </AnimateStagger>

          <AnimateIn delay={0.3}>
            <div className="mt-12 text-center">
              <Link
                href="/pricing"
                className="inline-flex items-center gap-1.5 rounded-sm border-b border-gold/60 pb-1 text-sm font-medium text-primary transition-colors hover:border-gold hover:text-forest-soft"
              >
                View full plan comparison
                <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
              </Link>
            </div>
          </AnimateIn>
        </div>
      </section>

      {/* ─── Testimonials (hidden until real testimonials are added) ─── */}
      {TESTIMONIALS.length > 0 && (
        <section className={`border-y bg-linen ${band}`}>
          <div className="mx-auto max-w-5xl">
            <AnimateIn>
              <h2 className="text-center text-display-lg text-foreground">
                What Agents Are Saying
              </h2>
            </AnimateIn>

            <AnimateStagger className="mt-16 grid grid-cols-1 gap-6 md:grid-cols-3">
              {TESTIMONIALS.map((t) => (
                <AnimateStaggerItem key={t.name} className="h-full">
                  <div className="flex h-full flex-col rounded-xl bg-card p-8 shadow-soft ring-1 ring-border">
                    <div className="flex gap-1">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className="h-3.5 w-3.5 fill-gold text-gold"
                          strokeWidth={1.5}
                        />
                      ))}
                    </div>
                    <p className="mt-5 flex-1 text-sm leading-7 text-muted-foreground">
                      &ldquo;{t.quote}&rdquo;
                    </p>
                    <div className="mt-6 flex items-center gap-3 border-t pt-5">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gold-wash font-display text-sm text-gold-deep">
                        {t.name
                          .split(" ")
                          .map((n) => n[0])
                          .join("")}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          {t.name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {t.title}
                        </p>
                      </div>
                    </div>
                  </div>
                </AnimateStaggerItem>
              ))}
            </AnimateStagger>
          </div>
        </section>
      )}

      {/* ─── FAQ ─── */}
      <section id="faq" className={`border-t bg-card ${band}`}>
        <div className="mx-auto max-w-3xl">
          <AnimateIn>
            <SectionHeading
              eyebrow="Questions"
              title="Frequently Asked Questions"
            />
          </AnimateIn>

          <div className="mt-14 border-t">
            {FAQ_ITEMS.map((faq, i) => (
              <AnimateIn key={faq.question} delay={i * 0.05}>
                <details className="group border-b [&::-webkit-details-marker]:hidden">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-6 rounded-sm py-6 font-display text-lg leading-7 text-foreground transition-colors hover:text-primary [&::-webkit-details-marker]:hidden">
                    {faq.question}
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-gold-deep transition-transform group-open:rotate-90"
                      strokeWidth={1.5}
                    />
                  </summary>
                  <div className="pb-7 pr-10">
                    <p className="text-sm leading-7 text-muted-foreground">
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
      <section className="surface-forest relative overflow-hidden px-6 py-24 sm:px-8 lg:py-32">
        <div className="relative mx-auto max-w-3xl text-center">
          <AnimateIn>
            <span className="gold-rule mx-auto" aria-hidden="true" />
            <h2 className="mt-8 text-display-lg text-cream">
              Ready to Grow Your Business?
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-cream/75 sm:text-lg sm:leading-8">
              Simplify your entire real estate business with {PLATFORM_NAME}.
              Start your free trial today.
            </p>
            <div className="mt-10 flex flex-wrap justify-center gap-4">
              <Link href="/sign-up" className={onForestPrimary}>
                Start Your 14-Day Free Trial
                <ArrowRight
                  className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                  strokeWidth={1.5}
                />
              </Link>
            </div>
            <p className="mt-6 text-sm text-cream/55">
              No credit card required. Cancel anytime.
            </p>
          </AnimateIn>
        </div>
      </section>
    </div>
  );
}

/* ────────────────────── The home page visitors see ────────────────────── */

const WAY_IN = "/dashboard/contacts";
/* Bands of 96–160px; one idea in each. */
const homeBand = "px-6 py-24 sm:px-10 sm:py-32 lg:py-40";
const homeList = "mt-10 space-y-4 border-t border-border pt-8";

/**
 * One finished part of the product per band, in the Features page's own words (features/page.tsx), beside a picture
 * of it made of pretend data. `No. 01` and the rule are for the eye; the heading says what the band is.
 */
const HOME_BANDS = [
  {
    number: "No. 01",
    title: "Contacts",
    description: "The people you know, and what you need to remember about them.",
    details: [
      "Names, phones, emails and mailing addresses, with a second person in the same household",
      "Your own tags, and how you met",
      "Bring your list in from a CSV or Excel (.xlsx) file, and choose what happens to people you already have",
    ],
  },
  {
    number: "No. 02",
    title: "Each listing, one stage at a time",
    description: "Win the listing, Prep, Marketing, Live, Under contract, Closed. Each stage has its own short list of steps.",
    details: ["A checklist for the stage the house is in, so you see what is next", "Only the tools that stage needs, not all of them at once"],
  },
  {
    number: "No. 03",
    title: "Flyers",
    description: "A one-page flyer for the house, made from the description you approved.",
    details: ["Four layouts, from one big photo to a whole gallery", "Your logo, photo, colors and contact details", "Download it as a PDF, ready to print"],
  },
  {
    number: "No. 04",
    title: "Tasks and Today",
    description: "What to do next, without keeping it all in your head.",
    details: [
      "Tasks with a due date and a priority, linked to a contact if you like",
      "Today shows the showing agents to get back to and your recent open house visitors",
    ],
  },
] as const;

/* How far the band's content sits from the window's left edge, so a panel can run out to it. */
const TO_LEFT_EDGE = "-left-6 sm:-left-10 lg:left-[calc(-1_*_max(2.5rem,_(100vw_-_72rem)_/_2))]";

/** Each band's picture, about a third larger on a wide screen, and each set a little differently. */
function HomeBandPicture({ at }: { at: number }) {
  if (at === 0) {
    // Overlapping papers: the list, and a note laid across its corner.
    return (
      <div className="relative mx-auto w-full max-w-[28rem] pb-16 xl:mx-0 xl:origin-left xl:scale-[1.25]">
        <ContactsListPicture className="settle" />
        <div data-illustration aria-hidden="true" className="settle absolute -bottom-2 right-0 w-[15rem] rounded-xl bg-linen p-4 shadow-soft ring-1 ring-sand [animation-delay:120ms] sm:-right-8">
          <p className="text-[0.625rem] font-semibold uppercase leading-4 tracking-[0.2em] text-gold-deep">Note</p>
          <p className="mt-2 font-display text-base leading-6 text-foreground">Prefers a call after five. Sam handles the paperwork.</p>
        </div>
      </div>
    );
  }
  if (at === 1) {
    // On a forest panel that runs out to the window's edge.
    return (
      <div className="relative py-12 lg:py-16">
        <div aria-hidden="true" className={`surface-forest absolute inset-y-0 right-[18%] isolate overflow-hidden rounded-r-2xl ${TO_LEFT_EDGE}`}>
          <div className="engraved" />
        </div>
        <StagePicture className="settle relative ml-auto xl:origin-right xl:scale-[1.15]" />
      </div>
    );
  }
  if (at === 2) {
    // Rises into the band above.
    return <FlyerLayoutsPicture className="settle relative z-10 mx-auto lg:-mt-64 xl:origin-top xl:scale-[1.3]" />;
  }
  // The task list, with Today's short list tucked behind it.
  return (
    <div className="relative mx-auto w-full max-w-[30rem] pt-20 xl:origin-right xl:scale-[1.2]">
      <TodayPicture className="settle absolute -top-2 left-10 -rotate-[2deg] [animation-delay:120ms]" />
      <TasksPicture className="settle relative" />
    </div>
  );
}

export default function MarketingHome() {
  return oldPageShown("marketingHome") ? (
    <FullMarketingHome />
  ) : (
    <div>
      <section className="surface-forest relative isolate overflow-hidden">
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          <div className="engraved" />
          <EngravedMonogram className="watermark -left-[12%] top-1/2 hidden h-[135%] w-auto -translate-y-1/2 lg:block" />
        </div>
        <div className="mx-auto grid max-w-7xl items-center gap-16 px-6 pb-24 pt-20 sm:px-10 sm:pb-32 sm:pt-28 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-10 lg:pb-40 lg:pt-36">
          <div>
            <p className="eyebrow !text-gold-bright">{PLATFORM_NAME}</p>
            <span className="gold-rule rule-draw mt-5" aria-hidden="true" />
            <h1 className="mt-9 max-w-[11ch] text-[clamp(2.875rem,7vw,5.75rem)] leading-[0.98] tracking-[-0.02em] text-cream">
              A clear home for your contacts.
            </h1>
            <p className="mt-9 max-w-md text-base leading-7 text-cream/80 sm:text-lg sm:leading-8">
              Keep people, household details, mailing addresses, and follow-up
              work together. Bring your existing list and make it your own.
            </p>
            <Link href={WAY_IN} className={`mt-11 ${onForestPrimary}`}>
              Open your workspace
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" strokeWidth={1.5} aria-hidden="true" />
            </Link>
          </div>
          {/* The product, in paper. On a wide screen the flyer stands whole at the back right; narrower, it is left out
              rather than shown half-hidden. It does not fade in: a turned card left mid-fade reads as a ghost. */}
          <div className="relative mx-auto h-[27rem] w-full max-w-[22rem] sm:h-[30rem] sm:max-w-[34rem] lg:h-[37rem] lg:max-w-none">
            <FlyerPicture className="absolute right-0 top-0 z-0 hidden rotate-[2deg] ring-gold-bright/35! lg:block" />
            <ContactPicture className="settle absolute left-0 top-6 z-10 [animation-delay:120ms] sm:top-16 lg:top-20" />
            <TodayPicture className="settle absolute bottom-0 right-0 z-20 [animation-delay:240ms] sm:right-10 lg:left-[22%] lg:right-auto" />
          </div>
        </div>
        <div className="gold-hairline hairline-shimmer absolute inset-x-0 bottom-0" aria-hidden="true" />
      </section>

      {HOME_BANDS.map((band, at) => (
        <section key={band.title} className={`${homeBand} ${at % 2 === 1 ? "bg-card" : "bg-background"} ${at > 0 ? "border-t border-border" : ""}`}>
          <div className="mx-auto grid max-w-6xl items-center gap-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-24">
            <div className={at % 2 === 1 ? "lg:order-2" : ""}>
              <p aria-hidden="true" className="eyebrow">
                {band.number}
              </p>
              <span className="gold-rule mt-4" aria-hidden="true" />
              <h2 className="mt-8 font-display font-normal text-[clamp(2.25rem,4.4vw,3.5rem)] leading-[1.04] tracking-[-0.015em] text-foreground">{band.title}</h2>
              <p className="mt-6 max-w-md text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">{band.description}</p>
              <ul className={homeList}>
                {band.details.map((detail) => (
                  <li key={detail} className="flex items-start gap-3.5 text-sm leading-6 text-foreground">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-gold-deep" strokeWidth={1.5} aria-hidden="true" />
                    {detail}
                  </li>
                ))}
              </ul>
            </div>
            <div className={`${at % 2 === 1 ? "lg:order-1" : ""} ${at === 2 ? "lg:self-start" : ""}`}>
              <HomeBandPicture at={at} />
            </div>
          </div>
        </section>
      ))}

      <section className="surface-forest relative isolate overflow-hidden">
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          <div className="engraved" />
        </div>
        <div className="gold-hairline absolute inset-x-0 top-0" aria-hidden="true" />
        <div className="mx-auto flex max-w-4xl flex-col items-center px-6 py-24 text-center sm:px-10 sm:py-32 lg:py-36">
          <span className="gold-rule" aria-hidden="true" />
          <h2 className="mt-8 font-display font-normal text-[clamp(2.25rem,4.4vw,3.5rem)] leading-[1.06] tracking-[-0.015em] text-cream">
            Bring your existing list and make it your own.
          </h2>
          <Link href={WAY_IN} className={`mt-11 ${onForestPrimary}`}>
            Open your workspace
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" strokeWidth={1.5} aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  );
}

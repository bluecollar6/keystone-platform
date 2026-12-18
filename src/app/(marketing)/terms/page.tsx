import { PLATFORM_DOMAIN, PLATFORM_NAME } from "@/lib/constants";

export default function TermsOfServicePage() {
  return (
    <div className="mx-auto grid max-w-6xl gap-x-20 px-6 py-16 sm:px-10 sm:py-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,68ch)] lg:py-32">
      {/* For reading: the heading stays in view on a wide screen, the text runs at about 68 characters a line. */}
      <div data-legal-head className="lg:sticky lg:top-28 lg:self-start">
        <p className="eyebrow">Legal</p>
        <span className="gold-rule mt-4" aria-hidden="true" />
        <h1 className="mt-7 text-[clamp(2.5rem,5vw,3.75rem)] leading-[1.04] tracking-[-0.015em] text-foreground">Terms of Service</h1>
        <p className="mt-5 text-sm tracking-wide text-muted-foreground">Last updated: April 2026</p>
      </div>

      <div data-legal-text className="mt-14 max-w-[68ch] space-y-12 text-[1.0625rem] leading-8 text-foreground/80 lg:mt-0">
        <section className="border-t border-border pt-10 first:border-t-0 first:pt-0">
          <h2 className="font-display text-[1.625rem] font-normal leading-9 text-foreground">1. Acceptance of Terms</h2>
          <p className="mt-5">
            By accessing or using {PLATFORM_NAME} (&quot;the Service&quot;), you agree to be bound by these
            Terms of Service. If you do not agree, do not use the Service.
          </p>
        </section>

        <section className="border-t border-border pt-10 first:border-t-0 first:pt-0">
          <h2 className="font-display text-[1.625rem] font-normal leading-9 text-foreground">2. Description of Service</h2>
          <p className="mt-5">
            {PLATFORM_NAME} is a multi-tenant real estate SaaS platform providing CRM, website hosting,
            property search, communication tools, and transaction management for licensed real estate
            professionals.
          </p>
        </section>

        <section className="border-t border-border pt-10 first:border-t-0 first:pt-0">
          <h2 className="font-display text-[1.625rem] font-normal leading-9 text-foreground">3. Account Registration</h2>
          <p className="mt-5">
            You must provide accurate information when creating an account. You are responsible for
            maintaining the security of your account credentials and for all activity under your account.
          </p>
        </section>

        <section className="border-t border-border pt-10 first:border-t-0 first:pt-0">
          <h2 className="font-display text-[1.625rem] font-normal leading-9 text-foreground">4. Subscription & Billing</h2>
          <p className="mt-5">
            Paid subscriptions are billed monthly or annually as selected. All plans include a 14-day
            free trial. You may cancel at any time; access continues through the end of the billing period.
            Refunds are not provided for partial billing periods.
          </p>
        </section>

        <section className="border-t border-border pt-10 first:border-t-0 first:pt-0">
          <h2 className="font-display text-[1.625rem] font-normal leading-9 text-foreground">5. Acceptable Use</h2>
          <p className="mt-5">
            You agree not to use the Service for any unlawful purpose, to send unsolicited communications
            in violation of CAN-SPAM or TCPA regulations, or to attempt to access data belonging to other
            organizations on the platform.
          </p>
        </section>

        <section className="border-t border-border pt-10 first:border-t-0 first:pt-0">
          <h2 className="font-display text-[1.625rem] font-normal leading-9 text-foreground">6. MLS Data & IDX Compliance</h2>
          <p className="mt-5">
            Property listing data displayed through the Service is provided under IDX agreements with
            participating MLS boards. You agree to comply with all applicable MLS rules regarding data
            display, attribution, and usage.
          </p>
        </section>

        <section className="border-t border-border pt-10 first:border-t-0 first:pt-0">
          <h2 className="font-display text-[1.625rem] font-normal leading-9 text-foreground">7. SMS & Communication Compliance</h2>
          <p className="mt-5">
            You are responsible for obtaining proper consent before sending SMS messages or emails to
            contacts. The Service provides opt-in/opt-out management tools, but compliance with TCPA,
            CAN-SPAM, and other regulations is your responsibility.
          </p>
        </section>

        <section className="border-t border-border pt-10 first:border-t-0 first:pt-0">
          <h2 className="font-display text-[1.625rem] font-normal leading-9 text-foreground">8. Data Ownership</h2>
          <p className="mt-5">
            You retain ownership of all data you upload to the Service, including contacts, documents,
            and content. We do not sell your data to third parties. Upon account termination, your data
            is available for export for 30 days.
          </p>
        </section>

        <section className="border-t border-border pt-10 first:border-t-0 first:pt-0">
          <h2 className="font-display text-[1.625rem] font-normal leading-9 text-foreground">9. Limitation of Liability</h2>
          <p className="mt-5">
            The Service is provided &quot;as is&quot; without warranties of any kind. We are not liable for any
            indirect, incidental, or consequential damages arising from your use of the Service.
          </p>
        </section>

        <section className="border-t border-border pt-10 first:border-t-0 first:pt-0">
          <h2 className="font-display text-[1.625rem] font-normal leading-9 text-foreground">10. Changes to Terms</h2>
          <p className="mt-5">
            We may update these terms from time to time. Continued use of the Service after changes
            constitutes acceptance. We will notify you of material changes via email.
          </p>
        </section>

        <div className="rounded-xl bg-muted px-6 py-5">
          <p className="text-sm leading-6">
            {/* TODO: Replace with final legal-reviewed terms before launch */}
            These terms are a placeholder and should be reviewed by legal counsel before production launch.
            Contact support@{PLATFORM_DOMAIN} with questions.
          </p>
        </div>
      </div>
    </div>
  );
}

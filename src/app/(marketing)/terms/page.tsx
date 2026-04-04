import { PLATFORM_NAME } from "@/lib/constants";

export default function TermsOfServicePage() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-3xl font-bold">Terms of Service</h1>
      <p className="mt-2 text-sm text-muted-foreground">Last updated: April 2026</p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-muted-foreground">
        <section>
          <h2 className="text-lg font-semibold text-foreground">1. Acceptance of Terms</h2>
          <p className="mt-2">
            By accessing or using {PLATFORM_NAME} (&quot;the Service&quot;), you agree to be bound by these
            Terms of Service. If you do not agree, do not use the Service.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-foreground">2. Description of Service</h2>
          <p className="mt-2">
            {PLATFORM_NAME} is a multi-tenant real estate SaaS platform providing CRM, website hosting,
            property search, communication tools, and transaction management for licensed real estate
            professionals.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-foreground">3. Account Registration</h2>
          <p className="mt-2">
            You must provide accurate information when creating an account. You are responsible for
            maintaining the security of your account credentials and for all activity under your account.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-foreground">4. Subscription & Billing</h2>
          <p className="mt-2">
            Paid subscriptions are billed monthly or annually as selected. All plans include a 14-day
            free trial. You may cancel at any time; access continues through the end of the billing period.
            Refunds are not provided for partial billing periods.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-foreground">5. Acceptable Use</h2>
          <p className="mt-2">
            You agree not to use the Service for any unlawful purpose, to send unsolicited communications
            in violation of CAN-SPAM or TCPA regulations, or to attempt to access data belonging to other
            organizations on the platform.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-foreground">6. MLS Data & IDX Compliance</h2>
          <p className="mt-2">
            Property listing data displayed through the Service is provided under IDX agreements with
            participating MLS boards. You agree to comply with all applicable MLS rules regarding data
            display, attribution, and usage.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-foreground">7. SMS & Communication Compliance</h2>
          <p className="mt-2">
            You are responsible for obtaining proper consent before sending SMS messages or emails to
            contacts. The Service provides opt-in/opt-out management tools, but compliance with TCPA,
            CAN-SPAM, and other regulations is your responsibility.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-foreground">8. Data Ownership</h2>
          <p className="mt-2">
            You retain ownership of all data you upload to the Service, including contacts, documents,
            and content. We do not sell your data to third parties. Upon account termination, your data
            is available for export for 30 days.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-foreground">9. Limitation of Liability</h2>
          <p className="mt-2">
            The Service is provided &quot;as is&quot; without warranties of any kind. We are not liable for any
            indirect, incidental, or consequential damages arising from your use of the Service.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-foreground">10. Changes to Terms</h2>
          <p className="mt-2">
            We may update these terms from time to time. Continued use of the Service after changes
            constitutes acceptance. We will notify you of material changes via email.
          </p>
        </section>

        <div className="rounded-lg border bg-muted/30 p-4">
          <p className="text-xs">
            {/* TODO: Replace with final legal-reviewed terms before launch */}
            These terms are a placeholder and should be reviewed by legal counsel before production launch.
            Contact support@realplatform.com with questions.
          </p>
        </div>
      </div>
    </div>
  );
}

import { PLATFORM_NAME } from "@/lib/constants";

export default function PrivacyPolicyPage() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-3xl font-bold">Privacy Policy</h1>
      <p className="mt-2 text-sm text-muted-foreground">Last updated: April 2026</p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-muted-foreground">
        <section>
          <h2 className="text-lg font-semibold text-foreground">1. Information We Collect</h2>
          <p className="mt-2">
            We collect information you provide when creating an account (name, email, phone, license
            number), data you upload (contacts, documents, images), and usage data generated through
            your use of {PLATFORM_NAME}.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-foreground">2. How We Use Your Information</h2>
          <p className="mt-2">We use your information to:</p>
          <ul className="mt-2 ml-4 list-disc space-y-1">
            <li>Provide and maintain the Service</li>
            <li>Process billing and subscriptions</li>
            <li>Send transactional communications (receipts, alerts, notifications)</li>
            <li>Improve the Service through aggregated, anonymized analytics</li>
            <li>Provide customer support</li>
          </ul>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-foreground">3. Data Sharing</h2>
          <p className="mt-2">
            We do not sell your personal data. We share data only with service providers necessary to
            operate the platform:
          </p>
          <ul className="mt-2 ml-4 list-disc space-y-1">
            <li>Clerk (authentication)</li>
            <li>Stripe (payment processing)</li>
            <li>Resend (email delivery)</li>
            <li>Twilio (SMS delivery)</li>
            <li>Cloudflare (DNS and CDN)</li>
            <li>Convex (database hosting)</li>
            <li>Vercel (application hosting)</li>
            <li>Sentry (error monitoring)</li>
          </ul>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-foreground">4. Multi-Tenant Data Isolation</h2>
          <p className="mt-2">
            {PLATFORM_NAME} is a multi-tenant platform. Each organization&apos;s data is logically isolated.
            We enforce organization-level access controls on every database query to prevent cross-tenant
            data access.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-foreground">5. Client Portal Data</h2>
          <p className="mt-2">
            When end-user clients register on an agent&apos;s portal, their information (name, email,
            phone, search activity, favorites) is accessible to the agent organization. Clients may
            request data deletion by contacting the agent or our support team.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-foreground">6. MLS Data</h2>
          <p className="mt-2">
            Property listing data is sourced from participating MLS boards under IDX agreements. This
            data is displayed in accordance with MLS rules and is not stored beyond what is necessary
            for search functionality and caching.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-foreground">7. Cookies</h2>
          <p className="mt-2">
            We use essential cookies for authentication and session management. We may use analytics
            cookies (Vercel Analytics) to understand usage patterns. You can control cookie preferences
            through your browser settings.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-foreground">8. Data Retention</h2>
          <p className="mt-2">
            We retain your data for as long as your account is active. Upon cancellation, data is
            available for export for 30 days, after which it is permanently deleted. Communication logs
            are retained for compliance purposes for 3 years.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-foreground">9. Security</h2>
          <p className="mt-2">
            We implement industry-standard security measures including encryption in transit (TLS),
            webhook signature verification, rate limiting on public endpoints, and regular security
            audits. Authentication is handled by Clerk with support for MFA.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-foreground">10. Your Rights</h2>
          <p className="mt-2">
            You may request access to, correction of, or deletion of your personal data by contacting
            us at support@realplatform.com. We will respond within 30 days.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-foreground">11. Contact</h2>
          <p className="mt-2">
            For privacy-related inquiries, contact us at support@realplatform.com.
          </p>
        </section>

        <div className="rounded-lg border bg-muted/30 p-4">
          <p className="text-xs">
            {/* TODO: Replace with final legal-reviewed privacy policy before launch */}
            This privacy policy is a placeholder and should be reviewed by legal counsel before
            production launch. Contact support@realplatform.com with questions.
          </p>
        </div>
      </div>
    </div>
  );
}

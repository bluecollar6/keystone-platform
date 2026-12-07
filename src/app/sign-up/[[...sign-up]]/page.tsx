import { Brand } from "@/components/shared/brand";
import { SignUp } from "@clerk/nextjs";

export default function SignUpPage() {
  return (
    <main
      id="main-content"
      className="grid min-h-screen bg-background lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]"
    >
      <aside className="surface-forest relative hidden flex-col justify-between px-14 py-14 lg:flex xl:px-20 xl:py-16">
        <Brand tone="dark" size="lg" />
        <div>
          <span className="gold-rule" aria-hidden="true" />
          <p className="mt-8 max-w-md text-display-lg text-cream">
            A connected workspace for your relationships, transactions, and
            client experience.
          </p>
        </div>
        <div
          className="gold-hairline absolute inset-x-0 bottom-0"
          aria-hidden="true"
        />
      </aside>
      <div className="flex flex-col items-center justify-center gap-10 px-4 py-12 sm:py-16">
        <div className="flex flex-col items-center gap-6 lg:hidden">
          <Brand size="lg" />
          <span className="gold-rule" aria-hidden="true" />
        </div>
        <SignUp
          signInUrl="/sign-in"
          forceRedirectUrl="/dashboard/onboarding"
        />
      </div>
    </main>
  );
}

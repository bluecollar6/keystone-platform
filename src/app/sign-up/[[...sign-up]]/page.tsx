import { Brand } from "@/components/shared/brand";
import { SignUp } from "@clerk/nextjs";

export default function SignUpPage() {
  return (
    <main id="main-content" className="flex min-h-screen flex-col items-center justify-center gap-8 bg-surface-container-low px-4 py-10"><Brand />
      <SignUp
        signInUrl="/sign-in"
        forceRedirectUrl="/dashboard/onboarding"
      />
    </main>
  );
}

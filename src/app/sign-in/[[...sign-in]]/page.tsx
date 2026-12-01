import { Brand } from "@/components/shared/brand";
import { SignIn } from "@clerk/nextjs";

export default function SignInPage() {
  return (
    <main id="main-content" className="flex min-h-screen flex-col items-center justify-center gap-8 bg-surface-container-low px-4 py-10"><Brand />
      <SignIn
        signUpUrl="/sign-up"
        forceRedirectUrl="/dashboard"
      />
    </main>
  );
}

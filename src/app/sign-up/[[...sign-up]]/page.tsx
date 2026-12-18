import { SignUp } from "@clerk/nextjs";
import { AuthFrame } from "@/components/shared/auth-frame";
import { AUTH_APPEARANCE } from "@/lib/clerk-appearance";

export default function SignUpPage() {
  return (
    <AuthFrame>
      <SignUp appearance={AUTH_APPEARANCE} signInUrl="/sign-in" forceRedirectUrl="/dashboard/onboarding" />
    </AuthFrame>
  );
}

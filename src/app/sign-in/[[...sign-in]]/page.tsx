import { SignIn } from "@clerk/nextjs";
import { AuthFrame } from "@/components/shared/auth-frame";
import { AUTH_APPEARANCE } from "@/lib/clerk-appearance";

export default function SignInPage() {
  return (
    <AuthFrame>
      <SignIn appearance={AUTH_APPEARANCE} signUpUrl="/sign-up" forceRedirectUrl="/dashboard" />
    </AuthFrame>
  );
}

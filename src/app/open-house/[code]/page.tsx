import { notFound } from "next/navigation";
import { OpenHouseSignIn } from "@/components/open-house/sign-in-form";
import { featureOn } from "@/lib/feature-readiness";

/** What the sign at an open house's door leads to. `?tablet=1`: the agent's own tablet, passed from visitor to visitor. */
export default async function OpenHouseSignInPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Asked here too: src/proxy.ts, which withholds it while it is off, never sees an address that ends like a file (x.png).
  if (!featureOn("openHouseSignIn")) notFound();
  const [{ code }, { tablet }] = await Promise.all([params, searchParams]);
  return <OpenHouseSignIn code={code} tablet={tablet === "1"} />;
}

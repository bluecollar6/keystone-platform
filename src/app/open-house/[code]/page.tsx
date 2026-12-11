import { OpenHouseSignIn } from "@/components/open-house/sign-in-form";

/** What the sign at an open house's door leads to. `?tablet=1`: the agent's own tablet, passed from visitor to visitor. */
export default async function OpenHouseSignInPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ code }, { tablet }] = await Promise.all([params, searchParams]);
  return <OpenHouseSignIn code={code} tablet={tablet === "1"} />;
}

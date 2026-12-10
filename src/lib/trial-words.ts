/**
 * Where a workspace stands, for the platform's own lists. "trialing" stays on it after the trial's last day while nobody
 * can pay, so the date says which: a past one is never shown as still to come. Nobody "trialing" has been charged.
 */
export function standingWords(org: { status: string; trialEndsAt?: number }): string {
  if (org.status !== "trialing" || org.trialEndsAt === undefined) return org.status.replace("_", " ");
  const date = new Date(org.trialEndsAt).toLocaleDateString();
  return org.trialEndsAt <= Date.now() ? `trial ended ${date}, not charged` : `trial until ${date}`;
}

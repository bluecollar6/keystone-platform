import { footerReason } from "../../../convex/lib/newsletterText";

/** In a preview, what the send adds under every campaign email and newsletter (convex/lib/marketingEmail). */
export function MarketingFooterPreview({ workspace, mailingAddress }: { workspace: string | undefined; mailingAddress: string | null | undefined }) {
  const name = workspace || "…";
  return (
    <p className="mt-6 border-t border-border pt-3 text-xs leading-5 text-muted-foreground">
      {name} · {mailingAddress === undefined ? "…" : (mailingAddress ?? "(your mailing address goes here)")}
      <br />
      {footerReason(name)} <span className="underline">Unsubscribe</span> from these emails.
    </p>
  );
}

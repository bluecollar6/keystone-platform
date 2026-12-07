/**
 * The recipients line on a newsletter: "60 recipients", or, when only part of
 * it went out, "50 of 60 recipients" so a partly sent newsletter is not shown
 * as reaching everyone.
 */
export function newsletterRecipientsLabel(newsletter: {
  recipientCount?: number;
  stats?: { sent: number };
}): string {
  const total = newsletter.recipientCount ?? 0;
  const sent = newsletter.stats?.sent;
  if (sent !== undefined && sent < total) return `${sent} of ${total} recipients`;
  return `${total} recipients`;
}

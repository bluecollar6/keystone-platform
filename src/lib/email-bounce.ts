/**
 * The sentence for an address the email service reported as a hard bounce. Formatted here, in the viewer's
 * own time zone, so the contact page and the email window always show the same date for the same bounce.
 */
export function bouncedLine(at: number): string {
  const date = new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  return `The last email to this address bounced on ${date}. Check the address.`;
}

/**
 * What someone typed as a link, written out in full, or null when it is not a web or email address: "yourname.com" is
 * https://yourname.com and "pat@example.com" is mailto:pat@example.com. The server has the last word on where a link in
 * a post may go (cleanLink in convex/lib/blogWords.ts); everything given back here is something it keeps.
 */
export function linkAddress(typed: string): string | null {
  const text = typed.trim();
  const email = text.replace(/^mailto:/i, "");
  if (/^[^\s@/:?]+@[^\s@/:?]+\.[^\s@/:?]+$/.test(email)) return `mailto:${email}`;
  if (!text || /\s/.test(text)) return null;
  // Any other kind of address ("tel:", "ftp:") is not one a post can link to. "yourname.com:8080" has a port, not a kind.
  const started = /^https?:\/\//i.test(text);
  if (!started && /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(text)) return null;
  try {
    const url = new URL(started ? text : `https://${text}`);
    return /^[^.]+(?:\.[^.]+)+$/.test(url.hostname) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

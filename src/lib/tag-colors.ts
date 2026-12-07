/**
 * Deterministic tag color system.
 * Same tag name always produces the same color everywhere.
 */

const TAG_PALETTE = [
  { bg: "bg-red-50", text: "text-red-800", border: "border-red-200" },
  { bg: "bg-orange-50", text: "text-orange-800", border: "border-orange-200" },
  { bg: "bg-amber-50", text: "text-amber-800", border: "border-amber-200" },
  { bg: "bg-yellow-50", text: "text-yellow-800", border: "border-yellow-200" },
  { bg: "bg-lime-50", text: "text-lime-800", border: "border-lime-200" },
  { bg: "bg-green-50", text: "text-green-800", border: "border-green-200" },
  { bg: "bg-emerald-50", text: "text-emerald-800", border: "border-emerald-200" },
  { bg: "bg-teal-50", text: "text-teal-800", border: "border-teal-200" },
  { bg: "bg-cyan-50", text: "text-cyan-800", border: "border-cyan-200" },
  { bg: "bg-sky-50", text: "text-sky-800", border: "border-sky-200" },
  { bg: "bg-blue-50", text: "text-blue-800", border: "border-blue-200" },
  { bg: "bg-indigo-50", text: "text-indigo-800", border: "border-indigo-200" },
  { bg: "bg-violet-50", text: "text-violet-800", border: "border-violet-200" },
  { bg: "bg-purple-50", text: "text-purple-800", border: "border-purple-200" },
  { bg: "bg-fuchsia-50", text: "text-fuchsia-800", border: "border-fuchsia-200" },
  { bg: "bg-pink-50", text: "text-pink-800", border: "border-pink-200" },
  { bg: "bg-rose-50", text: "text-rose-800", border: "border-rose-200" },
] as const;

/**
 * Get consistent color classes for a tag name.
 * Hashes the name to an index in the palette.
 */
export function getTagColor(tagName: string) {
  let hash = 0;
  for (let i = 0; i < tagName.length; i++) {
    const char = tagName.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  const index = Math.abs(hash) % TAG_PALETTE.length;
  return TAG_PALETTE[index];
}

/**
 * Get Tailwind class string for a tag badge.
 */
export function getTagBadgeClasses(tagName: string): string {
  const color = getTagColor(tagName);
  return `${color.bg} ${color.text} ${color.border} border`;
}

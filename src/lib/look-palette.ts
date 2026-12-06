/**
 * Measure the colours that repeat across an agent's old posts.
 *
 * A brand colour shows up in most of the pictures (the same band, the same
 * lettering), while the colours of the photographs change from post to post.
 * So colours are ranked first by how many pictures they appear in, then by
 * how much of those pictures they cover. The assistant is given the result
 * so its colours are real ones from the pictures, not a guess by eye.
 */

type Bucket = { r: number; g: number; b: number; count: number };

/** A colour needs to cover this share of a picture to count as "in" it. */
const MIN_SHARE = 0.02;

function hex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;
}

/**
 * The noticeable colours in one picture, as `[bucket key, share of the picture]`.
 * `pixels` is RGBA data. White, black and greys are skipped: they are in
 * every picture and are never what makes a brand recognisable.
 */
export function pictureColors(pixels: Uint8ClampedArray | number[]): Map<number, Bucket & { share: number }> {
  const buckets = new Map<number, Bucket>();
  let total = 0;
  for (let at = 0; at + 3 < pixels.length; at += 4) {
    if (pixels[at + 3] < 128) continue;
    total++;
    const r = pixels[at];
    const g = pixels[at + 1];
    const b = pixels[at + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    // Grey, near-white or near-black.
    if (max - min < 28 || max < 28) continue;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.r += r;
      bucket.g += g;
      bucket.b += b;
      bucket.count++;
    } else {
      buckets.set(key, { r, g, b, count: 1 });
    }
  }
  const out = new Map<number, Bucket & { share: number }>();
  if (total === 0) return out;
  for (const [key, bucket] of buckets) {
    const share = bucket.count / total;
    if (share >= MIN_SHARE) out.set(key, { ...bucket, share });
  }
  return out;
}

/** The colours shared by several pictures, as hex values, the most widely shared first. */
export function sharedColors(pictures: Map<number, Bucket & { share: number }>[], max = 8): string[] {
  const combined = new Map<number, Bucket & { pictures: number; share: number }>();
  for (const picture of pictures) {
    for (const [key, bucket] of picture) {
      const seen = combined.get(key);
      if (seen) {
        seen.r += bucket.r;
        seen.g += bucket.g;
        seen.b += bucket.b;
        seen.count += bucket.count;
        seen.pictures++;
        seen.share += bucket.share;
      } else {
        combined.set(key, { ...bucket, pictures: 1 });
      }
    }
  }
  // With several pictures, a colour seen in only one of them is a photograph, not a brand.
  const needed = pictures.length >= 3 ? 2 : 1;
  return [...combined.values()]
    .filter((bucket) => bucket.pictures >= needed)
    .sort((a, b) => b.pictures - a.pictures || b.share - a.share)
    .slice(0, max)
    .map((bucket) => hex(bucket.r / bucket.count, bucket.g / bucket.count, bucket.b / bucket.count));
}

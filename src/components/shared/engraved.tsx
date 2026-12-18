/**
 * The A-over-V of the logo, as fine engraved hairlines: an up-pointing chevron standing on a down-pointing one, each
 * with one doubled leg for the thick stroke of the letter, inside three thin diamonds. It is not the logo (that is only
 * ever placed through <Brand />): it is linework drawn from the logo's geometry, used as a faint watermark. Purely for
 * the eye; whoever places it hides it from screen readers. Colour comes from `currentColor`.
 */
export function EngravedMonogram({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 240 440"
      fill="none"
      stroke="currentColor"
      strokeWidth={1}
      strokeLinecap="square"
      className={className}
      focusable="false"
    >
      <g>
        {/* The diamonds the monogram sits in. */}
        <path d="M120 4 L236 220 L120 436 L4 220 Z" vectorEffect="non-scaling-stroke" />
        <path d="M120 22 L226 220 L120 418 L14 220 Z" vectorEffect="non-scaling-stroke" opacity={0.6} />
        <path d="M120 38 L217 220 L120 402 L23 220 Z" vectorEffect="non-scaling-stroke" opacity={0.35} />
        {/* The A: a chevron pointing up, its right leg doubled, serifs at its feet. */}
        <path d="M120 64 L70 210" vectorEffect="non-scaling-stroke" />
        <path d="M120 64 L170 210 M128 64 L180 210" vectorEffect="non-scaling-stroke" />
        <path d="M58 210 L84 210 M160 210 L192 210" vectorEffect="non-scaling-stroke" />
        {/* The V: a chevron pointing down, its left leg doubled, serifs at its arms. */}
        <path d="M70 230 L120 376 M60 230 L112 376" vectorEffect="non-scaling-stroke" />
        <path d="M170 230 L120 376" vectorEffect="non-scaling-stroke" />
        <path d="M48 230 L80 230 M156 230 L182 230" vectorEffect="non-scaling-stroke" />
        {/* The one line across the middle where the two letters meet. */}
        <path d="M40 220 L200 220" vectorEffect="non-scaling-stroke" opacity={0.5} />
      </g>
    </svg>
  );
}

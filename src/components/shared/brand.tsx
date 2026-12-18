import Image from "next/image";
import Link from "next/link";
import { PLATFORM_NAME } from "@/lib/constants";

const SIZES = {
  sm: { width: 109, height: 28 },
  md: { width: 136, height: 35 },
  lg: { width: 187, height: 48 },
} as const;

/** The logo's width at the default size, for rows that line up with what follows it. */
export const BRAND_WIDTH = SIZES.md.width;

/**
 * The Estate Vision logo as a link home. `tone` picks the artwork for the
 * surface it sits on. When a different `label` is passed (an agent's own
 * site), the name is set in the display face instead of our logo.
 */
export function Brand({
  href = "/",
  label = PLATFORM_NAME,
  tone = "light",
  size = "md",
  className = "",
}: {
  /** Added to the link, e.g. min-h-11 where it must be a 44px tap target. */
  className?: string;
  href?: string;
  label?: string;
  tone?: "light" | "dark";
  size?: keyof typeof SIZES;
}) {
  const isPlatform = label === PLATFORM_NAME;
  return (
    <Link
      href={href}
      className={`inline-flex shrink-0 items-center gap-3 rounded-sm ${tone === "dark" ? "text-cream" : "text-primary"} ${className}`.trim()}
      aria-label={`${label} home`}
    >
      {isPlatform ? (
        <Image
          src={
            tone === "dark"
              ? "/brand/estate-vision-logo-on-dark.svg"
              : "/brand/estate-vision-logo.svg"
          }
          alt=""
          {...SIZES[size]}
          priority
          unoptimized
        />
      ) : (
        <>
          {label.startsWith(PLATFORM_NAME) && <Image
            src={
              tone === "dark"
                ? "/brand/estate-vision-mark-on-dark.svg"
                : "/brand/estate-vision-mark.svg"
            }
            alt=""
            width={15}
            height={30}
            unoptimized
          />}
          <span className="font-display text-xl tracking-wide">{label}</span>
        </>
      )}
    </Link>
  );
}

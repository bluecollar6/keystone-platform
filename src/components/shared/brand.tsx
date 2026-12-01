import Link from "next/link";
import { PLATFORM_NAME } from "@/lib/constants";
export function Brand({
  href = "/",
  label = PLATFORM_NAME,
}: {
  href?: string;
  label?: string;
}) {
  return (
    <Link
      href={href}
      className="inline-flex shrink-0 items-center gap-2.5 text-xl font-semibold tracking-tight text-primary"
      aria-label={`${label} home`}
    >
      <svg
        width="25"
        height="28"
        viewBox="0 0 25 28"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M2 2h21v24H2zM9 9h14M9 9v17"
          stroke="currentColor"
          strokeWidth="1.8"
        />
      </svg>
      <span>{label}</span>
    </Link>
  );
}

import Link from "next/link";
import { Brand } from "@/components/shared/brand";

export default function NotFound() {
  return (
    <main
      id="main-content"
      className="flex min-h-screen flex-col items-center justify-center gap-8 bg-background px-6 py-16 text-center"
    >
      <Brand size="lg" />
      <span aria-hidden="true" className="gold-rule" />
      <div className="space-y-3">
        <p className="eyebrow">Page not found</p>
        <h1 className="text-display-lg">This page is not here.</h1>
        <p className="mx-auto max-w-md text-sm leading-6 text-muted-foreground">
          The link may be old, or the page may have moved.
        </p>
      </div>
      <Link
        href="/"
        className="inline-flex h-11 items-center rounded-lg bg-primary px-6 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-forest-soft"
      >
        Go to the home page
      </Link>
    </main>
  );
}

import Link from "next/link";
import { Brand } from "@/components/shared/brand";
import { EngravedMonogram } from "@/components/shared/engraved";

export default function NotFound() {
  return (
    <main
      id="main-content"
      className="surface-forest relative isolate flex min-h-screen flex-col items-center justify-center gap-9 overflow-hidden px-6 py-16 text-center"
    >
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <div className="engraved" />
        <EngravedMonogram className="watermark left-1/2 top-1/2 h-[120%] w-auto -translate-x-1/2 -translate-y-1/2" />
      </div>
      <Brand tone="dark" size="lg" />
      <span aria-hidden="true" className="gold-rule rule-draw" />
      <div className="space-y-5">
        <p className="eyebrow !text-gold-bright">Page not found</p>
        <h1 className="text-[clamp(2.5rem,6vw,4.5rem)] leading-[1.02] tracking-[-0.02em] text-cream">This page is not here.</h1>
        <p className="mx-auto max-w-md text-base leading-7 text-cream/80">The link may be old, or the page may have moved.</p>
      </div>
      <Link
        href="/"
        className="inline-flex h-12 items-center rounded-md bg-paper px-7 text-base font-medium text-forest shadow-soft transition-colors hover:bg-cream focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold-bright"
      >
        Go to the home page
      </Link>
    </main>
  );
}

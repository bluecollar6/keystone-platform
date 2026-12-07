import { Check as Tick, CircleAlert } from "lucide-react";
import type { Check } from "@/lib/post-check";

/** The check before posting: what is right, and what to fix. Advice only; nothing is blocked. */
export function PostCheckList({ title, checks, action }: { title: string; checks: Check[]; action?: React.ReactNode }) {
  if (!checks.length) return null;
  const toFix = checks.filter((check) => !check.ok).length;
  const done = checks.filter((check) => check.ok);
  const row = (check: Check) => (
    <li key={check.label} className="flex gap-2">
      {check.ok ? (
        <Tick aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
      ) : (
        <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-600" />
      )}
      <span>
        <span className="sr-only">{check.ok ? "Done: " : "To fix: "}</span>
        <span className={check.ok ? "" : "font-medium"}>{check.label}</span>
        {!check.ok && check.fix ? <span className="block text-muted-foreground">{check.fix}</span> : null}
      </span>
    </li>
  );
  return (
    <div className="text-sm">
      <h4 className="font-semibold">{title}</h4>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {toFix ? `${toFix} to look at. You can still post as it is.` : "Everything on this list is in place."}
      </p>
      {toFix ? <ul className="mt-2 space-y-1.5">{checks.filter((check) => !check.ok).map(row)}</ul> : null}
      {action ? <div className="mt-3">{action}</div> : null}
      {done.length ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-xs text-muted-foreground">
            {toFix ? `Show the ${done.length} already in place` : `Show the ${done.length} things checked`}
          </summary>
          <ul className="mt-2 space-y-1.5">{done.map(row)}</ul>
        </details>
      ) : null}
    </div>
  );
}

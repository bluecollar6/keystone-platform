"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/** Marks the extra history entry that makes Back land on this page first, where it can ask. */
const GUARD = "estateLeaveGuard";
const onGuard = () => Boolean((window.history.state as Record<string, unknown> | null)?.[GUARD]);
/** The same page again as one more entry. Next's own state is kept in it, so Next sees nothing but the same page. */
const putGuard = () => {
  if (!onGuard()) window.history.pushState({ ...(window.history.state as object | null), [GUARD]: true }, "");
};
/** How long Back may take to leave before it is clear there was nowhere to go back to. */
const BACK_MS = 600;
/** How long after a link to another part of this page its own history entry is there to be guarded. */
const ANCHOR_MS = 50;

/**
 * Goes back until the page is another one: a link to a part of this page ("#people") leaves entries of the same page
 * behind it, and going back through those would look like nothing happened. `nowhere` is called when there is no
 * other page behind this one (it was opened in a tab of its own).
 */
function backToAnotherPage(nowhere?: () => void) {
  const here = window.location.pathname;
  const onward = () => {
    if (window.location.pathname === here) window.history.back();
    else window.removeEventListener("popstate", onward);
  };
  window.addEventListener("popstate", onward);
  window.history.back();
  window.setTimeout(() => {
    window.removeEventListener("popstate", onward);
    if (window.location.pathname === here) nowhere?.();
  }, BACK_MS);
}

/**
 * With changes not saved, a link to another page and the browser's Back button ask first ("Stay here" is the
 * default), and the browser asks before the tab is closed or reloaded. Personalize's pattern, for forms that keep
 * nothing in the tab: `lost` says what leaving loses. Render the returned dialog anywhere in the form.
 */
export function useLeaveWarning(changed: boolean, lost: string): ReactNode {
  const router = useRouter();
  const [leaving, setLeaving] = useState<{ to: string } | "back" | null>(null);
  /** There is (or was, until Back was pressed) an extra entry of this page in the history. */
  const guarded = useRef(false);
  /** The agent chose to leave: nothing more is asked. */
  const going = useRef(false);
  /** A link to another part of this page was just followed: the browser's move is not a Back. */
  const toAnchor = useRef(false);

  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (going.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  useEffect(() => {
    if (!changed) return;
    const click = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      // Another site: not asked.
      if (url.origin !== window.location.origin) return;
      // Another part of this page ("Skip to content"): nothing is left, so not asked, and Back asks from there too.
      if (url.pathname === window.location.pathname) {
        toAnchor.current = true;
        window.setTimeout(() => {
          toAnchor.current = false;
          if (window.location.pathname === url.pathname) putGuard();
        }, ANCHOR_MS);
        return;
      }
      // Not stopped from going on: menus still close on the click, and Next's Link does nothing once default is prevented.
      event.preventDefault();
      setLeaving({ to: url.pathname + url.search + url.hash });
    };
    document.addEventListener("click", click, true);
    return () => document.removeEventListener("click", click, true);
  }, [changed]);

  // Back cannot be stopped, so with changes there is one more entry of this page to go back through: Back lands on
  // the page itself, and this asks. With nothing changed (saved since), it goes on back without a word.
  useEffect(() => {
    if (changed) putGuard();
    if (onGuard()) guarded.current = true;
    const here = window.location.pathname;
    const back = () => {
      if (going.current || toAnchor.current || !guarded.current || onGuard() || window.location.pathname !== here) return;
      if (changed) {
        setLeaving("back");
        return;
      }
      guarded.current = false;
      backToAnotherPage();
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [changed]);

  const stay = () => {
    if (leaving === "back") putGuard();
    setLeaving(null);
  };
  const leave = () => {
    const how = leaving;
    // A plain button, so the dialog is closed by hand before going.
    setLeaving(null);
    if (how === null) return;
    going.current = true;
    if (how === "back") backToAnotherPage(() => router.push("/dashboard"));
    else router.push(how.to);
  };

  return (
    <AlertDialog open={leaving !== null} onOpenChange={(open) => (open ? undefined : stay())}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Leave with changes not saved?</AlertDialogTitle>
          <AlertDialogDescription>{lost}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel variant="default">Stay here</AlertDialogCancel>
          <AlertDialogAction variant="outline" onClick={leave}>
            Leave
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

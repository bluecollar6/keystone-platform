"use client";

import { useEffect, useState, type ReactNode } from "react";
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

/**
 * With changes not saved, a link to another page asks first ("Stay here" is the default), and the browser asks
 * before the tab is closed or reloaded. The browser's Back button is not caught. Personalize's pattern, for forms
 * that keep nothing in the tab: `lost` says what leaving loses. Render the returned dialog anywhere in the form.
 */
export function useLeaveWarning(changed: boolean, lost: string): ReactNode {
  const router = useRouter();
  const [leavingTo, setLeavingTo] = useState<string | null>(null);
  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const click = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      // Another site, or another part of this page: not asked.
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      // Not stopped from going on: menus still close on the click, and Next's Link does nothing once default is prevented.
      event.preventDefault();
      setLeavingTo(url.pathname + url.search + url.hash);
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", click, true);
    };
  }, [changed]);

  return (
    <AlertDialog open={leavingTo !== null} onOpenChange={(open) => (open ? undefined : setLeavingTo(null))}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Leave with changes not saved?</AlertDialogTitle>
          <AlertDialogDescription>{lost}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel variant="default">Stay here</AlertDialogCancel>
          <AlertDialogAction
            variant="outline"
            onClick={() => {
              // A plain button here, so the dialog is closed by hand before going.
              const to = leavingTo;
              setLeavingTo(null);
              if (to) router.push(to);
            }}
          >
            Leave
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

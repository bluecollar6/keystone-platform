"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import { Activity, ArrowRight, Bell, Info, User, Zap } from "lucide-react";
import { toast } from "sonner";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useEditAccess } from "@/hooks/use-edit-access";
import { api } from "../../../../../convex/_generated/api";
import type { Doc, Id } from "../../../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { isFeatureRouteAvailable } from "@/lib/feature-readiness";
import { DashboardPage, LIST_ROW, LIST_SHEET } from "@/components/dashboard/page-shell";

/** How long a removed notification can be brought back before it is really deleted. */
const UNDO_MS = 6000;
const SHOWN = 100;
const TOAST_ID = "notification-removed";

const ICONS: Record<Doc<"alerts">["type"], typeof Zap> = { system: Info, activity: Activity, behavioral: Zap };

/** The screen a notice names (convex/lib/alertPlace), as its button: the server sends only which, never an address. */
const PLACES: Record<NonNullable<Doc<"alerts">["place"]>, { href: string; label: string }> = {
  mailing_address: { href: "/dashboard/settings", label: "Open Settings" },
  campaigns: { href: "/dashboard/campaigns", label: "Open Campaigns" },
  templates: { href: "/dashboard/templates", label: "Open Email templates" },
  contact_tags: { href: "/dashboard/settings/tags", label: "Open Contact tags" },
};

/** When, in words: minutes and hours today, then "Yesterday" and "N days ago" by calendar day, then the date. */
function formatRelative(ts: number, now = Date.now()): string {
  const mins = Math.floor((now - ts) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const startOfDay = (time: number) => {
    const day = new Date(time);
    day.setHours(0, 0, 0, 0);
    return day.getTime();
  };
  const days = Math.round((startOfDay(now) - startOfDay(ts)) / 86_400_000);
  if (days <= 0) {
    const hours = Math.floor(mins / 60);
    return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  }
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(ts).toLocaleDateString();
}

/** The first few words of a notification, to name its buttons. */
const firstWords = (message: string) => {
  const words = message.split(/\s+/).filter(Boolean);
  return words.length > 6 ? `${words.slice(0, 6).join(" ")}…` : words.join(" ");
};

export default function AlertsPage() {
  const alerts = useAuthedQuery(api.alerts.list, { limit: SHOWN }) as Doc<"alerts">[] | undefined;
  const unread = useAuthedQuery(api.alerts.unreadCount, {}) as { count: number; more: boolean } | undefined;
  const access = useEditAccess();
  const markAsRead = useMutation(api.alerts.markAsRead);
  const markAllAsRead = useMutation(api.alerts.markAllAsRead);
  const dismissAlert = useMutation(api.alerts.dismiss);
  const [marking, setMarking] = useState(false);
  // "Marked as read." and the like, in the quiet status line under the description.
  const [said, setSaid] = useState("");

  // Remove hides the row at once; the real delete is sent when the Undo toast ends, or at once when another row is
  // removed or the page is left. Undo only shows it again, so nothing is ever written back.
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const pending = useRef<{ id: Id<"alerts">; timer: ReturnType<typeof setTimeout> } | null>(null);
  const dismissRef = useRef(dismissAlert);
  useEffect(() => {
    dismissRef.current = dismissAlert;
  });
  const show = useCallback((id: string) => {
    setHidden((now) => {
      const next = new Set(now);
      next.delete(id);
      return next;
    });
  }, []);
  const commit = useCallback(() => {
    const now = pending.current;
    if (!now) return;
    pending.current = null;
    clearTimeout(now.timer);
    // Once the delete is sent, Undo is gone from the screen (the toast pauses on hover; the timer does not).
    toast.dismiss(TOAST_ID);
    // One already removed in another tab is not a failure: the server returns quietly for it.
    dismissRef.current({ id: now.id }).catch(() => {
      show(now.id);
      toast.error("That notification could not be removed. Try again.");
    });
  }, [show]);
  useEffect(() => {
    window.addEventListener("pagehide", commit);
    return () => {
      window.removeEventListener("pagehide", commit);
      commit();
    };
  }, [commit]);

  function remove(id: Id<"alerts">) {
    commit();
    setHidden((now) => new Set(now).add(id));
    pending.current = { id, timer: setTimeout(commit, UNDO_MS) };
    toast("Notification removed.", {
      id: TOAST_ID,
      duration: UNDO_MS,
      action: {
        label: "Undo",
        onClick: () => {
          if (pending.current?.id !== id) return;
          clearTimeout(pending.current.timer);
          pending.current = null;
          show(id);
        },
      },
    });
  }

  async function markAll() {
    setMarking(true);
    setSaid("");
    try {
      const result = await markAllAsRead({});
      if (result.more) toast(`Marked ${result.marked} as read. Press Mark all as read again for the rest.`);
      else setSaid("All marked as read.");
    } catch {
      toast.error("They could not be marked as read. Try again.");
    } finally {
      setMarking(false);
    }
  }

  const rows = alerts?.filter((alert) => !hidden.has(alert._id));
  // A removed row waiting for its Undo time is not counted as unread.
  const hiddenUnread = alerts?.filter((alert) => hidden.has(alert._id) && !alert.isRead).length ?? 0;
  const unreadNow = unread ? unread.count - (unread.more ? 0 : hiddenUnread) : 0;
  const unreadWords = unread && unreadNow > 0 ? (unread.more ? "99+" : String(unreadNow)) : null;

  return (
    <DashboardPage
      area="people"
      // Said as the bell in the top bar says it; the shown badge and words are unchanged.
      titleLabel={unreadWords ? `Notifications, ${unreadWords} unread` : undefined}
      title={
        <>
            Notifications
            {unreadWords ? (
              <span className="ml-3 inline-flex h-7 min-w-7 items-center justify-center rounded-md bg-gold-wash px-2 align-middle font-sans text-sm font-medium tabular-nums text-gold-deep">
                {unreadWords}
                <span className="sr-only"> unread</span>
              </span>
            ) : null}
        </>
      }
      description={
        <>
          <p>
            Things that need you, newest first, such as a campaign email that could not be sent. Ones you have read stay in this
            list. Ones you remove can be brought back with Undo for a few seconds; after that they are gone for good.
          </p>
          {/* Said quietly, not in a pop-up: marking as read is small, and the row changes too. */}
          <p role="status">{said}</p>
        </>
      }
      action={
        access && unreadWords ? (
          <Button variant="outline" disabled={marking} onClick={() => void markAll()}>
            {marking ? "Marking…" : "Mark all as read"}
          </Button>
        ) : undefined
      }
    >
    <div className="space-y-8">
      {access === false ? <p className="text-sm text-muted-foreground">Only people who can edit can clear notifications.</p> : null}

      {rows === undefined ? (
        <p role="status" className="py-12 text-center text-sm text-muted-foreground">
          Loading your notifications…
        </p>
      ) : rows.length === 0 ? (
        <div className={`${LIST_SHEET} flex flex-col items-center px-4 py-16 text-center`}>
          <div aria-hidden className="mb-5 rounded-full bg-gold-wash p-4 ring-1 ring-gold-bright/50">
            <Bell className="h-7 w-7 text-gold-deep" strokeWidth={1.25} />
          </div>
          <h2 className="font-display text-xl font-normal">Nothing new</h2>
          <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">
            When something needs you, such as a campaign email that could not be sent, it shows here.
          </p>
        </div>
      ) : (
        <>
          <ul aria-label="Notifications" className={LIST_SHEET}>
            {rows.map((alert) => {
              const Icon = ICONS[alert.type] ?? Info;
              const place = alert.place ? PLACES[alert.place] : undefined;
              return (
                <li
                  key={alert._id}
                  // Unread: a gold bar at the left; read: a faint linen wash. Both are rows on the one sheet.
                  className={`flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-4 ${LIST_ROW} ${
                    alert.isRead ? "bg-linen/40" : "relative before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-gold"
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-4">
                    <div aria-hidden className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                      <Icon className="h-4 w-4" strokeWidth={1.5} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                        <time dateTime={new Date(alert.createdAt).toISOString()}>{formatRelative(alert.createdAt)}</time>
                        {alert.isRead ? null : (
                          <>
                            <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-gold" />
                            <span className="sr-only">Unread.</span>
                          </>
                        )}
                      </p>
                      <p className="mt-1.5 break-words text-sm leading-relaxed text-foreground">{alert.message}</p>
                      {alert.contactId ? (
                        <Link
                          href={`/dashboard/contacts/${alert.contactId}`}
                          onClick={() => {
                            if (access && !alert.isRead) markAsRead({ id: alert._id }).catch(() => undefined);
                          }}
                          className="mt-2 inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                        >
                          <User className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" /> Open contact
                        </Link>
                      ) : null}
                      {place && isFeatureRouteAvailable(place.href) ? (
                        <Link
                          href={place.href}
                          onClick={() => {
                            // One that goes out of sight once its cause is fixed stays unread: if the cause comes back,
                            // so does the notice, unread and counted.
                            if (access && !alert.isRead && !alert.kind) markAsRead({ id: alert._id }).catch(() => undefined);
                          }}
                          className="mt-2 inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                        >
                          <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" /> {place.label}
                        </Link>
                      ) : null}
                    </div>
                  </div>
                  {access ? (
                    <div className="flex shrink-0 gap-2 pl-13 sm:pl-0">
                      {alert.isRead ? null : (
                        <Button
                          size="sm"
                          variant="outline"
                          aria-label={`Mark as read: ${firstWords(alert.message)}`}
                          onClick={() => {
                            setSaid("");
                            markAsRead({ id: alert._id }).then(
                              () => setSaid("Marked as read."),
                              () => toast.error("That could not be marked as read. Try again."),
                            );
                          }}
                        >
                          Mark as read
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" aria-label={`Remove: ${firstWords(alert.message)}`} onClick={() => remove(alert._id)}>
                        Remove
                      </Button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {alerts && alerts.length >= SHOWN ? (
            <p className="text-center text-xs text-muted-foreground">Showing the newest {SHOWN}.</p>
          ) : null}
        </>
      )}
    </div>
    </DashboardPage>
  );
}

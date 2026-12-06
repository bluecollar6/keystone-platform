"use client";

import Link from "next/link";
import type { FunctionReturnType } from "convex/server";
import { Home } from "lucide-react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api } from "../../../convex/_generated/api";
import { STAGE_LABELS } from "../../../convex/lib/propertyStages";

type Row = FunctionReturnType<typeof api.content.list>[number];

const day = (at: number) => new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" });

function videoStatus(video: Row["video"]): string {
  if (video.state === "ready") return video.reels ? `Ready, with ${video.reels === 1 ? "1 reel" : `${video.reels} reels`}` : "Ready";
  if (video.state === "working") return "Being made";
  if (video.state === "planned") return "Planned, waiting for your go-ahead";
  if (video.state === "stopped") return "Stopped part way";
  return "Not started";
}

/** One piece of content on a property: what it is, where it stands, and a way in. */
function Piece({ title, status, done, href, action }: { title: string; status: string; done: boolean; href: string | null; action: string }) {
  return (
    <div className="min-w-0 rounded-md border px-3 py-2">
      <p className="text-sm font-medium">{title}</p>
      <p className={`mt-0.5 text-sm ${done ? "" : "text-muted-foreground"}`}>{status}</p>
      {href ? (
        <Link href={href} aria-label={`${action} ${title.toLowerCase()}`} className="mt-1 inline-block text-sm font-medium text-primary hover:underline">
          {action}
        </Link>
      ) : null}
    </div>
  );
}

/** Every property with its promo video, social posts and flyer, each one click away. */
export function ContentList() {
  const rows = useAuthedQuery(api.content.list, {}) as Row[] | undefined;

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-2xl font-semibold tracking-tight">Content</h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        The promo video, social posts and flyer for each property, in one place. Open one to make it or change it.
      </p>

      {rows === undefined ? (
        <p role="status" className="mt-8 border-y px-2 py-6 text-sm text-muted-foreground">
          Loading your content…
        </p>
      ) : rows.length === 0 ? (
        <p className="mt-8 border-y px-2 py-6 text-sm text-muted-foreground">
          Nothing here yet. Content is made from a property, so{" "}
          <Link href="/dashboard/properties" className="font-medium text-primary hover:underline">
            add your first property
          </Link>{" "}
          and its video, posts and flyer will show up here.
        </p>
      ) : (
        <ul className="mt-8 space-y-4">
          {rows.map((row) => {
            const open = (tool: string) => `/dashboard/properties/${row._id}?show=${tool}`;
            return (
              <li key={row._id} aria-label={row.address} className="rounded-xl border p-4">
                <div className="flex items-center gap-3">
                  {row.coverUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a signed storage address, not a static asset
                    <img src={row.coverUrl} alt="" className="h-12 w-16 shrink-0 rounded-md object-cover" />
                  ) : (
                    <span className="flex h-12 w-16 shrink-0 items-center justify-center rounded-md bg-muted">
                      <Home aria-hidden="true" className="h-5 w-5 text-muted-foreground" strokeWidth={1.5} />
                    </span>
                  )}
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold">
                      <Link href={`/dashboard/properties/${row._id}`} className="hover:underline">
                        {row.address}
                      </Link>
                    </h2>
                    <p className="truncate text-sm text-muted-foreground">
                      {[row.city, STAGE_LABELS[row.stage], row.photoCount === 1 ? "1 photo" : `${row.photoCount} photos`].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                </div>
                {row.photoCount === 0 ? (
                  <p className="mt-3 text-sm">
                    Content is made from the property&apos;s photos.{" "}
                    <Link href={`/dashboard/properties/${row._id}`} className="font-medium text-primary hover:underline">
                      Add photos first
                    </Link>
                    .
                  </p>
                ) : (
                  <div className="mt-3 grid gap-2 sm:grid-cols-3">
                    <Piece
                      title="Promo video"
                      status={videoStatus(row.video)}
                      done={row.video.state === "ready"}
                      href={open("video")}
                      action={row.video.state === "none" ? "Make" : "Open"}
                    />
                    <Piece
                      title="Social posts"
                      status={
                        row.posts.written
                          ? `${row.posts.written} written`
                          : row.posts.available
                            ? "None written yet"
                            : "Opens when the property reaches Marketing"
                      }
                      done={row.posts.written > 0}
                      href={row.posts.available ? open("social") : null}
                      action={row.posts.written ? "Open" : "Write"}
                    />
                    <Piece
                      title="Flyer"
                      status={row.flyer.changedAt ? `Changed ${day(row.flyer.changedAt)}` : "Ready to download"}
                      done
                      href={open("flyer")}
                      action="Open"
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

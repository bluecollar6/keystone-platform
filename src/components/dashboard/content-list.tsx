"use client";

import Link from "next/link";
import type { FunctionReturnType } from "convex/server";
import { ArrowRight, Home } from "lucide-react";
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
    <div className="flex min-w-0 items-start justify-between gap-4 border-t py-4 sm:block sm:border-t-0 sm:border-l sm:py-0 sm:pl-6 sm:first:border-l-0 sm:first:pl-0">
      <div className="min-w-0">
        <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{title}</p>
        <p className={`mt-1.5 text-sm leading-6 ${done ? "text-foreground" : "text-muted-foreground"}`}>{status}</p>
      </div>
      {href ? (
        <Link
          href={href}
          aria-label={`${action} ${title.toLowerCase()}`}
          className="group/piece inline-flex h-9 shrink-0 items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline sm:mt-1"
        >
          {action}
          <ArrowRight aria-hidden="true" strokeWidth={1.5} className="h-3.5 w-3.5 text-gold-deep transition-transform group-hover/piece:translate-x-0.5" />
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
      <header className="border-b pb-8 sm:pb-10">
        <p className="eyebrow" aria-hidden="true">
          By property
        </p>
        <h1 className="mt-3 text-display-lg">Content</h1>
        <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
          The promo video, social posts and flyer for each property, in one place. Open one to make it or change it.
        </p>
      </header>

      {rows === undefined ? (
        <p role="status" className="border-b py-8 text-sm text-muted-foreground">
          Loading your content…
        </p>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center border-b px-4 py-16 text-center sm:py-20">
          <span aria-hidden="true" className="mb-6 flex h-14 w-14 items-center justify-center rounded-full bg-gold-wash text-gold-deep">
            <Home className="h-6 w-6" strokeWidth={1.25} />
          </span>
          <p className="max-w-md text-sm leading-6 text-muted-foreground">
            Nothing here yet. Content is made from a property, so{" "}
            <Link href="/dashboard/properties?new=true" className="font-medium text-primary underline-offset-4 hover:underline">
              add your first property
            </Link>{" "}
            and its video, posts and flyer will show up here.
          </p>
        </div>
      ) : (
        <ul>
          {rows.map((row) => {
            const open = (tool: string) => `/dashboard/properties/${row._id}?show=${tool}`;
            return (
              <li key={row._id} aria-label={row.address} className="border-b py-8 sm:py-10">
                <div className="flex items-center gap-4 sm:gap-5">
                  {row.coverUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a signed storage address, not a static asset
                    <img src={row.coverUrl} alt="" className="h-16 w-24 shrink-0 rounded-lg object-cover ring-1 ring-foreground/[0.07]" />
                  ) : (
                    <span className="flex h-16 w-24 shrink-0 items-center justify-center rounded-lg bg-muted">
                      <Home aria-hidden="true" className="h-5 w-5 text-gold-deep" strokeWidth={1.25} />
                    </span>
                  )}
                  <div className="min-w-0">
                    <h2 className="truncate text-xl">
                      <Link href={`/dashboard/properties/${row._id}`} className="underline-offset-4 hover:underline">
                        {row.address}
                      </Link>
                    </h2>
                    <p className="mt-1 truncate text-sm text-muted-foreground">
                      {[row.city, STAGE_LABELS[row.stage], row.photoCount === 1 ? "1 photo" : `${row.photoCount} photos`].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                </div>
                {row.photoCount === 0 ? (
                  <p className="mt-5 text-sm leading-6 text-muted-foreground">
                    Content is made from the property&apos;s photos.{" "}
                    {/* Straight to the photo tool, which opens on any stage (on Live there is no Photos button). */}
                    <Link href={`/dashboard/properties/${row._id}?show=photos`} className="font-medium text-primary underline-offset-4 hover:underline">
                      Add photos first
                    </Link>
                    .
                  </p>
                ) : (
                  <div className="mt-5 grid sm:mt-7 sm:grid-cols-3 sm:gap-x-6">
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

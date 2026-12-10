"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { PLATFORM_LIMITS, getCharacterCounts } from "@/lib/social";
import {
  Plus,
  Share2,
  Calendar,
  Trash2,
  RefreshCw,
  Heart,
  MessageCircle,
  Repeat2,
  MousePointer,
  List,
  CalendarDays,
} from "lucide-react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type Platform = "facebook" | "instagram" | "linkedin";

const PLATFORM_ICONS: Record<Platform, string> = { facebook: "FB", instagram: "IG", linkedin: "LI" };

const STATUS_STYLES: Record<string, string> = {
  draft: "bg-surface-container-highest text-on-surface-variant",
  scheduled: "bg-info-container text-info",
  publishing: "bg-warning-container text-warning",
  published: "bg-success-container text-success",
  failed: "bg-error-container text-error",
};

function formatDate(ts?: number) {
  return ts ? new Date(ts).toLocaleString() : "—";
}

export default function SocialPage() {
  const posts = useAuthedQuery(api.social.listPosts, {});
  const accounts = useAuthedQuery(api.social.listAccounts, {});
  const createPost = useMutation(api.social.createPost);
  const deletePost = useMutation(api.social.deletePost);
  const retryPost = useMutation(api.social.retryPost);

  const [showComposer, setShowComposer] = useState(false);
  const [content, setContent] = useState("");
  const [selectedPlatforms, setSelectedPlatforms] = useState<Platform[]>(["facebook"]);
  const [scheduledDate, setScheduledDate] = useState("");
  const [scheduledTime, setScheduledTime] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [view, setView] = useState<"list" | "calendar">("list");

  const charCounts = getCharacterCounts(content);

  const togglePlatform = (platform: Platform) => {
    setSelectedPlatforms((prev) => prev.includes(platform) ? prev.filter((p) => p !== platform) : [...prev, platform]);
  };

  const handleCreate = async () => {
    if (!content.trim() || selectedPlatforms.length === 0) return;
    let scheduledAt: number | undefined;
    if (scheduledDate && scheduledTime) scheduledAt = new Date(`${scheduledDate}T${scheduledTime}`).getTime();
    await createPost({ content: content.trim(), platforms: selectedPlatforms, scheduledAt });
    setContent(""); setSelectedPlatforms(["facebook"]); setScheduledDate(""); setScheduledTime(""); setShowComposer(false);
  };

  const getCalendarData = () => {
    if (!posts) return {};
    const grouped: Record<string, typeof posts> = {};
    for (const post of posts) {
      const date = new Date(post.scheduledAt ?? post.publishedAt ?? post.createdAt).toLocaleDateString();
      if (!grouped[date]) grouped[date] = [];
      grouped[date].push(post);
    }
    return grouped;
  };

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl text-primary">Social Media</h1>
          <p className="mt-1.5 text-sm text-on-surface-variant">Create, schedule, and track posts across platforms.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex rounded-lg bg-muted p-1">
            <button type="button" onClick={() => setView("list")} className={`rounded-md px-4 py-1.5 text-xs font-medium transition-colors ${view === "list" ? "bg-card text-primary shadow-sm ring-1 ring-foreground/[0.07]" : "text-on-surface-variant hover:text-primary"}`}>
              <List className="inline h-3.5 w-3.5 mr-1" strokeWidth={1.5} /> List
            </button>
            <button type="button" onClick={() => setView("calendar")} className={`rounded-md px-4 py-1.5 text-xs font-medium transition-colors ${view === "calendar" ? "bg-card text-primary shadow-sm ring-1 ring-foreground/[0.07]" : "text-on-surface-variant hover:text-primary"}`}>
              <CalendarDays className="inline h-3.5 w-3.5 mr-1" strokeWidth={1.5} /> Calendar
            </button>
          </div>
          <Button onClick={() => setShowComposer(true)} className="gap-2">
            <Plus className="h-4 w-4" strokeWidth={1.5} /> New Post
          </Button>
        </div>
      </div>

      {/* Connected Accounts */}
      <div className="rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-6">
        <p className="text-xs font-medium text-on-surface-variant mb-3">Connected Accounts</p>
        <div className="flex flex-wrap gap-3">
          {accounts && accounts.length > 0 ? (
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            accounts.map((account: any) => (
              <div key={account._id} className="flex items-center gap-2 rounded-md border border-border bg-muted/50 px-3 py-2">
                <span className="text-xs font-semibold text-primary">{PLATFORM_ICONS[account.platform as Platform]}</span>
                <span className="text-sm text-on-surface">{account.accountName}</span>
                <span className={`h-2 w-2 rounded-full ${account.isConnected ? "bg-success" : "bg-error"}`} />
              </div>
            ))
          ) : (
            <p className="text-sm text-on-surface-variant">Connecting a social account is not available yet. Copy your post and paste it there yourself.</p>
          )}
        </div>
      </div>

      {/* Composer */}
      {showComposer && (
        <div className="space-y-4 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-6">
          <p className="text-xs font-medium text-on-surface-variant">Compose Post</p>
          <div className="flex gap-2">
            {(Object.keys(PLATFORM_LIMITS) as Platform[]).map((platform) => (
              <button key={platform} type="button" onClick={() => togglePlatform(platform)}
                className={`rounded-md px-4 py-1.5 text-xs font-medium transition-colors ${selectedPlatforms.includes(platform) ? "bg-primary text-on-primary" : "bg-muted text-on-surface-variant hover:text-primary"}`}>
                {PLATFORM_LIMITS[platform].name}
              </button>
            ))}
          </div>
          <Textarea value={content} onChange={(e) => setContent(e.target.value)} placeholder="What would you like to share?" rows={4} />
          <div className="flex gap-4 text-xs">
            {selectedPlatforms.map((platform) => {
              const info = charCounts[platform];
              return (
                <span key={platform} className={info.over ? "text-error font-semibold" : "text-on-surface-variant"}>
                  {PLATFORM_LIMITS[platform].name}: {info.count}/{info.limit}
                </span>
              );
            })}
          </div>
          <div className="flex gap-3">
            <div>
              <Label className="text-xs font-medium text-on-surface-variant mb-1 block">Date</Label>
              <Input type="date" value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs font-medium text-on-surface-variant mb-1 block">Time</Label>
              <Input type="time" value={scheduledTime} onChange={(e) => setScheduledTime(e.target.value)} />
            </div>
          </div>
          <div className="flex gap-3">
            <Button onClick={handleCreate} disabled={!content.trim() || selectedPlatforms.length === 0}>
              {scheduledDate ? "Schedule Post" : "Save as Draft"}
            </Button>
            <Button variant="ghost" onClick={() => setShowComposer(false)}>Cancel</Button>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="border-b border-border">
        <div className="flex flex-wrap gap-x-7 gap-y-1">
          {["all", "draft", "scheduled", "published", "failed"].map((s) => (
            <button key={s} type="button" onClick={() => setStatusFilter(s)}
              className={`-mb-px border-b-2 px-0.5 pb-3 pt-1 text-sm font-medium transition-colors ${statusFilter === s ? "border-gold text-primary" : "border-transparent text-on-surface-variant hover:text-primary"}`}>
              {s === "all" ? "All" : s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Posts */}
      {view === "list" ? (
        <div className="space-y-4">
          {posts === undefined && <p className="py-12 text-center text-sm text-on-surface-variant">Loading...</p>}
          {posts && posts
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .filter((p: any) => statusFilter === "all" || p.status === statusFilter)
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .map((post: any) => (
              <div key={post._id} className="rounded-xl bg-card px-5 py-5 shadow-soft ring-1 ring-foreground/[0.07] sm:px-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-2">
                      <span className={`inline-flex h-5 items-center rounded-md px-2 text-[11px] font-medium capitalize ${STATUS_STYLES[post.status] ?? ""}`}>{post.status}</span>
                      {post.platforms.map((p: string) => (
                        <span key={p} className="rounded bg-surface-container-high px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant">{PLATFORM_ICONS[p as Platform] ?? p}</span>
                      ))}
                    </div>
                    <p className="text-sm whitespace-pre-wrap text-on-surface">{post.content}</p>
                    <div className="mt-3 flex flex-wrap gap-4 text-xs text-on-surface-variant">
                      {post.scheduledAt && <span className="flex items-center gap-1"><Calendar className="h-3 w-3" strokeWidth={1.5} /> {formatDate(post.scheduledAt)}</span>}
                      {post.publishedAt && <span>Published {formatDate(post.publishedAt)}</span>}
                      {post.errorMessage && <span className="text-error">Error: {post.errorMessage}</span>}
                    </div>
                    {post.engagement && (
                      <div className="mt-2 flex gap-4 text-xs text-on-surface-variant">
                        {post.engagement.likes !== undefined && <span className="flex items-center gap-1"><Heart className="h-3 w-3" strokeWidth={1.5} /> {post.engagement.likes}</span>}
                        {post.engagement.comments !== undefined && <span className="flex items-center gap-1"><MessageCircle className="h-3 w-3" strokeWidth={1.5} /> {post.engagement.comments}</span>}
                        {post.engagement.shares !== undefined && <span className="flex items-center gap-1"><Repeat2 className="h-3 w-3" strokeWidth={1.5} /> {post.engagement.shares}</span>}
                        {post.engagement.clicks !== undefined && <span className="flex items-center gap-1"><MousePointer className="h-3 w-3" strokeWidth={1.5} /> {post.engagement.clicks}</span>}
                      </div>
                    )}
                  </div>
                  <div className="ml-4 flex gap-1">
                    {post.status === "failed" && (
                      <Button size="sm" variant="ghost" onClick={() => retryPost({ id: post._id })} className="rounded-md gap-1 text-primary">
                        <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} /> Retry
                      </Button>
                    )}
                    {(post.status === "draft" || post.status === "scheduled") && (
                      <Button size="sm" variant="ghost" onClick={() => deletePost({ id: post._id })} className="rounded-md text-error/60 hover:text-error">
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          {posts && posts.length === 0 && (
            <div className="flex flex-col items-center px-4 py-16 text-center">
              <div aria-hidden className="mb-5 rounded-full bg-gold-wash p-4 ring-1 ring-gold-bright/50"><Share2 className="h-7 w-7 text-gold-deep" strokeWidth={1.25} /></div>
              <h3 className="font-display text-xl font-normal text-on-surface">No Posts Yet</h3>
              <p className="mt-1.5 max-w-sm text-sm text-on-surface-variant">Create your first social post to reach your audience.</p>
            </div>
          )}
        </div>
      ) : (
        /* Calendar View */
        <div>
          {(() => {
            const calendarData = getCalendarData();
            const dates = Object.keys(calendarData).sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
            if (dates.length === 0) return <p className="py-12 text-center text-sm text-on-surface-variant">No posts to display.</p>;
            return dates.map((date) => (
              <div key={date} className="mb-6">
                <h3 className="mb-3 text-[0.6875rem] font-semibold uppercase tracking-[0.12em] text-on-surface-variant">{date}</h3>
                <div className="space-y-2">
                  {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                  {calendarData[date].map((post: any) => (
                    <div key={post._id} className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-4 py-3">
                      <span className={`inline-flex h-5 items-center rounded-md px-2 text-[11px] font-medium capitalize ${STATUS_STYLES[post.status] ?? ""}`}>{post.status}</span>
                      {post.platforms.map((p: string) => (
                        <span key={p} className="rounded bg-surface-container-high px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant">{PLATFORM_ICONS[p as Platform] ?? p}</span>
                      ))}
                      <span className="flex-1 truncate text-sm text-on-surface">{post.content}</span>
                      <span className="text-xs font-medium text-on-surface-variant">
                        {new Date(post.scheduledAt ?? post.publishedAt ?? post.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ));
          })()}
        </div>
      )}
    </div>
  );
}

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
    <div className="mx-auto max-w-7xl space-y-10">
      {/* Header */}
      <div className="flex items-end justify-between">
        <div>
          <h2 className="font-heading text-5xl font-bold italic text-primary-gold">Social Media</h2>
          <p className="mt-1 text-on-surface-variant">Create, schedule, and track posts across platforms.</p>
        </div>
        <div className="flex gap-3">
          <div className="flex rounded-full bg-surface-container-high p-1">
            <button type="button" onClick={() => setView("list")} className={`rounded-full px-4 py-1.5 text-xs font-bold uppercase tracking-widest transition-colors ${view === "list" ? "bg-primary text-on-primary shadow-md" : "text-on-surface-variant"}`}>
              <List className="inline h-3.5 w-3.5 mr-1" strokeWidth={1.5} /> List
            </button>
            <button type="button" onClick={() => setView("calendar")} className={`rounded-full px-4 py-1.5 text-xs font-bold uppercase tracking-widest transition-colors ${view === "calendar" ? "bg-primary text-on-primary shadow-md" : "text-on-surface-variant"}`}>
              <CalendarDays className="inline h-3.5 w-3.5 mr-1" strokeWidth={1.5} /> Calendar
            </button>
          </div>
          <Button onClick={() => setShowComposer(true)} className="rounded-full gold-leaf-gradient px-6 py-3 text-on-primary shadow-lg gap-2">
            <Plus className="h-4 w-4" strokeWidth={2} /> New Post
          </Button>
        </div>
      </div>

      {/* Connected Accounts */}
      <div className="rounded-xl bg-surface-container-lowest border border-outline-variant/20 p-6">
        <p className="text-label text-on-surface-variant mb-3">Connected Accounts</p>
        <div className="flex flex-wrap gap-3">
          {accounts && accounts.length > 0 ? (
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            accounts.map((account: any) => (
              <div key={account._id} className="flex items-center gap-2 rounded-xl border border-outline-variant/20 bg-surface-container-low px-4 py-2">
                <span className="text-xs font-bold text-primary-gold">{PLATFORM_ICONS[account.platform as Platform]}</span>
                <span className="text-sm text-on-surface">{account.accountName}</span>
                <span className={`h-2 w-2 rounded-full ${account.isConnected ? "bg-success" : "bg-error"}`} />
              </div>
            ))
          ) : (
            <p className="text-sm text-on-surface-variant">No social accounts connected. Go to Settings &gt; Integrations to connect.</p>
          )}
        </div>
      </div>

      {/* Composer */}
      {showComposer && (
        <div className="rounded-xl border border-outline-variant/20 bg-surface-container-lowest p-6 shadow-soft space-y-4">
          <p className="text-label text-on-surface-variant">Compose Post</p>
          <div className="flex gap-2">
            {(Object.keys(PLATFORM_LIMITS) as Platform[]).map((platform) => (
              <button key={platform} type="button" onClick={() => togglePlatform(platform)}
                className={`rounded-full px-4 py-1.5 text-xs font-bold uppercase tracking-widest transition-colors ${selectedPlatforms.includes(platform) ? "bg-primary text-on-primary shadow-md" : "bg-surface-container-high text-on-surface-variant"}`}>
                {PLATFORM_LIMITS[platform].name}
              </button>
            ))}
          </div>
          <Textarea value={content} onChange={(e) => setContent(e.target.value)} placeholder="What would you like to share?" rows={4} className="rounded-xl border-outline-variant/30" />
          <div className="flex gap-4 text-xs">
            {selectedPlatforms.map((platform) => {
              const info = charCounts[platform];
              return (
                <span key={platform} className={info.over ? "text-error font-bold" : "text-on-surface-variant"}>
                  {PLATFORM_LIMITS[platform].name}: {info.count}/{info.limit}
                </span>
              );
            })}
          </div>
          <div className="flex gap-3">
            <div>
              <Label className="text-label text-on-surface-variant mb-1 block">Date</Label>
              <Input type="date" value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} className="rounded-xl border-outline-variant/30" />
            </div>
            <div>
              <Label className="text-label text-on-surface-variant mb-1 block">Time</Label>
              <Input type="time" value={scheduledTime} onChange={(e) => setScheduledTime(e.target.value)} className="rounded-xl border-outline-variant/30" />
            </div>
          </div>
          <div className="flex gap-3">
            <Button onClick={handleCreate} disabled={!content.trim() || selectedPlatforms.length === 0} className="rounded-full gold-leaf-gradient px-6 py-3 text-on-primary shadow-lg">
              {scheduledDate ? "Schedule Post" : "Save as Draft"}
            </Button>
            <Button variant="ghost" onClick={() => setShowComposer(false)} className="rounded-full px-6 py-3">Cancel</Button>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="rounded-xl bg-surface-container-low p-6">
        <div className="flex flex-wrap gap-2">
          {["all", "draft", "scheduled", "published", "failed"].map((s) => (
            <button key={s} type="button" onClick={() => setStatusFilter(s)}
              className={`rounded-full px-6 py-2 text-xs font-bold uppercase tracking-widest transition-colors ${statusFilter === s ? "bg-primary text-on-primary shadow-md" : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest"}`}>
              {s === "all" ? "All" : s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Posts */}
      {view === "list" ? (
        <div className="space-y-4">
          {posts === undefined && <p className="py-12 text-center text-on-surface-variant">Loading...</p>}
          {posts && posts
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .filter((p: any) => statusFilter === "all" || p.status === statusFilter)
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .map((post: any) => (
              <div key={post._id} className="rounded-xl bg-surface-container-lowest px-8 py-6 shadow-soft">
                <div className="flex items-start justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-2">
                      <span className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-widest ${STATUS_STYLES[post.status] ?? ""}`}>{post.status}</span>
                      {post.platforms.map((p: string) => (
                        <span key={p} className="rounded bg-surface-container-high px-2 py-0.5 text-[10px] font-bold text-on-surface-variant">{PLATFORM_ICONS[p as Platform] ?? p}</span>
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
                      <Button size="sm" variant="ghost" onClick={() => retryPost({ id: post._id })} className="rounded-full gap-1 text-primary-gold">
                        <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} /> Retry
                      </Button>
                    )}
                    {(post.status === "draft" || post.status === "scheduled") && (
                      <Button size="sm" variant="ghost" onClick={() => deletePost({ id: post._id })} className="rounded-full text-error/60 hover:text-error">
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          {posts && posts.length === 0 && (
            <div className="flex flex-col items-center py-20 text-center">
              <Share2 className="h-12 w-12 text-on-surface-variant/30 mb-4" strokeWidth={1} />
              <h3 className="font-heading text-2xl font-bold text-primary-gold">No Posts Yet</h3>
              <p className="mt-2 text-on-surface-variant">Create your first social post to reach your audience.</p>
            </div>
          )}
        </div>
      ) : (
        /* Calendar View */
        <div>
          {(() => {
            const calendarData = getCalendarData();
            const dates = Object.keys(calendarData).sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
            if (dates.length === 0) return <p className="py-12 text-center text-on-surface-variant">No posts to display.</p>;
            return dates.map((date) => (
              <div key={date} className="mb-6">
                <h3 className="text-label text-on-surface-variant mb-3">{date}</h3>
                <div className="space-y-2">
                  {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                  {calendarData[date].map((post: any) => (
                    <div key={post._id} className="flex items-center gap-3 rounded-xl border border-outline-variant/15 bg-surface-container-lowest px-6 py-3">
                      <span className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-widest ${STATUS_STYLES[post.status] ?? ""}`}>{post.status}</span>
                      {post.platforms.map((p: string) => (
                        <span key={p} className="rounded bg-surface-container-high px-2 py-0.5 text-[10px] font-bold text-on-surface-variant">{PLATFORM_ICONS[p as Platform] ?? p}</span>
                      ))}
                      <span className="flex-1 truncate text-sm text-on-surface">{post.content}</span>
                      <span className="text-label text-on-surface-variant">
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

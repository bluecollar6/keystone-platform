"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PLATFORM_LIMITS, getCharacterCounts } from "@/lib/social";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type Platform = "facebook" | "instagram" | "linkedin";

const PLATFORM_ICONS: Record<Platform, string> = {
  facebook: "FB",
  instagram: "IG",
  linkedin: "LI",
};

export default function SocialPage() {
  const posts = useAuthedQuery(api.social.listPosts, {});
  const accounts = useAuthedQuery(api.social.listAccounts, {});
  const createPost = useMutation(api.social.createPost);
  const deletePost = useMutation(api.social.deletePost);
  const retryPost = useMutation(api.social.retryPost);

  const [showComposer, setShowComposer] = useState(false);
  const [content, setContent] = useState("");
  const [selectedPlatforms, setSelectedPlatforms] = useState<Platform[]>([
    "facebook",
  ]);
  const [scheduledDate, setScheduledDate] = useState("");
  const [scheduledTime, setScheduledTime] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [view, setView] = useState<"list" | "calendar">("list");

  const charCounts = getCharacterCounts(content);

  const togglePlatform = (platform: Platform) => {
    setSelectedPlatforms((prev) =>
      prev.includes(platform)
        ? prev.filter((p) => p !== platform)
        : [...prev, platform]
    );
  };

  const handleCreate = async () => {
    if (!content.trim() || selectedPlatforms.length === 0) return;

    let scheduledAt: number | undefined;
    if (scheduledDate && scheduledTime) {
      scheduledAt = new Date(`${scheduledDate}T${scheduledTime}`).getTime();
    }

    await createPost({
      content: content.trim(),
      platforms: selectedPlatforms,
      scheduledAt,
    });

    setContent("");
    setSelectedPlatforms(["facebook"]);
    setScheduledDate("");
    setScheduledTime("");
    setShowComposer(false);
  };

  const formatDate = (ts?: number) =>
    ts ? new Date(ts).toLocaleString() : "--";

  const getStatusBadge = (status: string) => {
    const styles: Record<string, string> = {
      draft: "bg-gray-100 text-gray-700",
      scheduled: "bg-blue-100 text-blue-700",
      publishing: "bg-yellow-100 text-yellow-700",
      published: "bg-green-100 text-green-700",
      failed: "bg-red-100 text-red-700",
    };
    return (
      <Badge className={styles[status] ?? "bg-gray-100"}>
        {status}
      </Badge>
    );
  };

  // Calendar view: group posts by date
  const getCalendarData = () => {
    if (!posts) return {};
    const grouped: Record<string, typeof posts> = {};
    for (const post of posts) {
      const date = new Date(
        post.scheduledAt ?? post.publishedAt ?? post.createdAt
      ).toLocaleDateString();
      if (!grouped[date]) grouped[date] = [];
      grouped[date].push(post);
    }
    return grouped;
  };

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Social Media</h1>
        <div className="flex gap-2">
          <Button
            variant={view === "list" ? "default" : "outline"}
            size="sm"
            onClick={() => setView("list")}
          >
            List
          </Button>
          <Button
            variant={view === "calendar" ? "default" : "outline"}
            size="sm"
            onClick={() => setView("calendar")}
          >
            Calendar
          </Button>
          <Button onClick={() => setShowComposer(true)}>New Post</Button>
        </div>
      </div>

      {/* Connected Accounts */}
      <div className="mt-4 rounded-lg border p-4">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase">
          Connected Accounts
        </h2>
        <div className="mt-2 flex flex-wrap gap-3">
          {accounts && accounts.length > 0 ? (
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            accounts.map((account: any) => (
              <div
                key={account._id}
                className="flex items-center gap-2 rounded-lg border px-3 py-2"
              >
                <span className="text-xs font-bold">
                  {PLATFORM_ICONS[account.platform as Platform]}
                </span>
                <span className="text-sm">{account.accountName}</span>
                <span
                  className={`h-2 w-2 rounded-full ${account.isConnected ? "bg-green-500" : "bg-red-500"}`}
                />
              </div>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">
              No social accounts connected. Go to Settings &gt; Integrations to
              connect Facebook, Instagram, or LinkedIn.
            </p>
          )}
        </div>
      </div>

      {/* Composer */}
      {showComposer && (
        <div className="mt-4 rounded-lg border p-4">
          <h2 className="font-semibold">Compose Post</h2>

          {/* Platform selection */}
          <div className="mt-3 flex gap-2">
            {(Object.keys(PLATFORM_LIMITS) as Platform[]).map((platform) => (
              <Button
                key={platform}
                variant={selectedPlatforms.includes(platform) ? "outline" : "ghost"}
                size="sm"
                onClick={() => togglePlatform(platform)}
                className={
                  selectedPlatforms.includes(platform)
                    ? "border-blue-500 bg-blue-50 text-blue-700"
                    : "border-gray-200 text-gray-500 hover:bg-gray-50"
                }
              >
                {PLATFORM_LIMITS[platform].name}
              </Button>
            ))}
          </div>

          {/* Content */}
          <Textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="What would you like to share?"
            rows={4}
            className="mt-3 w-full rounded-md border px-3 py-2 text-sm"
          />

          {/* Character counts */}
          <div className="mt-1 flex gap-4 text-xs">
            {selectedPlatforms.map((platform) => {
              const info = charCounts[platform];
              return (
                <span
                  key={platform}
                  className={info.over ? "text-red-600" : "text-muted-foreground"}
                >
                  {PLATFORM_LIMITS[platform].name}: {info.count}/{info.limit}
                </span>
              );
            })}
          </div>

          {/* Schedule */}
          <div className="mt-3 flex gap-3">
            <div>
              <Label className="mb-1 text-xs text-muted-foreground">
                Date (optional)
              </Label>
              <Input
        type="date"
        value={scheduledDate}
        onChange={(e) => setScheduledDate(e.target.value)}
        
              />
            </div>
            <div>
              <Label className="mb-1 text-xs text-muted-foreground">
                Time
              </Label>
              <Input
        type="time"
        value={scheduledTime}
        onChange={(e) => setScheduledTime(e.target.value)}
        
              />
            </div>
          </div>

          {/* Actions */}
          <div className="mt-4 flex gap-2">
            <Button onClick={handleCreate} disabled={!content.trim() || selectedPlatforms.length === 0}>
              {scheduledDate ? "Schedule Post" : "Save as Draft"}
            </Button>
            <Button variant="outline" onClick={() => setShowComposer(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="mt-4 flex gap-2">
        <Select value={statusFilter} onValueChange={(v) => v !== null && setStatusFilter(v)}>
          <SelectTrigger>
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="scheduled">Scheduled</SelectItem>
            <SelectItem value="published">Published</SelectItem>
            <SelectItem value="failed">Failed</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Posts List or Calendar */}
      {view === "list" ? (
        <div className="mt-4 space-y-3">
          {posts === undefined && (
            <p className="text-muted-foreground">Loading...</p>
          )}
          {posts &&
            posts
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              .filter((p: any) => statusFilter === "all" || p.status === statusFilter)
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              .map((post: any) => (
                <div
                  key={post._id}
                  className="rounded-lg border p-4"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        {getStatusBadge(post.status)}
                        <div className="flex gap-1">
                          {post.platforms.map((p: string) => (
                            <Badge
                              key={p}
                              className="rounded bg-gray-100 text-gray-700"
                            >
                              {PLATFORM_ICONS[p as Platform] ?? p}
                            </Badge>
                          ))}
                        </div>
                      </div>
                      <p className="mt-2 text-sm whitespace-pre-wrap">
                        {post.content}
                      </p>
                      <div className="mt-2 flex gap-4 text-xs text-muted-foreground">
                        {post.scheduledAt && (
                          <span>Scheduled: {formatDate(post.scheduledAt)}</span>
                        )}
                        {post.publishedAt && (
                          <span>Published: {formatDate(post.publishedAt)}</span>
                        )}
                        <span>Created: {formatDate(post.createdAt)}</span>
                      </div>
                      {post.errorMessage && (
                        <p className="mt-1 text-xs text-red-600">
                          Error: {post.errorMessage}
                        </p>
                      )}
                      {post.engagement && (
                        <div className="mt-2 flex gap-3 text-xs text-muted-foreground">
                          {post.engagement.likes !== undefined && (
                            <span>Likes: {post.engagement.likes}</span>
                          )}
                          {post.engagement.comments !== undefined && (
                            <span>Comments: {post.engagement.comments}</span>
                          )}
                          {post.engagement.shares !== undefined && (
                            <span>Shares: {post.engagement.shares}</span>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="ml-4 flex gap-1">
                      {post.status === "failed" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => retryPost({ id: post._id })}
                        >
                          Retry
                        </Button>
                      )}
                      {(post.status === "draft" || post.status === "scheduled") && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => deletePost({ id: post._id })}
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
          {posts && posts.length === 0 && (
            <p className="py-8 text-center text-muted-foreground">
              No social posts yet. Create your first post above.
            </p>
          )}
        </div>
      ) : (
        /* Calendar View */
        <div className="mt-4">
          {(() => {
            const calendarData = getCalendarData();
            const dates = Object.keys(calendarData).sort(
              (a, b) => new Date(b).getTime() - new Date(a).getTime()
            );
            if (dates.length === 0) {
              return (
                <p className="py-8 text-center text-muted-foreground">
                  No posts to display in calendar.
                </p>
              );
            }
            return dates.map((date) => (
              <div key={date} className="mb-4">
                <h3 className="mb-2 text-sm font-semibold text-muted-foreground">
                  {date}
                </h3>
                <div className="space-y-2">
                  {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                  {calendarData[date].map((post: any) => (
                    <div
                      key={post._id}
                      className="flex items-center gap-3 rounded-lg border p-3"
                    >
                      {getStatusBadge(post.status)}
                      <div className="flex gap-1">
                        {post.platforms.map((p: string) => (
                          <Badge
                            key={p}
                            className="rounded bg-gray-100 text-gray-700"
                          >
                            {PLATFORM_ICONS[p as Platform] ?? p}
                          </Badge>
                        ))}
                      </div>
                      <span className="flex-1 truncate text-sm">
                        {post.content}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {new Date(
                          post.scheduledAt ?? post.publishedAt ?? post.createdAt
                        ).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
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

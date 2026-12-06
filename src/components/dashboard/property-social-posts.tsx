"use client";

import { useState, type KeyboardEvent } from "react";
import { useAction, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { ReelMaker } from "@/components/dashboard/property-reel-maker";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  SOCIAL_INSTRUCTION_CHARS,
  SOCIAL_OCCASIONS,
  SOCIAL_PLATFORMS,
  SOCIAL_PLATFORM_KEYS,
  SOCIAL_TONES,
  SOCIAL_WORDS,
  STAGE_SOCIAL_OCCASIONS,
  type PropertyStage,
  type SocialChoices,
  type SocialLength,
  type SocialOccasion,
  type SocialPlatform,
  type SocialTone,
} from "../../../convex/lib/propertyStages";

type Workspace = NonNullable<FunctionReturnType<typeof api.properties.get>>;
type Social = NonNullable<FunctionReturnType<typeof api.propertySocial.forProperty>>;
type Post = Social["posts"][number];
type Reel = Workspace["video"]["reels"][number];

const NOTE_HINT: Record<SocialOccasion, string> = {
  just_listed: "Anything to mention? (optional)",
  open_house: "Day and time, for example: Saturday 14 June, 1 to 4 pm",
  price_change: "The new price, for example: now $379,000",
  under_contract: "Anything to mention? (optional)",
  sold: "Anything to mention? (optional)",
};

/** Changes an agent often asks for. Pressing one fills the box; nothing is spent until they send it. */
const QUICK_CHANGES = ["Make it shorter", "Make it longer", "Take out the price", "Lead with a different feature"];

/** What goes with the words on each platform. The picture is made in Picture posts, just below. */
const WITH_IT: Record<SocialPlatform, string | null> = {
  facebook: "A picture is optional on Facebook, and posts with one are seen more. Square suits the Facebook feed.",
  instagram: "Instagram needs a picture or a reel with every post. Tall fills more of the screen in the Instagram feed.",
  short: null,
};

function errorText(error: unknown, fallback: string): string {
  // Convex wraps a thrown message as "... Uncaught Error: <message>\n at ...".
  const message = error instanceof Error ? error.message : "";
  const match = message.match(/Uncaught Error: ([^\n]+)/);
  return match ? match[1].trim() : fallback;
}

/**
 * Social posts for the occasions that belong to this stage. Each occasion keeps
 * its own posts. Facebook, Instagram and the short post sit on separate tabs,
 * because each is laid out its own way and is changed on its own.
 */
export function SocialSection({ data, canEdit, stage }: { data: Workspace; canEdit: boolean; stage: PropertyStage }) {
  const { property, assistant, video } = data;
  const social = useAuthedQuery(api.propertySocial.forProperty, { propertyId: property._id }) as Social | null | undefined;
  const draft = useAction(api.propertyAssistantActions.draftSocialPosts);
  // Only the posts that belong to this stage: written here, and shown here.
  const allowed = STAGE_SOCIAL_OCCASIONS[stage];
  const posts = social?.posts ?? [];
  const written = allowed.filter((value) => posts.some((post) => post.occasion === value));

  const [picked, setPicked] = useState<SocialOccasion | null>(null);
  const occasion = picked ?? written[0] ?? allowed[0];
  const mine = posts.filter((post) => post.occasion === occasion);
  const [notes, setNotes] = useState<Partial<Record<SocialOccasion, string>>>({});
  const note = notes[occasion] ?? mine[0]?.note ?? "";
  const [changed, setChanged] = useState<Partial<SocialChoices>>({});
  const [platform, setPlatform] = useState<SocialPlatform>("facebook");
  const [working, setWorking] = useState(false);
  const [reelOpen, setReelOpen] = useState(false);

  const needsNote = occasion === "open_house" || occasion === "price_change";
  const choices: SocialChoices | null = social ? { ...social.choices, ...changed } : null;
  // A price change post is about the price, so it is always shown.
  const priceLocked = occasion === "price_change";
  const shown = mine.find((post) => post.platform === platform);

  async function write() {
    if (!choices) return;
    if (needsNote && !note.trim()) {
      toast.error(occasion === "open_house" ? "Type the open house day and time first." : "Type the new price first.");
      return;
    }
    setWorking(true);
    try {
      const result = await draft({ propertyId: property._id, occasion, note: note.trim() || undefined, choices });
      if (result.ok) toast.success(`Posts written for $${result.costUsd.toFixed(2)}. Read them before you post.`);
      else toast.error(result.message);
    } catch (error) {
      toast.error(errorText(error, "The assistant stopped. Try again."));
    } finally {
      setWorking(false);
    }
  }

  function moveTab(event: KeyboardEvent<HTMLButtonElement>) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const index = SOCIAL_PLATFORM_KEYS.indexOf(platform);
    const next = SOCIAL_PLATFORM_KEYS[(index + step + SOCIAL_PLATFORM_KEYS.length) % SOCIAL_PLATFORM_KEYS.length];
    setPlatform(next);
    document.getElementById(`social-tab-${next}`)?.focus();
  }

  return (
    <section id="social" aria-labelledby="social-heading" className="mt-10 scroll-mt-6 border-t pt-6">
      <h2 id="social-heading" className="text-lg font-semibold">
        Social posts
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        A Facebook post, an Instagram post and a short one, written from your approved description. Each is kept
        apart, in its own format, and you can change one without touching the others. You copy and post them
        yourself; nothing is posted for you.
      </p>
      {!assistant.configured ? (
        <p className="mt-3 text-sm text-muted-foreground">Posts cannot be written until the assistant is connected.</p>
      ) : !property.description?.trim() ? (
        <p role="status" className="mt-3 text-sm">Approve a listing description in Prep first. The posts are written from it.</p>
      ) : canEdit ? (
        <div className="mt-3 grid gap-3 sm:grid-cols-[14rem_1fr]">
          {allowed.length > 1 ? (
            <div>
              <Label htmlFor="social-occasion">What is the post about?</Label>
              <NativeSelect
                id="social-occasion"
                className="mt-1.5"
                value={occasion}
                onChange={(e) => setPicked(e.target.value as SocialOccasion)}
              >
                {allowed.map((value) => (
                  <option key={value} value={value}>{SOCIAL_OCCASIONS[value]}</option>
                ))}
              </NativeSelect>
            </div>
          ) : (
            <p className="self-end pb-2 text-sm font-medium">{SOCIAL_OCCASIONS[occasion]} posts</p>
          )}
          <div>
            <Label htmlFor="social-note">{needsNote ? "Details" : "Details (optional)"}</Label>
            <Input
              id="social-note"
              className="mt-1.5"
              maxLength={300}
              placeholder={NOTE_HINT[occasion]}
              value={note}
              onChange={(e) => setNotes((old) => ({ ...old, [occasion]: e.target.value }))}
            />
          </div>
          {choices ? (
            <fieldset className="sm:col-span-2">
              <legend className="text-sm font-medium">How should they read?</legend>
              <div className="mt-2 flex flex-wrap items-end gap-x-5 gap-y-3">
                <div className="w-36">
                  <Label htmlFor="social-tone">Tone</Label>
                  <NativeSelect
                    id="social-tone"
                    className="mt-1.5"
                    value={choices.tone}
                    onChange={(e) => setChanged((old) => ({ ...old, tone: e.target.value as SocialTone }))}
                  >
                    {(Object.keys(SOCIAL_TONES) as SocialTone[]).map((value) => (
                      <option key={value} value={value}>{SOCIAL_TONES[value].name}</option>
                    ))}
                  </NativeSelect>
                </div>
                <div className="w-36">
                  <Label htmlFor="social-length">Length</Label>
                  <NativeSelect
                    id="social-length"
                    className="mt-1.5"
                    value={choices.length}
                    onChange={(e) => setChanged((old) => ({ ...old, length: e.target.value as SocialLength }))}
                  >
                    {(Object.keys(SOCIAL_WORDS) as SocialLength[]).map((value) => (
                      <option key={value} value={value}>{SOCIAL_WORDS[value].name}</option>
                    ))}
                  </NativeSelect>
                </div>
                <label className="flex items-center gap-2 pb-2.5 text-sm">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={priceLocked || choices.showPrice}
                    disabled={priceLocked}
                    onChange={(e) => setChanged((old) => ({ ...old, showPrice: e.target.checked }))}
                  />
                  Show the price
                </label>
                <label className="flex items-center gap-2 pb-2.5 text-sm">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={choices.emoji}
                    onChange={(e) => setChanged((old) => ({ ...old, emoji: e.target.checked }))}
                  />
                  Use emoji
                </label>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {priceLocked ? "A price change post always shows the price. " : ""}
                Your choices are remembered for the next house.
              </p>
            </fieldset>
          ) : null}
          <div className="sm:col-span-2">
            <Button type="button" disabled={working || !choices} onClick={() => void write()}>
              {working
                ? "Writing the posts…"
                : `${mine.length ? "Write new posts" : "Write the posts"} for about $${assistant.socialEstimateUsd.toFixed(2)}`}
            </Button>
            {mine.length ? (
              <p className="mt-2 text-xs text-muted-foreground">
                Writing new posts replaces all three {SOCIAL_OCCASIONS[occasion].toLowerCase()} posts. To change one,
                use its own box below. Either way, Undo brings the old words back.
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      {mine.length > 0 && social ? (
        <div className="mt-6">
          <p className="text-sm text-muted-foreground">
            {SOCIAL_OCCASIONS[occasion]} posts. Check every fact before you post.
          </p>
          <div role="tablist" aria-label="Where the post goes" className="mt-3 flex flex-wrap gap-1 border-b">
            {SOCIAL_PLATFORM_KEYS.map((key) => (
              <button
                key={key}
                id={`social-tab-${key}`}
                type="button"
                role="tab"
                aria-selected={platform === key}
                aria-controls="social-panel"
                tabIndex={platform === key ? 0 : -1}
                onClick={() => setPlatform(key)}
                onKeyDown={moveTab}
                className={`-mb-px whitespace-nowrap rounded-t-md border border-b-0 px-2.5 py-2 text-sm font-medium sm:px-4 ${
                  platform === key ? "border-border bg-background" : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {SOCIAL_PLATFORMS[key].name}
              </button>
            ))}
          </div>
          <div id="social-panel" role="tabpanel" aria-labelledby={`social-tab-${platform}`} className="rounded-b-md border border-t-0 p-4">
            {shown ? (
              <PostPanel
                // A change made on the server (a rewrite, an undo) starts the box again from the new words.
                key={`${occasion}-${platform}-${shown.updatedAt}`}
                propertyId={property._id}
                post={shown}
                canEdit={canEdit}
                configured={assistant.configured}
                reviseEstimateUsd={social.reviseEstimateUsd}
                reels={video.reels}
              />
            ) : (
              <p className="text-sm">This post has not been written yet. Press “Write new posts” above.</p>
            )}
          </div>
        </div>
      ) : null}

      <div className="mt-8 border-t pt-5">
        <h3 className="text-base font-semibold">Make a picture or a reel to post</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          The picture is made from this property’s photos, with the address and price on it. The reel is a short tall
          video cut from the shots of the promo video: you choose the shots.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href="#pictures" className={buttonVariants()}>
            Make a picture post
          </a>
          <Button type="button" variant={reelOpen ? "outline" : "default"} aria-expanded={reelOpen} onClick={() => setReelOpen((open) => !open)}>
            {reelOpen ? "Close the reel maker" : "Make a reel"}
          </Button>
        </div>
        {reelOpen ? <ReelMaker data={data} canEdit={canEdit} /> : null}
      </div>
    </section>
  );
}

/** One platform's post: its words to edit, copy, change with the assistant or undo, and what to post with it. */
function PostPanel({
  propertyId,
  post,
  canEdit,
  configured,
  reviseEstimateUsd,
  reels,
}: {
  propertyId: Id<"properties">;
  post: Post;
  canEdit: boolean;
  configured: boolean;
  reviseEstimateUsd: number;
  reels: Reel[];
}) {
  const saveEdit = useMutation(api.propertySocial.saveEdit);
  const undo = useMutation(api.propertySocial.undo);
  const revise = useAction(api.propertyAssistantActions.reviseSocialPost);
  const [text, setText] = useState(post.text);
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState<"save" | "undo" | "change" | null>(null);

  const { name, maxChars, about } = SOCIAL_PLATFORMS[post.platform];
  const which = { propertyId, occasion: post.occasion, platform: post.platform };
  const dirty = text !== post.text;
  const tooLong = text.length > maxChars;
  const withIt = WITH_IT[post.platform];
  // "the Facebook post", "the short post".
  const called = post.platform === "short" ? "short" : name;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${name} post copied. Paste it into ${post.platform === "short" ? "your post or text" : name}.`);
    } catch {
      toast.error("Could not copy. Select the text and copy it by hand.");
    }
  }

  async function run(kind: "save" | "undo" | "change", task: () => Promise<{ ok: boolean; message?: string; costUsd?: number }>, good: (costUsd?: number) => string) {
    setBusy(kind);
    try {
      const result = await task();
      if (result.ok) toast.success(good(result.costUsd));
      else toast.error(result.message ?? "That did not work. Try again.");
      return result.ok;
    } catch (error) {
      toast.error(errorText(error, kind === "change" ? "The assistant stopped. Try again." : "That did not work. Try again."));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function change() {
    if (!instruction.trim()) {
      toast.error("Type the change you want first.");
      return;
    }
    await run(
      "change",
      () => revise({ ...which, instruction: instruction.trim() }),
      (costUsd) => `${name} post changed for $${(costUsd ?? 0).toFixed(2)}. Read it before you post.`,
    );
  }

  return (
    <div>
      <p className="text-sm text-muted-foreground">{about}</p>
      <Label htmlFor="social-text" className="sr-only">{name} post</Label>
      <Textarea
        id="social-text"
        className="mt-3 min-h-40"
        value={text}
        readOnly={!canEdit}
        aria-invalid={tooLong}
        aria-describedby="social-count"
        onChange={(e) => setText(e.target.value)}
      />
      <p id="social-count" className={`mt-1 text-xs ${tooLong ? "font-medium text-destructive" : "text-muted-foreground"}`}>
        {text.length.toLocaleString("en-US")} of {maxChars.toLocaleString("en-US")} characters
        {tooLong ? `. Too long for ${name}: shorten it before you save.` : ""}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => void copy()}>
          Copy
        </Button>
        {canEdit && dirty ? (
          <Button
            type="button"
            size="sm"
            disabled={busy !== null || tooLong || !text.trim()}
            onClick={() => void run("save", () => saveEdit({ ...which, text }), () => `Your ${name} post is saved.`)}
          >
            {busy === "save" ? "Saving…" : "Save my changes"}
          </Button>
        ) : null}
        {canEdit && post.canUndo && !dirty ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy !== null}
            onClick={() => void run("undo", () => undo(which), () => "The words from before are back. Press Undo again to switch back.")}
          >
            {busy === "undo" ? "Undoing…" : "Undo the last change"}
          </Button>
        ) : null}
      </div>

      {canEdit && configured ? (
        <div className="mt-5 border-t pt-4">
          <Label htmlFor="social-change">Tell the assistant what to change in the {called} post</Label>
          <div className="mt-1.5 flex flex-wrap gap-2">
            <Input
              id="social-change"
              className="min-w-0 flex-1 basis-64"
              maxLength={SOCIAL_INSTRUCTION_CHARS}
              placeholder="For example: lead with the pool"
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !dirty && busy === null) void change();
              }}
            />
            <Button type="button" disabled={busy !== null || dirty} onClick={() => void change()}>
              {busy === "change" ? "Changing the post…" : `Change it for about $${reviseEstimateUsd.toFixed(2)}`}
            </Button>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {QUICK_CHANGES.map((quick) => (
              <Button key={quick} type="button" variant="outline" size="sm" onClick={() => setInstruction(quick)}>
                {quick}
              </Button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {dirty
              ? "Save your own changes first, so the assistant starts from them."
              : `Only the ${called} post changes. The fair housing rules still apply, and nothing is added that you did not give.`}
          </p>
        </div>
      ) : null}

      {withIt ? (
        <div className="mt-5 border-t pt-4 text-sm">
          <h3 className="font-semibold">What to post with it</h3>
          <p className="mt-1 text-muted-foreground">
            {withIt}{" "}
            <a href="#pictures" className="font-medium text-primary hover:underline">
              Make the picture from this property’s photos
            </a>
            .
          </p>
          {reels.some((reel) => reel.url) ? (
            <ul className="mt-2 space-y-1">
              {reels.map((reel, index) =>
                reel.url ? (
                  <li key={reel.url}>
                    <a href={reel.url} download className="font-medium text-primary hover:underline">
                      Download reel {index + 1}
                    </a>
                    <span className="text-muted-foreground">
                      {" "}
                      {[reel.label, reel.seconds ? `${reel.seconds} seconds` : ""].filter(Boolean).join(", ")}
                    </span>
                  </li>
                ) : null,
              )}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

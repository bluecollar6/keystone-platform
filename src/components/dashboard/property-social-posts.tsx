"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import { useAction, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { ReelMaker } from "@/components/dashboard/property-reel-maker";
import { PicturePostSection } from "@/components/dashboard/property-picture-posts";
import { PostCheckList } from "@/components/dashboard/post-check-list";
import { MoreInfo } from "@/components/dashboard/more-info";
import { postChecks } from "@/lib/post-check";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  SOCIAL_INSTRUCTION_CHARS,
  SOCIAL_OCCASIONS,
  SOCIAL_PLATFORMS,
  SOCIAL_PLATFORM_KEYS,
  SOCIAL_PURPOSES,
  SOCIAL_TONES,
  SOCIAL_WORDS,
  STAGE_SOCIAL_OCCASIONS,
  type PropertyStage,
  type SocialChoices,
  type SocialLength,
  type SocialOccasion,
  type SocialPlatform,
  type SocialPurpose,
  type SocialTone,
  defaultSocialPurpose,
} from "../../../convex/lib/propertyStages";

type Workspace = NonNullable<FunctionReturnType<typeof api.properties.get>>;
type Social = NonNullable<FunctionReturnType<typeof api.propertySocial.forProperty>>;
type Post = Social["posts"][number];

const NOTE_HINT: Record<SocialOccasion, string> = {
  just_listed: "Anything to mention?",
  open_house: "Day and time, for example: Saturday 14 June, 1 to 4 pm",
  price_change: "The new price, for example: now $379,000",
  under_contract: "Anything to mention?",
  sold: "Anything to mention?",
};

/** Changes an agent often asks for. Pressing one fills the box; nothing is spent until they send it. */
const QUICK_CHANGES = [
  "Make it shorter",
  "Make it longer",
  "Take out the price",
  "Lead with a different feature",
  "Make it warmer",
  "Make it plainer",
  "End with a question",
  "End with how to reach me",
];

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
/** `startOnPriceChange`: opened from the price list to remake a picture post: Price change, picture maker open. */
export function SocialSection({
  data,
  canEdit,
  stage,
  startOnPriceChange = false,
}: {
  data: Workspace;
  canEdit: boolean;
  stage: PropertyStage;
  startOnPriceChange?: boolean;
}) {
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
  // Why the agent is posting, per occasion: what they picked, else what the posts were written for, else the usual reason.
  const [purposes, setPurposes] = useState<Partial<Record<SocialOccasion, SocialPurpose>>>({});
  const purpose = purposes[occasion] ?? mine[0]?.purpose ?? defaultSocialPurpose(occasion);
  const [changed, setChanged] = useState<Partial<SocialChoices>>({});
  const [platform, setPlatform] = useState<SocialPlatform>("facebook");
  const [working, setWorking] = useState(false);
  const [reelOpen, setReelOpen] = useState(false);
  // A post shows as two lines and a Copy button until the agent opens it to read or change it.
  const [postOpen, setPostOpen] = useState(false);
  // The picture maker stays shut until it is asked for, so it is in one place and only when wanted.
  const [pictureOpen, setPictureOpen] = useState(false);
  const openPicture = () => {
    setPictureOpen(true);
    window.setTimeout(() => document.getElementById("pictures")?.scrollIntoView?.({ behavior: "smooth", block: "start" }), 50);
  };
  // Sent from the price list to remake a picture post: Price change is chosen and the picture maker opens, once each
  // time the link is followed (only where this stage has price change posts).
  // The picture maker starts again on Price change each time (one already open too: `priceStarts` is in its key);
  // otherwise it is never restarted, and starts as it always has. Closing it forgets the price start.
  const [startedOnPrice, setStartedOnPrice] = useState(false);
  const [priceStarts, setPriceStarts] = useState(0);
  const [makerOnPrice, setMakerOnPrice] = useState(false);
  const priceStart = startOnPriceChange && allowed.includes("price_change");
  if (priceStart && !startedOnPrice) {
    setStartedOnPrice(true);
    setPicked("price_change");
    setPictureOpen(true);
    setPriceStarts((count) => count + 1);
    setMakerOnPrice(true);
  } else if (!priceStart && startedOnPrice) {
    setStartedOnPrice(false);
  }
  useEffect(() => {
    if (!startedOnPrice) return;
    // After the page has moved to the tools.
    const timer = window.setTimeout(() => document.getElementById("pictures")?.scrollIntoView?.({ behavior: "smooth", block: "start" }), 120);
    return () => window.clearTimeout(timer);
  }, [startedOnPrice]);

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
      const result = await draft({ propertyId: property._id, occasion, note: note.trim() || undefined, choices, purpose });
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
    <section id="social" aria-labelledby="social-heading" className="mt-10 scroll-mt-6">
      <h2 id="social-heading" className="text-2xl">
        Social posts
      </h2>
      <MoreInfo className="mt-1">
        <p>
          Press one button and get a Facebook post, an Instagram post and a short one, each in its own format. The
          usual choices are already made for you; change any of them first if you like. You copy and post them
          yourself.
        </p>
      </MoreInfo>
      {!assistant.configured ? (
        <p className="mt-3 text-sm text-muted-foreground">Posts cannot be written until the assistant is connected.</p>
      ) : !property.description?.trim() ? (
        <p role="status" className="mt-3 text-sm">Approve a listing description in Prep first. The posts are written from it.</p>
      ) : canEdit ? (
        <div className="mt-5 grid gap-x-5 gap-y-4 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-6 sm:grid-cols-2">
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
            <p className="self-center text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{SOCIAL_OCCASIONS[occasion]} posts</p>
          )}
          <div>
            <Label htmlFor="social-purpose">Why are you posting?</Label>
            <NativeSelect
              id="social-purpose"
              className="mt-1.5"
              aria-describedby="social-purpose-about"
              value={purpose}
              onChange={(e) => setPurposes((old) => ({ ...old, [occasion]: e.target.value as SocialPurpose }))}
            >
              {(Object.keys(SOCIAL_PURPOSES) as SocialPurpose[]).map((value) => (
                <option key={value} value={value}>
                  {SOCIAL_PURPOSES[value].name}
                  {value === defaultSocialPurpose(occasion) ? " (usual for this post)" : ""}
                </option>
              ))}
            </NativeSelect>
          </div>
          <MoreInfo label={`What “${SOCIAL_PURPOSES[purpose].name}” does`} className="sm:col-span-2">
            <p id="social-purpose-about">{SOCIAL_PURPOSES[purpose].about}</p>
          </MoreInfo>
          {needsNote ? <div className="sm:col-span-2">
            <Label htmlFor="social-note">{needsNote ? "Details" : "Details (optional)"}</Label>
            <Input
              id="social-note"
              className="mt-1.5"
              maxLength={300}
              aria-describedby="social-note-hint"
              value={note}
              onChange={(e) => setNotes((old) => ({ ...old, [occasion]: e.target.value }))}
            />
            {/* The hint under the box, never grey text in it: grey text was taken for a saved value. */}
            <p id="social-note-hint" className="mt-1.5 text-xs text-muted-foreground">{NOTE_HINT[occasion]}</p>
          </div> : null}
          {choices ? (
            <details className="rounded-lg border bg-background/60 px-4 py-2.5 sm:col-span-2">
              <summary className="cursor-pointer text-sm font-medium">
                Options{" "}
                <span className="font-normal text-muted-foreground">
                  {[
                    SOCIAL_TONES[choices.tone].name,
                    SOCIAL_WORDS[choices.length].name,
                    priceLocked || choices.showPrice ? "price shown" : "price left out",
                    choices.emoji ? "emoji" : "no emoji",
                  ].join(", ").toLowerCase()}
                  . Change
                </span>
              </summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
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
                <div>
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
                <div>
                  <Label htmlFor="social-price">Price</Label>
                  <NativeSelect
                    id="social-price"
                    className="mt-1.5"
                    value={priceLocked || choices.showPrice ? "show" : "hide"}
                    disabled={priceLocked}
                    onChange={(e) => setChanged((old) => ({ ...old, showPrice: e.target.value === "show" }))}
                  >
                    <option value="show">Show the price</option>
                    <option value="hide">Leave the price out</option>
                  </NativeSelect>
                </div>
                <div>
                  <Label htmlFor="social-emoji">Emoji</Label>
                  <NativeSelect
                    id="social-emoji"
                    className="mt-1.5"
                    value={choices.emoji ? "yes" : "no"}
                    onChange={(e) => setChanged((old) => ({ ...old, emoji: e.target.value === "yes" }))}
                  >
                    <option value="no">No emoji</option>
                    <option value="yes">Use emoji</option>
                  </NativeSelect>
                </div>
                {needsNote ? null : <div className="sm:col-span-2 lg:col-span-4">
            <Label htmlFor="social-note">{needsNote ? "Details" : "Details (optional)"}</Label>
            <Input
              id="social-note"
              className="mt-1.5"
              maxLength={300}
              aria-describedby="social-note-hint"
              value={note}
              onChange={(e) => setNotes((old) => ({ ...old, [occasion]: e.target.value }))}
            />
            {/* The hint under the box, never grey text in it: grey text was taken for a saved value. */}
            <p id="social-note-hint" className="mt-1.5 text-xs text-muted-foreground">{NOTE_HINT[occasion]}</p>
          </div>}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {priceLocked ? "A price change post always shows the price. " : ""}
                Your choices are remembered for the next house.
              </p>
            </details>
          ) : null}
          <div className="sm:col-span-2">
            <Button type="button" disabled={working || !choices} onClick={() => void write()}>
              {working
                ? "Writing the posts…"
                : `${mine.length ? "Write new posts" : "Write the posts"} for about $${assistant.socialEstimateUsd.toFixed(2)}`}
            </Button>
            {mine.length ? (
              <MoreInfo label="What happens to the posts I have" className="mt-3">
                <p>
                  Writing new posts replaces all three {SOCIAL_OCCASIONS[occasion].toLowerCase()} posts. To change one,
                  use its own box below. Either way, Undo brings the old words back.
                </p>
              </MoreInfo>
            ) : null}
          </div>
        </div>
      ) : null}

      {mine.length > 0 && social ? (
        <div className="mt-8 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            {SOCIAL_OCCASIONS[occasion]} posts <span className="font-normal normal-case tracking-normal">· check every fact before you post</span>
          </p>
          <div role="tablist" aria-label="Where the post goes" className="mt-4 flex flex-wrap gap-6 border-b">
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
                className={`-mb-px whitespace-nowrap border-b-2 pb-2.5 text-sm font-medium ${
                  platform === key ? "border-gold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {SOCIAL_PLATFORMS[key].name}
              </button>
            ))}
          </div>
          <div id="social-panel" role="tabpanel" aria-labelledby={`social-tab-${platform}`} className="pt-5">
            {shown ? (
              <PostPanel
                // A change made on the server (a rewrite, an undo) starts the box again from the new words.
                key={`${occasion}-${platform}-${shown.updatedAt}`}
                propertyId={property._id}
                post={shown}
                canEdit={canEdit}
                configured={assistant.configured}
                reviseEstimateUsd={social.reviseEstimateUsd}
                onPicture={openPicture}
                open={postOpen}
                onToggle={() => setPostOpen((open) => !open)}
                priceShown={priceLocked || (choices?.showPrice ?? true)}
              />
            ) : (
              <p className="text-sm">This post has not been written yet. Press “Write new posts” above.</p>
            )}
          </div>
        </div>
      ) : null}

      <div className="mt-8 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-6">
        <h3 className="text-xl">Make a picture or a reel to post</h3>
        <MoreInfo label="What these make" className="mt-1">
          <p>
            The picture is made from this property’s photos, with the address and price on it. The reel is a short
            tall video cut from the shots of the promo video: you choose the shots.
          </p>
        </MoreInfo>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            type="button"
            variant={pictureOpen ? "outline" : "default"}
            aria-expanded={pictureOpen}
            onClick={() => {
              if (!pictureOpen) return openPicture();
              setPictureOpen(false);
              setMakerOnPrice(false);
            }}
          >
            {pictureOpen ? "Close the picture maker" : "Make a picture post"}
          </Button>
          <Button type="button" variant={reelOpen ? "outline" : "default"} aria-expanded={reelOpen} onClick={() => setReelOpen((open) => !open)}>
            {reelOpen ? "Close the reel maker" : "Make a reel"}
          </Button>
        </div>
        {reelOpen ? (
          <ReelMaker
            data={data}
            canEdit={canEdit}
            purpose={purpose}
            occasion={occasion}
            note={note}
            showPrice={priceLocked || (choices?.showPrice ?? true)}
          />
        ) : null}
        {!reelOpen && video.reels.some((reel) => reel.url) ? (
          <div className="mt-6">
            <h4 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Your reels</h4>
            <ul className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3 md:max-w-xl">
              {video.reels.map((reel, index) =>
                reel.url ? (
                  <li key={reel.url}>
                    <video
                      src={reel.url}
                      controls
                      playsInline
                      preload="metadata"
                      aria-label={`Reel ${index + 1}`}
                      className="aspect-[9/16] w-full rounded-lg border bg-black"
                    />
                    <p className="mt-2 text-sm font-medium">
                      {reel.label || `Reel ${index + 1}`}
                      {reel.seconds ? <span className="font-normal text-muted-foreground"> · {Math.round(reel.seconds)} sec</span> : null}
                    </p>
                    <a
                      href={reel.url}
                      download={`${property.address} reel ${index + 1}.mp4`}
                      className="text-sm font-medium text-primary hover:underline"
                    >
                      Download
                    </a>
                  </li>
                ) : null,
              )}
            </ul>
          </div>
        ) : null}
        {/* Changing the occasion above never restarts it: only the price list's link does, on Price change. */}
        {pictureOpen ? (
          <PicturePostSection
            key={`pictures-${stage}-${priceStarts}`}
            data={data}
            stage={stage}
            startOn={makerOnPrice ? "price_change" : undefined}
          />
        ) : null}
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
  onPicture,
  open,
  onToggle,
  priceShown,
}: {
  propertyId: Id<"properties">;
  post: Post;
  canEdit: boolean;
  configured: boolean;
  reviseEstimateUsd: number;
  onPicture: () => void;
  open: boolean;
  onToggle: () => void;
  priceShown: boolean;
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

  const checks = postChecks(post.platform, post.purpose, text, { priceShown });
  const toFix = checks.filter((check) => !check.ok);
  /** The assistant puts right what the check found, and changes nothing else. */
  async function fix() {
    const asks = toFix.map((check) => check.fix ?? check.label).join(" ");
    await run(
      "change",
      () => revise({ ...which, instruction: `Change as little as you can. ${asks}`.slice(0, SOCIAL_INSTRUCTION_CHARS) }),
      (costUsd) => `${name} post fixed for $${(costUsd ?? 0).toFixed(2)}. Read it before you post.`,
    );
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

  if (!open) {
    return (
      <div>
        <p className="line-clamp-2 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{post.text}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" onClick={() => void copy()}>
            Copy
          </Button>
          <Button type="button" variant="outline" size="sm" aria-expanded={false} onClick={onToggle}>
            {canEdit ? "Read or change it" : "Read it"}
          </Button>
          {toFix.length ? (
            <span className="text-xs font-medium text-warning">{toFix.length} to look at before you post</span>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div>
      <MoreInfo label={`How a ${called === "short" ? "short" : name} post is laid out`}>
        <p>{about}</p>
      </MoreInfo>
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
        {!dirty ? (
          <Button type="button" variant="outline" size="sm" aria-expanded={true} onClick={onToggle}>
            Show less
          </Button>
        ) : null}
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

      <div className="mt-5 border-t pt-4">
        <PostCheckList
          title={`Check before you post: a post to ${SOCIAL_PURPOSES[post.purpose].name.toLowerCase()}`}
          checks={checks}
          action={
            canEdit && configured && toFix.length ? (
              <>
                <Button type="button" size="sm" disabled={busy !== null || dirty} onClick={() => void fix()}>
                  {busy === "change" ? "Fixing the post…" : `Fix ${toFix.length === 1 ? "it" : "these"} for me for about $${reviseEstimateUsd.toFixed(2)}`}
                </Button>
                {dirty ? <span className="ml-2 text-xs text-muted-foreground">Save your own changes first.</span> : null}
              </>
            ) : null
          }
        />
      </div>

      {canEdit && configured ? (
        <div className="mt-5 border-t pt-4">
          <Label htmlFor="social-change">Tell the assistant what to change in the {called} post</Label>
          <div className="mt-1.5 flex flex-wrap gap-2">
            <Input
              id="social-change"
              className="min-w-0 flex-1 basis-64"
              maxLength={SOCIAL_INSTRUCTION_CHARS}
              aria-describedby="social-change-hint"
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
          {/* Under the box and its button, so the button stays beside the box. */}
          <p id="social-change-hint" className="mt-1.5 text-xs text-muted-foreground">For example: lead with the pool</p>
          <div className="mt-2 max-w-xs">
            <Label htmlFor="social-quick" className="sr-only">Or pick a common change</Label>
            <NativeSelect
              id="social-quick"
              value=""
              onChange={(e) => {
                if (e.target.value) setInstruction(e.target.value);
              }}
            >
              <option value="">Or pick a common change…</option>
              {QUICK_CHANGES.map((quick) => (
                <option key={quick} value={quick}>{quick}</option>
              ))}
            </NativeSelect>
          </div>
          {dirty ? (
            <p className="mt-2 text-xs text-muted-foreground">Save your own changes first, so the assistant starts from them.</p>
          ) : (
            <MoreInfo label="What the assistant will and will not change" className="mt-3">
              <p>Only the {called} post changes. The fair housing rules still apply, and nothing is added that you did not give.</p>
            </MoreInfo>
          )}
        </div>
      ) : null}

      {withIt ? (
        <div className="mt-5 border-t pt-4 text-sm">
          <MoreInfo label="What to post with it">
            <p>{withIt}</p>
          </MoreInfo>
          <button type="button" className="mt-2 font-medium text-primary hover:underline" onClick={onPicture}>
            Make the picture
          </button>
        </div>
      ) : null}
    </div>
  );
}

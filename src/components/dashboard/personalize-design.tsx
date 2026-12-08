"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAction, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { loadBitmap, prepareHeadshot, prepareLogo, preparePastPost } from "@/lib/design-image";
import type { FlyerAgent } from "@/lib/flyer-content";
import { loadLookFonts } from "@/lib/look-fonts";
import { type LogoColours, measureLogoColours } from "@/lib/logo-colors";
import { sharedColors } from "@/lib/look-palette";
import { PICTURE_SIZES, type PictureAssets, drawPicturePost, picturePostContent, samplePhoto } from "@/lib/picture-post";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  FONT_STYLE_LABELS,
  POST_LAYOUT_LABELS,
  type FontStyle,
  type Look,
  type PostLayout,
} from "../../../convex/lib/look";

// ─── Logo and headshot ──────────────────────────────────────────────

const IMAGE_KINDS = {
  logo: {
    title: "Logo",
    hint: "Your own or your brokerage's. A PNG with a see-through or white background looks best.",
    accept: "image/png,image/jpeg,image/webp,image/svg+xml",
    type: "image/png",
    prepare: prepareLogo,
  },
  headshot: {
    title: "Headshot",
    hint: "A photo of your face. It is cut to a circle, so leave some room around your head.",
    accept: "image/png,image/jpeg,image/webp,image/heic",
    type: "image/jpeg",
    prepare: prepareHeadshot,
  },
} as const;
type ImageKind = keyof typeof IMAGE_KINDS;

/** The agent's logo and headshot. Each is saved the moment it is chosen; there is no Save to remember. */
export function DesignImages({ logoUrl, headshotUrl }: { logoUrl: string | null; headshotUrl: string | null }) {
  return (
    <div className="mt-8 grid gap-5 sm:grid-cols-2">
      <DesignImage kind="logo" url={logoUrl} />
      <DesignImage kind="headshot" url={headshotUrl} />
    </div>
  );
}

function DesignImage({ kind, url }: { kind: ImageKind; url: string | null }) {
  const settings = IMAGE_KINDS[kind];
  const generateUploadUrl = useMutation(api.personalize.generateDesignUploadUrl);
  const setImage = useMutation(api.personalize.setDesignImage);
  const [working, setWorking] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const name = settings.title.toLowerCase();

  async function choose(file: File | undefined) {
    if (!file) return;
    setWorking("Saving…");
    try {
      const ready = await settings.prepare(file);
      if (!ready) {
        toast.error(`That file could not be read as a picture. Use a PNG or JPG for your ${name}.`);
        return;
      }
      const uploadUrl = await generateUploadUrl({});
      const response = await fetch(uploadUrl, { method: "POST", headers: { "Content-Type": settings.type }, body: ready });
      if (!response.ok) throw new Error("upload failed");
      const { storageId } = (await response.json()) as { storageId: Id<"_storage"> };
      const result = await setImage({ kind, storageId });
      if (result.ok) toast.success(`${settings.title} saved. It will be on your next flyer and picture.`);
      else toast.error(result.message);
    } catch {
      toast.error(`Your ${name} did not upload. Check your connection and try again.`);
    } finally {
      setWorking("");
      if (input.current) input.current.value = "";
    }
  }

  async function remove() {
    setWorking("Removing…");
    try {
      await setImage({ kind, storageId: null });
      toast.success(`${settings.title} removed.`);
    } catch {
      toast.error(`Your ${name} could not be removed. Try again.`);
    } finally {
      setWorking("");
    }
  }

  return (
    <div className="flex gap-4 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07]">
      <div
        className={`flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden border bg-white text-center text-xs text-muted-foreground ${url ? "" : "border-dashed border-input"} ${kind === "headshot" ? "rounded-full" : "rounded-md"}`}
      >
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- a signed storage address, not a static asset
          <img src={url} alt={`Your ${name}`} className={kind === "headshot" ? "h-full w-full object-cover" : "max-h-full max-w-full object-contain"} />
        ) : (
          "None yet"
        )}
      </div>
      <div className="min-w-0">
        <h3 className="font-display text-lg font-normal">{settings.title}</h3>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">{settings.hint}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            ref={input}
            id={`design-${kind}`}
            type="file"
            accept={settings.accept}
            className="sr-only"
            aria-label={url ? `Replace your ${name}` : `Add your ${name}`}
            disabled={working !== ""}
            onChange={(e) => void choose(e.target.files?.[0])}
          />
          <Button type="button" variant="outline" size="sm" disabled={working !== ""} onClick={() => input.current?.click()}>
            {working || (url ? "Replace" : `Add your ${name}`)}
          </Button>
          {url && !working ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => void remove()}>
              Remove
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

// ─── The logo's own colours ─────────────────────────────────────────

type Colours = { accentColor: string; secondColor: string | null };

function Swatch({ label, hex, none }: { label: string; hex: string | null; none: string }) {
  return (
    <div className="flex items-center gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="flex items-center gap-1.5">
        {hex ? (
          <>
            <span aria-hidden="true" className="h-5 w-5 rounded-full border border-foreground/10 shadow-sm" style={{ backgroundColor: hex }} />
            {hex}
          </>
        ) : (
          none
        )}
      </dd>
    </div>
  );
}

/**
 * Once there is a logo, its main and second colour are measured here in the
 * browser (free) and offered. Nothing changes until the agent says to use them.
 */
export function LogoColoursOffer({
  logoUrl,
  current,
  afterWebsite,
  coloursChosen,
  onUse,
}: {
  logoUrl: string | null;
  current: Colours;
  /**
   * The logo just came in from the agent's website. "all": its colours came in
   * with it, so nothing is said about the logo's colours. "plain": only a
   * colourful logo's offer is shown; a logo with no colour says nothing.
   */
  afterWebsite?: "all" | "plain";
  /** Whether the colours are already the agent's own. Read from what is saved when not given. */
  coloursChosen?: boolean;
  onUse: (colours: Colours) => void;
}) {
  const apply = useMutation(api.personalize.applyColors);
  // The same subscription Personalize already holds, so this costs nothing extra.
  const saved = useAuthedQuery(api.personalize.get, {}) as { colorsChosen?: boolean } | null | undefined;
  const own = coloursChosen ?? Boolean(saved?.colorsChosen);
  const [measured, setMeasured] = useState<{ url: string; result: LogoColours | null | "unreadable" } | null>(null);
  const [declined, setDeclined] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  useEffect(() => {
    if (!logoUrl) return;
    let live = true;
    void measureLogoColours(logoUrl).then((result) => {
      if (live) setMeasured({ url: logoUrl, result });
    });
    return () => {
      live = false;
    };
  }, [logoUrl]);

  if (!logoUrl || declined === logoUrl || afterWebsite === "all") return null;
  const result = measured?.url === logoUrl ? measured.result : undefined;
  const quiet = "mt-4 max-w-2xl text-sm leading-6 text-muted-foreground";
  if (result === undefined) return <p role="status" className={quiet}>Measuring the colours in your logo…</p>;
  if (result === "unreadable") return <p className={quiet}>Your logo&apos;s colours could not be measured. Pick your colours below.</p>;
  if (result === null) {
    // A quiet note only, never straight after the website brought the logo in, and not once the colours are the agent's own.
    return afterWebsite || own ? null : <p className={quiet}>Your logo is black, white or grey, so there are no logo colours to suggest.</p>;
  }
  if (current.accentColor === result.main && (current.secondColor ?? null) === result.second) {
    return <p className={quiet}>Your colours match your logo.</p>;
  }
  const found = result;

  async function use() {
    setWorking(true);
    try {
      const chosen = { accentColor: found.main, secondColor: found.second };
      await apply(chosen);
      onUse(chosen);
      toast.success("Your logo's colours are saved. New flyers and pictures will use them. You can still change them below.");
    } catch {
      toast.error("That could not be saved. Try again.");
    } finally {
      setWorking(false);
    }
  }

  // Keeping their colours is a choice too: saved as theirs, so a later website read leaves them alone.
  async function keep() {
    setWorking(true);
    try {
      const kept = { accentColor: current.accentColor, secondColor: current.secondColor ?? null };
      await apply(kept);
      onUse(kept);
      setDeclined(logoUrl);
    } catch {
      toast.error("That could not be saved. Try again.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <div role="region" aria-labelledby="logo-colours-heading" className="mt-5 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-6">
      <h3 id="logo-colours-heading" className="font-display text-lg font-normal">The colours in your logo</h3>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
        Measured from your logo. Use them on your flyers and pictures? Nothing changes until you say so.
      </p>
      <dl className="mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
        <Swatch label="Main colour" hex={found.main} none="" />
        <Swatch label="Second colour" hex={found.second} none="Same as the main colour" />
      </dl>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={working} onClick={() => void use()}>
          {working ? "Saving…" : "Use my logo's colours"}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={working} onClick={() => void keep()}>
          Keep my colours
        </Button>
      </div>
    </div>
  );
}

// ─── Learn the look from past posts ─────────────────────────────────

type LookSettings = FunctionReturnType<typeof api.personalize.get>["look"];
type Proposal = Extract<FunctionReturnType<typeof api.designActions.learnLook>, { ok: true }>["proposal"];
type Prepared = NonNullable<Awaited<ReturnType<typeof preparePastPost>>> & { preview: string };
type Chosen = { accentColor: string; secondColor: string | null; fontStyle: FontStyle; postLayout: PostLayout };

/**
 * The agent picks a handful of their old posts; the assistant looks at them and
 * proposes colours, a font style and a layout to match. Nothing changes until
 * the agent says to use it.
 */
export function LearnLook({
  settings,
  summary,
  onUse,
}: {
  settings: LookSettings;
  summary: string;
  onUse: (look: Chosen) => void;
}) {
  const learn = useAction(api.designActions.learnLook);
  const apply = useMutation(api.personalize.applyLook);
  const [posts, setPosts] = useState<Prepared[]>([]);
  const [working, setWorking] = useState("");
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const enough = posts.length >= settings.minPosts;

  async function choose(files: FileList | null) {
    if (!files?.length) return;
    setWorking("Getting your posts ready…");
    setProposal(null);
    try {
      const room = settings.maxPosts - posts.length;
      const picked = [...files].slice(0, Math.max(room, 0));
      const ready = await Promise.all(picked.map((file) => preparePastPost(file)));
      const usable = ready
        .filter((post): post is NonNullable<typeof post> => post !== null)
        .map((post) => ({ ...post, preview: URL.createObjectURL(post.picture) }));
      const unreadable = picked.length - usable.length;
      if (unreadable > 0) {
        toast.error(`${unreadable === 1 ? "One file" : `${unreadable} files`} could not be read as a picture. Screenshots, JPG and PNG all work.`);
      }
      if (files.length > room) toast.message(`Only ${settings.maxPosts} posts are looked at. The first ${settings.maxPosts} were kept.`);
      setPosts((old) => [...old, ...usable]);
    } finally {
      setWorking("");
      if (input.current) input.current.value = "";
    }
  }

  function drop(index: number) {
    setPosts((old) => {
      URL.revokeObjectURL(old[index].preview);
      return old.filter((_, at) => at !== index);
    });
  }

  async function look() {
    setWorking("Looking at your posts…");
    try {
      const result = await learn({
        posts: await Promise.all(posts.map(async (post) => ({ data: await post.picture.arrayBuffer(), contentType: "image/jpeg" }))),
        measuredColors: sharedColors(posts.map((post) => post.colors)),
      });
      if (result.ok) setProposal(result.proposal);
      else toast.error(result.message);
    } catch {
      toast.error("The assistant stopped. Try again.");
    } finally {
      setWorking("");
    }
  }

  async function use(found: Proposal) {
    setWorking("Saving your look…");
    try {
      const chosen = {
        accentColor: found.accentColor,
        secondColor: found.secondColor,
        fontStyle: found.fontStyle,
        postLayout: found.postLayout,
      };
      await apply({ ...chosen, summary: found.summary });
      onUse(chosen);
      setProposal(null);
      toast.success("Your look is saved. New flyers and pictures will follow it. You can still change anything below.");
    } catch {
      toast.error("That could not be saved. Try again.");
    } finally {
      setWorking("");
    }
  }

  return (
    <div className="mt-5 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-6">
      <h3 className="font-display text-lg font-normal">Match the look of your old posts</h3>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
        Choose {settings.minPosts} to {settings.maxPosts} pictures you have already posted (screenshots are fine). The
        assistant looks at them and suggests colours, fonts and a layout to match. You decide whether to use it.
      </p>
      {summary && !proposal ? (
        <p className="mt-3 max-w-2xl border-l border-gold/50 pl-3.5 text-sm leading-6">
          <span className="font-medium">What it saw last time:</span> {summary}
        </p>
      ) : null}
      {!settings.configured ? (
        <p className="mt-3 max-w-2xl rounded-lg bg-muted/70 px-4 py-3 text-sm leading-6 text-muted-foreground">
          This cannot be used until the assistant is connected. You can still pick your look by hand below.
        </p>
      ) : (
        <>
          {posts.length > 0 ? (
            <ul className="mt-4 flex flex-wrap gap-2.5" aria-label="Posts you chose">
              {posts.map((post, index) => (
                <li key={post.preview} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a picture held in the browser only */}
                  <img src={post.preview} alt={`Post ${index + 1}`} className="h-16 w-16 rounded-md border object-cover" />
                  <button
                    type="button"
                    aria-label={`Remove post ${index + 1}`}
                    className="absolute -right-1.5 -top-1.5 flex h-5 min-h-5 w-5 items-center justify-center rounded-full border border-input bg-paper text-xs leading-none shadow-sm transition-colors hover:border-destructive hover:text-destructive"
                    disabled={working !== ""}
                    onClick={() => drop(index)}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <input
              ref={input}
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              aria-label="Choose your old posts"
              disabled={working !== ""}
              onChange={(e) => void choose(e.target.files)}
            />
            {posts.length < settings.maxPosts ? (
              <Button type="button" variant="outline" size="sm" disabled={working !== ""} onClick={() => input.current?.click()}>
                {posts.length === 0 ? "Choose your old posts" : "Add more"}
              </Button>
            ) : null}
            {enough ? (
              <Button type="button" size="sm" disabled={working !== ""} onClick={() => void look()}>
                {working || `Look at my ${posts.length} posts for about $${settings.estimateUsd.toFixed(2)}`}
              </Button>
            ) : posts.length > 0 ? (
              <span role="status" className="text-sm">
                {working || `Add ${settings.minPosts - posts.length} more, so there is a pattern to see.`}
              </span>
            ) : working ? (
              <span role="status" className="text-sm">{working}</span>
            ) : null}
          </div>
          <p className="mt-3 text-xs leading-5 text-muted-foreground">
            Your pictures are looked at once and not kept. Only the look you choose to use is saved.
          </p>
        </>
      )}
      {proposal ? (
        <div role="status" className="mt-5 rounded-lg bg-gold-wash/60 p-5 ring-1 ring-gold/30">
          <h4 className="eyebrow">Suggested look</h4>
          <p className="mt-2 text-sm leading-6">{proposal.summary}</p>
          {!proposal.consistent ? (
            <p className="mt-2 text-sm leading-6">Your posts did not all share one look, so this is its best single suggestion.</p>
          ) : null}
          <dl className="mt-4 grid gap-x-8 gap-y-2 border-t border-gold/25 pt-4 text-sm sm:grid-cols-2">
            <div className="flex items-center gap-2">
              <dt className="text-muted-foreground">Main colour</dt>
              <dd className="flex items-center gap-1.5">
                <span aria-hidden="true" className="h-5 w-5 rounded-full border border-foreground/10 shadow-sm" style={{ backgroundColor: proposal.accentColor }} />
                {proposal.accentColor}
              </dd>
            </div>
            <div className="flex items-center gap-2">
              <dt className="text-muted-foreground">Second colour</dt>
              <dd className="flex items-center gap-1.5">
                {proposal.secondColor ? (
                  <>
                    <span aria-hidden="true" className="h-5 w-5 rounded-full border border-foreground/10 shadow-sm" style={{ backgroundColor: proposal.secondColor }} />
                    {proposal.secondColor}
                  </>
                ) : (
                  "None"
                )}
              </dd>
            </div>
            <div className="flex items-center gap-2">
              <dt className="text-muted-foreground">Fonts</dt>
              <dd>{FONT_STYLE_LABELS[proposal.fontStyle].name}</dd>
            </div>
            <div className="flex items-center gap-2">
              <dt className="text-muted-foreground">Picture layout</dt>
              <dd>{POST_LAYOUT_LABELS[proposal.postLayout].name}</dd>
            </div>
          </dl>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={working !== ""} onClick={() => void use(proposal)}>
              {working || "Use this look"}
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={working !== ""} onClick={() => setProposal(null)}>
              Keep what I have
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ─── Live preview ───────────────────────────────────────────────────

const SAMPLE_PROPERTY = {
  address: "123 Palm Way", city: "Cape Coral", state: "FL", listPrice: 489000, beds: 3, baths: 2, sqft: 1850,
};

/** A sample picture post in the look being chosen, redrawn on every change, so the agent sees it before saving. */
export function LookPreview({
  look,
  agent,
  logoUrl,
  headshotUrl,
}: {
  look: Look;
  agent: FlyerAgent;
  logoUrl: string | null;
  headshotUrl: string | null;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [assets, setAssets] = useState<PictureAssets>({ photo: null, headshot: null, logo: null });
  const { name, brokerageName, phone, flyerShowPrice } = agent;
  const content = useMemo(
    () => picturePostContent(SAMPLE_PROPERTY, { name, brokerageName, phone, flyerShowPrice }, "just_listed"),
    [name, brokerageName, phone, flyerShowPrice],
  );

  useEffect(() => {
    let current = true;
    void Promise.all([loadBitmap(headshotUrl), loadBitmap(logoUrl)]).then(([headshot, logo]) => {
      if (current) setAssets({ photo: samplePhoto(), headshot, logo });
    });
    return () => {
      current = false;
    };
  }, [headshotUrl, logoUrl]);

  useEffect(() => {
    let current = true;
    void loadLookFonts(look.fontStyle).then(() => {
      const context = canvas.current?.getContext("2d");
      if (!current || !canvas.current || !context) return;
      canvas.current.width = PICTURE_SIZES.square.width;
      canvas.current.height = PICTURE_SIZES.square.height;
      drawPicturePost(context, PICTURE_SIZES.square, content, look, assets);
    });
    return () => {
      current = false;
    };
  }, [assets, content, look.accentColor, look.secondColor, look.fontStyle, look.postLayout]); // eslint-disable-line react-hooks/exhaustive-deps -- the look is these four values

  return (
    <figure className="self-start rounded-xl bg-card p-3 shadow-soft ring-1 ring-foreground/[0.07] md:sticky md:top-24">
      <canvas
        ref={canvas}
        role="img"
        aria-label="A sample picture post in your look"
        className="aspect-square w-full rounded-md bg-muted"
      />
      <figcaption className="px-1 pb-1 pt-3 text-xs leading-5 text-muted-foreground">
        A sample picture post in your look. It changes as you choose; press Save to keep it.
      </figcaption>
    </figure>
  );
}

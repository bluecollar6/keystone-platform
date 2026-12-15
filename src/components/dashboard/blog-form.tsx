"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { CONTENT_MISSING, POST_CHANGED, TITLE_MAX, TITLE_MISSING, TITLE_TOO_LONG, plainWords, tidyTitle, visible } from "../../../convex/lib/blogWords";
import { BlogNotes } from "@/components/dashboard/blog-notes";
import { BLOG, BlogStatus, ONLY_ADMINS_WRITE, WEBSITE_NOT_OPEN } from "@/components/dashboard/blog-status";
import { RichTextEditor } from "@/components/shared/rich-text-editor";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useLeaveWarning } from "@/hooks/use-leave-warning";
import { featureOn } from "@/lib/feature-readiness";
import { serverMessage } from "@/lib/server-message";

export type SavedPost = NonNullable<FunctionReturnType<typeof api.blog.get>>;
type Copy = { title: string; slug: string; content: string };

const EMPTY: Copy = { title: "", slug: "", content: "" };
/**
 * A post's text without empty lines at its end. The editor adds one after a heading or a list as soon as it is clicked,
 * which is not a change the person made, and not something a visitor should see.
 */
const tidyEnd = (html: string) => html.replace(/(?:<p><\/p>)+$/, "");
const copyOf = (post: SavedPost | null | undefined): Copy =>
  post ? { title: post.title, slug: post.slug, content: tidyEnd(post.content) } : EMPTY;
const same = (one: Copy, other: Copy) => one.title === other.title && one.slug === other.slug && one.content === other.content;
/** Whether a post has nothing in it to read, judged as the server judges it. */
const noWords = (html: string) => !visible(plainWords(html));
/** How long after the last keystroke the title is looked for among the other posts. */
const TYPING_MS = 300;
/** The title as typed, once the typing has stopped; one with nothing in it at once. */
function useSettledTitle(typed: string): string {
  const [settled, setSettled] = useState(typed);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(typed), TYPING_MS);
    return () => clearTimeout(timer);
  }, [typed]);
  return tidyTitle(typed) ? settled : "";
}
/** The box around the editor, to tell whether the caret is in it. */
const TEXT_BOX = "post-text-box";
const CARD = "rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-8";

export function BackToPosts() {
  return (
    <Link href={BLOG} className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-primary">
      <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
      Back to your posts
    </Link>
  );
}

/** What someone who may not write posts sees in place of the form. */
export function BlogNotAllowed() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <BackToPosts />
      <h1 className="text-2xl text-primary">Blog</h1>
      <p className="text-sm text-muted-foreground">{ONLY_ADMINS_WRITE}</p>
    </div>
  );
}

export function PostGone() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 py-20 text-center">
      <p className="text-muted-foreground">This post is not here. It may have been deleted.</p>
      <BackToPosts />
    </div>
  );
}

/**
 * The one form for a new post and for changing one, for the owner and admins. Saving keeps the words; putting the post
 * on the website (or, until the website is open, marking it ready) is a separate button that takes the post as it was
 * last saved. `post`: undefined for a new one, null when it was deleted after it was opened here. `made`: this one was
 * saved for the first time a moment ago, and the new-post page led here.
 */
export function BlogForm({ post: given, made = false }: { post?: SavedPost | null; made?: boolean }) {
  const router = useRouter();
  const create = useMutation(api.blog.create);
  const update = useMutation(api.blog.update);
  const publish = useMutation(api.blog.publish);
  const unpublish = useMutation(api.blog.unpublish);
  const websiteOn = featureOn("agentWebsite");

  // A post first saved here goes on to its own page, but not while there are words typed since: until those are saved
  // too, this form goes on with the post it made.
  const [madeId, setMadeId] = useState<Id<"blogPosts"> | null>(null);
  const madePost = useAuthedQuery(api.blog.get, madeId ? { id: madeId } : "skip") as SavedPost | null | undefined;
  const found = madeId ? madePost : given;
  const gone = found === null;
  const post = found ?? undefined;

  // What was last loaded or saved here, when that save was, and what is typed now.
  const [loaded, setLoaded] = useState<Copy>(() => copyOf(given));
  const [seen, setSeen] = useState(given?.savedAt);
  const [form, setForm] = useState<Copy>(() => copyOf(given));
  const [doing, setDoing] = useState<"save" | "move" | null>(null);
  // Set at once, where `doing` waits for the next drawing: two quick presses make one post.
  const working = useRef(false);
  const [problem, setProblem] = useState<{ at: "title" | "text" | "form"; words: string } | null>(null);
  const changed = !same(form, loaded);

  // The editor reads its text only when it is made, so it is made afresh (a new key) when the saved version replaces it.
  const [editorKey, setEditorKey] = useState(0);
  const [focusEditor, setFocusEditor] = useState(false);
  const takeSaved = (saved: SavedPost) => {
    setLoaded(copyOf(saved));
    setForm(copyOf(saved));
    setSeen(saved.savedAt);
    setEditorKey((key) => key + 1);
    setFocusEditor(typeof document !== "undefined" && Boolean(document.getElementById(TEXT_BOX)?.contains(document.activeElement)));
  };
  // The editor writes the same post in its own way ("<br>" where the server keeps "<br />"), so a change is judged
  // against what it made of the post, never against the text as it was kept.
  const onEditorReady = (html: string) => {
    const content = tidyEnd(html);
    setLoaded((now) => ({ ...now, content }));
    setForm((now) => ({ ...now, content }));
  };
  // The post this form made has come back: from here on it is changed like any other.
  if (post && seen === undefined) {
    setSeen(post.savedAt);
    setLoaded((now) => ({ ...now, slug: post.slug }));
    setForm((now) => (now.slug === loaded.slug ? { ...now, slug: post.slug } : now));
  }
  // Saved somewhere else since it was opened: with nothing changed here the saved version is shown; with changes here it
  // is said, and nothing is written over it unless the person chooses to. Not while this form's own save is on its way.
  // Each save's time is later than the one before it, so a copy older than what is seen here is never taken for a new one.
  const savedElsewhere = post !== undefined && seen !== undefined && doing === null && post.savedAt > seen;
  if (savedElsewhere && !changed) takeSaved(post);
  const clash = savedElsewhere && changed;
  const [askingSaved, setAskingSaved] = useState(false);
  const titleBox = useRef<HTMLInputElement>(null);
  const tookSaved = useRef(false);
  // Another post with this title: said quietly under the box, never a refusal.
  const settledTitle = useSettledTitle(form.title);
  const settledUsed =
    useAuthedQuery(api.blog.titleUsed, tidyTitle(settledTitle) ? { title: settledTitle, ...(post ? { except: post._id } : {}) } : "skip") === true;
  // Only about the title in the box: once typing goes on past it, the answer is for a title no longer there.
  const titleUsed = settledUsed && tidyTitle(form.title) === tidyTitle(settledTitle);

  // Saved, with nothing typed since: on to the post's own page. Nothing can be typed while that loads.
  const leaving = madeId !== null && !changed && doing === null && !gone;
  useEffect(() => {
    if (leaving) router.push(`${BLOG}/${madeId}?made=1`);
  }, [leaving, madeId, router]);
  const saving = doing === "save" || leaving || (madeId !== null && found === undefined);
  const busy = saving || doing !== null;

  const leaveWarning = useLeaveWarning(changed, "What you changed in this post is lost if you leave now.");
  if (gone && !changed) return <PostGone />;

  const set = (field: keyof Copy) => (value: string) => {
    setForm((now) => ({ ...now, [field]: value }));
    setProblem(null);
  };

  /** One thing at a time, with a refusal kept on the screen. Resolves to whether it worked. */
  async function run(what: "save" | "move", work: () => Promise<void>, fallback: string): Promise<boolean> {
    if (working.current) return false;
    working.current = true;
    setDoing(what);
    setProblem(null);
    try {
      await work();
      return true;
    } catch (cause) {
      const said = serverMessage(cause, fallback);
      // The server's words for this are about a save.
      setProblem({ at: "form", words: what === "move" && said === POST_CHANGED ? "This post was changed somewhere else just now. Look at it, then press the button again." : said });
      return false;
    } finally {
      working.current = false;
      setDoing(null);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (working.current || busy) return;
    const title = tidyTitle(form.title);
    const titleProblem = !visible(title) ? TITLE_MISSING : title.length > TITLE_MAX ? TITLE_TOO_LONG : null;
    if (titleProblem) {
      setProblem({ at: "title", words: titleProblem });
      titleBox.current?.focus();
      return;
    }
    if (post?.isPublished && noWords(form.content)) {
      setProblem({
        at: "text",
        words: websiteOn
          ? "A post on your website needs some words. Write something, or take it off your website first."
          : "A post marked ready needs some words. Write something, or take it back to a draft first.",
      });
      return;
    }
    const sent = form;
    /** The saved words are the ones to compare with now; what was typed while they saved is kept, as not saved yet. */
    const keep = (slug: string) => {
      setLoaded({ title, slug, content: sent.content });
      setForm((now) => ({ ...now, title: now.title === sent.title ? title : now.title, slug: now.slug === sent.slug ? slug : now.slug }));
    };
    if (!post) {
      await run(
        "save",
        async () => {
          const id = await create({ title: sent.title, content: sent.content, isPublished: false, ...(sent.slug.trim() ? { slug: sent.slug } : {}) });
          keep(sent.slug);
          setSeen(undefined);
          setMadeId(id);
        },
        "The post could not be saved. Try again.",
      );
      return;
    }
    const worked = await run(
      "save",
      async () => {
        const result = await update({
          id: post._id,
          title: sent.title,
          content: sent.content,
          // Over the saved version on the screen now: if another save lands first, the server refuses this one.
          savedAt: post.savedAt,
          ...(post.slugFixed ? {} : { slug: sent.slug }),
        });
        setSeen(result.savedAt);
        keep(result.slug);
      },
      "The post could not be saved. Try again.",
    );
    if (worked) toast.success(post.isPublished && websiteOn ? "Saved. It is on your website now." : "Post saved");
  }

  async function move(saved: SavedPost) {
    const up = !saved.isPublished;
    const worked = await run(
      "move",
      async () => {
        const result = up ? await publish({ id: saved._id, savedAt: saved.savedAt }) : await unpublish({ id: saved._id });
        // With a save from elsewhere still not looked at, the notice about it stays.
        if (!clash) setSeen(result.savedAt);
      },
      up
        ? websiteOn
          ? "The post could not be put on your website. Try again."
          : "The post could not be marked ready. Try again."
        : websiteOn
          ? "The post could not be taken off your website. Try again."
          : "The post could not be taken back to a draft. Try again.",
    );
    if (!worked) return;
    if (websiteOn) toast.success(up ? "The post is on your website." : "The post is off your website. It is a draft again.");
    else toast.success(up ? "The post is marked ready." : "The post is a draft again.");
  }

  const live = Boolean(post?.isPublished) && websiteOn;
  const problemLine = (at: "title" | "text") =>
    problem?.at === at ? (
      <p id={`post-${at}-problem`} role="alert" className="text-xs font-medium text-error">
        {problem.words}
      </p>
    ) : null;
  const blocked = changed ? "Save your changes first." : post && noWords(post.content) ? CONTENT_MISSING : null;

  return (
    <form noValidate className="mx-auto max-w-3xl space-y-8" onSubmit={(event) => void save(event)}>
      <BackToPosts />
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl text-primary">{given === undefined ? "New post" : "Edit post"}</h1>
          {post ? <BlogStatus isPublished={post.isPublished} websiteOn={websiteOn} /> : null}
        </div>
        {made && post && !post.isPublished && !changed && !problem ? (
          <p role="status" className="mt-3 rounded-lg bg-success-container px-4 py-3 text-sm text-success">
            Saved as a draft. Only you and your team can see it.
          </p>
        ) : null}
      </div>
      {gone ? (
        <p role="status" className="rounded-lg border border-gold/40 bg-gold-wash p-4 text-sm">
          This post was deleted somewhere else. What you wrote is still here: save it as a new post to keep it.
        </p>
      ) : null}
      {clash ? (
        <div role="status" className="rounded-lg border border-gold/40 bg-gold-wash p-4 text-sm">
          <p>This post was saved somewhere else since you opened it. Saving here replaces that version with yours.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => {
              tookSaved.current = false;
              setAskingSaved(true);
            }}
          >
            Show the saved version instead
          </Button>
        </div>
      ) : null}

      <div className={`space-y-6 ${CARD}`} inert={leaving}>
        <div className="space-y-1.5">
          <Label htmlFor="post-title">Title</Label>
          <Input
            id="post-title"
            ref={titleBox}
            value={form.title}
            onChange={(event) => set("title")(event.target.value)}
            aria-invalid={problem?.at === "title" ? true : undefined}
            aria-describedby={[
              "post-title-example",
              ...(titleUsed ? ["post-title-same"] : []),
              ...(problem?.at === "title" ? ["post-title-problem"] : []),
            ].join(" ")}
          />
          <p id="post-title-example" className="text-xs text-muted-foreground">
            For example: What homes sold for in March.
          </p>
          {/* Its line is kept when nothing is said, so the boxes below never move as the title is typed. */}
          <div data-title-note className="min-h-4">
            {titleUsed ? (
              <p id="post-title-same" className="text-xs text-muted-foreground">
                You already have a post with this title.
              </p>
            ) : null}
          </div>
          {problemLine("title")}
        </div>
        <div className="space-y-1.5">
          <Label id="post-text-label">Post</Label>
          <div id={TEXT_BOX}>
            <RichTextEditor
              key={editorKey}
              content={form.content}
              onReady={onEditorReady}
              onChange={(html) => set("content")(tidyEnd(html))}
              autoFocus={focusEditor}
              headings
              links
              formattingShown
              ariaLabelledBy="post-text-label"
              ariaDescribedBy={problem?.at === "text" ? "post-text-help post-text-problem" : "post-text-help"}
            />
          </div>
          <p id="post-text-help" className="text-xs text-muted-foreground">
            To link some words, select them and press the link button.
          </p>
          {problemLine("text")}
          <BlogNotes title={form.title} content={form.content} />
        </div>
        {post?.slugFixed ? (
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Address on your website</p>
            <p className="break-all text-sm">/blog/{post.slug}</p>
            <p className="text-xs text-muted-foreground">
              {/* Before websites open nobody can have linked to it: it is kept only while the post is ready (convex/blog.ts). */}
              {websiteOn
                ? "It stays the same now, so links to the post keep working."
                : "It cannot be changed while the post is marked ready. Press Back to draft to change it."}
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="post-address">Address on your website</Label>
            <Input
              id="post-address"
              value={form.slug}
              onChange={(event) => set("slug")(event.target.value)}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-describedby="post-address-help"
            />
            <p id="post-address-help" className="text-xs text-muted-foreground">
              {/* Empty: one never marked ready gets an address made from its title; one that has been keeps its own (convex/blog.ts update). */}
              {post
                ? `The last part of the post's web address. It is saved as /blog/${post.slug}. ${
                    !post.isPublished && post.publishedAt === undefined
                      ? `${post.slugMade ? "It follows the title until you type your own. " : ""}Leave it empty to have it made from the title.`
                      : "Leave it empty to keep it."
                  }`
                :"The last part of the post's web address, for example march-home-sales. Leave it empty to have it made from the title."}
            </p>
          </div>
        )}
      </div>

      {problem?.at === "form" ? (
        <p role="alert" className="rounded-lg border border-error/30 bg-error-container p-3 text-sm text-on-error-container">
          {problem.words}
        </p>
      ) : null}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy}>
            {saving ? "Saving…" : gone ? "Save as a new post" : clash ? "Save mine over it" : post?.isPublished ? "Save changes" : "Save draft"}
          </Button>
          <span role="status" className="text-sm text-muted-foreground">
            {saving ? "" : changed ? "Not saved yet." : post ? "Saved." : ""}
          </span>
        </div>
        {live ? <p className="text-sm text-muted-foreground">Saving changes what is on your website right away.</p> : null}
      </div>

      {post ? (
        <section aria-labelledby="post-website" className={`space-y-3 ${CARD}`}>
          <h2 id="post-website" className="text-lg">
            {websiteOn ? "On your website" : "When your website opens"}
          </h2>
          {websiteOn ? null : <p className="text-sm text-muted-foreground">{WEBSITE_NOT_OPEN}</p>}
          {post.isPublished ? (
            <p className="text-sm text-muted-foreground">
              {websiteOn ? "Anyone can read this post. To delete it, take it off your website first." : "This post is ready. To delete it, take it back to a draft first."}
            </p>
          ) : websiteOn ? (
            <p className="text-sm text-muted-foreground">Anyone can read it there as soon as you press the button.</p>
          ) : null}
          {post.isPublished || post.slugFixed ? null : (
            <p className="text-sm text-muted-foreground">
              {websiteOn ? "Once this post is on your website" : "While this post is marked ready"}, its address, /blog/{post.slug}, cannot be changed.
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={busy || (!post.isPublished && blocked !== null)}
            aria-describedby={!post.isPublished && blocked ? "post-website-why" : undefined}
            onClick={() => void move(post)}
          >
            {doing === "move"
              ? "One moment…"
              : websiteOn
                ? post.isPublished
                  ? "Take off my website"
                  : "Put on my website"
                : post.isPublished
                  ? "Back to draft"
                  : "Mark as ready"}
          </Button>
          {!post.isPublished && blocked ? (
            <p id="post-website-why" className="text-xs text-muted-foreground">
              {blocked}
            </p>
          ) : null}
        </section>
      ) : null}

      <AlertDialog open={askingSaved && clash} onOpenChange={(open) => (open ? undefined : setAskingSaved(false))}>
        <AlertDialogContent finalFocus={() => (tookSaved.current ? titleBox.current : true)}>
          <AlertDialogHeader>
            <AlertDialogTitle>Show the saved version instead?</AlertDialogTitle>
            <AlertDialogDescription>What you typed here and did not save is lost.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="default">Keep mine</AlertDialogCancel>
            <AlertDialogAction
              variant="outline"
              onClick={() => {
                tookSaved.current = true;
                setAskingSaved(false);
                if (post) takeSaved(post);
              }}
            >
              Show the saved version
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {leaveWarning}
    </form>
  );
}

"use client";

import { useRef, useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { PLACES, PLACE_KEYS, PLANNED_DELETED, plannedProblems, type Place } from "../../../convex/lib/plannedPosts";
import { SOCIAL_OCCASIONS, SOCIAL_PLATFORMS, type SocialOccasion, type SocialPlatform } from "../../../convex/lib/propertyStages";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useLeaveWarning } from "@/hooks/use-leave-warning";
import { serverMessage } from "@/lib/server-message";

type Written = { occasion: SocialOccasion; platform: SocialPlatform; text: string };
/** One planned already, as it was when it was opened; `version`: as it was saved then (plannedVersion). */
export type ToChange = { _id: Id<"socialPosts">; words: string; places: Place[]; day: string; version: string; propertyId?: Id<"properties"> };

const keyOf = (post: Written) => `${post.occasion}:${post.platform}`;

/**
 * Plan a post, from one the property already has or in the agent's own words, for `startDay`; or change one that is
 * planned. A save that is refused keeps the form and what was typed; so does somebody deleting the post (`gone`), and
 * then its words can be saved as a new one.
 */
export function PlannedPostForm({ post, gone = false, today, startDay = today, onDone }: { post?: ToChange; gone?: boolean; today: string; startDay?: string; onDone: () => void }) {
  const plan = useMutation(api.social.plan);
  const change = useMutation(api.social.change);
  const working = useRef(false);
  const [busy, setBusy] = useState(false);
  /** Why a save was refused, and whether the post was gone by then: what was said before it went is not said after. */
  const [refused, setRefused] = useState<{ why: string; gone: boolean } | null>(null);
  const error = refused?.gone === gone ? refused.why : "";
  const [words, setWords] = useState(post?.words ?? "");
  const [places, setPlaces] = useState<Place[]>(post?.places ?? []);
  const [day, setDay] = useState(post?.day ?? startDay);
  const [propertyId, setPropertyId] = useState<Id<"properties"> | "">("");
  /** The property's post chosen, and the one whose words are in the box. */
  const [chosen, setChosen] = useState("");
  const [copied, setCopied] = useState<Written | null>(null);
  const [tried, setTried] = useState(false);

  const properties = useAuthedQuery(api.content.list, post ? "skip" : {}) as FunctionReturnType<typeof api.content.list> | undefined;
  const social = useAuthedQuery(api.propertySocial.forProperty, propertyId ? { propertyId } : "skip") as { posts: Written[] } | null | undefined;
  const written = (social?.posts ?? []).filter((one) => one.text.trim());

  const changed = words !== (post?.words ?? copied?.text ?? "") || (post !== undefined && (day !== post.day || places.join() !== post.places.join()));
  const leaveWarning = useLeaveWarning(changed, "What you typed here is lost if you leave now.");

  const problems = plannedProblems({ words, places, day });
  // One planned for a day that has passed keeps it while only its words are changed.
  if (!problems.day && day < today && day !== post?.day) problems.day = "That day has passed. Choose today or a later day.";
  const shown = (part: keyof typeof problems) => (tried ? problems[part] : undefined);

  const take = (one: Written) => {
    setWords(one.text);
    setCopied(one);
    setPlaces(one.platform === "short" ? [] : [one.platform]);
  };
  const choose = (key: string) => {
    setChosen(key);
    const one = written.find((each) => keyOf(each) === key);
    // Never over words the agent typed or changed: then a button offers it.
    if (one && words === (copied?.text ?? "")) take(one);
  };
  const waiting = written.find((each) => keyOf(each) === chosen && copied !== each);
  const offer = waiting && keyOf(waiting) !== (copied ? keyOf(copied) : "") ? waiting : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    setRefused(null);
    if (working.current || Object.keys(problems).length > 0) return;
    working.current = true;
    setBusy(true);
    try {
      if (post && gone) await plan({ words, places, day, ...(post.propertyId ? { propertyId: post.propertyId } : {}) });
      else if (post) await change({ id: post._id, basedOn: post.version, words, places, day });
      else {
        await plan({
          words, places, day,
          ...(propertyId ? { propertyId } : {}),
          ...(propertyId && copied && chosen === keyOf(copied) ? { from: { occasion: copied.occasion, platform: copied.platform, text: copied.text } } : {}),
        });
      }
      toast.success(post && !gone ? "Saved." : "Planned.");
      onDone();
    } catch (cause) {
      setRefused({ gone, why: serverMessage(cause, "The post could not be saved. Your words are still here: try again, or copy them first.") });
      working.current = false;
      setBusy(false);
    }
  }

  const problemLine = (part: keyof typeof problems) =>
    shown(part) ? (
      <p id={`planned-${part}-problem`} className="text-xs font-medium text-error">
        {shown(part)}
      </p>
    ) : null;

  return (
    <form noValidate aria-label={post ? "Change this post" : "Plan a post"} className="space-y-6 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-7" onSubmit={(event) => void submit(event)}>
      {post ? null : (
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="planned-property">Property</Label>
            <NativeSelect
              id="planned-property"
              autoFocus
              value={propertyId}
              onChange={(event) => {
                setPropertyId(event.target.value as Id<"properties"> | "");
                setChosen("");
                // Words copied from the other house and not touched go with it.
                if (copied && words === copied.text) setWords("");
                setCopied(null);
              }}
            >
              <option value="">Not about a property</option>
              {properties?.map((one) => (
                <option key={one._id} value={one._id}>
                  {one.address}
                </option>
              ))}
            </NativeSelect>
          </div>
          {propertyId ? (
            <div className="space-y-1.5">
              <Label htmlFor="planned-source">Words</Label>
              <NativeSelect id="planned-source" value={chosen} disabled={social === undefined || written.length === 0} aria-describedby="planned-source-note" onChange={(event) => choose(event.target.value)}>
                <option value="">My own words</option>
                {written.map((one) => (
                  <option key={keyOf(one)} value={keyOf(one)}>
                    {SOCIAL_OCCASIONS[one.occasion]}: {SOCIAL_PLATFORMS[one.platform].name}
                  </option>
                ))}
              </NativeSelect>
              <p id="planned-source-note" className="text-xs text-muted-foreground">
                {social === undefined ? "Loading its posts…" : written.length === 0 ? "No posts are written for this property yet, so type your own words." : "Choose one of its posts, or type your own words."}
              </p>
              {offer ? (
                <Button type="button" variant="outline" size="sm" onClick={() => take(offer)}>
                  Use its words in place of yours
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="planned-words">What to post</Label>
        <Textarea
          id="planned-words"
          rows={7}
          autoFocus={post !== undefined}
          value={words}
          onChange={(event) => setWords(event.target.value)}
          aria-invalid={shown("words") ? true : undefined}
          aria-describedby={shown("words") ? "planned-words-problem" : undefined}
        />
        {problemLine("words")}
      </div>

      <fieldset className="space-y-2" aria-describedby={shown("places") ? "planned-places-problem" : undefined}>
        <legend className="text-sm font-medium">Where you will post it</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          {PLACE_KEYS.map((place) => (
            <div key={place} className="flex min-h-10 items-center gap-2">
              <Checkbox
                id={`planned-place-${place}`}
                checked={places.includes(place)}
                aria-describedby={place === "linkedin" ? "planned-linkedin-note" : undefined}
                onCheckedChange={(on) => setPlaces((now) => PLACE_KEYS.filter((one) => (one === place ? on === true : now.includes(one))))}
              />
              <Label htmlFor={`planned-place-${place}`}>{PLACES[place].name}</Label>
            </div>
          ))}
        </div>
        <p id="planned-linkedin-note" className="text-xs text-muted-foreground">
          The posts written for a property are for Facebook and Instagram. For LinkedIn, type or change the words yourself.
        </p>
        {problemLine("places")}
      </fieldset>

      <div className="max-w-52 space-y-1.5">
        <Label htmlFor="planned-day">Day to post it</Label>
        <Input
          id="planned-day"
          type="date"
          min={today}
          value={day}
          onChange={(event) => setDay(event.target.value)}
          aria-invalid={shown("day") ? true : undefined}
          aria-describedby={shown("day") ? "planned-day-problem" : undefined}
        />
        {problemLine("day")}
      </div>

      {gone ? (
        <p role="alert" className="rounded-lg border border-gold/40 bg-gold-wash p-3 text-sm">
          {PLANNED_DELETED}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-lg border border-error/30 bg-error-container p-3 text-sm text-on-error-container">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : gone ? "Save as a new post" : post ? "Save" : "Plan this post"}
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={onDone}>
          Cancel
        </Button>
      </div>
      {leaveWarning}
    </form>
  );
}

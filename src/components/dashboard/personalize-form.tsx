"use client";

import { useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api } from "../../../convex/_generated/api";

type Saved = FunctionReturnType<typeof api.personalize.get>;

const COLOURS = [
  ["#17403a", "Deep green"], ["#1f3a5f", "Navy"], ["#111111", "Black"], ["#7a1f2b", "Burgundy"],
  ["#8a6d1d", "Gold"], ["#3b3f8f", "Indigo"], ["#0f6b6b", "Teal"], ["#5a4634", "Walnut"],
] as const;

/**
 * Personalize: set once, used on every new listing. The agent's contact line,
 * the look of their flyers and how the assistant writes for them.
 */
export function PersonalizeForm() {
  const saved = useAuthedQuery(api.personalize.get, {}) as Saved | undefined;
  if (saved === undefined) {
    return (
      <p role="status" className="mx-auto max-w-3xl text-sm text-muted-foreground">
        Loading your preferences…
      </p>
    );
  }
  return <Loaded saved={saved} />;
}

function Loaded({ saved }: { saved: Saved }) {
  const save = useMutation(api.personalize.save);
  const [form, setForm] = useState({
    name: saved.name, phone: saved.phone, email: saved.email, brokerageName: saved.brokerageName,
    licenseNumber: saved.licenseNumber, website: saved.website, accentColor: saved.accentColor,
    flyerShowPrice: saved.flyerShowPrice, flyerSmallPrint: saved.flyerSmallPrint,
    writingStyle: saved.writingStyle ?? "", descriptionLength: saved.descriptionLength,
    closingLine: saved.closingLine, avoidWords: saved.avoidWords.join(", "), hashtags: saved.hashtags,
  });
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof typeof form>(key: K) => (value: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      await save({
        ...form,
        writingStyle: form.writingStyle === "" ? null : (form.writingStyle as "plain" | "warm" | "luxury"),
        avoidWords: form.avoidWords.split(/[,\n]/).map((word) => word.trim()).filter(Boolean),
      });
      toast.success("Saved. New flyers, descriptions and posts will follow this.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      toast.error(/colour|website/.test(message) ? message.replace(/^.*Error: /, "") : "That could not be saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const field = (key: "name" | "phone" | "email" | "brokerageName" | "licenseNumber" | "website", label: string, hint?: string) => (
    <div>
      <Label htmlFor={`me-${key}`}>{label}</Label>
      <Input id={`me-${key}`} className="mt-1.5" value={form[key]} placeholder={hint} onChange={(e) => set(key)(e.target.value)} />
    </div>
  );

  return (
    <form onSubmit={submit} aria-label="Personalize" className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold tracking-tight">Personalize</h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        Set these once. Every flyer, description and social post made for you follows them, on every listing.
      </p>

      <section aria-labelledby="who-heading" className="mt-8 border-t pt-6">
        <h2 id="who-heading" className="text-lg font-semibold">Your contact line</h2>
        <p className="mt-1 text-sm text-muted-foreground">Printed at the bottom of your flyers and used in your posts.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {field("name", "Name")}
          {field("brokerageName", "Brokerage")}
          {field("phone", "Phone", "(239) 555-0100")}
          {field("email", "Email")}
          {field("licenseNumber", "Licence number")}
          {field("website", "Website", "yourname.com")}
        </div>
      </section>

      <section aria-labelledby="look-heading" className="mt-8 border-t pt-6">
        <h2 id="look-heading" className="text-lg font-semibold">How your flyers look</h2>
        <fieldset className="mt-4">
          <legend className="text-sm font-medium">Colour</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {COLOURS.map(([value, name]) => (
              <label key={value} className="flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-sm has-[:checked]:border-primary has-[:checked]:ring-2 has-[:checked]:ring-primary">
                <input
                  type="radio"
                  name="accent"
                  className="sr-only"
                  checked={form.accentColor === value}
                  onChange={() => set("accentColor")(value)}
                />
                <span aria-hidden="true" className="h-5 w-5 rounded-full border" style={{ backgroundColor: value }} />
                {name}
              </label>
            ))}
            <label className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm">
              <input
                type="color"
                aria-label="Your own colour"
                className="h-5 w-7 cursor-pointer border-0 bg-transparent p-0"
                value={form.accentColor}
                onChange={(e) => set("accentColor")(e.target.value)}
              />
              Your own
            </label>
          </div>
        </fieldset>
        <label className="mt-4 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.flyerShowPrice} onChange={(e) => set("flyerShowPrice")(e.target.checked)} />
          Show the asking price on flyers
        </label>
        <div className="mt-4">
          <Label htmlFor="me-small">Small print (optional)</Label>
          <Input
            id="me-small"
            className="mt-1.5"
            maxLength={300}
            placeholder="Equal Housing Opportunity. Information deemed reliable but not guaranteed."
            value={form.flyerSmallPrint}
            onChange={(e) => set("flyerSmallPrint")(e.target.value)}
          />
          <p className="mt-1 text-xs text-muted-foreground">Printed in small type at the very bottom of each flyer. Ask your broker what is required.</p>
        </div>
      </section>

      <section aria-labelledby="write-heading" className="mt-8 border-t pt-6">
        <h2 id="write-heading" className="text-lg font-semibold">How the assistant writes for you</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="me-style">Tone</Label>
            <NativeSelect id="me-style" className="mt-1.5" value={form.writingStyle} onChange={(e) => set("writingStyle")(e.target.value)}>
              <option value="">No preference</option>
              <option value="plain">Plain and factual</option>
              <option value="warm">Warm and welcoming</option>
              <option value="luxury">Polished, for high-end homes</option>
            </NativeSelect>
          </div>
          <div>
            <Label htmlFor="me-length">Description length</Label>
            <NativeSelect
              id="me-length"
              className="mt-1.5"
              value={form.descriptionLength}
              onChange={(e) => set("descriptionLength")(e.target.value as "short" | "medium" | "long")}
            >
              <option value="short">Short (about 100 words)</option>
              <option value="medium">Medium (about 150 words)</option>
              <option value="long">Long (about 230 words)</option>
            </NativeSelect>
          </div>
        </div>
        <div className="mt-4">
          <Label htmlFor="me-closing">Closing line (optional)</Label>
          <Input
            id="me-closing"
            className="mt-1.5"
            maxLength={160}
            placeholder="Call Sam today for a private showing."
            value={form.closingLine}
            onChange={(e) => set("closingLine")(e.target.value)}
          />
        </div>
        <div className="mt-4">
          <Label htmlFor="me-avoid">Words you never use (optional)</Label>
          <Textarea
            id="me-avoid"
            className="mt-1.5 min-h-16"
            placeholder="nestled, boasts, stunning"
            value={form.avoidWords}
            onChange={(e) => set("avoidWords")(e.target.value)}
          />
          <p className="mt-1 text-xs text-muted-foreground">Separate them with commas.</p>
        </div>
        <div className="mt-4">
          <Label htmlFor="me-tags">Your hashtags (optional)</Label>
          <Input
            id="me-tags"
            className="mt-1.5"
            maxLength={300}
            placeholder="#CapeCoralRealEstate #SWFLhomes"
            value={form.hashtags}
            onChange={(e) => set("hashtags")(e.target.value)}
          />
        </div>
      </section>

      <div className="mt-8 border-t pt-6">
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}

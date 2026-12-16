"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { serverRefusal } from "@/lib/server-message";
import { api } from "../../../convex/_generated/api";

/**
 * Asked in the flyer editor of someone who never gave a brokerage name (the owner's yes of 2026-12-15): Florida wants
 * the brokerage's licensed name on every ad, and the workspace name that stands in may be a team's. The answer is
 * their own Personalize line, so anyone in the workspace may give it. Once it is saved the editor stops asking.
 */
export function FlyerBrokerageQuestion({ standIn }: { standIn: string }) {
  const fill = useMutation(api.personalize.fillDetails);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [said, setSaid] = useState("");

  async function save(value: string) {
    if (!value.trim()) {
      setSaid("Type your brokerage's name.");
      return;
    }
    setSaving(true);
    setSaid("");
    try {
      const result = await fill({ brokerageName: value });
      if (!result.saved.includes("brokerageName")) setSaid("That name could not be saved. Check it and save again.");
    } catch (error) {
      setSaid(serverRefusal(error, "The brokerage name did not save. Try again."));
    } finally {
      setSaving(false);
    }
  }

  const workspaceName = standIn.trim();
  return (
    <section aria-labelledby="flyer-brokerage-heading" className="mt-8 rounded-lg border bg-card p-4">
      <h3 id="flyer-brokerage-heading" className="font-display text-lg">Brokerage name</h3>
      <Label htmlFor="flyer-brokerage" className="mt-3 block">
        Your brokerage&apos;s name, as licensed
      </Label>
      <Input id="flyer-brokerage" className="mt-1.5" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !saving && void save(name)} />
      <p className="mt-1 text-xs text-muted-foreground">
        Florida requires it on every flyer. It is saved in Personalize and used on all your flyers.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => void save(name)}>
          {saving ? "Saving…" : "Save brokerage name"}
        </Button>
        {workspaceName ? (
          <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => void save(workspaceName)}>
            It is “{workspaceName}”
          </Button>
        ) : null}
      </div>
      <p role="status" className="mt-2 text-sm">
        {said}
      </p>
    </section>
  );
}

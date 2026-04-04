"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { Id } from "../../../../../convex/_generated/dataModel";

// Cast until `npx convex dev` regenerates types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;
import { Button } from "@/components/ui/button";

type Step = {
  delayDays: number;
  templateId: Id<"emailTemplates">;
  channel: "email" | "sms";
};

export default function CampaignsPage() {
  const campaigns = useAuthedQuery(api.campaigns.list);
  const templates = useAuthedQuery(api.templates.list, {});
  const createCampaign = useMutation(api.campaigns.create);
  const toggleActive = useMutation(api.campaigns.toggleActive);

  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [triggerTag, setTriggerTag] = useState("");
  const [steps, setSteps] = useState<Step[]>([]);

  const addStep = () => {
    if (!templates || templates.length === 0) return;
    setSteps([
      ...steps,
      {
        delayDays: steps.length === 0 ? 0 : 1,
        templateId: templates[0]._id,
        channel: "email",
      },
    ]);
  };

  const removeStep = (index: number) => {
    setSteps(steps.filter((_, i) => i !== index));
  };

  const updateStep = (index: number, updates: Partial<Step>) => {
    setSteps(
      steps.map((s, i) => (i === index ? { ...s, ...updates } : s))
    );
  };

  const moveStep = (index: number, direction: "up" | "down") => {
    const newIndex = direction === "up" ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= steps.length) return;
    const newSteps = [...steps];
    [newSteps[index], newSteps[newIndex]] = [
      newSteps[newIndex],
      newSteps[index],
    ];
    setSteps(newSteps);
  };

  const handleCreate = async () => {
    if (!name.trim() || steps.length === 0) return;
    await createCampaign({
      name,
      triggerTag: triggerTag.trim() || undefined,
      steps,
    });
    setName("");
    setTriggerTag("");
    setSteps([]);
    setShowCreate(false);
  };

  return (
    <div className="max-w-4xl">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Drip Campaigns</h1>
        <Button onClick={() => setShowCreate(true)}>New Campaign</Button>
      </div>

      {/* Create Form */}
      {showCreate && (
        <div className="mt-6 rounded-lg border p-4 space-y-4">
          <h2 className="text-lg font-semibold">New Campaign</h2>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium">Campaign Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-sm font-medium">
                Trigger Tag (optional)
              </label>
              <input
                type="text"
                value={triggerTag}
                onChange={(e) => setTriggerTag(e.target.value)}
                className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
                placeholder="Auto-enroll when this tag is added"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium">Steps</label>
              <Button size="sm" variant="outline" onClick={addStep}>
                Add Step
              </Button>
            </div>

            <div className="mt-2 space-y-2">
              {steps.map((step, index) => (
                <div
                  key={index}
                  className="flex items-center gap-3 rounded border p-3"
                >
                  <span className="text-sm font-medium text-muted-foreground">
                    #{index + 1}
                  </span>

                  <div className="flex items-center gap-1">
                    <label className="text-xs">Delay:</label>
                    <input
                      type="number"
                      min="0"
                      value={step.delayDays}
                      onChange={(e) =>
                        updateStep(index, {
                          delayDays: parseInt(e.target.value) || 0,
                        })
                      }
                      className="w-16 rounded border px-2 py-1 text-sm"
                    />
                    <span className="text-xs">days</span>
                  </div>

                  <select
                    value={step.templateId}
                    onChange={(e) =>
                      updateStep(index, {
                        templateId: e.target.value as Id<"emailTemplates">,
                      })
                    }
                    className="flex-1 rounded border px-2 py-1 text-sm"
                  >
                    {templates?.map((t: any) => (
                      <option key={t._id} value={t._id}>
                        {t.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={step.channel}
                    onChange={(e) =>
                      updateStep(index, {
                        channel: e.target.value as "email" | "sms",
                      })
                    }
                    className="rounded border px-2 py-1 text-sm"
                  >
                    <option value="email">Email</option>
                    <option value="sms">SMS</option>
                  </select>

                  <div className="flex gap-1">
                    <button
                      onClick={() => moveStep(index, "up")}
                      disabled={index === 0}
                      className="text-xs disabled:opacity-30"
                    >
                      Up
                    </button>
                    <button
                      onClick={() => moveStep(index, "down")}
                      disabled={index === steps.length - 1}
                      className="text-xs disabled:opacity-30"
                    >
                      Dn
                    </button>
                    <button
                      onClick={() => removeStep(index)}
                      className="text-xs text-red-500"
                    >
                      X
                    </button>
                  </div>
                </div>
              ))}
              {steps.length === 0 && (
                <p className="py-4 text-center text-sm text-muted-foreground">
                  Add at least one step to create a campaign.
                </p>
              )}
            </div>
          </div>

          <div className="flex gap-2">
            <Button onClick={handleCreate} disabled={!name || steps.length === 0}>
              Create Campaign
            </Button>
            <Button variant="ghost" onClick={() => setShowCreate(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Campaign List */}
      <div className="mt-6 space-y-2">
        {campaigns?.map((campaign: any) => (
          <div
            key={campaign._id}
            className="flex items-center justify-between rounded-lg border p-4"
          >
            <div>
              <div className="flex items-center gap-2">
                <p className="font-medium">{campaign.name}</p>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs ${
                    campaign.isActive
                      ? "bg-green-100 text-green-700"
                      : "bg-gray-100 text-gray-600"
                  }`}
                >
                  {campaign.isActive ? "Active" : "Inactive"}
                </span>
              </div>
              <p className="text-sm text-muted-foreground">
                {campaign.steps.length} step
                {campaign.steps.length !== 1 ? "s" : ""}
                {campaign.triggerTag && (
                  <> &middot; Trigger: {campaign.triggerTag}</>
                )}
              </p>
            </div>
            <Button
              size="sm"
              variant={campaign.isActive ? "destructive" : "default"}
              onClick={() => toggleActive({ id: campaign._id })}
            >
              {campaign.isActive ? "Deactivate" : "Activate"}
            </Button>
          </div>
        ))}
        {campaigns?.length === 0 && (
          <p className="py-8 text-center text-muted-foreground">
            No campaigns yet. Create your first drip campaign above.
          </p>
        )}
      </div>
    </div>
  );
}

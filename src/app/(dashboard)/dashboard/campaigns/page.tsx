"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { type Id } from "../../../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Trash2,
  Megaphone,
  Zap,
  Tag,
} from "lucide-react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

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
  const [activeFilter, setActiveFilter] = useState<"all" | "active" | "inactive">("all");

  const addStep = () => {
    if (!templates || templates.length === 0) return;
    setSteps([...steps, { delayDays: steps.length === 0 ? 0 : 1, templateId: templates[0]._id, channel: "email" }]);
  };

  const removeStep = (index: number) => setSteps(steps.filter((_, i) => i !== index));

  const updateStep = (index: number, updates: Partial<Step>) => {
    setSteps(steps.map((s, i) => (i === index ? { ...s, ...updates } : s)));
  };

  const moveStep = (index: number, direction: "up" | "down") => {
    const newIndex = direction === "up" ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= steps.length) return;
    const newSteps = [...steps];
    [newSteps[index], newSteps[newIndex]] = [newSteps[newIndex], newSteps[index]];
    setSteps(newSteps);
  };

  const handleCreate = async () => {
    if (!name.trim() || steps.length === 0) return;
    await createCampaign({ name, triggerTag: triggerTag.trim() || undefined, steps });
    setName(""); setTriggerTag(""); setSteps([]); setShowCreate(false);
  };

  if (showCreate) {
    return (
      <div className="mx-auto max-w-3xl">
        <button type="button" onClick={() => setShowCreate(false)} className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-primary">
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} /> Back to Campaigns
        </button>

        <h1 className="font-sans text-3xl font-semibold  text-primary">New Campaign</h1>

        <div className="mt-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label className="text-xs font-medium text-on-surface-variant mb-2 block">Campaign Name</Label>
              <Input type="text" value={name} onChange={(e) => setName(e.target.value)} className="rounded-xl border-outline-variant/30" placeholder="Welcome Series" />
            </div>
            <div>
              <Label className="text-xs font-medium text-on-surface-variant mb-2 block">Trigger Tag (optional)</Label>
              <Input type="text" value={triggerTag} onChange={(e) => setTriggerTag(e.target.value)} className="rounded-xl border-outline-variant/30" placeholder="For example: Buyer" />
              <p className="mt-1 text-xs text-on-surface-variant">Saved as a label for now. Contacts are not added to a campaign automatically yet.</p>
            </div>
          </div>

          {/* Steps */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <p className="text-xs font-medium text-on-surface-variant">Steps</p>
              <Button size="sm" variant="ghost" onClick={addStep} className="rounded-md gap-1 text-primary">
                <Plus className="h-4 w-4" strokeWidth={1.5} /> Add Step
              </Button>
            </div>

            <div className="space-y-3">
              {steps.map((step, index) => (
                <div key={index} className="flex items-center gap-3 rounded-xl border border-border bg-surface-container-lowest px-5 py-4">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary-container text-on-primary-container text-xs font-semibold">
                    {index + 1}
                  </span>

                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-on-surface-variant">Wait</span>
                    <Input type="number" min="0" value={step.delayDays} onChange={(e) => updateStep(index, { delayDays: parseInt(e.target.value) || 0 })} className="w-16 rounded-lg border-border text-center text-sm" />
                    <span className="text-xs text-on-surface-variant">days</span>
                  </div>

                  <Select value={step.templateId} onValueChange={(v) => updateStep(index, { templateId: v as Id<"emailTemplates"> })}>
                    <SelectTrigger className="flex-1 rounded-xl border-border"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                      {templates?.map((t: any) => <SelectItem key={t._id} value={t._id}>{t.name}</SelectItem>)}
                    </SelectContent>
                  </Select>

                  <Select value={step.channel} onValueChange={(v) => updateStep(index, { channel: v as "email" | "sms" })}>
                    <SelectTrigger className="w-24 rounded-xl border-border"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="email">Email</SelectItem>
                      <SelectItem value="sms" disabled>Text (not available yet)</SelectItem>
                    </SelectContent>
                  </Select>

                  <div className="flex gap-0.5">
                    <Button variant="ghost" size="sm" onClick={() => moveStep(index, "up")} disabled={index === 0} className="rounded-md p-1.5 text-on-surface-variant">
                      <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => moveStep(index, "down")} disabled={index === steps.length - 1} className="rounded-md p-1.5 text-on-surface-variant">
                      <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => removeStep(index)} className="rounded-md p-1.5 text-error/60 hover:text-error">
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </Button>
                  </div>
                </div>
              ))}
              {steps.length === 0 && (
                <div className="py-8 text-center text-on-surface-variant rounded-xl border border-dashed border-outline-variant/30">
                  Add at least one step to create a campaign.
                </div>
              )}
            </div>
          </div>

          <div className="flex gap-3">
            <Button onClick={handleCreate} disabled={!name || steps.length === 0} className="rounded-md bg-primary px-8 py-3 text-on-primary shadow-sm">
              Create Campaign
            </Button>
            <Button variant="ghost" onClick={() => setShowCreate(false)} className="rounded-md px-6 py-3">Cancel</Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-10">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl font-semibold  text-primary">Campaigns</h1>
          <p className="mt-1 text-on-surface-variant">Automated drip email and SMS sequences for lead nurturing.</p>
        </div>
        <Button onClick={() => setShowCreate(true)} className="rounded-md bg-primary px-6 py-3 text-on-primary shadow-sm gap-2">
          <Plus className="h-4 w-4" strokeWidth={2} /> New Campaign
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="rounded-xl bg-surface-container-low p-6">
        <div className="flex flex-wrap gap-2">
          {(["all", "active", "inactive"] as const).map((value) => (
            <button key={value} type="button" aria-pressed={activeFilter === value} onClick={() => setActiveFilter(value)}
              className={`rounded-md px-6 py-2 text-xs font-semibold capitalize tracking-normal transition-colors ${activeFilter === value ? "bg-primary text-on-primary shadow-md" : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest"}`}>
              {value}
            </button>
          ))}
        </div>
      </div>

      {/* Campaign List */}
      <div className="space-y-4">
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        {campaigns?.filter((campaign: any) => activeFilter === "all" || campaign.isActive === (activeFilter === "active")).map((campaign: any) => (
          <div key={campaign._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-container-lowest p-5 shadow-none">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <div className={`flex h-12 w-12 items-center justify-center rounded-xl ${campaign.isActive ? "bg-success-container text-success" : "bg-surface-container-highest text-on-surface-variant"}`}>
                <Zap className="h-5 w-5" strokeWidth={1.5} />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-sans text-lg font-semibold text-on-surface">{campaign.name}</p>
                  <span className={`rounded-md px-3 py-1 text-[10px] font-semibold  tracking-normal ${campaign.isActive ? "bg-success-container text-success" : "bg-surface-container-highest text-on-surface-variant"}`}>
                    {campaign.isActive ? "Active" : "Inactive"}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-on-surface-variant">
                  <span>{campaign.steps.length} step{campaign.steps.length !== 1 ? "s" : ""}</span>
                  {campaign.triggerTag && (
                    <span className="flex items-center gap-1">
                      <Tag className="h-3 w-3" strokeWidth={1.5} /> {campaign.triggerTag}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => toggleActive({ id: campaign._id })}
              className={`rounded-md px-5 py-2 text-xs font-semibold  tracking-normal ${campaign.isActive ? "text-error hover:bg-error-container" : "text-success hover:bg-success-container"}`}
            >
              {campaign.isActive ? "Deactivate" : "Activate"}
            </Button>
          </div>
        ))}

        {campaigns?.length === 0 && (
          <div className="flex flex-col items-center py-20 text-center">
            <Megaphone className="h-12 w-12 text-on-surface-variant/30 mb-4" strokeWidth={1} />
            <h3 className="font-sans text-2xl font-semibold text-primary">No Campaigns Yet</h3>
            <p className="mt-2 text-on-surface-variant">Create your first drip campaign to automate follow-ups.</p>
          </div>
        )}
      </div>
    </div>
  );
}

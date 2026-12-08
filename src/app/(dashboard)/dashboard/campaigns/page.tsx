"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { serverMessage } from "@/lib/server-message";
import { unknownMergeFields } from "../../../../../convex/lib/mergeFields";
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

type TemplateSummary = { _id: Id<"emailTemplates">; name: string; subject: string; body: string };

/** "{{a}}", "{{a}} and {{b}}", "{{a}}, {{b}} and {{c}}". */
function listFields(fields: string[]): string {
  return fields.length === 1 ? fields[0] : `${fields.slice(0, -1).join(", ")} and ${fields[fields.length - 1]}`;
}

/**
 * Under a step (or a campaign) whose template uses a field that cannot be
 * filled in: those steps wait and are not sent, so say so and link to the
 * template to fix it. Nothing when every field can be filled.
 */
function WaitingTemplateNote({ template }: { template: TemplateSummary | undefined }) {
  if (!template) return null;
  const unknown = unknownMergeFields(template.subject, template.body);
  if (unknown.length === 0) return null;
  return (
    <p className="text-xs text-error">
      This template uses {listFields(unknown)}, which cannot be filled in. Steps using it are waiting.{" "}
      <Link href={`/dashboard/templates/${template._id}`} className="font-medium underline underline-offset-2">
        Edit the template &ldquo;{template.name}&rdquo;
      </Link>
    </p>
  );
}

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

  const templateById = (id: Id<"emailTemplates">) =>
    (templates as TemplateSummary[] | undefined)?.find((template) => template._id === id);

  const handleCreate = async () => {
    if (!name.trim() || steps.length === 0) return;
    try {
      await createCampaign({ name, triggerTag: triggerTag.trim() || undefined, steps });
    } catch (error) {
      toast.error(serverMessage(error, "The campaign could not be saved. Please try again."));
      return;
    }
    setName(""); setTriggerTag(""); setSteps([]); setShowCreate(false);
  };

  const handleToggle = async (id: Id<"dripCampaigns">) => {
    try {
      await toggleActive({ id });
    } catch (error) {
      toast.error(serverMessage(error, "The change could not be saved. Please try again."));
    }
  };

  if (showCreate) {
    return (
      <div className="mx-auto max-w-3xl">
        <button type="button" onClick={() => setShowCreate(false)} className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-on-surface-variant transition-colors hover:text-primary">
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} /> Back to Campaigns
        </button>

        <h1 className="text-2xl text-primary">New Campaign</h1>

        <div className="mt-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="campaign-name" className="text-xs font-medium text-on-surface-variant mb-2 block">Campaign Name</Label>
              <Input id="campaign-name" type="text" value={name} onChange={(e) => setName(e.target.value)} aria-describedby="campaign-name-example" />
              <p id="campaign-name-example" className="mt-1 text-xs text-on-surface-variant">For example: Welcome Series</p>
            </div>
            <div>
              <Label htmlFor="campaign-trigger-tag" className="text-xs font-medium text-on-surface-variant mb-2 block">Trigger Tag (optional)</Label>
              <Input
                id="campaign-trigger-tag"
                type="text"
                value={triggerTag}
                onChange={(e) => setTriggerTag(e.target.value)}
                aria-describedby="campaign-trigger-tag-example campaign-trigger-tag-hint"
              />
              <p id="campaign-trigger-tag-example" className="mt-1 text-xs text-on-surface-variant">For example: Buyer</p>
              <p id="campaign-trigger-tag-hint" className="mt-1 text-xs text-on-surface-variant">Saved as a label for now. Contacts are not added to a campaign automatically yet.</p>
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
                <div key={index} className="space-y-2 rounded-xl border border-border bg-surface-container-lowest px-5 py-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary-container text-on-primary-container text-xs font-semibold">
                    {index + 1}
                  </span>

                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-on-surface-variant">Wait</span>
                    <Input type="number" min="0" aria-label={`Days to wait before step ${index + 1}`} value={step.delayDays} onChange={(e) => updateStep(index, { delayDays: parseInt(e.target.value) || 0 })} className="w-16 text-center text-sm" />
                    <span className="text-xs text-on-surface-variant">days</span>
                  </div>

                  <Select value={step.templateId} onValueChange={(v) => updateStep(index, { templateId: v as Id<"emailTemplates"> })}>
                    <SelectTrigger className="flex-1" aria-label={`Template for step ${index + 1}`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                      {templates?.map((t: any) => <SelectItem key={t._id} value={t._id}>{t.name}</SelectItem>)}
                    </SelectContent>
                  </Select>

                  <Select value={step.channel} onValueChange={(v) => updateStep(index, { channel: v as "email" | "sms" })}>
                    <SelectTrigger className="w-24"><SelectValue /></SelectTrigger>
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
                <WaitingTemplateNote template={templateById(step.templateId)} />
                </div>
              ))}
              {steps.length === 0 && (
                <div className="py-8 text-center text-on-surface-variant rounded-xl border border-dashed border-input">
                  Add at least one step to create a campaign.
                </div>
              )}
            </div>
          </div>

          <div className="flex gap-3">
            <Button onClick={handleCreate} disabled={!name || steps.length === 0}>
              Create Campaign
            </Button>
            <Button variant="ghost" onClick={() => setShowCreate(false)}>Cancel</Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl text-primary">Campaigns</h1>
          <p className="mt-1.5 text-sm text-on-surface-variant">Automated drip email and SMS sequences for lead nurturing.</p>
        </div>
        <Button onClick={() => setShowCreate(true)} className="gap-2">
          <Plus className="h-4 w-4" strokeWidth={1.5} /> New Campaign
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="border-b border-border">
        <div className="flex flex-wrap gap-x-7 gap-y-1">
          {(["all", "active", "inactive"] as const).map((value) => (
            <button key={value} type="button" aria-pressed={activeFilter === value} onClick={() => setActiveFilter(value)}
              className={`-mb-px border-b-2 px-0.5 pb-3 pt-1 text-sm font-medium capitalize transition-colors ${activeFilter === value ? "border-gold text-primary" : "border-transparent text-on-surface-variant hover:text-primary"}`}>
              {value}
            </button>
          ))}
        </div>
      </div>

      {/* Campaign List */}
      <div className="space-y-4">
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        {campaigns?.filter((campaign: any) => activeFilter === "all" || campaign.isActive === (activeFilter === "active")).map((campaign: any) => (
          <div key={campaign._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:px-6">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${campaign.isActive ? "bg-success-container text-success" : "bg-surface-container-highest text-on-surface-variant"}`}>
                <Zap className="h-4 w-4" strokeWidth={1.5} />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-display text-lg font-normal text-on-surface">{campaign.name}</p>
                  <span className={`inline-flex h-5 items-center rounded-md px-2 text-[11px] font-medium capitalize ${campaign.isActive ? "bg-success-container text-success" : "bg-surface-container-highest text-on-surface-variant"}`}>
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
                {/* Each template its steps use, once, when it has a field that cannot be filled in. */}
                {[...new Set<Id<"emailTemplates">>(campaign.steps.map((step: Step) => step.templateId))].map((templateId) => (
                  <div key={templateId} className="mt-1">
                    <WaitingTemplateNote template={templateById(templateId)} />
                  </div>
                ))}
              </div>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void handleToggle(campaign._id)}
              className={`text-xs font-medium ${campaign.isActive ? "text-error hover:bg-error-container" : "text-success hover:bg-success-container"}`}
            >
              {campaign.isActive ? "Deactivate" : "Activate"}
            </Button>
          </div>
        ))}

        {campaigns?.length === 0 && (
          <div className="flex flex-col items-center px-4 py-16 text-center">
            <div aria-hidden className="mb-5 rounded-full bg-gold-wash p-4 ring-1 ring-gold-bright/50"><Megaphone className="h-7 w-7 text-gold-deep" strokeWidth={1.25} /></div>
            <h3 className="font-display text-xl font-normal text-on-surface">No Campaigns Yet</h3>
            <p className="mt-1.5 max-w-sm text-sm text-on-surface-variant">Create your first drip campaign to automate follow-ups.</p>
          </div>
        )}
      </div>
    </div>
  );
}

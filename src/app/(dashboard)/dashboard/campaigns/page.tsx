"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { type Id } from "../../../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// Cast until `npx convex dev` regenerates types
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
        <Card className="mt-6 p-4 space-y-4">
          <h2 className="text-lg font-semibold">New Campaign</h2>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Campaign Name</Label>
              <Input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label>
                Trigger Tag (optional)
              </Label>
              <Input
                type="text"
                value={triggerTag}
                onChange={(e) => setTriggerTag(e.target.value)}
                className="mt-1"
                placeholder="Auto-enroll when this tag is added"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <Label>Steps</Label>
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
                    <Label className="text-xs">Delay:</Label>
                    <Input
                      type="number"
                      min="0"
                      value={step.delayDays}
                      onChange={(e) =>
                        updateStep(index, {
                          delayDays: parseInt(e.target.value) || 0,
                        })
                      }
                      className="w-16 px-2 py-1"
                    />
                    <span className="text-xs">days</span>
                  </div>

                  <Select
                    value={step.templateId}
                    onValueChange={(v) =>
                      updateStep(index, {
                        templateId: v as Id<"emailTemplates">,
                      })
                    }
                  >
                    <SelectTrigger className="flex-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                      {templates?.map((t: any) => (
                        <SelectItem key={t._id} value={t._id}>
                          {t.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Select
                    value={step.channel}
                    onValueChange={(v) =>
                      updateStep(index, {
                        channel: v as "email" | "sms",
                      })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="email">Email</SelectItem>
                      <SelectItem value="sms">SMS</SelectItem>
                    </SelectContent>
                  </Select>

                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => moveStep(index, "up")}
                      disabled={index === 0}
                      className="text-xs"
                    >
                      Up
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => moveStep(index, "down")}
                      disabled={index === steps.length - 1}
                      className="text-xs"
                    >
                      Dn
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => removeStep(index)}
                      className="text-xs text-red-500"
                    >
                      X
                    </Button>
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
        </Card>
      )}

      {/* Campaign List */}
      <div className="mt-6 space-y-2">
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        {campaigns?.map((campaign: any) => (
          <Card
            key={campaign._id}
            className="flex items-center justify-between p-4"
          >
            <div>
              <div className="flex items-center gap-2">
                <p className="font-medium">{campaign.name}</p>
                <Badge
                  className={
                    campaign.isActive
                      ? "bg-green-100 text-green-700"
                      : "bg-gray-100 text-gray-600"
                  }
                >
                  {campaign.isActive ? "Active" : "Inactive"}
                </Badge>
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
          </Card>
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

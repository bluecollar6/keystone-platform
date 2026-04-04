"use client";

import { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { toast } from "sonner";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type FlagScope = "global" | "tier" | "org" | "percentage";
type Tier = "solo" | "team" | "brokerage";

interface FlagFormData {
  name: string;
  description: string;
  isEnabled: boolean;
  scope: FlagScope;
  tiers: Tier[];
  orgIds: string[];
  percentage: number;
}

const EMPTY_FORM: FlagFormData = {
  name: "",
  description: "",
  isEnabled: false,
  scope: "global",
  tiers: [],
  orgIds: [],
  percentage: 0,
};

function FlagForm({
  initial,
  onSubmit,
  onCancel,
  isEdit,
}: {
  initial: FlagFormData;
  onSubmit: (data: FlagFormData) => void;
  onCancel: () => void;
  isEdit: boolean;
}) {
  const [form, setForm] = useState<FlagFormData>(initial);
  const [orgIdInput, setOrgIdInput] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    onSubmit(form);
  };

  const toggleTier = (tier: Tier) => {
    setForm((prev) => ({
      ...prev,
      tiers: prev.tiers.includes(tier)
        ? prev.tiers.filter((t) => t !== tier)
        : [...prev.tiers, tier],
    }));
  };

  const addOrgId = () => {
    const trimmed = orgIdInput.trim();
    if (trimmed && !form.orgIds.includes(trimmed)) {
      setForm((prev) => ({ ...prev, orgIds: [...prev.orgIds, trimmed] }));
      setOrgIdInput("");
    }
  };

  const removeOrgId = (id: string) => {
    setForm((prev) => ({
      ...prev,
      orgIds: prev.orgIds.filter((o) => o !== id),
    }));
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 max-w-lg">
      <div>
        <Label>Name</Label>
        <Input
          type="text"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          className="mt-1"
          placeholder="e.g. new_dashboard_v2"
          required
          disabled={isEdit}
        />
      </div>

      <div>
        <Label>Description</Label>
        <Textarea
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
          className="mt-1"
          rows={2}
          placeholder="What does this flag control?"
        />
      </div>

      <div className="flex items-center gap-2">
        <Checkbox
          id="isEnabled"
          checked={form.isEnabled}
          onCheckedChange={(checked) => setForm({ ...form, isEnabled: checked === true })}
        />
        <Label htmlFor="isEnabled" className="text-sm">
          Enabled
        </Label>
      </div>

      <div>
        <Label>Scope</Label>
        <Select
          value={form.scope}
          onValueChange={(v) => v !== null && setForm({ ...form, scope: v as FlagScope })}
        >
          <SelectTrigger className="mt-1 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="global">Global (all orgs)</SelectItem>
            <SelectItem value="tier">Tier (specific tiers)</SelectItem>
            <SelectItem value="org">Org (specific organizations)</SelectItem>
            <SelectItem value="percentage">Percentage rollout</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Tier selector */}
      {form.scope === "tier" && (
        <div>
          <Label>Tiers</Label>
          <div className="mt-1 flex gap-3">
            {(["solo", "team", "brokerage"] as Tier[]).map((tier) => (
              <div key={tier} className="flex items-center gap-1">
                <Checkbox
                  id={`tier-${tier}`}
                  checked={form.tiers.includes(tier)}
                  onCheckedChange={() => toggleTier(tier)}
                />
                <Label htmlFor={`tier-${tier}`} className="text-sm capitalize">{tier}</Label>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Org IDs */}
      {form.scope === "org" && (
        <div>
          <Label>Organization IDs</Label>
          <div className="mt-1 flex gap-2">
            <Input
              type="text"
              value={orgIdInput}
              onChange={(e) => setOrgIdInput(e.target.value)}
              className="flex-1"
              placeholder="Paste org ID"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addOrgId();
                }
              }}
            />
            <Button type="button" variant="outline" size="sm" onClick={addOrgId}>
              Add
            </Button>
          </div>
          {form.orgIds.length > 0 && (
            <ul className="mt-2 space-y-1">
              {form.orgIds.map((id) => (
                <li
                  key={id}
                  className="flex items-center gap-2 text-xs text-muted-foreground"
                >
                  <code className="rounded bg-muted px-1 py-0.5">{id}</code>
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    onClick={() => removeOrgId(id)}
                    className="text-red-500"
                  >
                    remove
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Percentage */}
      {form.scope === "percentage" && (
        <div>
          <Label>
            Percentage (0-100)
          </Label>
          <Input
            type="number"
            min={0}
            max={100}
            value={form.percentage}
            onChange={(e) =>
              setForm({ ...form, percentage: Number(e.target.value) })
            }
            className="mt-1 w-24"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Uses a deterministic hash so the same org always gets the same
            result.
          </p>
        </div>
      )}

      <div className="flex gap-2 pt-2">
        <Button type="submit">{isEdit ? "Save Changes" : "Create Flag"}</Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export default function FeatureFlagsPage() {
  const flags = useQuery(api.featureFlagsCrud.list);
  const createFlag = useMutation(api.featureFlagsCrud.create);
  const updateFlag = useMutation(api.featureFlagsCrud.update);
  const toggleFlag = useMutation(api.featureFlagsCrud.toggle);
  const removeFlag = useMutation(api.featureFlagsCrud.remove);

  const [showCreate, setShowCreate] = useState(false);
  const [editingFlag, setEditingFlag] = useState<FlagFormData & { _id: string } | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  const handleCreate = async (data: FlagFormData) => {
    try {
      await createFlag({
        name: data.name,
        description: data.description || undefined,
        isEnabled: data.isEnabled,
        scope: data.scope,
        tiers: data.scope === "tier" ? data.tiers : undefined,
        orgIds: data.scope === "org" ? data.orgIds : undefined,
        percentage: data.scope === "percentage" ? data.percentage : undefined,
      });
      setShowCreate(false);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to create flag");
    }
  };

  const handleUpdate = async (data: FlagFormData) => {
    if (!editingFlag) return;
    try {
      await updateFlag({
        id: editingFlag._id,
        description: data.description || undefined,
        isEnabled: data.isEnabled,
        scope: data.scope,
        tiers: data.scope === "tier" ? data.tiers : undefined,
        orgIds: data.scope === "org" ? data.orgIds : undefined,
        percentage: data.scope === "percentage" ? data.percentage : undefined,
      });
      setEditingFlag(null);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update flag");
    }
  };

  const handleToggle = async (id: string) => {
    try {
      await toggleFlag({ id });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to toggle flag");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await removeFlag({ id });
      setDeleteConfirm(null);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to delete flag");
    }
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const scopeLabel = (flag: any) => {
    switch (flag.scope) {
      case "global":
        return "Global";
      case "tier":
        return `Tier: ${(flag.tiers ?? []).join(", ")}`;
      case "org":
        return `Org: ${(flag.orgIds ?? []).length} org(s)`;
      case "percentage":
        return `${flag.percentage ?? 0}% rollout`;
      default:
        return flag.scope;
    }
  };

  if (showCreate) {
    return (
      <div>
        <h1 className="text-2xl font-bold">Create Feature Flag</h1>
        <div className="mt-4">
          <FlagForm
            initial={EMPTY_FORM}
            onSubmit={handleCreate}
            onCancel={() => setShowCreate(false)}
            isEdit={false}
          />
        </div>
      </div>
    );
  }

  if (editingFlag) {
    return (
      <div>
        <h1 className="text-2xl font-bold">
          Edit Flag: {editingFlag.name}
        </h1>
        <div className="mt-4">
          <FlagForm
            initial={{
              name: editingFlag.name,
              description: editingFlag.description ?? "",
              isEnabled: editingFlag.isEnabled,
              scope: editingFlag.scope,
              tiers: editingFlag.tiers ?? [],
              orgIds: editingFlag.orgIds ?? [],
              percentage: editingFlag.percentage ?? 0,
            }}
            onSubmit={handleUpdate}
            onCancel={() => setEditingFlag(null)}
            isEdit={true}
          />
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Feature Flags</h1>
          <p className="mt-1 text-muted-foreground">
            Manage feature flags for the platform
          </p>
        </div>
        <Button onClick={() => setShowCreate(true)}>Create Flag</Button>
      </div>

      {/* Flags Table */}
      <div className="mt-4 overflow-x-auto">
        <Table className="w-full text-sm">
          <TableHeader>
            <TableRow className="border-b text-left">
              <TableHead className="px-3 py-2">Name</TableHead>
              <TableHead className="px-3 py-2">Description</TableHead>
              <TableHead className="px-3 py-2">Scope</TableHead>
              <TableHead className="px-3 py-2">Enabled</TableHead>
              <TableHead className="px-3 py-2">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            {flags?.map((flag: any) => (
              <TableRow key={flag._id} className="border-b hover:bg-muted/40">
                <TableCell className="px-3 py-2 font-medium font-mono text-sm">
                  {flag.name}
                </TableCell>
                <TableCell className="px-3 py-2 text-muted-foreground max-w-xs truncate">
                  {flag.description || "—"}
                </TableCell>
                <TableCell className="px-3 py-2">{scopeLabel(flag)}</TableCell>
                <TableCell className="px-3 py-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleToggle(flag._id)}
                    title={flag.isEnabled ? "Click to disable" : "Click to enable"}
                    className="p-0 h-auto"
                  >
                    <span
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        flag.isEnabled ? "bg-green-500" : "bg-gray-300"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                          flag.isEnabled ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </span>
                  </Button>
                </TableCell>
                <TableCell className="px-3 py-2">
                  <div className="flex gap-2">
                    <Button
                      variant="link"
                      size="sm"
                      onClick={() => setEditingFlag(flag)}
                      className="text-blue-600"
                    >
                      Edit
                    </Button>
                    {deleteConfirm === flag._id ? (
                      <span className="flex items-center gap-1">
                        <Button
                          variant="link"
                          size="sm"
                          onClick={() => handleDelete(flag._id)}
                          className="text-red-600 font-medium"
                        >
                          Confirm
                        </Button>
                        <Button
                          variant="link"
                          size="sm"
                          onClick={() => setDeleteConfirm(null)}
                          className="text-muted-foreground"
                        >
                          Cancel
                        </Button>
                      </span>
                    ) : (
                      <Button
                        variant="link"
                        size="sm"
                        onClick={() => setDeleteConfirm(flag._id)}
                        className="text-red-600"
                      >
                        Delete
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {flags !== undefined && flags.length === 0 && (
          <p className="py-8 text-center text-muted-foreground">
            No feature flags yet. Create one to get started.
          </p>
        )}
        {flags === undefined && (
          <p className="py-8 text-center text-muted-foreground">Loading...</p>
        )}
      </div>
    </div>
  );
}

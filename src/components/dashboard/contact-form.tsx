"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api as _api } from "../../../convex/_generated/api";
import { Id } from "../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { TagBadge } from "@/components/shared/tag-badge";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type Source = "website" | "openHouse" | "referral" | "socialMedia" | "manual" | "other";

interface Address {
  street: string;
  city: string;
  state: string;
  zip: string;
}

const EMPTY_ADDRESS: Address = { street: "", city: "", state: "", zip: "" };

const SOURCES: { value: Source; label: string }[] = [
  { value: "website", label: "Website" },
  { value: "openHouse", label: "Open House" },
  { value: "referral", label: "Referral" },
  { value: "socialMedia", label: "Social Media" },
  { value: "manual", label: "Manual" },
  { value: "other", label: "Other" },
];

interface ContactFormProps {
  contact?: {
    _id: Id<"contacts">;
    primaryName: string;
    spouseName?: string;
    primaryPhone?: string;
    spousePhone?: string;
    primaryEmail?: string;
    spouseEmail?: string;
    mailingAddress?: Address;
    secondaryAddress?: Address;
    source?: Source;
    tags?: string[];
    notes?: string;
  };
  onSave?: () => void;
  onCancel?: () => void;
}

export function ContactForm({ contact, onSave, onCancel }: ContactFormProps) {
  const createContact = useMutation(api.contacts.create);
  const updateContact = useMutation(api.contacts.update);

  const [primaryName, setPrimaryName] = useState(contact?.primaryName ?? "");
  const [spouseName, setSpouseName] = useState(contact?.spouseName ?? "");
  const [primaryPhone, setPrimaryPhone] = useState(contact?.primaryPhone ?? "");
  const [spousePhone, setSpousePhone] = useState(contact?.spousePhone ?? "");
  const [primaryEmail, setPrimaryEmail] = useState(contact?.primaryEmail ?? "");
  const [spouseEmail, setSpouseEmail] = useState(contact?.spouseEmail ?? "");
  const [mailingAddress, setMailingAddress] = useState<Address>(
    contact?.mailingAddress ?? { ...EMPTY_ADDRESS }
  );
  const [secondaryAddress, setSecondaryAddress] = useState<Address>(
    contact?.secondaryAddress ?? { ...EMPTY_ADDRESS }
  );
  const [source, setSource] = useState<Source | "">(contact?.source ?? "");
  const [tags, setTags] = useState<string[]>(contact?.tags ?? []);
  const [newTag, setNewTag] = useState("");
  const [notes, setNotes] = useState(contact?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAddTag = () => {
    const tag = newTag.trim();
    if (tag && !tags.includes(tag)) {
      setTags([...tags, tag]);
    }
    setNewTag("");
  };

  const handleRemoveTag = (tag: string) => {
    setTags(tags.filter((t) => t !== tag));
  };

  const isValidEmail = (email: string) =>
    !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  const hasAddressContent = (addr: Address) =>
    addr.street || addr.city || addr.state || addr.zip;

  const handleSave = async () => {
    if (!primaryName.trim()) {
      setError("Primary name is required");
      return;
    }
    if (!isValidEmail(primaryEmail)) {
      setError("Invalid email format");
      return;
    }
    if (!isValidEmail(spouseEmail)) {
      setError("Invalid spouse email format");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const data = {
        primaryName: primaryName.trim(),
        spouseName: spouseName.trim() || undefined,
        primaryPhone: primaryPhone.trim() || undefined,
        spousePhone: spousePhone.trim() || undefined,
        primaryEmail: primaryEmail.trim() || undefined,
        spouseEmail: spouseEmail.trim() || undefined,
        mailingAddress: hasAddressContent(mailingAddress)
          ? mailingAddress
          : undefined,
        secondaryAddress: hasAddressContent(secondaryAddress)
          ? secondaryAddress
          : undefined,
        source: (source || undefined) as Source | undefined,
        tags: tags.length > 0 ? tags : undefined,
        notes: notes.trim() || undefined,
      };

      if (contact) {
        await updateContact({ id: contact._id, ...data });
      } else {
        await createContact(data);
      }
      onSave?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const AddressFields = ({
    label,
    value,
    onChange,
  }: {
    label: string;
    value: Address;
    onChange: (addr: Address) => void;
  }) => (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{label}</legend>
      <input
        type="text"
        value={value.street}
        onChange={(e) => onChange({ ...value, street: e.target.value })}
        className="w-full rounded-md border px-3 py-2 text-sm"
        placeholder="Street"
      />
      <div className="grid grid-cols-3 gap-2">
        <input
          type="text"
          value={value.city}
          onChange={(e) => onChange({ ...value, city: e.target.value })}
          className="rounded-md border px-3 py-2 text-sm"
          placeholder="City"
        />
        <input
          type="text"
          value={value.state}
          onChange={(e) => onChange({ ...value, state: e.target.value })}
          className="rounded-md border px-3 py-2 text-sm"
          placeholder="State"
        />
        <input
          type="text"
          value={value.zip}
          onChange={(e) => onChange({ ...value, zip: e.target.value })}
          className="rounded-md border px-3 py-2 text-sm"
          placeholder="ZIP"
        />
      </div>
    </fieldset>
  );

  return (
    <div className="space-y-6">
      {error && (
        <p className="rounded bg-red-50 p-3 text-sm text-red-600">{error}</p>
      )}

      {/* Names */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="text-sm font-medium">
            Primary Name <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={primaryName}
            onChange={(e) => setPrimaryName(e.target.value)}
            className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
            required
          />
        </div>
        <div>
          <label className="text-sm font-medium">Spouse Name</label>
          <input
            type="text"
            value={spouseName}
            onChange={(e) => setSpouseName(e.target.value)}
            className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
          />
        </div>
      </div>

      {/* Phone */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="text-sm font-medium">Primary Phone</label>
          <input
            type="tel"
            value={primaryPhone}
            onChange={(e) => setPrimaryPhone(e.target.value)}
            className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="text-sm font-medium">Spouse Phone</label>
          <input
            type="tel"
            value={spousePhone}
            onChange={(e) => setSpousePhone(e.target.value)}
            className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
          />
        </div>
      </div>

      {/* Email */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="text-sm font-medium">Primary Email</label>
          <input
            type="email"
            value={primaryEmail}
            onChange={(e) => setPrimaryEmail(e.target.value)}
            className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="text-sm font-medium">Spouse Email</label>
          <input
            type="email"
            value={spouseEmail}
            onChange={(e) => setSpouseEmail(e.target.value)}
            className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
          />
        </div>
      </div>

      {/* Addresses */}
      <AddressFields
        label="Mailing Address"
        value={mailingAddress}
        onChange={setMailingAddress}
      />
      <AddressFields
        label="Secondary Address"
        value={secondaryAddress}
        onChange={setSecondaryAddress}
      />

      {/* Source */}
      <div>
        <label className="text-sm font-medium">Source</label>
        <select
          value={source}
          onChange={(e) => setSource(e.target.value as Source)}
          className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
        >
          <option value="">Select source...</option>
          {SOURCES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {/* Tags */}
      <div>
        <label className="text-sm font-medium">Tags</label>
        <div className="mt-1 flex flex-wrap gap-1">
          {tags.map((tag) => (
            <button
              key={tag}
              onClick={() => handleRemoveTag(tag)}
              className="group"
              title="Click to remove"
            >
              <TagBadge name={tag} />
            </button>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <input
            type="text"
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddTag();
              }
            }}
            className="flex-1 rounded-md border px-3 py-2 text-sm"
            placeholder="Add tag..."
          />
          <Button size="sm" variant="outline" onClick={handleAddTag}>
            Add
          </Button>
        </div>
      </div>

      {/* Notes */}
      <div>
        <label className="text-sm font-medium">Notes</label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
          rows={3}
        />
      </div>

      {/* Actions */}
      <div className="flex gap-2">
        <Button onClick={handleSave} disabled={saving}>
          {saving ? "Saving..." : contact ? "Update Contact" : "Create Contact"}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}

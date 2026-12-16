"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import { type Id } from "../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { TagBadge } from "@/components/shared/tag-badge";
import { TAG_LIMITS, TAG_SEPARATE_HINT, knownSpellings, tagLimitProblem, tagSuggestions, tagsFromText, withTags } from "../../../convex/lib/tagText";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { serverRefusal } from "@/lib/server-message";
import { HOUSEHOLD_MORE_MAX } from "../../../convex/lib/household";
import { cleanPersonEmail, cleanPersonPhone } from "../../../convex/lib/deals";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";

type Source =
  | "website"
  | "openHouse"
  | "referral"
  | "socialMedia"
  | "manual"
  | "other";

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
  { value: "manual", label: "I already knew them" },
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
    /** Household members after the first (lib/household). */
    moreHousehold?: { name: string; phone?: string; email?: string }[];
    mailingAddress?: Address;
    secondaryAddress?: Address;
    source?: Source;
    tags?: string[];
    notes?: string;
  };
  onSave?: (savedId?: Id<"contacts">) => void;
  onCancel?: () => void;
}

function AddressFields({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Address;
  onChange: (address: Address) => void;
}) {
  // Each box has a visible name above it: grey words inside a box were read as a saved value.
  const id = useId();
  return (
    <fieldset className="space-y-2.5">
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <div>
        <Label htmlFor={`${id}-street`}>Street</Label>
        <Input
          type="text"
          id={`${id}-street`}
          aria-label={`${label} street`}
          className="mt-1.5"
          value={value.street}
          onChange={(e) => onChange({ ...value, street: e.target.value })}
        />
      </div>
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <Label htmlFor={`${id}-city`}>City</Label>
          <Input
            type="text"
            id={`${id}-city`}
            aria-label={`${label} city`}
            className="mt-1.5"
            value={value.city}
            onChange={(e) => onChange({ ...value, city: e.target.value })}
          />
        </div>
        <div>
          <Label htmlFor={`${id}-state`}>State</Label>
          <Input
            type="text"
            id={`${id}-state`}
            aria-label={`${label} state`}
            className="mt-1.5"
            value={value.state}
            onChange={(e) => onChange({ ...value, state: e.target.value })}
          />
        </div>
        <div>
          <Label htmlFor={`${id}-zip`}>ZIP</Label>
          <Input
            type="text"
            id={`${id}-zip`}
            aria-label={`${label} zip`}
            className="mt-1.5"
            value={value.zip}
            onChange={(e) => onChange({ ...value, zip: e.target.value })}
          />
        </div>
      </div>
    </fieldset>
  );
}

/** `key` stays with the person, so Remove on one never moves another's boxes or focus. */
type MoreMember = { key: number; name: string; phone: string; email: string };

/**
 * What is wrong with a further member, said with their number, before anything is sent; "" when nothing is. The
 * phone and email are checked as the server checks them (a deal's people), in the same words.
 */
function memberProblem(member: MoreMember, number: number): string {
  const filled = member.name.trim() || member.phone.trim() || member.email.trim();
  if (!filled) return "";
  if (!member.name.trim()) return `Enter a name for household member ${number}.`;
  for (const check of [() => cleanPersonPhone(member.phone), () => cleanPersonEmail(member.email)]) {
    try {
      check();
    } catch (refusal) {
      const words = refusal instanceof Error && "data" in refusal ? String((refusal as { data: unknown }).data) : "";
      return `Household member ${number}: ${words}`;
    }
  }
  return "";
}

/** One further household member's boxes: a name, a phone and an email, each with its own label, and Remove. */
function MoreMemberFields({
  number,
  value,
  onChange,
  onRemove,
  focus,
}: {
  number: number;
  value: MoreMember;
  onChange: (member: MoreMember) => void;
  onRemove: () => void;
  focus: boolean;
}) {
  const id = useId();
  const label = `Household member ${number}`;
  return (
    <fieldset className="space-y-2.5 rounded-lg border border-border p-4">
      <legend className="px-1 text-sm font-medium">{label}</legend>
      <div className="grid grid-cols-1 gap-x-5 gap-y-2.5 sm:grid-cols-3">
        <div>
          <Label htmlFor={`${id}-name`}>{label} name</Label>
          <Input
            type="text"
            id={`${id}-name`}
            className="mt-1.5"
            autoFocus={focus}
            value={value.name}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
          />
        </div>
        <div>
          <Label htmlFor={`${id}-phone`}>{label} phone</Label>
          <Input
            type="tel"
            id={`${id}-phone`}
            className="mt-1.5"
            value={value.phone}
            onChange={(e) => onChange({ ...value, phone: e.target.value })}
          />
        </div>
        <div>
          <Label htmlFor={`${id}-email`}>{label} email</Label>
          <Input
            type="email"
            id={`${id}-email`}
            className="mt-1.5"
            value={value.email}
            onChange={(e) => onChange({ ...value, email: e.target.value })}
          />
        </div>
      </div>
      <Button
        type="button"
        variant="link"
        className="h-auto min-h-9 p-0 decoration-gold/60"
        aria-label={`Remove household member ${number}`}
        onClick={onRemove}
      >
        Remove
      </Button>
    </fieldset>
  );
}

export function ContactForm({ contact, onSave, onCancel }: ContactFormProps) {
  const createContact = useMutation(api.contacts.create);
  const updateContact = useMutation(api.contacts.update);

  const [initialContact] = useState(contact);
  const [primaryName, setPrimaryName] = useState(contact?.primaryName ?? "");
  const [spouseName, setSpouseName] = useState(contact?.spouseName ?? "");
  const [primaryPhone, setPrimaryPhone] = useState(contact?.primaryPhone ?? "");
  const [spousePhone, setSpousePhone] = useState(contact?.spousePhone ?? "");
  const [primaryEmail, setPrimaryEmail] = useState(contact?.primaryEmail ?? "");
  const [spouseEmail, setSpouseEmail] = useState(contact?.spouseEmail ?? "");
  const [mailingAddress, setMailingAddress] = useState<Address>(
    contact?.mailingAddress ?? { ...EMPTY_ADDRESS },
  );
  const [secondaryAddress, setSecondaryAddress] = useState<Address>(
    contact?.secondaryAddress ?? { ...EMPTY_ADDRESS },
  );
  const [source, setSource] = useState<Source | "none">(
    contact?.source ?? "none",
  );
  const [tags, setTags] = useState<string[]>(contact?.tags ?? []);
  const [newTag, setNewTag] = useState("");
  // The workspace's own tags: suggested in the box, and the spelling a typed tag is saved in (E-f3).
  const tagList = useAuthedQuery(api.tags.list) as { tags: { name: string; count: number }[] } | undefined;
  const known = knownSpellings(tagList?.tags ?? []);
  const [notes, setNotes] = useState(contact?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A new contact starts with the few fields most people fill in. The rest is
  // one click away, and always open when it already holds something.
  const [showHousehold, setShowHousehold] = useState(
    Boolean(contact?.spouseName || contact?.spousePhone || contact?.spouseEmail || contact?.moreHousehold?.length),
  );
  // Household members after the first. Sent only once they are touched, so an edit of anything else sends as before.
  const [more, setMore] = useState<MoreMember[]>(() =>
    (contact?.moreHousehold ?? []).map((member, at) => ({ key: at, name: member.name, phone: member.phone ?? "", email: member.email ?? "" })),
  );
  const nextKey = useRef(contact?.moreHousehold?.length ?? 0);
  // After a Remove the reader goes to Add (there is always one then: fewer than the most), never to the page.
  const addButton = useRef<HTMLButtonElement>(null);
  const [removed, setRemoved] = useState(0);
  useEffect(() => {
    if (removed > 0) addButton.current?.focus();
  }, [removed]);
  const [moreTouched, setMoreTouched] = useState(false);
  // The member just added is where the reader goes.
  const [addedAt, setAddedAt] = useState<number | null>(null);
  const changeMore = (next: MoreMember[]) => {
    setMore(next);
    setMoreTouched(true);
  };
  const [showSecondAddress, setShowSecondAddress] = useState(
    Boolean(contact?.secondaryAddress),
  );

  // "Buyer, Past Client" adds two tags; one already given (capitals aside) is not added again. The contact's own
  // tags stay exactly as stored. What is wrong with the box (only commas, or over the caps) is said under it.
  const typedTags = tagsFromText(newTag);
  const tagProblem = newTag.trim() && typedTags.length === 0 ? TAG_LIMITS.noTag : tagLimitProblem(tags, withTags(tags, newTag, known));
  const handleAddTag = () => {
    if (typedTags.length === 0 || tagProblem) return;
    setTags(withTags(tags, newTag, known));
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
      setError("Enter a name to save this contact.");
      return;
    }
    if (!isValidEmail(primaryEmail)) {
      setError("That email address does not look right. Check it and try again.");
      return;
    }
    if (!isValidEmail(spouseEmail)) {
      setError("The household member\u2019s email does not look right. Check it and try again.");
      return;
    }
    // A further member with no name, or a phone or email that is not one: said with their number, nothing sent.
    const memberWrong = more.map((member, index) => memberProblem(member, index + 2)).find(Boolean);
    if (memberWrong) {
      setError(memberWrong);
      return;
    }
    // Over the caps: said before anything is sent (the server checks the same).
    const capProblem = tagLimitProblem(contact?.tags ?? [], withTags(tags, newTag, known));
    if (capProblem) {
      setError(capProblem);
      return;
    }

    setSaving(true);
    setError(null);

    // Tags typed but not yet added still count, split on commas like the rest.
    const allTags = withTags(tags, newTag, known);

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
        source: (source !== "none" ? source : undefined) as Source | undefined,
        tags: allTags,
        notes: notes.trim() || undefined,
      };
      // Further members, trimmed; one with every box empty is left out. The server checks the rest and says what.
      const moreHousehold = more
        .map((member) => ({ name: member.name.trim(), phone: member.phone.trim(), email: member.email.trim() }))
        .filter((member) => member.name || member.phone || member.email)
        .map(({ name, phone, email }) => ({ name, ...(phone ? { phone } : {}), ...(email ? { email } : {}) }));
      const household = contact ? (moreTouched ? { moreHousehold } : {}) : moreHousehold.length > 0 ? { moreHousehold } : {};

      if (contact) {
        const optionalFields = [
          "spouseName",
          "primaryPhone",
          "spousePhone",
          "primaryEmail",
          "spouseEmail",
          "mailingAddress",
          "secondaryAddress",
          "source",
          "notes",
        ] as const;
        const clearFields = optionalFields.filter(
          (field) => data[field] === undefined && initialContact?.[field] !== undefined,
        );
        await updateContact({
          id: contact._id,
          ...data,
          ...household,
          ...(clearFields.length ? { clearFields } : {}),
        });
        toast.success(`${data.primaryName} updated`);
        onSave?.(contact._id);
        return;
      }
      const savedId = await createContact({ ...data, ...household });
      toast.success(`${data.primaryName} added to your contacts`);
      onSave?.(savedId as Id<"contacts">);
    } catch (cause) {
      // What the server refused, in its words (a household member's name, say); anything else, the sentence.
      setError(serverRefusal(cause, "The contact could not be saved. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Names */}
      <div className="grid grid-cols-1 gap-x-5 gap-y-5 sm:grid-cols-2">
        <div>
          <Label htmlFor="contact-primary-name">
            Primary Name <span className="text-destructive">*</span>
          </Label>
          <Input
            type="text"
            id="contact-primary-name"
            value={primaryName}
            onChange={(e) => setPrimaryName(e.target.value)}
            className="mt-1.5"
            aria-describedby="contact-primary-name-hint"
            required
          />
          <p id="contact-primary-name-hint" className="mt-1.5 text-xs text-muted-foreground">For example: Pat Quinn</p>
        </div>
        <div className={showHousehold ? "" : "hidden"}>
          <Label htmlFor="contact-household-name">Household member name</Label>
          <Input
            type="text"
            id="contact-household-name"
            value={spouseName}
            onChange={(e) => setSpouseName(e.target.value)}
            className="mt-1.5"
          />
        </div>
      </div>

      {/* Phone */}
      <div className="grid grid-cols-1 gap-x-5 gap-y-5 sm:grid-cols-2">
        <div>
          <Label htmlFor="contact-primary-phone">Primary Phone</Label>
          <Input
            type="tel"
            id="contact-primary-phone"
            value={primaryPhone}
            onChange={(e) => setPrimaryPhone(e.target.value)}
            className="mt-1.5"
            aria-describedby="contact-primary-phone-hint"
          />
          <p id="contact-primary-phone-hint" className="mt-1.5 text-xs text-muted-foreground">For example: (239) 555-0110</p>
        </div>
        <div className={showHousehold ? "" : "hidden"}>
          <Label htmlFor="contact-household-phone">
            Household member phone
          </Label>
          <Input
            type="tel"
            id="contact-household-phone"
            value={spousePhone}
            onChange={(e) => setSpousePhone(e.target.value)}
            className="mt-1.5"
          />
        </div>
      </div>

      {/* Email */}
      <div className="grid grid-cols-1 gap-x-5 gap-y-5 sm:grid-cols-2">
        <div>
          <Label htmlFor="contact-primary-email">Primary Email</Label>
          <Input
            type="email"
            id="contact-primary-email"
            value={primaryEmail}
            onChange={(e) => setPrimaryEmail(e.target.value)}
            className="mt-1.5"
            aria-describedby="contact-primary-email-hint"
          />
          <p id="contact-primary-email-hint" className="mt-1.5 text-xs text-muted-foreground">For example: name@example.com</p>
        </div>
        <div className={showHousehold ? "" : "hidden"}>
          <Label htmlFor="contact-household-email">
            Household member email
          </Label>
          <Input
            type="email"
            id="contact-household-email"
            value={spouseEmail}
            onChange={(e) => setSpouseEmail(e.target.value)}
            className="mt-1.5"
          />
        </div>
      </div>
      {/* Editing a contact is where people first look to stop emails; point them to the place it is recorded. */}
      {contact ? (
        <p className="text-sm leading-6 text-muted-foreground">
          To stop marketing emails, use Marketing emails on the contact&apos;s page.
        </p>
      ) : null}

      {!showHousehold && (
        <Button
          type="button"
          variant="link"
          className="h-auto min-h-9 justify-start whitespace-normal p-0 text-left decoration-gold/60"
          onClick={() => setShowHousehold(true)}
        >
          + Add a spouse or household member
        </Button>
      )}

      {showHousehold && (
        <div data-household-more className="space-y-4">
          {more.map((member, index) => (
            <MoreMemberFields
              key={member.key}
              number={index + 2}
              value={member}
              focus={addedAt === member.key}
              onChange={(next) => changeMore(more.map((one, at) => (at === index ? next : one)))}
              onRemove={() => {
                setAddedAt(null);
                changeMore(more.filter((_, at) => at !== index));
                setRemoved((count) => count + 1);
              }}
            />
          ))}
          {more.length < HOUSEHOLD_MORE_MAX ? (
            <Button
              ref={addButton}
              type="button"
              variant="link"
              className="h-auto min-h-9 justify-start whitespace-normal p-0 text-left decoration-gold/60"
              aria-describedby="contact-household-more-hint"
              onClick={() => {
                const key = nextKey.current++;
                setAddedAt(key);
                changeMore([...more, { key, name: "", phone: "", email: "" }]);
              }}
            >
              Add another household member
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">That is the most a contact holds: {HOUSEHOLD_MORE_MAX} more household members.</p>
          )}
          <p id="contact-household-more-hint" className="text-sm leading-6 text-muted-foreground">
            Only the first household member can be sent a text or a copy of an email. Anyone you add here is kept as contact details.
          </p>
        </div>
      )}

      {/* Addresses */}
      <div aria-hidden="true" className="border-t" />
      <AddressFields
        label="Mailing Address"
        value={mailingAddress}
        onChange={setMailingAddress}
      />
      {showSecondAddress ? (
        <AddressFields
          label="Secondary Address"
          value={secondaryAddress}
          onChange={setSecondaryAddress}
        />
      ) : (
        <Button
          type="button"
          variant="link"
          className="h-auto min-h-9 justify-start whitespace-normal p-0 text-left decoration-gold/60"
          onClick={() => setShowSecondAddress(true)}
        >
          + Add a second address
        </Button>
      )}

      {/* Source */}
      <div aria-hidden="true" className="border-t" />
      <div>
        <Label id="contact-source-label">How you met (optional)</Label>
        <Select
          items={[{ value: "none", label: "Choose one" }, ...SOURCES]}
          value={source}
          onValueChange={(v) => v !== null && setSource(v as Source | "none")}
        >
          <SelectTrigger
            aria-labelledby="contact-source-label"
            className="mt-1.5 w-full sm:max-w-sm"
          >
            <SelectValue placeholder="Choose one" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Choose one</SelectItem>
            {SOURCES.map((s) => (
              <SelectItem key={s.value} value={s.value}>
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Tags */}
      <div>
        <Label htmlFor="contact-new-tag">Tags</Label>
        <div className="mt-1.5 flex flex-wrap gap-1.5 empty:hidden">
          {tags.map((tag) => (
            <Tooltip key={tag}>
              <TooltipTrigger>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleRemoveTag(tag)}
                  className="group h-auto min-h-0 p-0"
                >
                  <TagBadge name={tag} />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Click to remove</TooltipContent>
            </Tooltip>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <Input
            type="text"
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddTag();
              }
            }}
            id="contact-new-tag"
            list="contact-new-tag-suggestions"
            autoComplete="off"
            className="flex-1"
            aria-describedby={tagProblem ? "contact-new-tag-hint contact-new-tag-problem" : "contact-new-tag-hint"}
          />
          <datalist id="contact-new-tag-suggestions">
            {tagSuggestions(tagList?.tags ?? [], tags).map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <Button size="sm" variant="outline" onClick={handleAddTag} disabled={typedTags.length === 0 || Boolean(tagProblem)}>
            Add
          </Button>
        </div>
        <p id="contact-new-tag-hint" className="mt-1.5 text-xs text-muted-foreground">
          {TAG_SEPARATE_HINT} For example: Buyer, Past Client
        </p>
        {/* Under the hint, as on the contact's page. */}
        {tagProblem ? (
          <p id="contact-new-tag-problem" className="mt-1.5 text-sm text-destructive">
            {tagProblem}
          </p>
        ) : null}
      </div>

      {/* Notes */}
      <div>
        <Label htmlFor="contact-notes">Notes</Label>
        <Textarea
          id="contact-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="mt-1.5 w-full"
          rows={3}
        />
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-error-container px-4 py-3 text-sm text-error">
          {error}
        </p>
      )}

      {/* Actions */}
      <div className="flex flex-wrap gap-2 border-t pt-6">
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

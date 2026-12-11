"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useOrganization, useUser } from "@clerk/nextjs";
import { useMutation } from "convex/react";
import { UserPlus } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  ACCESS_CHOICES,
  INVITE_DAYS,
  OWNER_LABEL,
  OWNER_MEANS,
  TEAM_INVITES_MAX,
  TEAM_WORDS,
  accessLabel,
  accessOf,
  cannotBeCancelled,
  clerkRoleFor,
  inviteEnds,
  inviteOver,
  isTeamEmail,
  signInProblem,
  teamEmail,
  teamFull,
  type Access,
  type TeamMember,
} from "../../../convex/lib/team";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { OtherWorkspaces } from "@/components/dashboard/other-workspaces";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { serverMessage } from "@/lib/server-message";

const CARD = "rounded-xl bg-card shadow-soft ring-1 ring-foreground/[0.07]";
const CHOICE =
  "flex cursor-pointer items-start gap-3 rounded-lg border border-input bg-paper p-4 text-sm transition-colors hover:border-gold/60 has-[:checked]:border-gold has-[:checked]:bg-gold-wash/60 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/40";
const nameOf = (person: { name: string }) => person.name.trim() || "Someone with no name yet";
const day = (at: number) => new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const initials = (name: string) => name.split(/\s+/).map((word) => word[0]).join("").slice(0, 2).toUpperCase();

/** Keep reading a paged list from the sign-in service until all of it is here. */
function useEveryPage(list: { hasNextPage: boolean; isFetching: boolean; isError: boolean; fetchNext?: () => void } | null | undefined) {
  const more = Boolean(list?.hasNextPage && !list.isFetching && !list.isError);
  const next = list?.fetchNext;
  useEffect(() => {
    if (more) next?.();
  }, [more, next]);
}

/** The three things a person can be allowed to do, each with what it means. */
function AccessChoices({ name, value, onChange }: { name: string; value: Access | null; onChange: (access: Access) => void }) {
  return (
    <fieldset>
      <legend className="text-sm font-medium">What they can do</legend>
      <div className="mt-2 grid gap-2.5">
        {ACCESS_CHOICES.map((choice) => (
          <label key={choice.access} className={CHOICE}>
            <input
              type="radio"
              name={name}
              className="mt-1 accent-primary"
              checked={value === choice.access}
              onChange={() => onChange(choice.access)}
              aria-describedby={`${name}-${choice.access}`}
            />
            <span>
              <span className="font-medium">{choice.label}</span>
              <span id={`${name}-${choice.access}`} className="mt-1 block text-xs leading-5 text-muted-foreground">
                {choice.means}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Settings, Team: who is in the workspace and what each may do. The sign-in service (Clerk) holds the memberships and
 * sends the invitations; it knows only admins and members, so what a member may do is kept on our side (lib/team).
 */
export function TeamSettings() {
  const { user } = useUser();
  const people = useAuthedQuery(api.users.list, {}) as TeamMember[] | undefined;
  const me = people?.find((person) => person.clerkUserId === user?.id);
  const manages = me?.role === "owner" || me?.role === "admin";
  const choices = useAuthedQuery(api.users.invites, manages ? {} : "skip") as Array<{ email: string; access: Access }> | null | undefined;
  const { organization, invitations, memberships } = useOrganization({
    invitations: manages ? { infinite: true, pageSize: 50, status: ["pending", "expired"] } : undefined,
    memberships: manages ? { infinite: true, pageSize: 50 } : undefined,
  });
  useEveryPage(invitations);
  useEveryPage(memberships);

  const keepInvite = useMutation(api.users.keepInvite);
  const forgetInvite = useMutation(api.users.forgetInvite);
  const setAccess = useMutation(api.users.setAccess);

  const [inviting, setInviting] = useState(false);
  const [changing, setChanging] = useState<TeamMember | null>(null);
  const [removing, setRemoving] = useState<TeamMember | null>(null);
  // Removed here, until the sign-in service's message takes them off the list.
  const [removed, setRemoved] = useState<Pick<TeamMember, "_id" | "clerkUserId">[]>([]);

  // Someone joined or left: the sign-in service's own lists are read again.
  const ids = people?.map((person) => person._id).join(" ");
  const seen = useRef(ids);
  const refresh = () => Promise.all([invitations?.revalidate?.(), memberships?.revalidate?.()]);
  const refreshNow = useRef(refresh);
  useEffect(() => {
    refreshNow.current = refresh;
  });
  useEffect(() => {
    if (ids === undefined || seen.current === ids) return;
    const first = seen.current === undefined;
    seen.current = ids;
    if (!first) void refreshNow.current();
  }, [ids]);

  if (people === undefined) return <p role="status" className="text-sm text-muted-foreground">Loading your team…</p>;

  const most = organization?.maxAllowedMemberships ?? 0;
  const full = most > 0 && (organization?.membersCount ?? 0) >= most;
  const choiceFor = (email: string) => choices?.find((one) => one.email === teamEmail(email))?.access;
  // The sign-in service keeps an invitation that ran out for good, and may refuse to cancel it. So one is listed only
  // while what was chosen for it is kept on our side, and only when no later invitation went to the same address.
  const all = invitations?.data ?? [];
  const open = all.filter((one) => one.status !== "expired");
  const listed = all.filter(
    (one) =>
      one.status !== "expired" ||
      (choiceFor(one.emailAddress) !== undefined &&
        !all.some(
          (other) =>
            other.id !== one.id &&
            teamEmail(other.emailAddress) === teamEmail(one.emailAddress) &&
            (other.status !== "expired" || new Date(other.createdAt) > new Date(one.createdAt)),
        )),
  );
  const joining =
    memberships && !memberships.isFetching
      ? (memberships.data ?? []).filter((one) => {
          const id = one.publicUserData?.userId;
          return id && ![...people, ...removed].some((person) => person.clerkUserId === id);
        })
      : [];

  /** Send one invitation: what was chosen is kept first, and forgotten again if nothing was sent. */
  async function send(email: string, access: Access): Promise<string | null> {
    if (!organization) return TEAM_WORDS.inviteFailed;
    try {
      await keepInvite({ email, access });
    } catch (error) {
      return serverMessage(error, TEAM_WORDS.inviteFailed);
    }
    try {
      await organization.inviteMember({ emailAddress: email, role: clerkRoleFor(access) });
    } catch (error) {
      await forgetInvite({ email }).catch(() => undefined);
      return signInProblem(error, TEAM_WORDS.inviteFailed, most);
    }
    await invitations?.revalidate?.();
    return null;
  }

  async function change(person: TeamMember, access: Access): Promise<string | null> {
    const before = accessOf(person.role);
    if ((access === "admin") !== (before === "admin")) {
      // Not loaded: nothing is changed on our side either, or the sign-in service's next message would undo it.
      if (!organization) return TEAM_WORDS.changeFailed;
      // The sign-in service first: if ours then fails they are left with less access, never more.
      try {
        await organization.updateMember({ userId: person.clerkUserId, role: clerkRoleFor(access) });
      } catch (error) {
        return signInProblem(error, TEAM_WORDS.changeFailed, most);
      }
    }
    if (access === "admin") return null; // Their role follows with the sign-in service's own message.
    try {
      await setAccess({ id: person._id as Id<"users">, access });
    } catch (error) {
      return serverMessage(error, TEAM_WORDS.changeFailed);
    }
    return null;
  }

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h3 className="text-xl">Team</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {people.length === 1 ? "1 person" : `${people.length} people`} in this workspace.
            {manages ? "" : " Only the owner or an admin can invite people or change what they can do."}
          </p>
        </div>
        {manages && !inviting ? (
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <Button onClick={() => setInviting(true)} disabled={full} aria-describedby={full ? "team-full" : undefined}>
              <UserPlus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              Invite someone
            </Button>
            {full ? (
              <p id="team-full" className="max-w-xs text-xs leading-5 text-muted-foreground sm:text-right">{teamFull(most)}</p>
            ) : null}
          </div>
        ) : null}
      </div>

      {manages && inviting ? (
        <InviteForm
          invited={open.map((one) => teamEmail(one.emailAddress))}
          people={people}
          onSend={send}
          onClose={() => setInviting(false)}
        />
      ) : null}

      <ul aria-label="People in this workspace" className={`divide-y divide-border overflow-hidden ${CARD}`}>
        {people.map((person) => {
          const access = accessOf(person.role);
          const mine = person.clerkUserId === user?.id;
          const leaving = removed.some((one) => one._id === person._id);
          const name = nameOf(person);
          return (
            <li key={person._id} className="flex flex-wrap items-center gap-4 px-5 py-4 sm:px-6">
              <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gold-wash font-display text-sm text-gold-deep ring-1 ring-gold/30">
                {person.photo ? (
                  <Image width={40} height={40} unoptimized src={person.photo} alt="" className="h-10 w-10 object-cover" />
                ) : (
                  initials(person.name)
                )}
              </span>
              <div className="min-w-0 flex-1 basis-56">
                <p className="font-medium">
                  {name}
                  {mine ? <span className="ml-2 text-xs font-normal text-muted-foreground">(you)</span> : null}
                </p>
                {person.email ? <p className="break-all text-sm text-muted-foreground">{person.email}</p> : null}
                <p className="mt-1 text-sm">
                  <span className="font-medium">{access ? accessLabel(access) : OWNER_LABEL}</span>
                  <span className="text-muted-foreground"> · Joined {day(person.joinedAt)}</span>
                </p>
                {access ? null : <p className="text-xs leading-5 text-muted-foreground">{OWNER_MEANS}</p>}
                {manages && person.unchosen ? (
                  <p className="mt-1 text-xs font-medium leading-5">
                    Nobody has chosen what they can do yet, so for now they can only look. Choose what they can do.
                  </p>
                ) : null}
              </div>
              {leaving ? (
                <p role="status" className="text-sm text-muted-foreground">Being removed…</p>
              ) : manages && access && !mine ? (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => setChanging(person)} aria-label={`Change access for ${name}`}>
                    Change access
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => setRemoving(person)}
                    aria-label={`Remove ${name}`}
                  >
                    Remove
                  </Button>
                </div>
              ) : null}
            </li>
          );
        })}
        {joining.map((one) => (
          <li key={one.id} className="px-5 py-4 sm:px-6">
            <p className="font-medium">
              {[one.publicUserData?.firstName, one.publicUserData?.lastName].filter(Boolean).join(" ") || "A new person"}
            </p>
            <p role="status" className="text-sm text-muted-foreground">Joined, still being set up. This usually takes less than a minute.</p>
          </li>
        ))}
      </ul>

      {manages ? (
        <Invitations
          list={invitations}
          rows={listed}
          accessFor={(email, clerkRole) => (clerkRole === "org:admin" ? "admin" : choices === undefined ? undefined : (choiceFor(email) ?? null))}
          onAgain={send}
          onForget={async (email) => {
            const forgotten = await forgetInvite({ email }).then(() => true, () => false);
            await invitations?.revalidate?.();
            return forgotten;
          }}
          most={most}
        />
      ) : null}

      <OtherWorkspaces here={organization ?? null} owns={me?.role === "owner"} />

      {changing ? <ChangeAccess key={changing._id} person={changing} onSave={change} onClose={() => setChanging(null)} /> : null}
      {removing ? (
        <RemovePerson
          person={removing}
          onRemove={async () => {
            if (!organization) return TEAM_WORDS.removeFailed;
            try {
              await organization.removeMember(removing.clerkUserId);
            } catch (error) {
              return signInProblem(error, TEAM_WORDS.removeFailed, most);
            }
            setRemoved((list) => [...list, removing]);
            return null;
          }}
          onClose={() => setRemoving(null)}
        />
      ) : null}
    </div>
  );
}

function InviteForm({
  invited,
  people,
  onSend,
  onClose,
}: {
  invited: string[];
  people: TeamMember[];
  onSend: (email: string, access: Access) => Promise<string | null>;
  onClose: () => void;
}) {
  const [email, setEmail] = useState("");
  const [access, setAccess] = useState<Access>("edit");
  const [problem, setProblem] = useState("");
  const [sending, setSending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (sending) return;
    const to = teamEmail(email);
    const wrong = !isTeamEmail(to)
      ? TEAM_WORDS.badEmail
      : people.some((person) => person.email && teamEmail(person.email) === to)
        ? TEAM_WORDS.alreadyHere
        : invited.includes(to)
          ? TEAM_WORDS.invitedAlready
          : invited.length >= TEAM_INVITES_MAX
            ? TEAM_WORDS.tooManyInvites
            : null;
    setProblem(wrong ?? "");
    if (wrong) return;
    setSending(true);
    const refused = await onSend(to, access);
    setSending(false);
    if (refused) {
      setProblem(refused);
      return;
    }
    toast.success(`Invitation sent to ${to}.`);
    onClose();
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate aria-label="Invite someone" className={`space-y-5 p-5 sm:p-6 ${CARD}`}>
      <h4 className="font-display text-lg">Invite someone</h4>
      <div>
        <Label htmlFor="invite-email">Their email address</Label>
        <Input
          id="invite-email"
          type="email"
          autoComplete="off"
          className="mt-1.5 max-w-md"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-describedby="invite-email-help"
          aria-invalid={problem ? true : undefined}
        />
        <p id="invite-email-help" className="mt-1.5 text-xs leading-5 text-muted-foreground">
          For example: ana@example.com. They get an email with a link that works for {INVITE_DAYS} days.{" "}
          {access === "admin"
            ? "If they join with a different address, they are still an admin."
            : "If they join with a different address, they can only look until you choose."}
        </p>
      </div>
      <AccessChoices name="invite-access" value={access} onChange={setAccess} />
      {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={sending}>{sending ? "Sending…" : "Send invitation"}</Button>
        <Button type="button" variant="ghost" disabled={sending} onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}

type InvitationList = ReturnType<typeof useOrganization>["invitations"];
type Invitation = NonNullable<NonNullable<InvitationList>["data"]>[number];

function Invitations({
  list,
  rows,
  accessFor,
  onAgain,
  onForget,
  most,
}: {
  list: InvitationList | undefined;
  rows: Invitation[];
  /** Null: nobody chose. Undefined: what was chosen is not loaded yet. */
  accessFor: (email: string, clerkRole: string) => Access | null | undefined;
  onAgain: (email: string, access: Access) => Promise<string | null>;
  /** Forget what was chosen; whether that worked. */
  onForget: (email: string) => Promise<boolean>;
  most: number;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const over = (one: Invitation) => one.status === "expired" || inviteOver(new Date(one.createdAt).getTime(), now);
  if (list?.isError) {
    return (
      <div className="space-y-3">
        <p role="alert" className="text-sm">The open invitations could not be loaded.</p>
        <Button size="sm" variant="outline" onClick={() => void list.revalidate()}>Try again</Button>
      </div>
    );
  }
  if (rows.length === 0) return null;

  async function act(one: Invitation, again: boolean) {
    const email = one.emailAddress;
    const access = accessFor(email, one.role);
    // Never sent again with less, or more, than was chosen.
    if (busy || (again && access === undefined)) return;
    setBusy(one.id);
    const ended = over(one);
    const notCancelled = ended ? "The invitation could not be removed. Please try again." : "The invitation could not be cancelled. Please try again.";
    try {
      await one.revoke();
    } catch (error) {
      // A link that has run out lets nobody in, so it need not be cancelled, and the sign-in service may refuse to.
      // Only when that service says it has run out: this computer's clock may be wrong, and a link that still works
      // is never passed over as one that does not.
      if (!(one.status === "expired" && cannotBeCancelled(error))) {
        setBusy(null);
        toast.error(signInProblem(error, again ? TEAM_WORDS.inviteFailed : notCancelled, most));
        return;
      }
    }
    if (again) {
      const refused = await onAgain(email, access ?? "look");
      if (refused) {
        await onForget(email);
        toast.error(`${refused} The earlier invitation to ${email} no longer works, so invite them again.`);
      } else toast.success(`Invitation sent to ${email} again. The link in the earlier email no longer works.`);
    } else {
      const forgotten = await onForget(email);
      // One that ran out leaves the list only when what was chosen for it is forgotten.
      if (ended && !forgotten) toast.error(notCancelled);
      else toast.success(ended ? `The invitation to ${email} is removed.` : `The invitation to ${email} is cancelled.`);
    }
    setBusy(null);
  }

  return (
    <section aria-labelledby="invitations" className="space-y-4">
      <h4 id="invitations" className="font-display text-lg">Invitations</h4>
      <ul className={`divide-y divide-border overflow-hidden ${CARD}`}>
        {rows.map((one) => {
          const sent = new Date(one.createdAt).getTime();
          const ended = over(one);
          const access = accessFor(one.emailAddress, one.role);
          return (
            <li key={one.id} className="flex flex-wrap items-center gap-4 px-5 py-4 sm:px-6">
              <div className="min-w-0 flex-1 basis-56">
                <p className="break-all text-sm font-medium">{one.emailAddress}</p>
                <p id={`access-${one.id}`} className="text-sm text-muted-foreground">
                  {access ? accessLabel(access) : access === null ? "Can only look, until you choose" : "Loading what you chose for them…"}
                </p>
                <p className="text-xs leading-5 text-muted-foreground">
                  Sent {day(sent)}. {ended ? "The link has run out, so it no longer works. Send it again." : `The link works until ${day(inviteEnds(sent))}.`}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy !== null || access === undefined}
                  aria-describedby={access === undefined ? `access-${one.id}` : undefined}
                  onClick={() => void act(one, true)}
                  aria-label={`Send again to ${one.emailAddress}`}
                >
                  Send again
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy !== null}
                  onClick={() => void act(one, false)}
                  aria-label={`${ended ? "Remove" : "Cancel"} invitation to ${one.emailAddress}`}
                >
                  {ended ? "Remove invitation" : "Cancel invitation"}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ChangeAccess({
  person,
  onSave,
  onClose,
}: {
  person: TeamMember;
  onSave: (person: TeamMember, access: Access) => Promise<string | null>;
  onClose: () => void;
}) {
  const now = person.unchosen ? null : accessOf(person.role);
  const [access, setAccess] = useState<Access | null>(now);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const same = access === now;
  const name = nameOf(person);

  async function save() {
    if (!access || saving) return;
    setSaving(true);
    setProblem("");
    const refused = await onSave(person, access);
    setSaving(false);
    if (refused) {
      setProblem(refused);
      return;
    }
    toast.success(
      access === "admin" ? `${name} is being made an admin. It shows here within a minute.` : `${name}: ${accessLabel(access).toLowerCase()}.`,
    );
    onClose();
  }

  return (
    <Dialog open onOpenChange={(next) => (next || saving ? undefined : onClose())}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Change access for {name}</DialogTitle>
          <DialogDescription>It takes effect within about a minute.</DialogDescription>
        </DialogHeader>
        <AccessChoices name="change-access" value={access} onChange={setAccess} />
        {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
        {same ? (
          <p id="change-access-same" className="text-xs text-muted-foreground">
            {now ? "This is what they have now. Choose another to change it." : "Choose one to save it."}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={onClose}>Cancel</Button>
          <Button disabled={same || saving} aria-describedby={same ? "change-access-same" : undefined} onClick={() => void save()}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RemovePerson({ person, onRemove, onClose }: { person: TeamMember; onRemove: () => Promise<string | null>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const name = nameOf(person);
  return (
    <AlertDialog open onOpenChange={(next) => (next || busy ? undefined : onClose())}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {name} from this workspace?</AlertDialogTitle>
          <AlertDialogDescription>
            {name} can no longer change anything, and is signed out of this workspace within about a minute. The contacts, houses and
            tasks they added stay.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
        <AlertDialogFooter>
          <AlertDialogCancel variant="outline" disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={busy}
            onClick={(event) => {
              event.preventDefault();
              setBusy(true);
              setProblem("");
              void onRemove().then((refused) => {
                setBusy(false);
                if (refused) setProblem(refused);
                else {
                  toast.success(`${name} is being removed.`);
                  onClose();
                }
              });
            }}
          >
            {busy ? "Removing…" : "Remove"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

"use client";



import Image from "next/image";
import { useEffect, useState } from "react";
import { useOrganization, useUser } from "@clerk/nextjs";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../../convex/_generated/api";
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
  UserPlus,
  Shield,
  Crown,
  User,
  Headphones,
  Mail,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

const TIER_SEAT_LIMITS: Record<string, { included: number; label: string }> = {
  solo: { included: 1, label: "Solo" },
  team: { included: 5, label: "Team" },
  brokerage: { included: 25, label: "Brokerage" },
};

const ROLE_CONFIG: Record<
  string,
  { icon: typeof Crown; label: string; color: string; description: string }
> = {
  owner: {
    icon: Crown,
    label: "Owner",
    color: "text-primary",
    description: "Full access, billing control",
  },
  admin: {
    icon: Shield,
    label: "Admin",
    color: "text-primary",
    description: "Full access, no billing",
  },
  agent: {
    icon: User,
    label: "Agent",
    color: "text-on-surface",
    description: "CRM, transactions, marketing",
  },
  assistant: {
    icon: Headphones,
    label: "Assistant",
    color: "text-on-surface-variant",
    description: "Limited access, task support",
  },
};

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function TeamPage() {
  const { organization, membership } = useOrganization();
  const { user: currentUser } = useUser();
  const org = useAuthedQuery(api.organizations.getCurrent);
  const members = useAuthedQuery(api.users.list);

  const [showInvite, setShowInvite] = useState(false);

  const tier = org?.tier ?? "solo";
  const seatInfo = TIER_SEAT_LIMITS[tier] ?? TIER_SEAT_LIMITS.solo;
  const memberCount = members?.length ?? 0;
  const isOwnerOrAdmin = membership?.role === "org:admin";

  return (
    <div className="space-y-10">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h3 className="font-sans text-2xl font-semibold text-on-surface">
            Team Members
          </h3>
          <p className="mt-1 text-sm text-on-surface-variant">
            {memberCount} of {seatInfo.included} seats used on the{" "}
            <span className="font-medium text-on-surface">
              {seatInfo.label}
            </span>{" "}
            plan.
            {tier === "solo" && memberCount >= seatInfo.included && (
              <span className="ml-1 text-primary">
                Upgrade to Team to add members.
              </span>
            )}
          </p>
        </div>

        {isOwnerOrAdmin && (
          <Button
            onClick={() => setShowInvite(!showInvite)}
            className="rounded-md bg-primary px-6 py-3 text-on-primary shadow-sm gap-2"
            disabled={tier === "solo" && memberCount >= seatInfo.included}
          >
            <UserPlus className="h-4 w-4" strokeWidth={2} />
            Invite Member
          </Button>
        )}
      </div>

      {/* Invite Form */}
      {showInvite && (
        <InviteForm
          organization={organization}
          onClose={() => setShowInvite(false)}
        />
      )}

      {/* Members List */}
      {members === undefined ? (
        <MembersSkeleton />
      ) : members.length === 0 ? (
        <div className="flex flex-col items-center rounded-xl bg-surface-container-lowest py-16 text-center shadow-none">
          <UserPlus
            className="h-10 w-10 text-on-surface-variant"
            strokeWidth={1.5}
          />
          <p className="mt-3 font-sans text-lg font-semibold text-on-surface">
            No team members yet
          </p>
          <p className="mt-1 text-sm text-on-surface-variant">
            Invite your first team member to get started.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-none">
          <table className="w-full">
            <thead>
              <tr className="border-b border-surface-container-high text-left">
                <th className="px-6 py-4 text-xs font-semibold  tracking-normal text-on-surface-variant">
                  Member
                </th>
                <th className="px-6 py-4 text-xs font-semibold  tracking-normal text-on-surface-variant">
                  Role
                </th>
                <th className="px-6 py-4 text-xs font-semibold  tracking-normal text-on-surface-variant">
                  Joined
                </th>
                {isOwnerOrAdmin && (
                  <th className="px-6 py-4 text-xs font-semibold  tracking-normal text-on-surface-variant text-right">
                    Actions
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-container-low">
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {members.map((member: any) => {
                const role = ROLE_CONFIG[member.role] ?? ROLE_CONFIG.agent;
                const RoleIcon = role.icon;
                const isCurrentUser =
                  member.clerkUserId === currentUser?.id;
                const isOwner = member.role === "owner";

                return (
                  <tr
                    key={member._id}
                    className="transition-colors hover:bg-surface-container-low"
                  >
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-4">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-secondary-container text-xs font-semibold text-primary">
                          {member.agentPhoto ? (
                            <Image
                              width={40}
                              height={40}
                              unoptimized
                              src={member.agentPhoto}
                              alt={member.name}
                              className="h-10 w-10 rounded-full object-cover"
                            />
                          ) : (
                            getInitials(member.name || "??")
                          )}
                        </div>
                        <div>
                          <p className="font-medium text-on-surface">
                            {member.name || "Unnamed"}
                            {isCurrentUser && (
                              <span className="ml-2 text-xs text-on-surface-variant">
                                (you)
                              </span>
                            )}
                          </p>
                          <p className="text-sm text-on-surface-variant">
                            {member.email}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <RoleIcon
                          className={`h-4 w-4 ${role.color}`}
                          strokeWidth={1.5}
                        />
                        <span className="text-sm font-medium text-on-surface">
                          {role.label}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-on-surface-variant">
                        {role.description}
                      </p>
                    </td>
                    <td className="px-6 py-4 text-sm text-on-surface-variant">
                      {formatDate(member.createdAt)}
                    </td>
                    {isOwnerOrAdmin && (
                      <td className="px-6 py-4 text-right">
                        {!isOwner && !isCurrentUser && (
                          <RemoveMemberButton
                            organization={organization}
                            clerkUserId={member.clerkUserId}
                            memberName={member.name}
                          />
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pending Invitations */}
      {isOwnerOrAdmin && organization && (
        <PendingInvitations organization={organization} />
      )}
    </div>
  );
}

/* ─── Invite Form ─── */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function InviteForm({ organization, onClose }: { organization: any; onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("org:member");
  const [sending, setSending] = useState(false);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization || !email) return;

    setSending(true);
    try {
      await organization.inviteMember({
        emailAddress: email,
        role,
      });
      toast.success(`Invitation sent to ${email}`);
      setEmail("");
      onClose();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.includes("already")) {
        toast.error("This email is already a member or has a pending invitation.");
      } else {
        toast.error(`Failed to invite: ${message}`);
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      onSubmit={handleInvite}
      className="rounded-xl border border-surface-container-high bg-surface-container-lowest p-6 shadow-none"
    >
      <h4 className="font-sans text-lg font-semibold text-on-surface mb-4">
        Invite a Team Member
      </h4>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <Label htmlFor="invite-email" className="text-xs font-semibold  tracking-normal text-on-surface-variant">
            Email Address
          </Label>
          <div className="relative mt-1">
            <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-outline" strokeWidth={1.5} />
            <Input
              id="invite-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="colleague@example.com"
              className="pl-10"
            />
          </div>
        </div>
        <div>
          <Label htmlFor="invite-role" className="text-xs font-semibold  tracking-normal text-on-surface-variant">
            Role
          </Label>
          <Select value={role} onValueChange={(v) => v && setRole(v)}>
            <SelectTrigger className="mt-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="org:admin">Admin</SelectItem>
              <SelectItem value="org:member">Agent</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <Button type="submit" disabled={sending || !email}>
          {sending ? "Sending..." : "Send Invitation"}
        </Button>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/* ─── Pending Invitations ─── */

type OrganizationResource = NonNullable<ReturnType<typeof useOrganization>["organization"]>;
type OrganizationInvitationResource = Awaited<ReturnType<OrganizationResource["getInvitations"]>>["data"][number];

function PendingInvitations({ organization }: { organization: OrganizationResource }) {
  const [invitations, setInvitations] = useState<OrganizationInvitationResource[]>([]);
  const [loaded, setLoaded] = useState(false);

  // Load invitations on mount
  useEffect(() => {
    if (!organization) return;
    organization
      .getInvitations()
      .then((result) => {
        setInvitations(
          result.data?.filter((inv) => inv.status === "pending") ?? []
        );
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, [organization]);

  if (!loaded || invitations.length === 0) return null;

  const handleRevoke = async (invitationId: string) => {
    try {
      const invitation = invitations.find((item) => item.id === invitationId);
      if (!invitation) throw new Error("Invitation not found");
      await invitation.revoke();
      setInvitations((prev) => prev.filter((inv) => inv.id !== invitationId));
      toast.success("Invitation revoked");
    } catch {
      toast.error("Failed to revoke invitation");
    }
  };

  return (
    <div className="space-y-4">
      <h4 className="font-sans text-lg font-semibold text-on-surface">
        Pending Invitations
      </h4>
      <div className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-none">
        <ul className="divide-y divide-surface-container-low">
          {invitations.map((inv) => (
            <li
              key={inv.id}
              className="flex flex-wrap items-center justify-between gap-3 px-6 py-4"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-md bg-surface-container-high">
                  <Mail
                    className="h-4 w-4 text-on-surface-variant"
                    strokeWidth={1.5}
                  />
                </div>
                <div>
                  <p className="text-sm font-medium text-on-surface">
                    {inv.emailAddress}
                  </p>
                  <p className="text-xs text-on-surface-variant">
                    Invited{" "}
                    {new Date(inv.createdAt).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                    })}
                    {" · "}
                    {inv.role === "org:admin" ? "Admin" : "Agent"}
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => handleRevoke(inv.id)}
                className="text-error hover:text-error/80"
              >
                Revoke
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ─── Remove Member Button ─── */

function RemoveMemberButton({
  organization,
  clerkUserId,
  memberName,
}: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  organization: any;
  clerkUserId: string;
  memberName: string;
}) {
  const [removing, setRemoving] = useState(false);

  const handleRemove = async () => {
    if (
      !confirm(
        `Remove ${memberName} from the organization? They will lose access immediately.`
      )
    )
      return;

    setRemoving(true);
    try {
      await organization.removeMember(clerkUserId);
      toast.success(`${memberName} has been removed`);
    } catch (err) {
      toast.error(
        `Failed to remove: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setRemoving(false);
    }
  };

  return (
    <Button
      size="sm"
      variant="ghost"
      onClick={handleRemove}
      disabled={removing}
      className="text-error hover:text-error/80"
    >
      <Trash2 className="h-4 w-4" strokeWidth={1.5} />
    </Button>
  );
}

/* ─── Skeleton ─── */

function MembersSkeleton() {
  return (
    <div className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-none">
      {Array.from({ length: 3 }).map((_, i) => (
        <div
          key={i}
          className="flex animate-pulse items-center gap-4 border-b border-surface-container-low px-6 py-4 last:border-0"
        >
          <div className="h-10 w-10 rounded-md bg-surface-container-high" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-32 rounded bg-surface-container-high" />
            <div className="h-3 w-48 rounded bg-surface-container-high" />
          </div>
        </div>
      ))}
    </div>
  );
}

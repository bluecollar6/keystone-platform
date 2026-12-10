/**
 * Who may do what in a workspace: the three choices an admin has for each person, the words for them, and how a
 * choice and the sign-in service's own role (Clerk knows only admins and members) become the one role every check
 * reads. Shared by the server and the Team page, so it must not import server code.
 */
export type TeamRole = "owner" | "admin" | "agent" | "assistant";
export type Access = "admin" | "edit" | "look";

export const ACCESS_CHOICES: ReadonlyArray<{ access: Access; label: string; means: string }> = [
  { access: "admin", label: "Admin", means: "Can do everything the owner can except billing, including adding and removing people." },
  {
    access: "edit",
    label: "Can edit",
    means:
      "Can add, change and delete contacts, houses, tasks and tags, send emails to clients, and use the tools that cost money, like making videos and having the assistant read a listing. Cannot change your website, mailing address or web address, or who is in the workspace.",
  },
  {
    access: "look",
    label: "Can only look",
    means: "Can see everything in the workspace, including clients' details. The only thing they can change is their own style.",
  },
];
const LABELS: Record<Access, string> = { admin: "Admin", edit: "Can edit", look: "Can only look" };
export const accessLabel = (access: Access) => LABELS[access];
export const OWNER_LABEL = "Owner";
export const OWNER_MEANS = "Can do everything. Every workspace has one owner, who cannot be changed or removed here.";

/** The sign-in service's role for a choice: it tells only admins apart. */
export const clerkRoleFor = (access: Access) => (access === "admin" ? "org:admin" : "org:member");

/** A person's access, from the role every check reads; null for the owner. */
export const accessOf = (role: TeamRole): Access | null =>
  role === "owner" ? null : role === "admin" ? "admin" : role === "agent" ? "edit" : "look";

/**
 * The role for someone the sign-in service says is `clerkRole`. An admin there is an admin here. For a member, what
 * an admin chose decides; when nobody has chosen, someone who could already edit still can, and anyone else can only
 * look until an admin says.
 */
export function roleFor(clerkRole: string, isOwner: boolean, viewOnly: boolean | undefined, before?: TeamRole): TeamRole {
  if (isOwner) return "owner";
  if (clerkRole === "org:admin") return "admin";
  if (viewOnly !== undefined) return viewOnly ? "assistant" : "agent";
  return before === "agent" ? "agent" : "assistant";
}

/** One row of the Team page. */
export type TeamMember = {
  _id: string;
  clerkUserId: string;
  name: string;
  /** Only for people who manage the team; null for everyone else. */
  email: string | null;
  photo: string | null;
  role: TeamRole;
  /** They joined and nobody has chosen what they may do: they can only look until someone does. */
  unchosen: boolean;
  joinedAt: number;
};

/** The most people the Team page reads; the sign-in service allows far fewer. */
export const TEAM_MAX = 200;
/** The most choices kept for invitations at once. */
export const TEAM_INVITES_MAX = 100;
/** The most workspaces one person can own. */
export const WORKSPACES_OWNED_MAX = 3;
export const OWNS_THE_MOST = `You already own ${WORKSPACES_OWNED_MAX} workspaces, which is the most one person can own.`;

export const teamEmail = (email: string) => email.trim().toLowerCase();
export const isTeamEmail = (email: string) => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

export const TEAM_WORDS = {
  badEmail: "Enter an email address, like ana@example.com.",
  alreadyHere: "Someone with this email is already in the workspace.",
  tooManyInvites: "There are too many open invitations. Cancel some first.",
  notHere: "This person is not in the workspace any more. Reload the page.",
  ownerFixed: "The owner's access cannot be changed.",
  notYourself: "You cannot change your own access. Ask the owner or another admin.",
  invitedAlready: "This person already has an open invitation. It is listed below: send it again, or cancel it to change what they can do.",
  inviteFailed: "The invitation could not be sent. Please try again.",
  tooFast: "Too many invitations have been sent for now. Try again later.",
  notAllowed: "The sign-in service did not allow this. Reload the page; your own access may have changed.",
  changeFailed: "Their access could not be changed. Please try again.",
  removeFailed: "They could not be removed. Please try again.",
} as const;

/** Said when the sign-in service will not add anyone else. */
export const teamFull = (most: number) =>
  most > 0
    ? `This workspace can have up to ${most} people, and it is full. Remove someone, or cancel an open invitation, to invite another person.`
    : "This workspace is full. Remove someone, or cancel an open invitation, to invite another person.";

/** How long an invitation's link works: the sign-in service's own limit. */
export const INVITE_DAYS = 30;
const INVITE_MS = INVITE_DAYS * 24 * 60 * 60 * 1000;
export const inviteEnds = (sentAt: number) => sentAt + INVITE_MS;
/** Whether an invitation's link had run out by `at`: what was chosen for it then counts for nothing. */
export const inviteOver = (sentAt: number, at: number) => inviteEnds(sentAt) < at;
/**
 * Whether the sign-in service refused to cancel an invitation because of what it is (run out, or gone) and not because
 * it could not be reached or will not let this person. Its codes for it are not documented.
 */
export const cannotBeCancelled = (error: unknown) => [400, 404, 409, 410, 422].includes((error as { status?: number } | null)?.status ?? 0);

/**
 * Plain words for an error from the sign-in service. It gives a code and an HTTP status; its own sentences are never
 * shown. The codes are not all documented, so they are matched loosely and anything else gets `fallback`.
 */
export function signInProblem(error: unknown, fallback: string, most: number): string {
  const { errors, status } = (error ?? {}) as { errors?: Array<{ code?: string }>; status?: number };
  const code = errors?.[0]?.code ?? "";
  if (/quota|limit_exceeded|max_allowed/.test(code)) return teamFull(most);
  if (/already_a_member|already_member/.test(code)) return TEAM_WORDS.alreadyHere;
  if (/duplicate|already_invited|pending/.test(code)) return TEAM_WORDS.invitedAlready;
  if (status === 429) return TEAM_WORDS.tooFast;
  if (status === 401 || status === 403) return TEAM_WORDS.notAllowed;
  return fallback;
}

/** Refusals of a change, by what it needed. Screens show these as they are, so they are whole sentences. */
export const REFUSAL_WORDS = {
  look: "You can look at this workspace but not change it. Ask its owner or an admin for edit access.",
  admin: "Only the workspace's owner or an admin can do this.",
  owner: "Only the workspace's owner can do this.",
  unknown: "Your access to this workspace is still being set up. Try again in a moment.",
} as const;

/** Why someone with `role` may not do what needs `minimum`. */
export const refusal = (role: TeamRole | undefined, minimum: TeamRole) =>
  !role ? REFUSAL_WORDS.unknown : minimum === "owner" ? REFUSAL_WORDS.owner : minimum === "admin" ? REFUSAL_WORDS.admin : REFUSAL_WORDS.look;

/** Told to a workspace whose owner's membership ended in the sign-in service. */
export const ownerGoneAlert = (name: string) =>
  `${name || "The owner"} owns this workspace but is no longer a member of it in the sign-in service, so nobody can open its billing. Everything else works as before. Ask them to be invited again.`;

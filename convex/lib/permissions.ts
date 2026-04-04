import { type Doc } from "../_generated/dataModel";

/**
 * Role hierarchy for authorization.
 *
 * owner: full access + billing
 * admin: full access except billing
 * agent: contacts, communications, transactions, own data
 * assistant: read-only access
 */
type Role = Doc<"users">["role"];

const ROLE_HIERARCHY: Record<Role, number> = {
  owner: 4,
  admin: 3,
  agent: 2,
  assistant: 1,
};

/**
 * Check if a user's role meets the minimum required role.
 */
export function hasMinRole(userRole: Role, minRole: Role): boolean {
  return ROLE_HIERARCHY[userRole] >= ROLE_HIERARCHY[minRole];
}

/**
 * Check if a user can manage billing (owner only).
 */
export function canManageBilling(userRole: Role): boolean {
  return userRole === "owner";
}

/**
 * Check if a user can manage team members (owner or admin).
 */
export function canManageTeam(userRole: Role): boolean {
  return hasMinRole(userRole, "admin");
}

/**
 * Check if a user can edit data (agent or above).
 */
export function canEdit(userRole: Role): boolean {
  return hasMinRole(userRole, "agent");
}

/**
 * Check if a user has read-only access (all roles).
 */
export function canRead(userRole: Role): boolean {
  return hasMinRole(userRole, "assistant");
}

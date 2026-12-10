"use client";

import { useUser } from "@clerk/nextjs";
import { api } from "../../convex/_generated/api";
import { canEdit } from "../../convex/lib/permissions";
import { useAuthedQuery } from "./use-authed-query";

/**
 * Whether this person may change things in the workspace, or undefined while that is still being found out (so
 * someone who may edit never sees the read-only view for a moment). The same rule as useCanEdit.
 */
export function useEditAccess(): boolean | undefined {
  const { user } = useUser();
  const org = useAuthedQuery(api.organizations.getCurrent, {});
  const member = useAuthedQuery(api.users.getCurrent, {});
  if (org === undefined || !user) return undefined;
  if (org?.ownerId === user.id) return true;
  if (member === undefined) return undefined;
  return Boolean(org && member?.role && canEdit(member.role));
}

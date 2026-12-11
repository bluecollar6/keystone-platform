"use client";

import { useUser } from "@clerk/nextjs";
import { api } from "../../convex/_generated/api";
import { hasMinRole } from "../../convex/lib/permissions";
import { useAuthedQuery } from "./use-authed-query";

/** Whether this person is the workspace's owner or an admin, or undefined while that is still being found out. */
export function useAdminAccess(): boolean | undefined {
  const { user } = useUser();
  const org = useAuthedQuery(api.organizations.getCurrent, {});
  const member = useAuthedQuery(api.users.getCurrent, {});
  if (org === undefined || !user) return undefined;
  if (org?.ownerId === user.id) return true;
  if (member === undefined) return undefined;
  return Boolean(org && member?.role && hasMinRole(member.role, "admin"));
}

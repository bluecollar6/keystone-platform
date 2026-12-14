"use client";

import { useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { useAuthedQuery } from "./use-authed-query";

/**
 * Whether the workspace open now is not the one that was open when `opened` (this page's address, say) first was: a
 * change of workspace in another tab that this page was not taken away for. What is saved then would land in the other
 * workspace. The workspace is the one the server itself answers for, by the sign-in it is sent, so it is the one a
 * save would go to. False again once the first one is back. While the sign-in is being checked again, as it was.
 */
export function useAnotherWorkspaceOpen(opened: string): boolean {
  const org = useAuthedQuery(api.organizations.getCurrent, {}) as { _id: Id<"organizations"> } | null | undefined;
  const [seen, setSeen] = useState({ opened, first: org?._id, now: org?._id });
  const before = seen.opened === opened ? seen : undefined;
  const now = org?._id ?? before?.now;
  const first = before?.first ?? now;
  if (seen.opened !== opened || seen.first !== first || seen.now !== now) setSeen({ opened, first, now });
  return now !== first;
}

"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Id } from "../../../convex/_generated/dataModel";
const PortalOrganization = createContext<Id<"organizations"> | null>(null);
export function PortalTenantProvider({ organizationId, children }: { organizationId: Id<"organizations"> | null; children: ReactNode }) {
  return <PortalOrganization.Provider value={organizationId}>{children}</PortalOrganization.Provider>;
}
export function usePortalOrganizationId() { return useContext(PortalOrganization); }

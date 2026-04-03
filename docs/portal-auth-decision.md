# Portal Auth Decision

**Date:** 2026-04-03
**Status:** Decided

## Decision

Use **Clerk for authentication** (identity/sign-in) for both agents and portal clients. Use **Convex for authorization** (roles/permissions).

## Approach

### Agent/Admin Users
- Sign in via Clerk (email/password, Google OAuth, etc.)
- Belong to a Clerk organization
- Mapped to `users` table with role (`owner`, `admin`, `agent`, `assistant`)
- Auth helper: `getAuthenticatedOrg(ctx)` resolves Clerk identity to org + user

### Portal Clients (Property Search Users)
- Sign in via Clerk (email/password or magic link — lightweight flow)
- **NOT** added as Clerk organization members (avoids org member limits and cost)
- Mapped to `contacts` table with `portalLinked: true`
- Auth helper: `getAuthenticatedPortalClient(ctx)` resolves Clerk identity to contact + org
- Org association stored in Convex `contacts.organizationId`, not in Clerk

### Why Not Custom JWT?
- Maintaining two auth systems adds complexity (token signing, refresh, revocation)
- Clerk handles email verification, password reset, session management for free
- No cost concern: portal clients are Clerk users, not org members
- Single sign-in UI framework for the entire platform

### Authorization Layer (Convex)
All permission checks happen in Convex server functions:
- `canEdit(role)`, `canManageBilling(role)`, `canManageTeam(role)`
- Portal clients have implicit read-only access to their org's public data
- Portal clients can: search listings, save favorites, request showings, view their own activity
- Portal clients cannot: access dashboard, view other contacts, manage org settings

## Migration Path
If Clerk's free tier user limits become a concern at scale, portal auth can be migrated to a custom solution without changing the authorization layer (Convex stays the same).

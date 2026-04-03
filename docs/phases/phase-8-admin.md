# Phase 8: Platform Admin & Analytics

**Priority:** P2
**Estimated effort:** 1 week
**Dependencies:** Phase 1 (auth with admin role), Phase 3 (billing data), Phase 5 (MLS connections)

## Objective

Platform operators get a comprehensive admin dashboard to manage the SaaS business: subscriber metrics, org management, MLS monitoring, feature flags, and impersonation.

## Tasks

### 8A: Admin Dashboard
- [ ] Separate route group `/(admin)` at `admin.realplatform.com`, restricted to platform admin role
- [ ] Dashboard overview:
  - Subscriber metrics: total orgs (active/trialing/canceled), by tier, MRR, growth, churn rate, trial conversion rate
  - Recent activity feed (30 days): signups, cancellations, upgrades, downgrades, failed payments
  - System health: MLS sync status, email/SMS delivery rates, error count (24h)
  - Usage totals: emails sent, SMS sent, contacts created, listings synced

### 8B: Organization Management
- [ ] Org list: searchable, filterable table (name, agent, tier, status, contacts count, MLS status, domain, created)
- [ ] Org detail: overview, usage metrics, MLS connection status + sync log, domain config, team members, recent activity
- [ ] **Impersonation**: "View as Agent" button → load dashboard in org context with clear banner, read-only default + write toggle, audit logged
- [ ] Manual actions: extend trial, apply credit, force tier change, reset MLS, disable/enable org, delete (soft)

### 8C: MLS Connection Management
- [ ] Overview table: all connections across orgs (org, board, status, last sync, record count)
- [ ] Per-connection detail: sync history (last 20), error log
- [ ] Bulk actions: "Retry failed syncs"
- [ ] MLS board configuration: name, API endpoint, auth method, sync frequency, field mapping overrides, active toggle, "Add New Board" form

### 8D: Feature Flags
- [ ] `featureFlags` table (already in schema): name, description, enabled, scope (global/tier/org/percentage), tiers, orgIds, percentage
- [ ] Admin UI: list all flags, create/edit/toggle/delete
- [ ] `isFeatureEnabled(ctx, orgId, featureName)` utility used in server and exposed via query for client-side gating
- [ ] Use cases: gradual rollout, beta testing, emergency kill switch, A/B testing

## Acceptance Criteria
- [ ] Admin dashboard only accessible to platform admin role
- [ ] Subscriber metrics accurately reflect Stripe data, MRR correct
- [ ] Activity feed shows signups, cancellations, upgrades in real time
- [ ] Org list searchable/filterable, org detail shows all data
- [ ] Impersonation loads correct org with visual banner, audit logged
- [ ] Manual actions work (extend trial, credit, tier change, etc.)
- [ ] MLS overview shows all connections, bulk retry works
- [ ] New MLS board can be configured
- [ ] Feature flags: create, edit, toggle, scope-based check works correctly

# Pre-Build Validations

These items require human action before their dependent phases can begin. Each must be resolved or have a documented fallback.

---

## 1. FGCMLS RESO Web API Access

**Status:** Not started

**Questions to resolve:**
- Does FGCMLS provide RESO Web API access to third-party SaaS vendors (not just MLS members)?
- What is the vendor agreement process and timeline?
- What are the rate limits (requests/minute, daily caps)?
- What are the IDX display compliance rules (attribution, refresh frequency, disclaimers)?
- What are the costs (one-time, monthly, per-query)?
- Is there a sandbox/test environment available?

**Fallback:** If RESO Web API is unavailable, investigate RETS access or a third-party data aggregator (e.g., Bridge Interactive, Spark/FBS). Build the integration layer with mock data and a provider interface so the data source can be swapped.

**Action:** Contact FGCMLS vendor relations to request API access and gather answers to the above questions.

**Blocks:** Phase 5 (Property Search & MLS Integration), Phase 7 (QR Codes & Automation — listing-dependent features)

---

## 2. Convex Performance at Scale

**Status:** Not started

**Questions to resolve:**
- What are the limits on scheduled/cron functions (concurrent executions, max frequency)?
- What are the document size limits per record and per table?
- What is the cost projection at 50 orgs? 200 orgs? 500 orgs?
- How does Convex handle high-frequency writes (e.g., behavioral tracking events)?
- Are there query throughput limits that could bottleneck MLS sync or drip campaigns?

**Fallback:** If Convex hits scale limits, identify specific bottlenecks and plan migration of those subsystems (e.g., move MLS data to Postgres, move analytics events to a separate store).

**Action:** Review Convex pricing calculator and documentation. Optionally contact Convex team for a capacity planning discussion. Run load tests during Phase 1.

**Blocks:** All phases (architecture-level concern), most critically Phase 5 (MLS sync volume), Phase 2 (drip campaign scheduling), Phase 8 (analytics queries)

---

## 3. Twilio 10DLC Registration

**Status:** Not started

**Context:** All US A2P (Application-to-Person) SMS traffic requires 10DLC registration. Without it, SMS messages will be filtered/blocked by carriers.

**Process:**
1. Register your brand with The Campaign Registry (TCR) via Twilio — ~$4 one-time fee
2. Register each SMS campaign (use case) — ~$15 one-time fee
3. Approval takes 1-4 weeks
4. Each agent org will need a sub-account with its own phone number

**Questions to resolve:**
- Is the platform registered as the ISV (Independent Software Vendor) brand?
- Can sub-accounts share the platform's 10DLC registration, or does each org need its own?
- What SMS throughput is granted at each trust score level?

**Fallback:** Start with Twilio trial for development. For launch, ensure 10DLC registration is submitted at least 4 weeks before go-live.

**Action:** Create a Twilio account, begin ISV brand registration, and register a "Real Estate CRM" campaign type.

**Blocks:** Phase 2 (SMS send/receive), Phase 7 (Open house SMS notifications)

---

## 4. Clerk Auth Model for Portal Clients

**Status:** Not started

**Context:** The platform has two distinct user types:
1. **Agents/team members** — authenticated via Clerk organizations, access the dashboard
2. **Portal clients** — end consumers who search properties, save favorites, request showings on an agent's branded site

**Questions to resolve:**
- Can Clerk organization members include external "client" users with limited roles?
- Does Clerk support a "public" sign-up flow scoped to a specific org?
- What is the cost impact of adding potentially thousands of portal users per org?
- Is there a Clerk plan limit on organization members?

**Fallback:** If Clerk orgs don't work for portal clients, implement custom JWT auth for the portal:
- Portal users sign up with email/password or magic link
- Store portal auth data in Convex (email, hashed password or magic link token)
- Issue JWTs for portal sessions, validated in middleware
- Keep Clerk for agent/admin auth only

**Action:** Test Clerk's organization member model with an "external" role. Review Clerk pricing for high member counts. Make a decision before Phase 1 portal work begins.

**Blocks:** Phase 1 (portal auth flow), Phase 4 (client-facing website), Phase 5 (client property search)

---

## 5. Listing Data Deduplication Strategy

**Status:** Decided — Option A for MVP

**Context:** When multiple agents on the platform serve the same MLS, they'll pull the same listings. Two approaches:

**Option A — Per-Org Duplication (MVP):**
- Each org has its own copy of listing data in the `listings` table
- Simple: no shared state, no cross-org queries, easy to reason about
- Downside: duplicate storage, duplicate MLS API calls for the same data
- Estimated overhead: negligible at <50 orgs, manageable at 200

**Option B — Shared Listing Table (Scale):**
- Single `sharedListings` table with MLS data, separate `orgListings` join table
- One MLS sync job per listing, all orgs reference the same record
- Downside: complex queries, cross-org data model, harder to customize per-org
- Required when: storage costs or API rate limits become a bottleneck

**Decision:** Use Option A for MVP. Plan migration to Option B when the platform reaches ~50 agents on the same MLS.

**Migration path:**
1. Add `sharedListings` table alongside existing `listings`
2. Backfill shared listings from existing per-org data (dedupe by mlsId)
3. Update queries to join through `orgListings`
4. Deprecate per-org `listings` records
5. Run both systems in parallel during transition

**Action:** No immediate action needed. Revisit at 50 agents.

**Blocks:** Phase 5 (listing data architecture), Phase 8 (platform-wide analytics on listings)

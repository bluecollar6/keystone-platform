# Meridian rollout coverage

Implemented 2026-10-17 after the user selected Meridian and authorized the app-wide replacement.

The root stylesheet and Inter font define the shared white/forest/sage system. Dashboard, administration, public marketing, authentication, and portal layouts now use that identity. Navigation, buttons, inputs, selects, tabs, dialogs, cards, tables, badges, and native form fields inherit the shared treatment. Agent-configured portal brand colors remain supported.

The contact workspace was rebuilt with a searchable, sortable, paginated index, stable contact links, household details, both addresses, linked follow-up tasks, notes, tags, and existing communications/edit/unsubscribe/delete flows. Phone navigation moves from the index to the selected household. Import keeps file selection, mapping, structured preview, duplicate choices, batching, backend compatibility checks, and partial-failure recovery.

## Route coverage

All 51 page source files below inherit the new root system and their corresponding updated layout. This is source coverage; it does not claim a separate browser test of every route or every provider integration.

### admin

- `/admin/feature-flags`
- `/admin/mls`
- `/admin/organizations/[id]`
- `/admin/organizations`
- `/admin`

### dashboard

- `/dashboard/alerts`
- `/dashboard/audiences`
- `/dashboard/campaigns`
- `/dashboard/contacts/[id]`
- `/dashboard/contacts/import`
- `/dashboard/contacts`
- `/dashboard/debug`
- `/dashboard/flyers`
- `/dashboard/newsletters`
- `/dashboard/onboarding`
- `/dashboard`
- `/dashboard/qrcodes`
- `/dashboard/settings/billing`
- `/dashboard/settings/domain`
- `/dashboard/settings/integrations`
- `/dashboard/settings`
- `/dashboard/settings/tags`
- `/dashboard/settings/team`
- `/dashboard/settings/website`
- `/dashboard/showings`
- `/dashboard/social`
- `/dashboard/tasks`
- `/dashboard/templates/[id]`
- `/dashboard/templates/new`
- `/dashboard/templates`
- `/dashboard/transactions/[id]`
- `/dashboard/transactions`

### marketing

- `/features`
- `/`
- `/pricing`
- `/privacy`
- `/terms`

### portal

- `/portal/about`
- `/portal/account/favorites`
- `/portal/account`
- `/portal/account/showings`
- `/portal/blog/[slug]`
- `/portal/blog`
- `/portal/contact`
- `/portal/listings/[id]`
- `/portal/open-house/[code]`
- `/portal`
- `/portal/register`
- `/portal/search`

### Authentication

- `/sign-in/[[...sign-in]]`
- `/sign-up/[[...sign-up]]`

## Validation

- Lint and TypeScript passed.
- 242 tests across 34 files passed, with the actual 169-row contact workbook fixture enabled. New household tests cover two people, both addresses, note submission, task-form focus and contact-linked task creation, a read-only role, and repeatable new-contact shortcuts after Save/Cancel.
- `pnpm run build:ci` passed; it builds the frontend without deploying the backend.
- Authenticated browser review covered desktop and 390px phone layouts for navigation, contacts, household details, new contact, import, overview, tasks, transactions, campaigns, and settings. Public marketing and portal surfaces were also inspected. Mobile overflow and cramped controls found in the first pass were corrected together.
- Browser review opened forms and navigated without sending messages, submitting payments, or changing live CRM data. Captured console errors were empty during authenticated navigation.
- Local review captures may contain private CRM records; `.impeccable/review/meridian/` is excluded from version control. These are QA evidence, not product assets.

## Boundaries

No production deployment was performed. Administration routes remain protected by platform authorization. The visual update does not supply missing external-service credentials or turn unfinished provider integrations into working services; release requirements remain in `docs/security-release-review.md`. Private workbook contents are not shipped with the application.

The independent reviewer scored the three design fixes and the subsequent new-contact navigation correction resolved: discoverable task composition, accessible editor toggles, sage plan badges, and repeatable creation intent. The verdict covers that fix list. The independent finish verdict is recorded in `docs/design/meridian-finish-review.md`. The finished reusable visual rules live in root `DESIGN.md` with `.impeccable/design.json`.

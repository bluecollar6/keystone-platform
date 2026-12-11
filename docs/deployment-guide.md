# Deployment guide — version 0.2.0

Use Node 24, pnpm 10.28.1, and the committed pnpm lockfile. Current local Clerk/Convex configuration targets development. It is not a production release configuration. The security review records what has been verified and what remains: [release review](security-release-review.md).

## Configure the intended environment

Configure preview and production independently. Match the Clerk application, Convex deployment, public frontend URL and webhook destinations. Set secrets in Vercel/Convex secret stores, never source control or chat.

| Location | Required settings for the core paid/email/portal release |
| --- | --- |
| Vercel / frontend build | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY` |
| Convex authentication | `CLERK_JWT_ISSUER_DOMAIN`, `CLERK_WEBHOOK_SECRET`; verify the Clerk Convex JWT template/organization claims and membership webhook events |
| Convex billing | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, all approved price IDs below |
| Convex email | `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `UNSUBSCRIBE_LINK_SECRET` (see below); `UNSUBSCRIBE_LINK_SECRET_PREVIOUS` only while rotating |
| Convex domains/forms | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_CNAME_TARGET`, `TURNSTILE_SECRET_KEY` |
| Convex application | `NEXT_PUBLIC_APP_URL`; `CONVEX_SITE_URL` is supplied by the deployment |

Price catalog keys are `STRIPE_PRICE_SOLO_MONTHLY`, `STRIPE_PRICE_SOLO_ANNUAL`, `STRIPE_PRICE_TEAM_MONTHLY`, `STRIPE_PRICE_TEAM_ANNUAL`, `STRIPE_PRICE_TEAM_SEAT_MONTHLY`, `STRIPE_PRICE_TEAM_SEAT_ANNUAL`, `STRIPE_PRICE_BROKERAGE_MONTHLY`, `STRIPE_PRICE_BROKERAGE_ANNUAL`, `STRIPE_PRICE_BROKERAGE_SEAT_MONTHLY`, and `STRIPE_PRICE_BROKERAGE_SEAT_ANNUAL`. They must identify approved recurring prices in the same Stripe account/mode as the secret key. Tier and seat prices come from this server catalog, not browser values.

Leave `ENABLE_DEMO_TOOLS`, `STRIPE_BYPASS_MODE`, and `NEXT_PUBLIC_STRIPE_BYPASS_MODE` unset/false. `PORTAL_PREVIEW_SUBDOMAIN` is development-only. Mark platform administrators as described below, and only the intended ones. Configure optional Twilio, email/phone verification, Mapbox, and Sentry settings if those features are in launch scope. Social OAuth/publishing, inbox sync, and MLS provider implementations remain incomplete; setting keys alone will not complete them.

Register backend webhook URLs `/clerk-webhook`, `/stripe-webhook`, and `/resend-webhook` on the deployment's `https://<deployment>.convex.site` origin. Include Clerk membership created/updated/deleted events. Configure Turnstile's allowed hostnames. Verify actual domain DNS and SSL via Settings → Domain; legacy client-asserted verification flags are ignored until provider reverification succeeds.

## The platform administrator mark

The platform's own screens (`/admin`) show every workspace. They open only for someone whose sign-in token carries `platformAdmin` as a real `true`. The site checks Clerk's session token (`src/proxy.ts`) and Convex checks the token it is given (`convex/adminApi.ts`), so the line below belongs in both.

1. Clerk Dashboard → **Sessions** → **Customize session token** → **Claims**. Add this line beside what is there, and change nothing else:

   ```json
   "platformAdmin": "{{user.public_metadata.platformAdmin}}"
   ```

2. Clerk Dashboard → **JWT templates**. If there is one named `convex`, add the same line to its claims and change nothing else. If there is none, Convex is given the session token and step 1 was enough.
3. Clerk Dashboard → **Users** → the administrator's own account → **User metadata** → **Public** → **Edit**: add `"platformAdmin": true`, without quotation marks around `true`. The word `"true"` in quotation marks does not count.
4. They sign out and in again.

**Never take this mark from unsafe metadata** (`{{user.unsafe_metadata…}}`, also not as a fallback after `||`). Anyone signed in can write their own unsafe metadata from the browser, so they could make themselves a platform administrator and see every workspace. Public metadata can only be written in the Clerk Dashboard or with the Clerk secret key.

## The unsubscribe link secret

Every newsletter and follow-up email carries a signed unsubscribe link and the one-click `List-Unsubscribe` headers. Without `UNSUBSCRIBE_LINK_SECRET` on the Convex deployment, **no marketing email is sent**: newsletters are refused with a plain message, follow-up email steps wait, and the server log and `release:readiness` (`unsubscribeLink: "missing"`) say why. Agents are not alerted, because they cannot set it.

Set it once per deployment (development and production separately), as base64 of at least 32 random bytes:

```sh
pnpm exec convex env set UNSUBSCRIBE_LINK_SECRET "$(openssl rand -base64 32)"
```

Never change it casually: every link already sent was signed with it. To rotate, without breaking links already sent:

1. Copy the current value to `UNSUBSCRIBE_LINK_SECRET_PREVIOUS`.
2. Set a new `UNSUBSCRIBE_LINK_SECRET` (the command above).
3. Links carry a key id, so links signed with either secret still work; new emails are signed with the new one.
4. Keep the previous secret for as long as old emails should keep working (at least a year is sensible). Removing it makes every link signed with it show "This link is not complete" (and its one-click POST fail). Rotating never changes who is stopped: stops are kept by the plain address (below), not by anything signed with the secret.

The footer link points at the workspace's `<subdomain>.realplatform.com` page `/unsubscribe/<token>`, never its custom domain; the header points at `https://<deployment>.convex.site/unsubscribe/one-click`. Both work while the development switch is off.

## Validate and release

```sh
pnpm install --frozen-lockfile
pnpm run test:ci
pnpm run audit:production
pnpm run build:ci
```

The rendered check of marketing emails (`test/unit/marketing-footer-render.test.ts`) needs Playwright's Chromium, which CI does not install, so it is **skipped in CI**; the string checks of the email body cleaner still run there. Run it locally before changing the cleaner (`convex/lib/marketingEmail.ts`): `pnpm exec playwright install chromium`, then `pnpm exec vitest run test/unit/marketing-footer-render.test.ts`.

CI needs the intended public Clerk/Convex build variables. Builds and development use webpack because the upgraded Turbopack font resolver failed with this app's font imports. Restart an existing dev server to switch bundlers; refresh existing browser tabs after provider/backend updates.

Sync development with `pnpm exec convex dev --once`. Deploy the intended backend before its frontend; frontend address imports and new public form actions require matching backend validators/functions. Production deployment uses `pnpm exec convex deploy` in the properly selected project/environment. `pnpm build:vercel` performs that backend deployment and builds the frontend. Review environment selection before running either production command.

Version 0.2.0 mounts the supported rate-limiter component with isolated storage. App schema additions are optional fields, indexes, and the new webhook receipt table; existing documents do not require a destructive schema migration. Existing domain flags need provider reverification. Large contact-index backfills, if added later, require a separate widen/migrate/narrow rollout.

After backend synchronization, load the intended environment into the process and run:

```sh
pnpm verify:backend
pnpm release:check
```

For local inspection only, Node can load ignored `.env.local` using `node --env-file=.env.local scripts/verify-backend.mjs`. `--production` on that script means enforce readiness; it does not switch deployment. The internal readiness query explicitly targets the deployment named in `NEXT_PUBLIC_CONVEX_URL`. It reports missing setting names without revealing values. `release:check` requires those variables in the process environment (Vercel provides them; the standalone Node script does not auto-load `.env.local`). The gate remains unsuccessful while core service settings are missing.

Before production promotion, complete acceptance on a preview with equivalent configuration:

- Sign in, refresh, switch organizations and sign out/in. Check assistant/agent/admin/owner permissions and separately authorized platform admin access.
- Import the reviewed workbook into the intended test organization; verify addresses/tags/notes and repeat with Skip duplicates.
- Complete Stripe test-mode checkout for plans/seats, payment failure, asynchronous payment, portal cancellation, signature rotation and webhook retries. Confirm actual provider status rather than assuming a redirect proves payment.
- Test verified domain/SSL routing, branded QR redirects, lead form challenge/retry/rate limits, consent and authorized email delivery/unsubscribe handling.
- Check monitoring/error capture, operational backup/export and restore procedure, and the deployed public configuration.

No deployment or provider acceptance is implied by a passing compilation or unit suite. Do not mark the release ready until required configured workflows pass.

## Jennifer's import

Reload `/dashboard/contacts/import`, upload the original `SOI Mailing and Email 6.22.26.xlsx`, review the 169-row preview, both addresses and household fields, add the `SOI` batch tag, and retain Skip duplicates. Additional email/phone/family columns map into labeled notes. The development backend now accepts address objects; the previous rejected batch did not create contacts. This review did not retry that live import or send/enroll the contacts.

The private opt-in integration test can be repeated without adding personal data to repository fixtures:

```sh
CONTACT_IMPORT_WORKBOOK='/absolute/path/to/contacts.xlsx' CONTACT_IMPORT_EXPECTED_ROWS=169 pnpm test
```

## Rollback and monitoring

Retain a known-good frontend deployment and the matching backend source/configuration. Frontend rollback does not automatically roll back Convex schema/functions. Reverting code requires checking compatibility with current documents and any additive schema changes; do not narrow fields or delete new tables blindly. Verify the actual backup/restore capabilities for the account before launch.

After deployment, monitor Sentry and Convex function errors, transaction conflicts, webhook failures/retries and provider dashboards. Re-run read-only Convex insights as data grows. The current small development dataset cannot establish capacity for substantially larger imports or tenant lists.

Before enabling writes on an existing deployment, reconcile active Clerk memberships and roles for each organization, including removals. Replay the signed membership events with their original event timestamps. Check an invited member, a demoted admin and a removed member against the Clerk roster. The backend retains an ordering record for each membership, including deletions. Confirm the Convex token includes the organization and role needed for first-time setup.

**Before the release in which public forms stop looking through every contact goes out:** run `contacts:normalizeLegacyEmails` to completion on that deployment first. The open house sign-in and the website contact form now find a returning visitor only by their lower-case email. Until the backfill has finished, a visitor whose older contact was saved with capitals or spaces in the email gets a second copy, and if that older contact had stopped marketing emails, the stop does not carry to the new copy, which could then be sent marketing email.

**Before agents import contacts:** run `contacts:normalizeLegacyEmails` and `contacts:backfillNameKeys` (both described below) to completion on that deployment. Until both have finished, an import can add a second copy of a contact whose email was saved with capitals or spaces, or of an older contact that only matches by phone or by name and address.

To normalize legacy contact emails, run the internal mutation `contacts:normalizeLegacyEmails` on the intended deployment with `{"cursor":null}`, then pass each returned cursor until `isDone` is true. Run it before relying on a marketing-email stop following the address: a stop carries to a new or edited contact only through the lower-case main email, so a legacy address saved with capitals is not found until this backfill has run. For custom domains configured before provider resource tracking, confirm ownership in the provider dashboard before manually removing the old Cloudflare hostname or Resend domain.

**Marketing-email stops kept by address.** Stops and switch-backs are kept for each email address in a workspace (the `emailAddressDecisions` table), so a stop stays with the address when a contact's email changes, is cleared or the contact is deleted, and a contact that later gets that address is stopped too. Rows recorded before that release have no address yet. Once that release is deployed, run, in this order, on each deployment (add `--prod` only for production): first `npx convex run contacts:normalizeLegacyEmails '{"cursor":null}'`, passing the returned cursor until `isDone` is true, so every contact's email is trimmed and lower-cased; then `npx convex run emailOptOut:backfillAddressDecisions '{"phase":"emails","cursor":null}'`. The backfill first reads every contact (200 at a time) and refuses to go on, saying so in its result and the log, while any email is not yet trimmed and lower-cased, as it finds who shares an address by its exact form. It gives every older record the address it was about. For a spam complaint: the address of that contact's complained-about email nearest the record's time, or none ("") when no such email is found, so the record then holds only its own contact. For any other stop: the newest email sent to that contact at or before it is compared with the contact's main email now; with no such email, the main email; when they are the same, that address; when they differ, the main email, and the address the email went to as well unless another contact has that as their main email now (their own records then decide it; the record names the main email). A switch back on goes under the same address(es) as the stop it lifted, reusing those the stop was already filed under. It writes the matching decision for each address at the record's own time, then gives every contact whose flag was set with no record at all (older data, and seed data) a stop row and its address an agent's stop, then gives every address its current-state row (the `emailAddressStates` table, which sends read). It works through 100 rows at a time and schedules the next batch itself; the log shows each batch. It is safe to run again: rows already done are skipped. Until it has finished, a stop recorded earlier still holds its own contact, and adding or editing a contact at that address brings that address's older rows up to date first, but a link pressed for an address whose contacts have all moved away finds no older decision there.

**Text-message stops kept by phone number.** A STOP is kept for the number itself in each workspace (the `smsStops` table). To keep the stops made before that table existed, run the internal mutation `consent:backfillNumberStops` once on each deployment, after the release that added `smsStops` is deployed and before texting is switched on there: `npx convex run consent:backfillNumberStops '{"cursor":null}'` (add `--prod` only for the production deployment). It works through 100 records at a time and schedules the next batch itself. It is safe to run again: each number keeps one row, with the date of its first stop. It changes no contact and sends nothing. Until it has finished, an older stop is still found on a contact that is stopped, but not once that contact has been deleted.

To fill in the contact name keys, run the internal mutation `contacts:backfillNameKeys` once on each deployment after the release that added the `nameKey` and `nameDesc` contact fields is deployed: `npx convex run contacts:backfillNameKeys '{"cursor":null}'` (add `--prod` only for the production deployment). It works through 200 contacts at a time and schedules the next batch itself until every contact has both keys; no cursor needs to be passed by hand. It is safe to run again at any time: it changes only contacts whose keys are missing or out of date. Until it has finished, the Contacts list still shows everyone, but contacts added before that release sort at the top of the list going A to Z and at the bottom going Z to A, and people who share a date added, last contact or score may not be in name order among themselves. The same run also fills the match keys (`phoneKey`, `spousePhoneKey`, `mailingKey`) that a newcomer is matched by, so run it again after the release that added them; until it has finished, contacts added before that release are not yet found by those keys.

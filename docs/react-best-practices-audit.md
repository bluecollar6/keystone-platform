# Vercel React best-practices audit

Audited 2026-10-17 against the installed `vercel-react-best-practices` skill v1.0.0. This extends the security/release review with a React/Next.js audit across all eight rule categories. **The release still has open production blockers; this is not a blanket compliance certification.**

## Confirmed issues fixed

| Priority | Rule | Finding and change |
| --- | --- | --- |
| High | `bundle-dynamic-imports`, `bundle-conditional` | Contact profiles eagerly imported the email composer, SMS composer, contact form, and communication timeline. They now use module-scope `next/dynamic` boundaries and mount only when opened, with visible loading placeholders. The contact list also defers its create form. See `src/app/(dashboard)/dashboard/contacts/[id]/page.tsx` and `contacts/page.tsx`. |
| High | `bundle-dynamic-imports` | Tiptap was statically included in composer/template entry code. `src/components/shared/rich-text-editor.tsx` is now a small client-side loading boundary; the actual editor is in `rich-text-editor-content.tsx`. Its DOM-dependent implementation uses `ssr: false`. StarterKit's built-in Link is disabled so the separately configured Link extension is not registered twice. |
| High | `server-no-shared-module-state`, `rerender-lazy-state-init` | The auth-capable Convex client was mutable module state also evaluated during SSR. It is now initialized lazily once per mounted provider tree rather than shared across render trees. This removes shared mutable state; the audit did not demonstrate a prior cross-user data leak. |
| Medium | `bundle-conditional`, `async-parallel` | CSV parsing code now loads only for CSV uploads, while its import and the file read start concurrently. Excel parsing remains conditional on XLSX selection. QR and PDF libraries start loading together on download. Sequential contact-import mutations remain sequential because their merge/duplicate behavior depends on prior writes. |
| Medium | `rerender-split-combined-hooks`, `js-tosorted-immutable` | Contact pagination previously re-sorted the complete contact array for each page change. Sorting now has its own memo keyed to contacts/sort settings; pagination slices the sorted result. Sorting still operates on a copy and never mutates subscription data. Sort direction and field-mapping updates use functional state setters. |
| Medium | `rerender-defer-reads`, client data fetching | Dashboard search now subscribes only while its dropdown is open and its text matches the debounced term. Closing it or changing text releases the previous subscriptions. Contact activity is subscribed only when the Activity tab is visible; `useAuthedQuery` now accepts an explicit `skip`. |
| Medium | `client-localstorage-schema` | Notification preference keys are versioned and store only booleans. Reads/writes tolerate blocked storage or quota failures; legacy dismissal/registration choices are preserved during migration. See `src/lib/notification-preferences.ts`. |
| Low | `rendering-conditional-render` | Replaced a numeric `listing.price && JSX` condition so a zero price cannot render a stray text node. |

The earlier contact-form fix also follows `rerender-no-inline-components`: address fields are declared outside the form, preventing remount/focus loss on every edit. A source AST scan found one remaining uppercase nested component, `PrintableDoc`, created inside the one-shot PDF download handler. It is not a repeatedly rendered interactive child, so the remount rule does not justify moving its dynamically imported renderer into the initial bundle.

## Measured build-artifact changes

The same webpack production build and nonsecret placeholder public service settings were used for both measurements. Values below are **bytes after gzip**, summed over unique JavaScript chunks listed for the page's client entry in Next's client-reference manifest.

| Page client entry | Before | After | Reduction |
| --- | ---: | ---: | ---: |
| Contact profile | 318,716 | 55,675 | 82.5% |
| Contact list | 110,004 | 52,468 | 52.3% |
| Contact import | 102,435 | 96,673 | 5.6% |
| Template editor | 235,300 | 107,759 | 54.2% |

These figures are not full-route network transfer totals: shared root/runtime chunks, caching, prefetching, and later feature chunks affect actual browser downloads. The editor/composer code still downloads when used. No LCP, INP, or real-user speed improvement is claimed from this artifact comparison.

Reproduce the current measurement after a build with `node scripts/check-react-bundles.mjs`. The before values above were captured from the preceding version 0.2.0 local build before these audit changes.

## Remaining findings

| Priority | Rule / area | Evidence and next step |
| --- | --- | --- |
| Resolved | `server-auth-actions` | Tenant mutations/actions enforce database roles; settings require admin and billing requires owner. Admin pages use protected `adminApi` public wrappers. Role regressions are covered by backend tests. |
| Resolved | Bundle scope / auth | A single Clerk provider stays at the root for auth navigation; reactive Convex providers are scoped to dashboard/admin/portal groups. Missing configuration shows a setup error, and protected groups wait for a verified session. Real provider/hook integration tests cover the reported login crash. |
| P2 | Client payloads and pagination | Contact/transaction/admin lists receive full result arrays and paginate locally; search limits listings only after receiving them. Frontend memoization cannot remove network/read cost. Implement bounded server queries/projections and cursor pagination with the Convex performance/migration workflow. |
| Resolved | `rerender-dependencies` | Portal view logging is deduplicated by listing ID per navigation; reactive field updates no longer log an additional view for the same listing. |
| P2 | Third-party loading | Marketing animations still import full Motion, and Sentry's legacy client config includes replay integration and full tracing sampling. Profile their contribution with real traffic/service configuration; consider LazyMotion and deferred replay. Keep early error capture unless its tradeoff is explicitly accepted. |
| Resolved | Image rendering | Team avatars use explicit 40px Next Image dimensions and default lazy loading. Images remain unoptimized pending an approved avatar-host policy. The PDF image is named `PdfImage` to distinguish the non-HTML renderer. |

## Category coverage and intentional exceptions

| Skill category | Assessment |
| --- | --- |
| Waterfalls | Fixed independent module-load/file-read waits. Existing contact/organization/stat hooks are started alongside one another. Auth-dependent work, mutations with ordering requirements, and partial-send behavior were not blindly parallelized. |
| Bundle size | Added conditional chunk boundaries and measured four page entries. Explicit dynamic import paths remain statically analyzable. Next 16.4.2 already optimizes `lucide-react` imports; no unsupported icon deep imports or redundant config were introduced. Motion and replay follow-ups remain above. |
| Server performance | Static fonts remain at module scope. Removed shared mutable provider client state. React Server Component caching/LRU suggestions are not replacements for authenticated Convex subscriptions; no tenant data was put in a cross-request cache. Role enforcement and protected public admin wrappers are covered by regression tests. |
| Client fetching | Kept Convex's subscription/deduplication model rather than introducing a second SWR cache. Gated hidden search/activity subscriptions. Existing document listeners have cleanup; no scroll/touch listener required passive conversion. |
| Re-renders | Split sort from pagination, used functional updates, retained immutable data, and checked nested component declarations. No blanket `memo`/`useMemo` additions. Live subscriptions and local draft inputs were preserved. |
| Rendering | Heavy feature boundaries have loading UI and editor reserved space; unsafe numeric conditional corrected. Existing animation targets are div wrappers. Paginated tables do not justify adding content-visibility to every row without profiling. Remaining image and loading-shell opportunities require runtime review. |
| JavaScript | Reviewed sort/mutation behavior, imports, mapping, and repeated work. Retained Maps/Sets used in matching. No speculative global memo caches or microbenchmarked speed claims. |
| Advanced patterns | Client initialization is per provider mount; transient event/state behavior is covered by targeted tests. No useEffectEvent/ref abstraction was introduced without a demonstrated dependency problem. |

## Validation

- **236 tests passed across 32 files**, including the opt-in actual-workbook import/reimport and real Convex auth-provider tests.
- Vitest discovers `.test.tsx`; React regression tests actually run.
- ESLint and TypeScript pass without warnings; production dependency audit is clean.
- Production build passes with actual local Clerk/development Convex configuration.
- Authenticated local-browser checks verified dashboard, CRM, import, templates/editor, marketing lists and settings, with no captured runtime errors at completion. No LCP/INP or real-user performance improvement is claimed.
- Development backend was synchronized. Production rollout and external-provider acceptance remain blocked by missing service configuration; see the release review.
- `git diff --check` passes. Bundle figures above describe the earlier controlled before/after experiment, not current full-route transfer totals.

References: [installed skill](../.agents/skills/vercel-react-best-practices/SKILL.md), [Next lazy-loading guidance](https://nextjs.org/docs/app/guides/lazy-loading), [Next package-import optimization](https://nextjs.org/docs/app/api-reference/config/next-config-js/optimizePackageImports), and [security/release review](security-release-review.md).

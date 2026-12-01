# Meridian — discovery evidence

Status: discovery only, 2026-10-17. The user selected Meridian for shaping navigation, contacts, household details, and contact import. This record describes the existing implementation; it is not an approved design brief or an implementation contract.

## Existing navigation

`src/components/dashboard/sidebar-nav.tsx` exposes Dashboard, Contacts, Showings, Transactions, Task Manager, Campaigns, Templates, Newsletters, QR Codes, Social, Audiences, and Flyers. Dashboard layout also exposes global search, organization switching, notifications, settings, the account menu, and a New Contact shortcut. Mobile navigation currently uses an expandable menu.

The redesign must account for every destination; simplifying the visible navigation must not accidentally remove access. The grouping preference is awaiting the discovery answer.

## Contact browsing

`src/app/(dashboard)/dashboard/contacts/page.tsx` supports search, source filters, sorting by name/created date/last contacted/behavioral score, and 25-row local pagination. Search and create intent can arrive through URL parameters. The new-contact form is loaded only when opened.

The current frontend paginates locally over complete query results; the existence of a page control does not establish server-side scalability. The discovery answer will determine which daily task leads the proposed workspace.

## Contact and household details

`src/app/(dashboard)/dashboard/contacts/[id]/page.tsx` reads a single contact by its stable contact ID. Its existing tabs cover overview, communications timeline, activity, transactions, and documents. It exposes email/SMS composition, note logging, tag management, editing, unsubscribe status, and deletion confirmation.

`src/components/dashboard/contact-form.tsx` edits a primary name/email/phone, household-member name/email/phone, two structured addresses, source, tags, and notes. Household-member data is stored on the same contact record; there is no demonstrated arbitrary-member household model to assume from the visual concept. Additional family fields from imports are retained in labeled notes.

Current limitations that the brief must distinguish from functioning controls:

- The contact-detail Transactions and Documents panes show placeholder messages rather than linked records.
- The Schedule Showing button on this page currently has no action handler.
- The Meridian concept's contact owner, preferred email, household communications inclusion, and next-task panel are illustrative. A builder must verify data support and permission behavior rather than copy those labels as working facts. Contact-linked tasks exist in `convex/tasksCrud.ts`; the current detail page does not yet query them.
- Write authorization is enforced by backend roles. The reviewed contact components do not consistently condition all write controls on those roles, so a professional read-only presentation needs explicit treatment.

## Contact import

`src/app/(dashboard)/dashboard/contacts/import/page.tsx` has file selection, mapping, preview, import progress, and summary states. It accepts CSV/XLSX, limits file size to 5 MB and input to 10,000 contacts, previews ten records per page, and saves batches of 25.

Import options include explicit batch tags and skip/merge/overwrite duplicate handling. Mapping preserves primary/household information, both structured addresses, and extra family/contact details in notes. The browser verifies address-import support on its connected backend before the first save mutation. A failed check preserves the review; partial failures offer Skip duplicates recovery and report confirmed saves.

The demonstrated private workbook has 169 contacts and 23 columns. Keep its contents out of design artifacts. Use synthetic records to show long names, long emails, multiline addresses, missing fields, duplicate outcomes, permissions, and failure states.

## Existing safeguards

The redesign has to preserve organization scoping, verified authentication gates, role authorization, unsubscribe behavior, address mapping, duplicate matching, backend compatibility checks, and the separation between importing and sending/enrolling contacts.

The source implementation and current release limitations are documented in `docs/security-release-review.md`. This discovery pass did not change application code, backend configuration, or data.

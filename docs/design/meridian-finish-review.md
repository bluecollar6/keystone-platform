## verdict

1. Resolved — task composer discoverability. `.impeccable/review/meridian/mobile-task-inline-final.png` shows the inline form immediately below household actions, with Task title focused and Due date, Save task, and Cancel visible at 390×844. `src/components/dashboard/contact-details.tsx` now places the form in that location and uses a ref/effect reveal helper for both task actions, including repeated activation. The supplied capture intentionally records the focused, scrolled interaction state rather than a document-top capture.
2. Resolved — accessible formatting toggles. `src/components/shared/rich-text-editor-content.tsx` gives all four toggles explicit names and `aria-pressed` derived from subscribed editor state. `.impeccable/review/meridian/desktop-editor-toggle.png` shows Bold selected; the parent additionally reports keyboard Enter changed its programmatic state from false to true. This reviewer inspected source and the supplied screenshot, without driving a browser.
3. Resolved — admin plan palette. `src/app/(admin)/admin/organizations/page.tsx` now assigns all three plan tiers `bg-accent text-accent-foreground`, retaining visible tier text and separate semantic status styling. Verified from source; no admin privilege bypass or live mutation was used.

4. Resolved — repeated global New contact flow. `src/components/dashboard/contact-workspace.tsx:76` closes local creation state and removes `new=true` using `router.replace` while retaining current search/source and suppressing scroll; both Save and Cancel call it. The contacts route keys the workspace by search parameters, so subsequent navigation to `new=true` initializes an open form again. `test/unit/meridian-contact-workspace.test.tsx` covers both close paths and preserved filters. The parent reports a browser Cancel/reopen check succeeded without saving data, alongside 242 passing tests and lint/type checks. No composition changed.

No regressions from this fix batch are evident in the supplied interaction captures and changed source. This ship verdict covers the scored fixes, not the whole surface.

## remaining

Clear for the four reviewed fixes. Final build/check completion and post-review DESIGN.md remain the builder's delivery responsibilities; this verdict makes no production deployment or external-provider verification claim.

disposition: ship

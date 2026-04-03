# Phase 6: Transaction Management

**Priority:** P1
**Estimated effort:** 1 week
**Dependencies:** Phase 1 (contacts), Phase 2 (communications for notifications)

## Objective

Agents can track deals from contract to close with auto-populated checklists, deadline sync to Google Calendar, document management, and a reminder system.

## Tasks

### 6A: Transaction CRUD
- [ ] Create transaction: link to contact (required), property address, price, closing date, type (buyer/seller/dual), auto-populate checklist from template
- [ ] Transaction detail view: header (address, price, countdown), status badge, contact card, tabs for Checklist/Documents/Timeline/Notes, completion % and overdue count
- [ ] Transaction list: card/table layout, columns (address, contact, price, closing date, status, progress), filter by status, search by address/contact, sort by closing date
- [ ] Status transitions: Active → Pending → Closed, or Active/Pending → Canceled, logged in timeline

### 6B: Checklists & Deadlines
**Pre-built templates:**
- [ ] Buyer: 20 items from contract execution through closing day
- [ ] Seller: 16 items from listing agreement through closing day
- [ ] Dual: combined buyer + seller items

**Functionality:**
- [ ] Auto-populate on transaction creation from selected template
- [ ] Per item: name (editable), completed toggle, due date, completed date (auto or manual)
- [ ] Customization: add items at any position, remove, reorder (drag-and-drop), rename
- [ ] Visual indicators: overdue (red), due within 3 days (yellow), completed (green strikethrough)
- [ ] Progress bar: X of Y completed
- [ ] Bulk date adjustment: if closing date changes, prompt "Shift all deadlines by X days?"

### 6C: Document Management
- [ ] Upload via file picker or drag-and-drop, store in Convex file storage
- [ ] Document list: name, category, upload date, download link, delete
- [ ] Categories: Contract, Disclosure, HOA, Financing, Title, Insurance, Inspection, Other
- [ ] External signing links: optional URL field for DocuSign/Form Simplicity (open in new tab)
- [ ] Bulk download as ZIP

### 6D: Google Calendar Integration & Reminders
**Google Calendar:**
- [ ] OAuth per user (Settings > Integrations), store refresh token securely
- [ ] Create calendar event when due date set on checklist item (title: "{item} - {address}")
- [ ] Update event when date changes, remove when completed/deleted
- [ ] One-way sync (platform is source of truth)

**Task Management:**
- [ ] Create standalone task: title, description, due date, linked contact (optional), linked transaction (optional), assigned to (team tier), priority, status
- [ ] Task list in dashboard, filterable by status/priority/due date
- [ ] Tasks auto-create Google Calendar events when due date set

**Reminders:**
- [ ] In-app alerts: 1 day before, day-of, overdue (next day) — via daily Convex cron
- [ ] Optional email digest: morning email listing today's deadlines and overdue items
- [ ] "Upcoming Deadlines" dashboard widget: next 7 days across all transactions, overdue at top in red
- [ ] Calendar view: monthly with color-coded deadlines and tasks

## Acceptance Criteria
- [ ] Transaction created with all fields, checklist auto-populates from template
- [ ] Checklist items: add, remove, reorder, rename, toggle completion
- [ ] Due dates create Google Calendar events, update/remove on changes
- [ ] Overdue = red, due soon = yellow, completed = green strikethrough
- [ ] Progress bar accurate
- [ ] Closing date change offers bulk deadline adjustment
- [ ] Documents: upload, categorize, download, delete
- [ ] Google Calendar OAuth connects successfully
- [ ] Standalone tasks with calendar sync work
- [ ] Reminder alerts fire 1 day before, day-of, and overdue
- [ ] Dashboard widget shows next 7 days of deadlines
- [ ] Transaction list filters by status correctly

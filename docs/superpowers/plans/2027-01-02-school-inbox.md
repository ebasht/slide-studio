# School Inbox Implementation Plan

> **For agentic workers:** Implement task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Relay private messages from the school Telegram account into the staff chat and send staff Reply messages back as the school account, gated by `TELEGRAM_SCHOOL_INBOX`.

**Architecture:** Keep booking notifications as they are. Add a persistent GramJS listener started from `instrumentation.ts`, publish incoming private messages through the staff bot, store Reply mappings in Postgres, and handle staff replies in `POST /api/telegram/staff`. When the inbox is on, notifications reuse the same school session.

**Tech Stack:** Next.js 16.5.3, TypeScript, GramJS `telegram`, Telegram Bot API, Node test runner, Postgres.

## Global Constraints

- `TELEGRAM_SCHOOL_INBOX=true` enables the inbox. Any other value leaves it off.
- Tests use a throwaway local Postgres and never call live Telegram.
- Do not commit unless the user asks.
- Follow `.cursor/rules/safe-testing.mdc`.

## File map

- Create: `lib/notify/school-inbox-config.ts`, `school-inbox-config.test.ts`
- Create: `lib/notify/school-inbox-format.ts`, `school-inbox-format.test.ts`
- Create: `lib/notify/school-inbox-store.ts`
- Create: `lib/notify/school-inbox.ts`, `school-inbox.test.ts`
- Create: `lib/notify/school-client.ts`
- Modify: `lib/booking/schema.ts`, `lib/notify/telegram-staff.ts`, `lib/notify/telegram-school.ts`
- Modify: `app/api/telegram/staff/route.ts`, `lib/notify/staff-webhook.test.ts`
- Modify: `instrumentation.ts`, `.env.example`, `README.md`, `.cursor/rules/safe-testing.mdc`

## Tasks

### Task 1: Config and message format

- [ ] Write failing tests for `TELEGRAM_SCHOOL_INBOX` and the staff author line
- [ ] Implement config and format helpers
- [ ] Run isolated `npm test`

### Task 2: Incoming relay and Reply store

- [ ] Add `school_inbox_messages` and store helpers
- [ ] Write failing tests for text relay, attachment relay, duplicate skip, and disabled inbox
- [ ] Implement relay with injected school and bot clients
- [ ] Run isolated `npm test`

### Task 3: Staff Reply and webhook

- [ ] Write failing webhook tests for Reply text, Reply attachment, non-Reply ignore, disabled inbox, and existing reject/cancel reasons
- [ ] Handle Reply before the reason prompt, keep reason flow unchanged
- [ ] Run isolated `npm test`

### Task 4: Persistent school client and docs

- [ ] Start the listener from `instrumentation.ts` when the inbox is enabled
- [ ] Reuse the shared client for student notifications while the inbox is on
- [ ] Catch up private messages missed while disconnected
- [ ] Update `.env.example`, `README.md`, and the safe-testing rule
- [ ] Run isolated `npm test`, `npm run lint`, and isolated `npm run build`

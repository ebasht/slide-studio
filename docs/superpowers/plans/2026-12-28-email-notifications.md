# Email Notifications Implementation Plan

> **For agentic workers:** Implement task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Send booking emails through Yandex Cloud Postbox from the existing `notifyBookingEvent` pipeline.

**Architecture:** Keep Telegram as-is. Add `EmailProvider` + Postbox adapter, templates, and config. Dispatch stays the only booking notification entry. Student mail uses channel `email`; admin mail for a new site booking uses `email_admin` so retry/log rows do not collapse.

**Tech Stack:** Next.js 16.5.3, TypeScript, `@aws-sdk/client-sesv2`, Node test runner.

## Global Constraints

- No SMTP, Nodemailer, or custom mail server.
- No `NEXT_PUBLIC_` email secrets.
- `EMAIL_ENABLED=false` disables sending.
- Automated tests must not call Postbox.
- Mail failure must not roll back a booking.
- Domain links come from `SITE_URL`.
- Admin and Reply-To default in `.env.example`: `bashtan.e.a@gmail.com`.
- Do not commit unless the user asks.

## File map

- Create: `lib/notify/email-config.ts`, `email-config.test.ts`
- Create: `lib/notify/email-templates.ts`, `email-templates.test.ts`
- Create: `lib/notify/email-provider.ts`, `email-provider.test.ts`
- Create: `lib/notify/postbox-email-provider.ts`, `postbox-email-provider.test.ts`
- Create: `scripts/server-only-stub.mjs`
- Modify: `lib/notify/dispatch.ts`, `dispatch.test.ts`
- Modify: `lib/booking/schema.ts`, `lib/db.ts`
- Modify: `scripts/ts-ext-hooks.mjs`, `.env.example`, `README.md`
- Modify: `app/admin/bookings/booking-forms.tsx` channel label

## Tasks

### Task 1: Dependencies and test stub

- [ ] `npm install @aws-sdk/client-sesv2 server-only`
- [ ] Stub `server-only` in `scripts/ts-ext-hooks.mjs` so Node tests can import server modules

### Task 2: Config, templates, provider

- [ ] Write failing tests for config, templates, factory, Postbox command mapping
- [ ] Implement modules with `import "server-only"`
- [ ] Run `npm test`

### Task 3: Dispatch integration

- [ ] Update dispatch tests for student + admin email, skip/fail/retry
- [ ] Load booking comment, send through provider, stop excluding email from retry
- [ ] Force-disable real Postbox when `NODE_TEST_CONTEXT` is set unless a fake sender is injected
- [ ] Run `npm test`

### Task 4: Schema, env, docs

- [ ] Allow `email_admin` in `notification_log` and migrate existing CHECK
- [ ] Update `.env.example`, README, admin channel label
- [ ] Run `npm test`, `npm run lint`, `npm run build`

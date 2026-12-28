# Booking Rate Limit Implementation Plan

> **For agentic workers:** Implement task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Protect public booking and seat holds with Postgres rate limits and silent form checks. Admin booking stays unlimited.

**Architecture:** Public server actions read IP + `ss-booking-client` cookie, then call `lib/booking/rate-limit.ts` before `createSiteBooking` or `holdSeat`. Counters live in `booking_rate_events`. Domain `createSiteBooking` / `createAdminBooking` stay unlimited.

**Tech Stack:** Next.js 16.5.3 server actions, `headers()` / `cookies()`, Postgres, Node test runner.

## Global Constraints

- No captcha.
- Limits: 3 successful site bookings / 24h, 5 submit attempts / 10 min, 20 holds / 10 min, per IP and per cookie.
- Hidden field filled or submit faster than 3 seconds returns `Слишком много попыток записи. Попробуйте позже.`
- Admin booking is unlimited.
- Do not commit unless the user asks.

## File map

- Create: `lib/booking/rate-limit.ts`, `lib/booking/rate-limit.test.ts`
- Create: `scripts/next-headers-stub.mjs`
- Modify: `lib/booking/schema.ts`, `lib/db.ts`, `app/booking/actions.ts`, `components/booking-flow.tsx`, `components/booking.tsx`, `lib/booking/bookings.test.ts`, `scripts/ts-ext-hooks.mjs`, `app/globals.css`, `README.md`

## Tasks

### Task 1: Rate limiter

- [ ] Write failing tests for IP parsing, 3/day success cap, 5/10 min submit cap, 20/10 min hold cap, separate IP/cookie keys
- [ ] Add `booking_rate_events` and implement limiter with advisory lock
- [ ] Run `node --experimental-strip-types --import ./scripts/ts-ext.mjs --test lib/booking/rate-limit.test.ts`

### Task 2: Public actions and form

- [ ] Write failing tests: honeypot, fast submit, action over-limit, admin still works
- [ ] Wire `submitBookingAction` and `holdSeatAction`; issue cookie; add hidden form fields
- [ ] Update existing `submitBookingAction` tests with empty honeypot and old `formStartedAt`
- [ ] Run booking and rate-limit tests

### Task 3: Verify

- [ ] `npm test`, `npm run lint`, `npm run build`
- [ ] Browser: booking form still submits after 3 seconds; hidden field is not visible

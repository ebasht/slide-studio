# Technical SEO for Slide Studio

Date: 2026-12-21

## Goal

Prepare the Next.js site as a future replacement for the live Tilda site at `https://slide-studio.ru`. Search engines must be able to crawl, understand, and index the public pages, and old indexed URLs must permanently redirect to the new site.

This change is technical SEO only. Page copy, information architecture, and visual design stay as they are, except for the small markup fixes listed below.

## Out of scope

- Rewriting marketing copy
- New public sections such as dedicated `/team`, `/faq`, or `/contacts` pages
- Core Web Vitals / performance work
- Analytics, Yandex Metrica, Google Analytics, Search Console, or Webmaster verification tags
- Phone number, prices, or offer markup
- `Event` schema for schedule dates

## Canonical origin

All absolute URLs come from `SITE_URL`.

- If `SITE_URL` is set, use it with no trailing slash.
- If it is missing, use `https://slide-studio.ru`.
- Add `SITE_URL=https://slide-studio.ru` to `.env.example`.
- Do not commit secrets. `.env` stays untracked.

`metadataBase`, canonical URLs, Open Graph URLs, sitemap entries, robots sitemap/host, and JSON-LD URLs all use this origin.

`SITE_URL` must be available at build time, because metadata, sitemap, and robots are generated then. If production keeps `https://slide-studio.ru`, the default is enough.

## Indexable pages

These URLs are public and indexable:

- `/`
- `/programs`
- `/programs/winter`
- `/programs/safety`
- `/schedule`
- `/cars`

These URLs stay reachable but are not indexed:

- `/cookies` — `noindex, follow`
- `/admin` and `/admin/login` — `noindex, nofollow`
- 404 pages — `noindex, follow`

## Metadata

Root `app/layout.tsx` exports shared metadata:

- `metadataBase` from the canonical origin
- title template: `%s — Slide Studio`
- default title: `Контраварийное вождение в Москве и области — Slide Studio`
- default description: `Школа повышения водительского мастерства Slide Studio`
- Open Graph: `locale: ru_RU`, `type: website`, `siteName: Slide Studio`, default image `/hero/slide-1.jpg`
- Twitter: `summary_large_image`
- public default robots: `index, follow`

Each public page sets a unique title, description, canonical path, and matching Open Graph title/description/url. Descriptions are taken from existing site copy, not newly written marketing text.

| Path | Title | Description source |
| --- | --- | --- |
| `/` | default title above | default description above |
| `/programs` | `Программы вождения` | existing programs page intro |
| `/programs/winter` | `Зимняя программа` | winter `intro` from `content/site.ts` |
| `/programs/safety` | `Контраварийное вождение` | safety `intro` from `content/site.ts` |
| `/schedule` | `Расписание занятий` | existing schedule page intro |
| `/cars` | `Наши автомобили` | existing cars page intro |
| `/cookies` | `Использование cookie` | existing cookies page intro |

A small helper builds page metadata so titles, canonicals, and Open Graph fields stay consistent.

## Sitemap and robots

`app/sitemap.ts` lists only the six indexable URLs as absolute canonical URLs. `/cookies`, `/admin`, and 404 are omitted.

`app/robots.ts`:

- `User-Agent: *`
- `Allow: /`
- `Disallow: /admin`
- `Sitemap: {origin}/sitemap.xml`
- `Host: {host from origin}` for Yandex

## Redirects

Permanent redirects live in `next.config.ts`. Next.js emits 308 for `permanent: true`; that is the required permanent redirect for this project.

| Old path | Destination |
| --- | --- |
| `/team` | `/` |
| `/faq` | `/` |
| `/contacts` | `/` |
| `/pastevents` | `/schedule` |
| `/main_old` | `/` |
| `/old_header` | `/` |

`/team`, `/faq`, and `/contacts` go to `/` without hash fragments. The homepage already contains the team, FAQ, and contacts blocks.

## JSON-LD

Public pages include one JSON-LD `@graph` from the site layout.

Included types:

- `DrivingSchool` with name `Slide Studio`, canonical URL, email `slide.studio8@gmail.com`, YouTube `https://www.youtube.com/channel/UCJasfcmv0skjRqfJN_0OKEA`, existing school description, `areaServed` Москва and Московская область
- two `Place` nodes for Дмитровский автополигон and автодром в Дзержинском, using addresses from `content/site.ts`
- two `Course` nodes for the winter and safety programs, using existing titles and intros
- `FAQPage` only on the homepage, from the existing FAQ block
- `BreadcrumbList` on inner public pages

Not included: telephone, prices, offers, reviews as `Review`/`AggregateRating`, and `Event` for class dates.

JSON-LD is omitted from admin pages.

## Markup fixes required for SEO

These are technical corrections, not copy rewrites:

- Logo images get `alt="Slide Studio"`.
- Instructor photos get the person's name as `alt`.
- Fleet photos get the car name as `alt`.
- The homepage keeps one stable `h1`. Carousel slides no longer replace the page heading.
- The homepage FAQ section gets `id="faq"`.
- The schedule note that currently links to `https://slide-studio.ru/schedule` points to the internal `/schedule` page instead.
- 404 metadata includes `noindex`.

## Verification

After implementation:

1. `next build` succeeds.
2. `/robots.txt` allows `/`, disallows `/admin`, and points to the sitemap.
3. `/sitemap.xml` contains only the six indexable absolute URLs.
4. Homepage and program HTML include unique title, description, canonical, Open Graph tags, and JSON-LD.
5. Old Tilda paths permanently redirect to the destinations above.
6. `/admin` remains `noindex, nofollow` and disallowed in robots.
7. Homepage, programs, schedule, and cars still render correctly after `alt` and `h1` changes.
8. Browser check of the public pages confirms the visual layout is unchanged except for the intended markup fixes.

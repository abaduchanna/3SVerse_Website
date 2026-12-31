# 3S Verse

**Software, systems & operations.** 3S Verse designs and builds apps, websites, AI agents, dashboards, and process automation that cut the manual work and keep your operation moving — backed by 12+ years of real operations experience.

**Live:** [3sverse.com](https://3sverse.com)

## Products

| Product | What it does | Where |
| --- | --- | --- |
| **LeadLantern** | Compliance-first public business lead discovery for wireless retailers. Windows EXE | [LeadLantern](https://github.com/abaduchanna/LeadLantern) |
| **ChuckFiles** | Fast two-way file transfer between phone and computer over your own WiFi router — Android, iPhone/iPad, Windows and macOS | [ChuckFiles](https://github.com/abaduchanna/ChuckFiles) |
| **License Studio** | License / product / pricing management for the 3S Verse store (Lemon Squeezy powered) | [3SVerse_License_Studio](https://github.com/abaduchanna/3SVerse_License_Studio) |
| **MangoDisk** | Disk cleaner for Android — temp/log/cache sweep, large-file finder (50 MB+), review-then-clean, fully on-device | [MangoDisk](https://github.com/abaduchanna/MangoDisk) |
| **NetSpeedMeter** | Network speed display embedded in the Windows 10/11 taskbar (SetParent technique, TrafficMonitor-style) | [NetSpeedMeter](https://github.com/abaduchanna/NetSpeedMeter) |
| **LiveSharer** | Android assistant that shares your Facebook Live link to the Facebook groups you select | [LiveSharer](https://github.com/abaduchanna/LiveSharer) |
| **PostPourri** | One Windows console that schedules your campaign to LinkedIn, Facebook and Instagram | [PostPourri](https://github.com/abaduchanna/PostPourri) |
| **BuzzPoster** | Five local-first Chrome extensions that prepare and schedule your campaign posts on Facebook, Meta Planner, LinkedIn and YouTube | [BuzzPoster](https://github.com/abaduchanna/BuzzPoster) |
| **DashDownload** | Free and open download accelerator for Windows — multi-segment downloads, pause and resume | [DashDownload](https://github.com/abaduchanna/DashDownload) |
| **ReelRipper** | Free and open GUI video downloader for X (Twitter) — desktop app + cross-browser extension | [ReelRipper](https://github.com/abaduchanna/ReelRipper) |
| **BookmarkDownloader** | Download the videos from your browser bookmarks — dedupe, parallel downloads, mp4 up to 720p | [BookmarkDownloader](https://github.com/abaduchanna/BookmarkDownloader) |
| **GallaPOS** | Offline-first point of sale for shops in Pakistan — sales, inventory, GST invoices, WhatsApp invoices, Drive sync | [GallaPOS](https://github.com/abaduchanna/GallaPOS) |
| **TagTickler** | Free open-source toolkit for Etsy sellers — keyword research, tag generator, fee and profit calculator | [TagTickler](https://github.com/abaduchanna/TagTickler) |
| **3SVerse Bridge** | Encrypted operator bridge connecting desktops, browser extension relay, and automation agents | [3SVerse_Bridge](https://github.com/abaduchanna/3SVerse_Bridge) |

All shipped binaries live under **Releases** on each repository. The full source map of internal tools and automations (30+ repos) is tracked in [`app-repos/`](./app-repos).

## What's inside

This repository is a pnpm monorepo containing the 3S Verse web presence and its supporting services:

| Path | What it is |
| --- | --- |
| `artifacts/landing-page/` | The 3S Verse marketing site — React 19 + Vite + Tailwind CSS 4 + Framer Motion, with light/dark theme, contact form, and animated sections |
| `artifacts/api-server/` | Express 5 API backing the site's contact form (per-IP rate limiting + honeypot bot protection) |
| `artifacts/mockup-sandbox/` | Vite sandbox for UI mockups and design experiments |
| `app-repos/` | Product + tooling repositories (LeadLantern, ChuckFiles, License Studio, posters, bridge, automation bots) wired in as submodules |
| `lib/api-spec/` | OpenAPI source of truth for the API contract |
| `lib/api-zod/` | Zod schemas generated from the OpenAPI spec (Orval) |
| `lib/api-client-react/` | Typed React query hooks generated from the same spec |
| `lib/db/` | PostgreSQL schema + Drizzle ORM setup |

## Getting started

Requires Node.js 24 and [pnpm](https://pnpm.io).

```bash
pnpm install
pnpm --filter @workspace/landing-page run dev     # site on Vite dev server
pnpm --filter @workspace/api-server run dev       # API server on port 5000
```

## Useful commands

```bash
pnpm run typecheck                                 # typecheck across all packages
pnpm run build                                     # typecheck + build everything
pnpm --filter @workspace/api-spec run codegen      # regenerate API hooks + Zod schemas
pnpm --filter @workspace/db run push               # push DB schema changes (dev only)
```

Required environment: `DATABASE_URL` — Postgres connection string (API server + DB tooling).

## Contact

- Email: [Connect@3SVerse.com](mailto:Connect@3SVerse.com)
- Site: [3sverse.com](https://3sverse.com)

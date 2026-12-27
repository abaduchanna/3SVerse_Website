/**
 * Dealer Tools catalog — single source of truth for the license store.
 *
 * Used by BOTH the storefront UI (src/components/DealerStore.tsx) and the
 * serverless order API (netlify/functions/order.mts), so the server always
 * recomputes prices from this file and never trusts client-sent amounts.
 *
 * All prices in USD. Edit prices here and redeploy — nothing else to touch.
 */

export type ModelId = 'trial' | 'monthly' | 'annual' | 'lifetime';
/** How many PCs one license covers — self-serve picks 1–9 (audit F09:
 *  10+ PCs move to the district-quote flow: message us for pricing). */
export type PcCount = number;
export const PC_MIN = 1;
export const PC_MAX = 9;

/** Suffix shown after a price for recurring models — '' for one-time. */
export function modelPriceSuffix(model: ModelId): string {
  if (model === 'monthly') return '/mo';
  if (model === 'annual') return '/yr';
  return '';
}

/** Per-model billing explanation shown under the price in the store.
 *  `product` (optional) makes the annual savings % exact per product —
 *  the per-tool plans and the Full Bundle discount differently, and the
 *  % is computed against the CURRENT effective monthly price (launch
 *  sale now, list after it ends), so it stays true on both sides of Nov 1. */
export function modelBillingNote(model: ModelId, product?: Product): string {
  switch (model) {
    case 'monthly':
      return 'per month · cancel anytime';
    case 'annual': {
      if (product && product.prices.monthly > 0) {
        return `per year · save ${annualSavingsPct(product)}% vs monthly`;
      }
      return 'per year';
    }
    case 'lifetime':
      return 'one-time payment · permanent use · 1 year of updates included';
    default:
      return '7 days · 1 PC · no card needed';
  }
}

/** True for models that renew (shown on invoices + emails). */
export function isRecurringModel(model: ModelId): boolean {
  return model === 'monthly' || model === 'annual';
}

/**
 * Per-PC licensing, explained (audit: per-PC pricing can feel punitive
 * unless the site explains why it exists). Shown next to the PC picker.
 */
export const PER_PC_NOTE =
  'One PC can run every store you operate — most single-PC dealers need exactly one license. '
  + 'Extra PCs are for extra workstations (a second office, a colleague\u2019s desk): each seat is a separate '
  + 'activation with its own license key, support and updates, so each one is licensed separately.';

export interface ModelOption {
  id: ModelId;
  label: string;
  note: string;
}

export interface VolumeTier {
  /** Minimum PC count for this tier. */
  min: number;
  /** Per-PC price multiplier at this tier. */
  multiplier: number;
  /** Percent off per PC (display only). */
  offPct: number;
  /** Human label, '' when no discount. */
  label: string;
}

/**
 * Volume ladder — bigger PC counts cost less per PC (audit F09: shallower
 * tiers so deep discounts are reserved for annual/district contracts; 10+
 * PCs are quoted through the district flow instead of self-serve).
 * Ordered best-tier-first; pick the first tier whose min the count reaches.
 */
export const VOLUME_TIERS: VolumeTier[] = [
  { min: 1, multiplier: 1, offPct: 0, label: '' },
];

export function volumeTier(pcs: number): VolumeTier {
  const n = Math.max(PC_MIN, Math.floor(pcs || PC_MIN));
  return VOLUME_TIERS.find((t) => n >= t.min) ?? VOLUME_TIERS[VOLUME_TIERS.length - 1];
}

/** Next better volume tier above `pcs`, if any (for “add N more…” hints). */
export function nextVolumeTier(pcs: number): VolumeTier | undefined {
  const current = volumeTier(pcs);
  return VOLUME_TIERS.find((t) => t.min > current.min);
}

export function pcAllowedForModel(model: ModelId, pcs: number): boolean {
  if (!Number.isInteger(pcs) || pcs < PC_MIN || pcs > PC_MAX) return false;
  return model === 'trial' ? pcs === 1 : true;
}

export function pcLabel(pcs: number): string {
  return `${pcs} PC${pcs === 1 ? '' : 's'}`;
}

export interface Product {
  id: string;
  name: string;
  tagline: string;
  features: string[];
  /** Regular (list) price per model in whole USD. */
  prices: Record<ModelId, number>;
  /** Optional list price that takes over AUTOMATICALLY once the launch offer
   *  ends (endsAt passes): per-tool lifetime settles at the $999 price point
   *  and the bundle at $2,499 — no manual flip needed on Nov 1.
   *  Owner 2026-10-13: monthly does the SAME flip — $119/$299 sale during
   *  the window, then the $149/$450 list returns on Nov 1 (launch $89→$119
   *  per tool, $300→$299 bundle per the Oct 12 audit P0 monthly fix). */
  postLaunchPrices?: Partial<Record<ModelId, number>>;
  /** Launch-offer price per model in whole USD (optional — falls back to list). */
  launchPrices?: Partial<Record<ModelId, number>>;
}

/**
 * Launch offer — site-wide introductory discount with a REAL, enforced end
 * condition (audit: scarcity must be tied to an enforced deadline — no
 * fabricated "X of Y left" counters; the countdown counts to the fixed
 * cutoff below and list prices return automatically). Flip `active` to
 * false to end the promotion early.
 */
export const LAUNCH_OFFER = {
  active: false,
  label: 'Launch Offer',
  /* Audit v6 #1: urgency must apply to the buyer who reads it. Only the
     MONTHLY rate changes Nov 1 — lifetime does not — so the note now says
     exactly that, and gives lifetime buyers their own reason to act today
     (founding-customer pricing + 1 year of updates). */
  note: 'Monthly $119 per tool · $299 Full Bundle · lifetime $999 per tool · $2,499 Full Bundle — founding-customer pricing, 1 year of updates included.',
  /** ISO deadline for launch pricing — the storefront counts down to it.
   *  Flip `active` to false (or clear endsAt) when the promo ends. */
  endsAt: '',
} as const;

/**
 * US retail sale calendar (owner 2026-12-16: "USA ke jin days per discount
 * lagte hain wo sab lagai LS aur website per"). The standard US retail-sale
 * days, each with a matching date-restricted Lemon Squeezy discount code
 * that is created in the LS dashboard/API — the SAME windows below, so the
 * site shows "20% off" exactly when the checkout actually takes 20% off.
 *
 * How it works:
 *  - `activeSale()` returns the event whose window contains "now" (UTC instants
 *    precomputed for America/Chicago — no runtime timezone math).
 *  - perPcPrice() applies the event's pct to every paid model, so the
 *    storefront, the pricing page, the cart, the invoice AND the server
 *    order API all show the sale price with zero manual edits.
 *  - lsCheckoutUrl() appends ?checkout[discount_code]=<code> to every
 *    "Buy now" link, so the LS checkout auto-applies the code (customer
 *    never types anything). For subscriptions the code covers the first
 *    payment; renewals return to list.
 *
 * Percent ladder (owner defaults — edit pct here and it flows everywhere):
 *   Black Friday / Cyber Monday 25 · Christmas / New Year 20 ·
 *   Memorial Day / July 4 / Labor Day 15 · Valentine's / Presidents' /
 *   Easter / Halloween 10.
 */
export interface SaleEvent {
  /** LS discount code (uppercase alphanumeric, created in Lemon Squeezy). */
  code: string;
  /** Banner/badge label shown on the site. */
  label: string;
  /** Percent off (whole number). */
  pct: number;
  /** Window start, UTC ISO (America/Chicago midnight converted). */
  startsAtUTC: string;
  /** Window end, UTC ISO — EXCLUSIVE (sale invalid at this instant). */
  endsAtUTC: string;
}

export const SALE_CALENDAR: SaleEvent[] = [
  { code: 'CHRISTMAS20', label: 'Christmas Sale', pct: 20, startsAtUTC: '2026-12-15T06:00:00Z', endsAtUTC: '2026-12-27T06:00:00Z' },
  { code: 'NEWYEAR20', label: 'New Year Sale', pct: 20, startsAtUTC: '2027-01-01T06:00:00Z', endsAtUTC: '2027-01-08T06:00:00Z' },
  { code: 'VALENTINE10', label: "Valentine's Day Sale", pct: 10, startsAtUTC: '2027-02-12T06:00:00Z', endsAtUTC: '2027-02-15T06:00:00Z' },
  { code: 'PRESIDENTS10', label: "Presidents' Day Sale", pct: 10, startsAtUTC: '2027-02-15T06:00:00Z', endsAtUTC: '2027-02-16T06:00:00Z' },
  { code: 'EASTER10', label: 'Easter Spring Sale', pct: 10, startsAtUTC: '2027-03-25T05:00:00Z', endsAtUTC: '2027-03-30T05:00:00Z' },
  { code: 'MEMORIAL15', label: 'Memorial Day Sale', pct: 15, startsAtUTC: '2027-05-29T05:00:00Z', endsAtUTC: '2027-06-01T05:00:00Z' },
  { code: 'JULY415', label: 'Independence Day Sale', pct: 15, startsAtUTC: '2027-07-02T05:00:00Z', endsAtUTC: '2027-07-06T05:00:00Z' },
  { code: 'LABORDAY15', label: 'Labor Day Sale', pct: 15, startsAtUTC: '2027-09-04T05:00:00Z', endsAtUTC: '2027-09-07T05:00:00Z' },
  { code: 'HALLOWEEN10', label: 'Halloween Sale', pct: 10, startsAtUTC: '2027-10-29T05:00:00Z', endsAtUTC: '2027-11-01T05:00:00Z' },
  { code: 'BLACKFRIDAY25', label: 'Black Friday Sale', pct: 25, startsAtUTC: '2027-11-25T06:00:00Z', endsAtUTC: '2027-11-28T06:00:00Z' },
  { code: 'CYBERMONDAY25', label: 'Cyber Monday Sale', pct: 25, startsAtUTC: '2027-11-28T06:00:00Z', endsAtUTC: '2027-12-01T06:00:00Z' },
  { code: 'CHRISTMAS27', label: 'Christmas Sale', pct: 20, startsAtUTC: '2027-12-15T06:00:00Z', endsAtUTC: '2027-12-27T06:00:00Z' },
];

/** Last day of a sale as a US Central date, e.g. "December 26". The window end
 *  is exclusive, so the last valid day is one minute before it. */
export function saleEndLabel(sale: SaleEvent): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    timeZone: 'America/Chicago',
  }).format(Date.parse(sale.endsAtUTC) - 60_000);
}

/** The sale running RIGHT NOW (first calendar window containing `now`),
 *  or null between events. Windows never overlap by design. */
export function activeSale(now: number = Date.now()): SaleEvent | null {
  // Prerendered pages carry regular prices, so they never show an expired sale.
  if (import.meta.env.SSR) return null;
  for (const s of SALE_CALENDAR) {
    if (now >= Date.parse(s.startsAtUTC) && now < Date.parse(s.endsAtUTC)) return s;
  }
  return null;
}

/**
 * WhatsApp float button — paste the number in international format with no
 * +, spaces or dashes (e.g. '923001234567'). Leave '' to hide the button.
 */
export const WHATSAPP_NUMBER = '923393078683';
export const WHATSAPP_GREETING =
  'Hi 3SVerse — I have a question about the VidaPay dealer tools.';

export function whatsappLink(): string | null {
  if (!WHATSAPP_NUMBER) return null;
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(WHATSAPP_GREETING)}`;
}

/**
 * Product demo video — paste a YouTube embed URL (https://www.youtube.com/embed/VIDEO_ID)
 * or a Loom share link after recording the walkthrough. Leave '' to show the
 * "demo dropping soon" placeholder instead of an iframe.
 */
export const VIDEO_DEMO = {
  url: 'https://www.youtube.com/embed/vwU8vkcCQWs',
  kicker: 'See it before you buy it',
  title: 'Watch the tools work.',
  note: 'Raw screen recordings — portal in, clean Excel out. No production polish, because the tools are the point.',
} as const;

/** Short, captioned overview assembled from the real product recordings. */
export const OVERVIEW_DEMO = {
  kicker: 'Product demos — recorded from the real apps',
  title: 'See all three tools at work',
  note: 'Full walkthroughs of Rebate Filing and Incentive Extractor, plus the live Device Ordering interface.',
} as const;

/** Both published product demos — embedded on /demo, one per watch page.
 *  slug/published/durationISO feed the /watch/<slug>/ watch pages, the
 *  VideoObject JSON-LD injected by generate-routes.mjs and the video
 *  sitemap. `published` = date computed from YouTube's relative "N weeks
 *  ago" display (channel: 12 wks / 7 wks as of 2026-10-20), rounded to the
 *  day — YouTube blocks API/datacenter access so exact timestamps are not
 *  verifiable from here. */
export const DEMOS = [
  {
    id: '0QHZuXLBk74',
    slug: 'rebate-filing',
    title: 'VidaPay Rebate Filing — 27 claims in about 18 minutes',
    blurb: 'Put your claims in one Excel sheet and press Start Filing. In this recording the app filed 27 claims in about 18 minutes: 27 submitted, 0 failed.',
    dur: '1:03',
    durationISO: 'PT1M3S',
    published: '2026-12-26',
    fullId: 'vwU8vkcCQWs',
    fullDur: '19:11',
  },
  {
    id: 'FM31jxPrjFA',
    slug: 'incentive-extractor',
    title: 'VidaPay Incentive Extractor — four store reports in about seven minutes',
    blurb: 'One button signs in to each store, sets the dates and exports the report. In this recording four stores were done in about seven minutes: 4 successful, 0 failed.',
    dur: '1:01',
    durationISO: 'PT1M1S',
    published: '2026-12-26',
    fullId: 'Eij45OnT-lw',
    fullDur: '7:49',
  },
  {
    id: 'L9dbwAIElOM',
    slug: 'device-ordering',
    title: 'VidaPay Device Ordering — 12 phones for two stores from one list',
    blurb: 'Build the order one time and the app finds each phone, checks stock, fills the cart and submits it. In this recording: two stores and 12 phones from one list.',
    dur: '1:02',
    durationISO: 'PT1M2S',
    published: '2026-12-26',
    fullId: 'OTAQNsOqnuA',
    fullDur: '6:09',
  },
] as const;

/** YouTube channel — @3SVerse. */
export const YOUTUBE_URL = 'https://www.youtube.com/@3SVerse';

/**
 * Official downloads — served from the PUBLIC 3SVerse_Downloads repo,
 * which auto-syncs the newest build of each tool every 4 hours
 * (github.com/abaduchanna/3SVerse_Downloads → releases/latest). These are
 * versionless URLs: the same link always delivers the newest build, so
 * trial users and paid customers re-downloading updates never need a new
 * link. There is ONE build per tool: it opens as a free 7-day trial and
 * a license key unlocks the full version — paid delivery is the key
 * (emailed), not a separate file. Key authenticity is enforced inside
 * the app via Ed25519 signatures, so this link is safe to share anywhere.
 */
const TRIAL_BASE =
  'https://github.com/abaduchanna/3SVerse_Downloads/releases/latest/download/';

/* Switched to the PySide6/Qt builds (2026-11-22) — same license/trial
   behavior and automation logic as the retired Tkinter builds, new UI. */
export const TRIAL_DOWNLOADS: Record<string, string> = {
  extractor: `${TRIAL_BASE}VidaPay_Incentive_Extractor_Qt.exe`,
  ordering: `${TRIAL_BASE}VidaPay_Device_Ordering_Qt.exe`,
  rebate: `${TRIAL_BASE}VidaPay_Rebate_Filing_Qt.exe`,
  /* Bundle → the branded download page lists all three portable executables
     with live SHA-256 checksums. */
  bundle: '/download/',
};

/** Versionless trial download URL for a product ('' hides its button).
 *  With Turnstile switched on, trials route through the worker's /trial
 *  gate (one-click check, then 302 to the same GitHub asset) so bots cannot
 *  hammer the public release links; without it, the direct GitHub URL. */
export function trialDownloadUrl(productId: string): string {
  const direct = TRIAL_DOWNLOADS[productId] ?? '';
  if (TURNSTILE_SITE_KEY && productId !== 'bundle' && direct) {
    return `${PAID_DOWNLOAD.trialUrl}?product=${encodeURIComponent(productId)}`;
  }
  return direct;
}

export const TRIAL_DOWNLOAD = {
  label: 'Download free trial — runs without installation',
  note: 'Windows 10/11 · no installation · full 7-day trial built in · license key unlocks the same file',
} as const;

/**
 * Order intake + optional trial gate (Cloudflare Worker):
 * https://3sverse-downloads.abaduchanna.workers.dev
 * The storefront POSTs every order to orderInboxUrl — the worker files it
 * into vidapay-license-server/ledger/orders_inbox/<ref>.json so the
 * License Studio "Orders" tab shows pending orders live (key issue
 * prefills straight from the order). Downloads themselves no longer go
 * through this worker: the one official build is public (see
 * TRIAL_DOWNLOADS above) and paid delivery is the license key.
 */
export const PAID_DOWNLOAD = {
  gatewayUrl: 'https://3sverse-downloads.abaduchanna.workers.dev/download',
  /* Order intake: the storefront POSTs every order here too — the worker
     files it into vidapay-license-server/ledger/orders_inbox/<ref>.json so
     the License Studio "Orders" tab shows pending orders live (key issue
     prefills straight from the order). Must match gatewayUrl origin. */
  orderInboxUrl: 'https://3sverse-downloads.abaduchanna.workers.dev/order',
  /* Capture worker (dormant until deployed — setup:
     app-repos/3sverse-capture-worker/SETUP.md): stores contact/review
     submissions into the ledger repo (ledger/captures/…) BEFORE the email
     copy goes out, so the seller keeps the full history. The forms try it
     first and silently skip it while it is offline. Must match the
     orderInboxUrl workers.dev account. */
  captureContactUrl: 'https://3sverse-capture.abaduchanna.workers.dev/contact',
  captureReviewUrl: 'https://3sverse-capture.abaduchanna.workers.dev/review',
  /* Turnstile-gated free-trial entry (worker /trial → public GitHub release).
     Only used when TURNSTILE_SITE_KEY is set below. */
  trialUrl: 'https://3sverse-downloads.abaduchanna.workers.dev/trial',
  contactRelayUrl: 'https://3sverse-downloads.abaduchanna.workers.dev/contact',
  label: 'Download your licensed software',
  note: 'Enter the order number from your invoice (3SV-…).',
  contactEmail: 'Connect@3SVerse.com',
} as const;

/**
 * Cloudflare Turnstile site key (public by design) — bot protection for the
 * contact/review forms, the order intake and BOTH download paths. Create one
 * free: dash.cloudflare.com → Turnstile → Add site (domain: 3sverse.com) →
 * copy the Site Key here, and the widget's SECRET key into the download-
 * gateway worker env (TURNSTILE_SECRET_KEY), then redeploy both. While ''
 * no widget renders, forms post as before and trial links go straight to
 * GitHub. See download/3sverse-download-gateway/README.md for the checklist.
 */
export const TURNSTILE_SITE_KEY = '';

/**
 * Full Bundle — each bundle license runs all three tools on one Windows PC,
 * so one bundle covers two PCs. The storefront hides the
 * PC picker on the bundle card and states the inclusion clearly.
 */
export const BUNDLE_EACH = 2;

export function bundleLicenseNote(): string {
  return 'all 3 tools on 2 Windows PCs';
}

/**
 * Lemon Squeezy hosted checkout URLs — the AUTOMATED sales path.
 *
 * Key format: `${productId}:${model}`. The store card renders a "Buy now"
 * button whenever a URL exists for the selected product + model. Card,
 * PayPal, Apple Pay and Google Pay are handled on Lemon Squeezy's SSL page,
 * and the 3sverse-webhooks worker (LS webhook -> branded invoice email ->
 * paid -> Ed25519 key -> private ledger) delivers license keys AUTOMATICALLY
 * right after payment — no manual step.
 *
 * The manual "Add + Place order" flow (Wise / PayPal
 * receipt) stays available for every product: it is the fallback for
 * PC-volume quotes and invoice customers.
 *
 * Phase 3 (2026-10-06, store went LIVE): the store passed Lemon Squeezy
 * approval, so all 12 SKUs were RE-CREATED as real (non-test) products via
 * the Bridge dashboard automation — the old test-mode products below stayed
 * test data and are replaced here by the live checkouts scraped from the
 * public store page. Same names, same prices (lifetime charges the
 * $999-per-tool / $2,499-bundle price point — during AND after the launch
 * offer; the launch window only shows the strikethrough savings vs the old
 * $1,299/$1,499/$1,699 list).
 * The 3sverse-webhooks worker maps each variant to the right plan
 * (per-tool keys license only that tool; bundle keys license all three).
 */
export const LS_CHECKOUT: Record<string, string> = {
  /* Full Bundle (live products 1416630 / 1416636 / 1416648) */
  'bundle:monthly': 'https://3sverse.lemonsqueezy.com/checkout/buy/6ea77a18-4d29-4e19-b2f6-4566c216b488',
  'bundle:annual': 'https://3sverse.lemonsqueezy.com/checkout/buy/52ae7bbb-27c6-4c9f-862b-7a48a6e8c1bb',
  'bundle:lifetime': 'https://3sverse.lemonsqueezy.com/checkout/buy/7f7ac4ab-b98d-44ea-b3d2-770bfe2afe6d',
  /* VidaPay Incentive Extractor (live products 1416470 / 1416484 / 1416496) */
  'extractor:monthly': 'https://3sverse.lemonsqueezy.com/checkout/buy/ed9deb2d-24b3-4462-95ed-7d5be5e9b50b',
  'extractor:annual': 'https://3sverse.lemonsqueezy.com/checkout/buy/6b69569a-d5aa-4d31-80e0-ea59eb2d2434',
  'extractor:lifetime': 'https://3sverse.lemonsqueezy.com/checkout/buy/1d9e8a4e-06b9-4c03-a83b-8b16bec7cb8a',
  /* VidaPay Device Ordering (live products 1416532 / 1416543 / 1416562) */
  'ordering:monthly': 'https://3sverse.lemonsqueezy.com/checkout/buy/e8aa4316-ee84-40b3-abdb-68fe8baada38',
  'ordering:annual': 'https://3sverse.lemonsqueezy.com/checkout/buy/35349166-a681-4da9-a58f-b817e9f95672',
  'ordering:lifetime': 'https://3sverse.lemonsqueezy.com/checkout/buy/a8ff048b-c853-4392-9543-70a615f8762d',
  /* VidaPay Rebate Filing (live products 1416570 / 1416608 / 1416619) */
  'rebate:monthly': 'https://3sverse.lemonsqueezy.com/checkout/buy/860827c8-01b5-457a-ba4f-f64ebc1b50fc',
  'rebate:annual': 'https://3sverse.lemonsqueezy.com/checkout/buy/4b7e1637-163b-4fc5-9607-408d49c734a2',
  'rebate:lifetime': 'https://3sverse.lemonsqueezy.com/checkout/buy/72a1525e-5da7-41ad-87f2-666d32e8bb1c',
};

/** LS hosted-checkout URL for a product+model, '' when not automated yet.
 *  While a sale is live, the matching LS discount code is pre-applied via
 *  the documented ?checkout[discount_code]= param — the customer lands on
 *  the checkout with the sale price already shown, nothing to type. */
export function lsCheckoutUrl(productId: string, model: string): string {
  const base = LS_CHECKOUT[`${productId}:${model}`] ?? '';
  if (!base) return '';
  const sale = activeSale();
  return sale
    ? `${base}?checkout%5Bdiscount_code%5D=${encodeURIComponent(sale.code)}`
    : base;
}

export const PRODUCTS: Product[] = [
  {
    id: 'extractor',
    name: 'VidaPay Incentive Extractor',
    tagline: 'IMEI-level incentive & activation extraction, store by store.',
    features: [
      'Per-store incentive dashboards in one run',
      'IMEI + activation detail export',
      'One-click Excel workbook output',
      'Runs under your own dealer login — portal security checks stay user-controlled',
    ],
    /* Owner 2026-10-08: monthly sale 89 (list 149 returns Nov 1) + the $999
       per-tool lifetime price point (standing price from Nov 1). The list
       anchors are what the strikethrough/discount badges compare against.
       Owner 2026-10-13: launch monthly raised 89 → 119 (audit P0 — bundle
       must stay cheaper than 3 separate monthly licenses). */
    prices: { trial: 0, monthly: 119, annual: 599, lifetime: 1299 },
    launchPrices: { trial: 0, monthly: 119, lifetime: 999 },
    postLaunchPrices: { lifetime: 999, monthly: 119 },
  },
  {
    id: 'ordering',
    name: 'VidaPay Device Ordering',
    tagline: 'Guided device ordering with store login management.',
    features: [
      'Store-by-store ordering flow',
      'Built-in store login manager',
      'Portal verification steps pause for your approval — nothing bypasses you',
      'Runs on a second screen with limited supervision',
    ],
    prices: { trial: 0, monthly: 119, annual: 599, lifetime: 1499 },
    launchPrices: { trial: 0, monthly: 119, lifetime: 999 },
    postLaunchPrices: { lifetime: 999, monthly: 119 },
  },
  {
    id: 'rebate',
    name: 'VidaPay Rebate Filing',
    tagline: 'Bulk rebate claim filing with per-claim status tracking.',
    features: [
      'Bulk claim filing from Excel',
      'Claim templates + validation',
      'Store login management built in',
      'Per-claim status tracking',
    ],
    prices: { trial: 0, monthly: 119, annual: 699, lifetime: 1699 },
    launchPrices: { trial: 0, monthly: 119, lifetime: 999 },
    postLaunchPrices: { lifetime: 999, monthly: 119 },
  },
  {
    id: 'bundle',
    name: 'VidaPay Full Bundle',
    tagline: 'Use all three tools on two Windows PCs for one price.',
    features: [
      'Incentive Extractor + Device Ordering + Rebate Filing',
      'Covers two Windows PCs for the price shown',
      'All three tools on each of two Windows PCs',
      'Priority support',
    ],
    /* Owner 2026-10-08: bundle monthly = $300 now, $450 list returns Nov 1.
       Owner 2026-10-13: launch monthly 300 → 299 (audit P0 — the bundle is
       now strictly cheaper than 3 × $119 separate monthly licenses).
       Owner 2026-10-13 (later): bundle annual 999 → 1,300.
       Owner 2026-10-13 (later still): 1,300 → 1,299 (charm pricing). Annual
       has no launch variant — $1,299/yr holds on both sides of Nov 1.
       Savings % copy ("save up to X%") recomputes itself from this number. */
    prices: { trial: 0, monthly: 299, annual: 1299, lifetime: 2499 },
    launchPrices: { trial: 0, monthly: 299, lifetime: 2499 },
    postLaunchPrices: { lifetime: 2499, monthly: 299 },
  },
];

/** PCs allowed per model — trials are always exactly 1 PC. */
export function seatsAllowedForModel(model: ModelId): PcCount[] {
  return model === 'trial' ? [1] : [
    ...Array.from({ length: PC_MAX - PC_MIN + 1 }, (_, i) => i + PC_MIN),
  ];
}

/** Annual-plan savings vs the CURRENT effective monthly price (launch-aware:
 *  vs the $119/$299 sale today, vs the $149/$450 list after it ends) — the
 *  “save X% vs monthly” line never lies on either side of Nov 1. */
export function annualSavingsPct(product: Product): number {
  const m = activeListPrice(product, 'monthly');
  if (m <= 0) return 0;
  return Math.round((1 - activeListPrice(product, 'annual') / (m * 12)) * 100);
}

/** Best annual savings across the catalog (the “save up to X%” copy). */
export function maxAnnualSavingsPct(): number {
  return Math.max(...PRODUCTS.map((p) => annualSavingsPct(p)));
}

/** Lowest per-tool annual price in the catalog — anchors the "from $X/yr"
 *  copy (audit v7: "save up to 72%" floated without a number a dealer can
 *  see; annual has no launch variant, so this figure never changes Nov 1). */
export function annualFrom(): number {
  return Math.min(...PRODUCTS.map((p) => perPcPrice(p, 'annual', 1)));
}

/** Billing-model pills — notes computed from the catalog so the monthly
 *  price and the annual savings % update themselves when the launch window
 *  ends (owner 2026-10-08: math must stay correct without manual edits). */
export const MODELS: ModelOption[] = (() => {
  const perTool = PRODUCTS.find((p) => p.id === 'extractor')!;
  return [
    { id: 'trial', label: '7-Day Free Trial', note: 'Full features, 7 days, 1 PC — no card needed' },
    { id: 'monthly', label: 'Monthly', note: `${formatUSD(perPcPrice(perTool, 'monthly', 1))}/mo per tool — cancel anytime` },
    { id: 'annual', label: 'Annual', note: `From ${formatUSD(annualFrom())}/yr per tool — save up to ${maxAnnualSavingsPct()}% vs monthly, every update included` },
    { id: 'lifetime', label: 'Lifetime', note: 'Founding-customer launch price — pay once, runs forever. Includes 1 year of portal-change updates; after that an optional $199/yr update plan (your installed copy never stops working).' },
  ] as ModelOption[];
})();

/** Effective per-PC price after launch offer + US-sale calendar + volume
 *  tier. Sale pct applies to every paid model (trial stays free); the result
 *  keeps exact cents (e.g. 20% off $119 = $95.20) so the displayed price
 *  always matches the LS checkout charge. */
export function perPcPrice(product: Product, model: ModelId, pcs: number): number {
  const tier = volumeTier(pcs);
  let eff = activeListPrice(product, model);
  if (launchLive()) {
    const launch = product.launchPrices?.[model];
    if (typeof launch === 'number') eff = launch;
  }
  const base = eff * tier.multiplier;
  const sale = activeSale();
  if (sale && base > 0) return Math.round(base * (100 - sale.pct)) / 100;
  return base;
}

/** Price with NO promotion applied, for the whole license (per-PC list × PCs).
 *  Uses the ACTIVE list — during launch the original list (strikethrough
 *  anchor), after it ends the post-launch price point. */
export function listPrice(product: Product, model: ModelId, pcs: number): number {
  const base = activeListPrice(product, model);
  return Math.round(base * Math.max(PC_MIN, pcs || PC_MIN));
}

/** Total price for one license line (per-PC effective × PCs). */
export function unitPrice(product: Product, model: ModelId, pcs: number): number {
  return perPcPrice(product, model, pcs) * Math.max(PC_MIN, pcs || PC_MIN);
}

/** Percent off the per-PC list price (launch offer + volume combined; 0 when none). */
export function discountPercent(product: Product, model: ModelId, pcs: number): number {
  const base = activeListPrice(product, model);
  if (base <= 0) return 0;
  const eff = perPcPrice(product, model, pcs);
  if (eff >= base) return 0;
  return Math.round((1 - eff / base) * 100);
}

export function productById(id: string): Product | undefined {
  return PRODUCTS.find((p) => p.id === id);
}

/** Launch window check — auto-expires at endsAt, so the storefront, the
 *  Pricing page and the server order API all flip to the post-launch price
 *  point ($999 per tool / $2,499 bundle) on Nov 1 with no manual step. */
export function launchLive(now: number = Date.now()): boolean {
  if (!LAUNCH_OFFER.active) return false;
  if (!LAUNCH_OFFER.endsAt) return true;
  return now <= new Date(LAUNCH_OFFER.endsAt).getTime();
}

/** The list price in force RIGHT NOW: during the launch window this is the
 *  original list (the strikethrough anchor); after it ends, the post-launch
 *  price point takes over automatically when one is defined. */
export function activeListPrice(product: Product, model: ModelId): number {
  if (!launchLive()) {
    const post = product.postLaunchPrices?.[model];
    if (typeof post === 'number') return post;
  }
  return product.prices[model] ?? 0;
}

/** Whole amounts render without cents ($119); fractional amounts (sale
 *  prices like $95.20) render with exactly two decimals — the displayed
 *  price must match what the checkout charges. */
export function formatUSD(amount: number): string {
  const nonWhole = Math.abs(amount % 1) > 0.004;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: nonWhole ? 2 : 0,
    maximumFractionDigits: nonWhole ? 2 : 0,
  }).format(amount);
}

/**
 * VERIFIED REVIEWS — how this works (audit fix: anonymous testimonials kill
 * trust, so the site ships with ZERO invented reviews).
 *
 * 1. A dealer submits the review form on the site (#reviews).
 * 2. The submission lands in the Connect@3SVerse.com inbox
 *    (subject: "New dealer review — ...").
 * 3. Verify the person against your license records, then — and only then —
 *    add an entry below and redeploy. It appears on the site instantly.
 *
 * Publish the reviewer's FIRST NAME + store/city at minimum (audit: named
 * reviews are 3x more persuasive; anonymous ones read as fabricated).
 * Leave the array empty to keep the honest "no published reviews yet" state.
 */
export interface DealerReview {
  /** The review text, as the dealer wrote it (lightly formatted is fine). */
  quote: string;
  /** First name + last initial, e.g. 'John D.' */
  name: string;
  /** Store/city line, e.g. 'Total Wireless dealer · Houston, TX' */
  org: string;
  /** Two-letter avatar, e.g. 'JD' */
  initials: string;
  /** 1–5 stars the dealer gave. */
  stars: number;
  /** Month/year published, e.g. 'Oct 2026'. */
  date: string;
}

export const REVIEWS: DealerReview[] = [
  {
    quote: 'Time saving tools, it\'s great for daily tasks.',
    name: 'Reportify Solutions',
    org: 'VidaPay Full Bundle · Houston, TX',
    initials: 'RS',
    stars: 4,
    date: 'Sep 2026',
  },
];

/** One delivery promise per payment method. Every page reads these two lines. */
export const DELIVERY = {
  instant: 'by email within minutes of a card or PayPal checkout',
  invoice: 'within 2 business hours on business days (US Central), or first thing next morning for after-hours orders',
} as const;

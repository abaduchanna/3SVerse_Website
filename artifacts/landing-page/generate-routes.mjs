#!/usr/bin/env node
/**
 * generate-routes.mjs — post-vite-build step (run after `vite build`).
 *
 * GitHub Pages has no SPA fallback, so deep paths used to hit the 404 shim
 * (status 404 + JS redirect). Google Search Console therefore saw every
 * friendly shortcut as "Not found (404)" and none of the legal/download
 * views were indexable.
 *
 * This script turns each friendly shortcut into a REAL, indexable page:
 *   dist/public/<route>/index.html  — served by Pages with status 200.
 *
 * Each generated page:
 *   - is the full app bundle (same index.html), so the view renders
 *   - has its own <title>, <meta description> and <link rel="canonical">
 *     (replacing the homepage ones, so Google indexes clean URLs)
 *   - carries a tiny head-level shim that maps the path onto its
 *     hash-routed view (same mapping the 404 shim used) BEFORE the app
 *     bundle executes. /order needs no shim — wouter serves it at the
 *     real path.
 *
 * Aliases: /trial -> canonical /download/ (merged by Google, not in sitemap).
 * /order/ ships noindex,follow (functional tool page, not content).
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url)); // package root (script lives at package root)
const dist = join(root, "dist", "public");
const indexHtml = join(dist, "index.html");

const SITE = "https://3sverse.com";

const ROUTES = {
  privacy: {
    title: "Privacy Policy — 3S Verse",
    description:
      "What 3S Verse collects, why, and the dealership data that never leaves your machines. Plain-language privacy policy for wireless dealers.",
    robots: "index,follow",
    canonical: `${SITE}/privacy/`,
    shim: "#/privacy",
  },
  terms: {
    title: "Terms & Conditions — 3S Verse",
    description:
      "The rules of doing business with 3S Verse: licenses, delivery, support and fair use — stated once, precisely, in plain English.",
    robots: "index,follow",
    canonical: `${SITE}/terms/`,
    shim: "#/terms",
  },
  refund: {
    title: "Refund Policy — 3S Verse",
    description:
      "30-day money-back guarantee on every 3S Verse license: if a tool does not do what the site promises on your dealership's data, you get a full refund.",
    robots: "index,follow",
    canonical: `${SITE}/refund/`,
    shim: "#/refund",
  },
  eula: {
    title: "End-User License Agreement — 3S Verse",
    description:
      "What your 3S Verse license covers: machines, seats, updates and the red lines — written to be read, not skimmed past.",
    robots: "index,follow",
    canonical: `${SITE}/eula/`,
    shim: "#/eula",
  },
  security: {
    title: "Security — 3S Verse",
    description:
      "Local-first by design: your dealership's data stays on your machines. How 3S Verse tools handle, store and never ship your data.",
    robots: "index,follow",
    canonical: `${SITE}/security/`,
    shim: "#/security",
  },
  about: {
    title: "About — VidaPay Tools for Wireless Retail Dealers — 3S Verse",
    description:
      "Operator-built VidaPay dealer tools: rebate filing, incentive extraction, device ordering and store operations software for Total Wireless retail — local-first, runs on your PC under your own login. Our mission and how we work, in plain English.",
    robots: "index,follow",
    canonical: `${SITE}/about/`,
    shim: "#/about",
  },
  pricing: {
    title: "Pricing — VidaPay Rebate, Incentive & Device Ordering Tools — 3S Verse",
    description:
      "Per-PC pricing for the VidaPay dealer tools wireless retail stores run on — rebate claim filing, incentive extraction, device ordering. Free 7-day trial built into every download, lifetime one-time or monthly/annual plans, 30-day money-back guarantee.",
    robots: "index,follow",
    canonical: `${SITE}/pricing/`,
    shim: "#/pricing",
  },
  download: {
    title: "Download Free Trials — VidaPay Rebate, Incentive & Ordering Tools — 3S Verse",
    description:
      "Free trials of every VidaPay workflow tool for Total Wireless dealers and retail store operations — rebate filing, incentive extraction, device ordering, inventory audits. Run each one on your own dealership data before you pay a cent.",
    robots: "index,follow",
    canonical: `${SITE}/download/`,
    shim: "#/download",
  },
  demo: {
    title: "Watch the demos — VidaPay Rebate Filing & Incentive Extractor — 3S Verse",
    description:
      "One-minute videos of the 3S Verse VidaPay dealer tools, recorded from the real apps: 27 rebate claims filed in about 18 minutes, four store reports in about seven minutes, and 12 phones ordered from one list.",
    robots: "index,follow",
    canonical: `${SITE}/demo/`,
    shim: "#/demo",
  },
  // One video per watch page — this is what clears Google Search
  // Console's "Video isn't on a watch page" validation. The VideoObject
  // JSON-LD is injected server-side into each page head. Keep the video
  // metadata in sync with DEMOS in src/lib/catalog.ts.
  "watch/rebate-filing": {
    title: "VidaPay Rebate Filing — full walkthrough (video) — 3S Verse",
    description:
      "Watch the complete VidaPay rebate filing flow, step by step: pull claims from the portal, file them, and track the money — recorded from the real app, no mockups.",
    robots: "index,follow",
    canonical: `${SITE}/watch/rebate-filing/`,
    shim: "#/watch/rebate-filing",
    jsonld: {
      "@context": "https://schema.org",
      "@type": "VideoObject",
      name: "VidaPay Rebate Filing — 27 claims in about 18 minutes",
      description:
        "Put your claims in one Excel sheet and press Start Filing. In this recording the app filed 27 claims in about 18 minutes: 27 submitted, 0 failed. Recorded from the real app.",
      thumbnailUrl: [
        "https://i.ytimg.com/vi/0QHZuXLBk74/maxresdefault.jpg",
        "https://i.ytimg.com/vi/0QHZuXLBk74/hqdefault.jpg",
      ],
      uploadDate: "2026-12-26",
      duration: "PT1M3S",
      embedUrl: "https://www.youtube.com/embed/0QHZuXLBk74",
      contentUrl: "https://www.youtube.com/watch?v=0QHZuXLBk74",
      mainEntityOfPage: `${SITE}/watch/rebate-filing/`,
      isFamilyFriendly: true,
      publisher: {
        "@type": "Organization",
        name: "3S Verse",
        url: `${SITE}/`,
        logo: { "@type": "ImageObject", url: `${SITE}/logo.png` },
      },
    },
  },
  "watch/incentive-extractor": {
    title: "VidaPay Incentive Extractor — portal to Excel (video) — 3S Verse",
    description:
      "Watch incentive data pulled straight from the VidaPay portal into a clean Excel sheet — recorded from the real app, no mockups.",
    robots: "index,follow",
    canonical: `${SITE}/watch/incentive-extractor/`,
    shim: "#/watch/incentive-extractor",
    jsonld: {
      "@context": "https://schema.org",
      "@type": "VideoObject",
      name: "VidaPay Incentive Extractor — four store reports in about seven minutes",
      description:
        "One button signs in to each store, sets the dates and exports the report. In this recording four stores were done in about seven minutes: 4 successful, 0 failed. Recorded from the real app.",
      thumbnailUrl: [
        "https://i.ytimg.com/vi/FM31jxPrjFA/maxresdefault.jpg",
        "https://i.ytimg.com/vi/FM31jxPrjFA/hqdefault.jpg",
      ],
      uploadDate: "2026-12-26",
      duration: "PT1M1S",
      embedUrl: "https://www.youtube.com/embed/FM31jxPrjFA",
      contentUrl: "https://www.youtube.com/watch?v=FM31jxPrjFA",
      mainEntityOfPage: `${SITE}/watch/incentive-extractor/`,
      isFamilyFriendly: true,
      publisher: {
        "@type": "Organization",
        name: "3S Verse",
        url: `${SITE}/`,
        logo: { "@type": "ImageObject", url: `${SITE}/logo.png` },
      },
    },
  },
  "watch/device-ordering": {
    title: "VidaPay Device Ordering — Excel to portal, automatically (video) — 3S Verse",
    description:
      "Watch handset orders placed automatically for every store, straight from an Excel inventory sheet — recorded from the real app, no mockups.",
    robots: "index,follow",
    canonical: `${SITE}/watch/device-ordering/`,
    shim: "#/watch/device-ordering",
    jsonld: {
      "@context": "https://schema.org",
      "@type": "VideoObject",
      name: "VidaPay Device Ordering — 12 phones for two stores from one list",
      description:
        "Build the order one time and the app finds each phone, checks stock, fills the cart and submits it. In this recording: two stores and 12 phones from one list. Recorded from the real app.",
      thumbnailUrl: [
        "https://i.ytimg.com/vi/L9dbwAIElOM/maxresdefault.jpg",
        "https://i.ytimg.com/vi/L9dbwAIElOM/hqdefault.jpg",
      ],
      uploadDate: "2026-12-26",
      duration: "PT1M2S",
      embedUrl: "https://www.youtube.com/embed/L9dbwAIElOM",
      contentUrl: "https://www.youtube.com/watch?v=L9dbwAIElOM",
      mainEntityOfPage: `${SITE}/watch/device-ordering/`,
      isFamilyFriendly: true,
      publisher: {
        "@type": "Organization",
        name: "3S Verse",
        url: `${SITE}/`,
        logo: { "@type": "ImageObject", url: `${SITE}/logo.png` },
      },
    },
  },
  /* SEO landing pages (2026-10-15, Leados search-gap keywords). Real static
     pages with their own canonical; the hash shim lands on the matching view. */
  "vidapay-rebate-filing": {
    title: "VidaPay Rebate Filing Automation for Wireless Dealers — 3S Verse",
    description:
      "How to file rebates on VidaPay, automated: bulk claim filing from Excel, field validation, store logins and per-claim status tracking. Free 7-day trial.",
    robots: "index,follow",
    canonical: `${SITE}/vidapay-rebate-filing/`,
    shim: "#/rebate-filing",
  },
  "front-office-automation": {
    title: "Wireless Dealer Front Office Automation — 3S Verse",
    description:
      "Front office automation for wireless dealers: incentive tracking software, multi-store reporting tools, device ordering and rebate filing. Free 7-day trial.",
    robots: "index,follow",
    canonical: `${SITE}/front-office-automation/`,
    shim: "#/front-office",
  },
  order: {
    title: "Order Status — 3S Verse",
    description:
      "Track your 3S Verse order: approval state, license keys and free re-downloads.",
    robots: "noindex,follow",
    canonical: `${SITE}/order/`,
    shim: null, // wouter serves /order at the real path — no hash redirect
  },
  trial: {
    title: "Download Free Trials — VidaPay Rebate, Incentive & Ordering Tools — 3S Verse",
    description:
      "Free trials of every VidaPay workflow tool for Total Wireless dealers and retail store operations — rebate filing, incentive extraction, device ordering, inventory audits. Run each one on your own dealership data before you pay a cent.",
    robots: "index,follow",
    canonical: `${SITE}/download/`, // alias -> merge into /download/
    shim: "#/download",
  },
};

const SHIM = (view) => `<script>(function(){var p=location.pathname.replace(/\\/+$/,'').toLowerCase();var map={'/privacy':'#/privacy','/terms':'#/terms','/refund':'#/refund','/eula':'#/eula','/security':'#/security','/about':'#/about','/pricing':'#/pricing','/download':'#/download','/trial':'#/download','/demo':'#/demo','/vidapay-rebate-filing':'#/rebate-filing','/front-office-automation':'#/front-office','/watch/rebate-filing':'#/watch/rebate-filing','/watch/incentive-extractor':'#/watch/incentive-extractor','/watch/device-ordering':'#/watch/device-ordering'};var v=map[p];if(v){location.replace(location.origin+'/'+v+location.search);}})();</script>`;

// Pages that only forward (order status needs the query string; /trial/ is an alias).
const FORWARD = new Set(["order", "trial"]);
const viewScript = (view) => `<script>window.__VIEW__=${JSON.stringify(view)}</script>`;

/** Put the rendered page inside #root in place of the loading splash. */
function fillRoot(html, content) {
  // The page text is in the HTML now, so the short no-JavaScript summary would only repeat it.
  html = html.replace(/<noscript>(?:(?!<\/noscript>)[\s\S])*<h1[\s\S]*?<\/noscript>/, "");
  const open = html.indexOf('<div id="root">');
  const close = html.lastIndexOf("</div>");
  if (open === -1 || close < open) throw new Error("no #root in built index.html");
  return `${html.slice(0, open)}<div id="root" data-prerendered>${content}${html.slice(close)}`;
}

async function buildPage(route, meta) {
  let html = template;

  // 1. replace homepage <title> with the route title
  html = html.replace(
    /<title>[\s\S]*?<\/title>/,
    `<title>${meta.title}</title>`,
  );

  // 2. replace homepage canonical with the route canonical
  html = html.replace(
    /<link\s+rel="canonical"[^>]*>/,
    `<link rel="canonical" href="${meta.canonical}">`,
  );

  // 3. replace homepage meta description with the route description
  html = html.replace(
    /<meta\s+name="description"[^>]*>/,
    `<meta name="description" content="${meta.description.replace(/"/g, "&quot;")}">`,
  );

  // 4. robots directive (right after the canonical we just set)
  html = html.replace(
    /(<link\s+rel="canonical"[^>]*>)/,
    `$1\n    <meta name="robots" content="${meta.robots}">`,
  );

  // 4b. optional server-rendered JSON-LD (VideoObject on watch pages) —
  //     in the RAW HTML so Google never depends on JS to read it.
  if (meta.jsonld) {
    const ld = `<script type="application/ld+json">${JSON.stringify(meta.jsonld).replace(/</g, "\\u003c")}</script>`;
    html = html.replace(
      /(<meta\s+name="robots"[^>]*>)/,
      `$1\n    ${ld}`,
    );
  }

  // 5. inject the path->hash shim as the FIRST thing in <head> so it runs
  //    before the deferred module bundle boots React
  const headOpen = html.indexOf("<head>");
  if (headOpen === -1) throw new Error("no <head> in built index.html");
  const injectAt = headOpen + "<head>".length;
  const shim = !meta.shim ? "" : FORWARD.has(route) ? SHIM(meta.shim) : viewScript(meta.shim);
  if (meta.shim && !FORWARD.has(route)) html = fillRoot(html, await render(meta.shim));
  html =
    html.slice(0, injectAt) +
    `\n    ${shim}` +
    html.slice(injectAt);

  const dir = join(dist, route);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.html"), html);
  return `${route}/index.html`;
}

if (!existsSync(indexHtml)) {
  console.error("generate-routes: dist/public/index.html not found — run vite build first");
  process.exit(1);
}

const template = readFileSync(indexHtml, "utf-8");
const { render } = await import(new URL("./dist/ssr/prerender.js", import.meta.url));
const written = [];
for (const [route, meta] of Object.entries(ROUTES)) {
  written.push(await buildPage(route, meta));
}
writeFileSync(indexHtml, fillRoot(template, await render("")));
console.log(`generate-routes: wrote ${written.length} route pages -> ${written.join(", ")}`);

// sanity: every generated page must have its own canonical + title
for (const [route, meta] of Object.entries(ROUTES)) {
  const html = readFileSync(join(dist, route, "index.html"), "utf-8");
  const canon = (html.match(/rel="canonical" href="([^"]+)"/) || [])[1];
  const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1];
  if (canon !== meta.canonical || title !== meta.title) {
    throw new Error(`route ${route}: canonical/title injection failed`);
  }
  if (FORWARD.has(route) ? !html.includes("location.replace") : !html.includes("window.__VIEW__=")) {
    throw new Error(`route ${route}: view script missing`);
  }
  if (!FORWARD.has(route) && !/<h1[\s>]/.test(html)) {
    throw new Error(`route ${route}: page text missing from HTML`);
  }
  if (meta.jsonld && !html.includes('"@type":"VideoObject"')) {
    throw new Error(`route ${route}: VideoObject JSON-LD missing`);
  }
}
console.log("generate-routes: all pages verified (canonical + title + view + page text)");

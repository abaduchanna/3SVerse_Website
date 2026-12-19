--2cdfcc640b5f58d1a3773ff2629405bdee7231d0cb6112c74ce464841e4a
Content-Disposition: form-data; name="worker.js"

/**
 * 3SVerse Webhooks Worker
 * =======================
 * Lemon Squeezy webhook receiver -> branded invoice + payment-confirmation
 * emails (EmailJS) -> automatic Ed25519 license-key issuance (PAID orders
 * only) -> private ledger updates (GitHub Contents API).
 *
 * THE MONEY RULE (seller requirement): NO PAYMENT CONFIRMED -> NO KEYS.
 *   order_created (status "paid", one-time)  -> invoice email + keys issued
 *   order_created (status not paid)          -> invoice email marked PENDING, NO keys
 *   subscription_payment_success / recovered -> payment-confirmed email + key issued/renewed
 *   order_refunded / subscription_payment_refunded -> license revoked + seller email
 *   subscription_payment_failed              -> seller alert only (key keeps current expiry)
 *   subscription_cancelled / expired         -> seller note (key runs until its expires date)
 *
 * Endpoints
 *   GET  /health
 *   POST /webhooks/lemonsqueezy   (header X-Signature = hex HMAC-SHA256 of raw body)
 *
 * Secrets (worker env, set at deploy)
 *   LS_WEBHOOK_SECRET    webhook signing secret (same string pasted in the LS dashboard)
 *   MASTER_SEED          64-hex Ed25519 master seed (the License Studio master key)
 *   GH_LEDGER_TOKEN      GitHub token with Contents:write on abaduchanna/3SVerse_License_Server
 *   EMAILJS_PRIVATE_KEY  EmailJS private key (REST accessToken)
 * Vars (plain, see wrangler.toml)
 *   EMAILJS_SERVICE_ID / EMAILJS_TEMPLATE_ID / EMAILJS_PUBLIC_KEY / SELLER_EMAIL
 *   ALLOW_TEST_KEYS      "true" -> test-mode keys land in the REAL activations dir
 *                        (default "false" -> ledger/tests/, test keys can never activate)
 *
 * Test-mode behaviour (meta.test_mode == true): the full pipeline runs so the
 * whole flow can be rehearsed, but customer emails are redirected to the
 * seller with a [TEST] prefix and ledger writes go under ledger/tests/ by
 * default. Webhook signatures are ALWAYS enforced, test mode or not.
 *
 * License records are byte-compatible with license_core.py verification in
 * the desktop apps: canonical JSON (sorted keys, compact separators, ASCII
 * escapes) signed with Ed25519 (RFC 8032, deterministic - WebCrypto on CF
 * Workers produces the identical signature Python studio_lib.py does; proven
 * by scripts/ed25519_js_compat.mjs).
 * Developed by www.3SVerse.com
 */

const LEDGER_REPO = 'abaduchanna/3SVerse_License_Server';
const GH_API = 'https://api.github.com';
const UA = '3sverse-webhooks/1.0 (+https://3sverse.com)';
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const KEY_PREFIX = 'VP3S';
const KEY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no I/L/O/0/1
const PRODUCTS = ['bundle'];
const MAX_SEATS = 1;

// Lemon Squeezy variant ids -> plan (store 486318 "3S Verse").
// product: 'bundle' licenses all three tools; a per-tool id licenses only that
// tool (apps accept a license when products contains "bundle" OR their own id).
// If a webhook carries an unknown variant, the pipeline FAILS CLOSED: no
// keys, seller alerted (see failClosed()).
const PLANS = {
  // Full Bundle (products 1398182 / 1398230 / 1398455)
  '2183313': { model: 'lifetime', months: 0, label: 'VidaPay Full Bundle — Lifetime', product: 'bundle' },
  '2183372': { model: 'expiry', months: 1, label: 'VidaPay Full Bundle — Monthly', product: 'bundle' },
  '2183715': { model: 'expiry', months: 12, label: 'VidaPay Full Bundle — Annual', product: 'bundle' },
  // Incentive Extractor (products 1401829 / 1401851 / 1401866)
  '2188728': { model: 'lifetime', months: 0, label: 'VidaPay Incentive Extractor — Lifetime', product: 'extractor' },
  '2188758': { model: 'expiry', months: 1, label: 'VidaPay Incentive Extractor — Monthly', product: 'extractor' },
  '2188773': { model: 'expiry', months: 12, label: 'VidaPay Incentive Extractor — Annual', product: 'extractor' },
  // Device Ordering (products 1401875 / 1401877 / 1401881)
  '2188784': { model: 'lifetime', months: 0, label: 'VidaPay Device Ordering — Lifetime', product: 'ordering' },
  '2188787': { model: 'expiry', months: 1, label: 'VidaPay Device Ordering — Monthly', product: 'ordering' },
  '2188792': { model: 'expiry', months: 12, label: 'VidaPay Device Ordering — Annual', product: 'ordering' },
  // Rebate Filing (products 1401884 / 1401888 / 1401892)
  '2188795': { model: 'lifetime', months: 0, label: 'VidaPay Rebate Filing — Lifetime', product: 'rebate' },
  '2188799': { model: 'expiry', months: 1, label: 'VidaPay Rebate Filing — Monthly', product: 'rebate' },
  '2188803': { model: 'expiry', months: 12, label: 'VidaPay Rebate Filing — Annual', product: 'rebate' },
};

const EMAILJS_ENDPOINT = 'https://api.emailjs.com/api/v1.0/email/send';
const SITE = 'https://3sverse.com';
const LOGO = 'https://3sverse.com/logo.png';
// product id -> [display name, versionless download URL]; per-tool orders get
// only their own tool's download link in the delivery email.
const TOOL_BY_PRODUCT = {
  extractor: ['VidaPay Incentive Extractor', 'https://github.com/abaduchanna/3SVerse_Downloads/releases/latest/download/VidaPay_Incentive_Extractor.exe'],
  ordering: ['VidaPay Device Ordering', 'https://github.com/abaduchanna/3SVerse_Downloads/releases/latest/download/VidaPay_Device_Ordering.exe'],
  rebate: ['VidaPay Rebate Filing', 'https://github.com/abaduchanna/3SVerse_Downloads/releases/latest/download/VidaPay_Rebate_Filing.exe'],
};
const TOOL_DOWNLOADS = Object.values(TOOL_BY_PRODUCT);

// ============================================================
// small utils
// ============================================================
const enc = new TextEncoder();

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj) + '\n', {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function hexToBytes(hex) {
  const clean = String(hex || '').trim().toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]{64}$/.test(clean)) throw new Error('MASTER_SEED must be 64 hex chars');
  return new Uint8Array(clean.match(/.{2}/g).map((h) => parseInt(h, 16)));
}

function bytesToB64(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function timingSafeEq(a, b) {
  const A = enc.encode(String(a));
  const B = enc.encode(String(b));
  const n = Math.max(A.length, B.length);
  let diff = A.length === B.length ? 0 : 1;
  for (let i = 0; i < n; i++) diff |= (A[i] || 0) ^ (B[i] || 0);
  return diff === 0;
}

/** Byte-identical to python json.dumps(obj, sort_keys=True, separators=(',',':')). */
export function canonicalJson(obj) {
  if (Array.isArray(obj)) return '[' + obj.map(canonicalJson).join(',') + ']';
  if (obj && typeof obj === 'object') {
    const ks = Object.keys(obj).sort();
    return '{' + ks.map((k) => JSON.stringify(k) + ':' + canonicalJson(obj[k])).join(',') + '}';
  }
  if (typeof obj === 'string') return pyString(obj);
  return JSON.stringify(obj);
}
function pyString(s) {
  // python ensure_ascii=True: \uXXXX per UTF-16 code unit; \b/\f use \u form
  return JSON.stringify(s)
    .replace(/\x08/g, '\\u0008')
    .replace(/\x0c/g, '\\u000c')
    .replace(/[\u0080-\uffff]/g, (ch) => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'));
}

function newLicenseKey() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  const body = [...b].map((x) => KEY_ALPHABET[x % KEY_ALPHABET.length]).join('');
  return `${KEY_PREFIX}-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}-${body.slice(12, 16)}`;
}

function issuedAtNow() {
  return new Date().toISOString().slice(0, 16).replace('T', ' '); // "2026-09-30 14:20"
}

function addMonths(fromDateStr, months) {
  const d = fromDateStr ? new Date(fromDateStr + 'T00:00:00Z') : new Date();
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

function money(cents, currency = 'USD') {
  const v = (Number(cents) || 0) / 100;
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(v);
  } catch {
    return '$' + v.toFixed(2);
  }
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

// ============================================================
// Ed25519 (WebCrypto — CF Workers native) + license building
// ============================================================
async function ed25519SignKey(seedHex) {
  const seed = hexToBytes(seedHex);
  // wrap 32-byte seed in PKCS8 DER (portable across CF Workers + Node)
  const pkcs8 = new Uint8Array(48);
  pkcs8.set([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20], 0);
  pkcs8.set(seed, 16);
  return crypto.subtle.importKey('pkcs8', pkcs8, 'Ed25519', false, ['sign']);
}

/** base64 Ed25519 signature over the canonical payload bytes. */
export async function signLicense(payload, seedHex) {
  const key = await ed25519SignKey(seedHex);
  const msg = enc.encode(canonicalJson(payload));
  const sig = new Uint8Array(await crypto.subtle.sign('Ed25519', key, msg));
  return bytesToB64(sig);
}

function buildLicensePayload(licenseId, customer, model, issuedAt, expires, productsList) {
  const payload = {
    license_id: String(licenseId),
    customer: String(customer || ''),
    products: (productsList && productsList.length ? productsList : PRODUCTS).slice(),
    model: String(model || 'lifetime'),
    max_seats: MAX_SEATS,
    issued_at: String(issuedAt || ''),
  };
  if (model === 'expiry') payload.expires = String(expires || '');
  return payload;
}

function buildLedgerRecord(payload, sig, createdAt, testMode) {
  const rec = {
    license_id: payload.license_id,
    customer: payload.customer,
    products: payload.products.slice(),
    model: payload.model,
    max_seats: payload.max_seats,
    issued_at: payload.issued_at,
    status: 'active',
    lic_sig: sig,
    created_at: createdAt,
  };
  if (payload.model === 'expiry') rec.expires = payload.expires;
  if (testMode) rec.test_mode = true;
  return rec;
}

// ============================================================
// GitHub Contents API (private ledger)
// ============================================================
function ghPath(p) {
  return p.split('/').map(encodeURIComponent).join('/');
}

function ghHeaders(env) {
  return {
    'User-Agent': UA,
    Accept: 'application/vnd.github+json',
    Authorization: 'Bearer ' + env.GH_LEDGER_TOKEN,
  };
}

async function ghGet(env, path) {
  const url = `${GH_API}/repos/${LEDGER_REPO}/contents/${ghPath(path)}?ref=main`;
  const r = await fetch(url, { headers: ghHeaders(env) });
  if (r.status === 404) return { data: null, sha: null };
  if (!r.ok) throw new Error('GitHub GET ' + path + ' -> HTTP ' + r.status);
  const body = await r.json();
  let data = null;
  try {
    data = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(body.content.replace(/\s/g, '')), (c) => c.charCodeAt(0))));
  } catch {
    data = null;
  }
  return { data, sha: body.sha };
}

async function ghPut(env, path, obj, sha, message) {
  const content = btoa(unescape(encodeURIComponent(JSON.stringify(obj, null, 2))));
  // up to 3 attempts with backoff: refresh the file sha on conflict / missing-sha.
  // Concurrent writers on the same path (LS "send test" bursts multiple events for
  // one order within seconds) can 409/422 repeatedly -> sleep between attempts.
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await sleep(600 * attempt); // 600ms, 1200ms
    let useSha = sha;
    if (useSha == null) {
      const existing = await ghGet(env, path); // 404 -> sha stays undefined (create)
      useSha = existing.sha || undefined;
    }
    const payload = { message: message || ('update ' + path), content };
    if (useSha) payload.sha = useSha;
    const url = `${GH_API}/repos/${LEDGER_REPO}/contents/${ghPath(path)}`;
    const r = await fetch(url, {
      method: 'PUT',
      headers: { ...ghHeaders(env), 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (r.ok) return (await r.json())?.content?.sha || null;
    if (r.status === 409 || r.status === 422) {
      sha = null; // changed meanwhile / sha required -> re-resolve and retry
      lastErr = new Error('GitHub PUT ' + path + ' -> HTTP ' + r.status + ' ' + (await r.text()).slice(0, 120));
      continue;
    }
    const t = await r.text();
    throw new Error('GitHub PUT ' + path + ' -> HTTP ' + r.status + ' ' + t.slice(0, 120));
  }
  throw lastErr || new Error('GitHub PUT ' + path + ' -> exhausted retries');
}

async function ghArchive(env, dir, name, obj) {
  try {
    const path = dir + '/' + name;
    const existing = await ghGet(env, path);
    await ghPut(env, path, obj, existing.sha, 'webhook archive: ' + name);
  } catch (e) {
    console.error('archive failed:', e.message);
  }
}

/** CAS update of the shared download ledger ledger/orders.json (5-min gateway cache). */
async function ordersJsonUpdate(env, ref, entry, maxTries = 3) {
  for (let i = 0; i < maxTries; i++) {
    const { data, sha } = await ghGet(env, 'ledger/orders.json');
    if (!data) throw new Error('ledger/orders.json missing');
    const next = JSON.parse(JSON.stringify(data));
    next[ref] = entry;
    try {
      await ghPut(env, 'ledger/orders.json', next, sha, 'order ' + ref + ' -> ' + (entry.status || 'update'));
      return true;
    } catch (e) {
      if (i === maxTries - 1) throw e;
      await new Promise((res) => setTimeout(res, 700));
    }
  }
  return false;
}

// ============================================================
// EmailJS REST (bot-rule headers + private key accessToken required)
// ============================================================
async function sendEmailJs(env, toEmail, params) {
  // KILL SWITCH (Task: stop repair-shop/client emails). Set EMAILS_OFF="true"
  // in vars (or dashboard) to suppress ALL outgoing email. License issuance,
  // ledger writes and webhook handling are NOT affected — keys still mint to
  // the ledger; deliver manually via Studio /ops/maillic if needed.
  if (env.EMAILS_OFF === 'true') {
    console.log('EMAILS_OFF: suppressed email to ' + toEmail);
    return { ok: false, skipped: 'EMAILS_OFF' };
  }
  if (!env.EMAILJS_SERVICE_ID || !env.EMAILJS_TEMPLATE_ID || !env.EMAILJS_PUBLIC_KEY) {
    return { ok: false, err: 'EmailJS vars missing' };
  }
  if (!env.EMAILJS_PRIVATE_KEY) return { ok: false, err: 'EMAILJS_PRIVATE_KEY missing' };
  const body = {
    service_id: env.EMAILJS_SERVICE_ID,
    template_id: env.EMAILJS_TEMPLATE_ID,
    user_id: env.EMAILJS_PUBLIC_KEY,
    accessToken: env.EMAILJS_PRIVATE_KEY,
    template_params: {
      to_email: toEmail,
      customer_name: params.customer_name || 'Valued customer',
      invoice_no: params.invoice_no || '',
      order_ref: params.order_ref || '',
      total_label: params.total_label || '',
      invoice_html: params.invoice_html || '',
    },
  };
  const r = await fetch(EMAILJS_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': BROWSER_UA,
      Origin: 'https://dashboard.emailjs.com',
      Referer: 'https://dashboard.emailjs.com/',
    },
    body: JSON.stringify(body),
  });
  const txt = await r.text();
  return { ok: r.ok, status: r.status, err: r.ok ? '' : txt.slice(0, 200) };
}

// ============================================================
// branded email HTML (email-safe tables, inline styles)
// ============================================================
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function emailShell(title, bodyHtml) {
  return (
    '<div style="margin:0;padding:0;background:#f4f3f8;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f3f8;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;">' +
    '<tr><td align="center">' +
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e6e4ee;border-radius:12px;overflow:hidden;">' +
    // header
    '<tr><td style="background:#07060b;padding:20px 28px;">' +
    '<img src="' + LOGO + '" alt="3S Verse" width="150" style="display:block;border:0;" />' +
    '<div style="color:#9b97b3;font-size:11px;letter-spacing:2px;margin-top:8px;">SELLER CONSOLE · AUTOMATED DELIVERY</div>' +
    '</td></tr>' +
    // title strip
    '<tr><td style="padding:18px 28px 0 28px;">' +
    '<div style="font-size:20px;font-weight:bold;color:#16151d;">' + title + '</div>' +
    '<div style="height:3px;width:72px;background:linear-gradient(90deg,#6ee7ef,#78a6ff,#e44bd7);border-radius:2px;margin-top:10px;"></div>' +
    '</td></tr>' +
    // body
    '<tr><td style="padding:16px 28px 8px 28px;font-size:14px;line-height:1.6;color:#16151d;">' + bodyHtml + '</td></tr>' +
    // footer
    '<tr><td style="padding:14px 28px 22px 28px;border-top:1px solid #e6e4ee;margin-top:12px;">' +
    '<div style="font-size:11px;color:#6b6880;line-height:1.7;">' +
    '3S Verse · 3sverse.com · Connect@3SVerse.com<br/>' +
    '<a href="' + SITE + '/#/eula" style="color:#0e7c8c;">EULA</a> · ' +
    '<a href="' + SITE + '/#/terms" style="color:#0e7c8c;">Terms</a> · ' +
    '<a href="' + SITE + '/#/privacy" style="color:#0e7c8c;">Privacy</a> · ' +
    '<a href="' + SITE + '/#/refund" style="color:#0e7c8c;">Refund Policy</a><br/>' +
    'Developed by www.3sverse.com</div>' +
    '</td></tr>' +
    '</table></td></tr></table></div>'
  );
}

function badge(text, ok) {
  return (
    '<span style="display:inline-block;padding:4px 12px;border-radius:999px;font-size:12px;font-weight:bold;letter-spacing:1px;' +
    (ok ? 'color:#166534;background:#dcfce7;">' : 'color:#92400e;background:#fef3c7;">') +
    esc(text) + '</span>'
  );
}

function metaTable(rows) {
  return (
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:12px 0;border:1px solid #e6e4ee;border-radius:8px;overflow:hidden;">' +
    rows
      .map(
        ([k, v]) =>
          '<tr>' +
          '<td style="padding:8px 14px;background:#f4f3f8;font-size:12px;color:#6b6880;width:38%;white-space:nowrap;">' + esc(k) + '</td>' +
          '<td style="padding:8px 14px;font-size:13px;color:#16151d;font-weight:bold;">' + v + '</td>' +
          '</tr>'
      )
      .join('') +
    '</table>'
  );
}

/** Branded invoice (order_created). paid=false adds payment instructions and NO keys language. */
function invoiceEmailHtml(e, paid) {
  const rows = [
    ['Invoice number', '<b>' + esc(e.invoiceNo) + '</b>'],
    ['Order number', esc(e.ref)],
    ['Invoice date', esc(today())],
    ['Billed to', esc(e.name || e.email) + (e.email ? ' &lt;' + esc(e.email) + '&gt;' : '')],
    ['Product', esc(e.planLabel || 'VidaPay Full Bundle')],
    ['Amount', '<b style="font-size:15px;">' + esc(e.totalLabel) + '</b>'],
    ['Payment status', badge(paid ? 'PAID' : 'PAYMENT PENDING', paid)],
  ];
  const pending =
    paid
      ? '<p style="margin:10px 0 4px 0;">Thank you — your payment has been received. Your license key(s) follow automatically right after this invoice.</p>'
      : '<p style="margin:10px 0 4px 0;"><b>Payment pending.</b> Pay within 7 days by bank transfer, Wise, PayPal, or USDT — reply to this email (Connect@3SVerse.com) with your payment receipt and order number <b>' +
        esc(e.ref) + '</b>. License keys are released automatically as soon as payment is confirmed. No payment, no keys.</p>';
  return emailShell('Invoice ' + e.invoiceNo, pending + metaTable(rows));
}

/** Payment confirmed + keys released. */
function keysEmailHtml(e, issued) {
  const keyBlocks = issued.keys
    .map(
      (k) =>
        '<div style="margin:10px 0;padding:14px 18px;border:2px dashed #0e7c8c;border-radius:10px;background:#f0fafa;text-align:center;">' +
        '<div style="font-family:Consolas,Menlo,monospace;font-size:18px;letter-spacing:2px;color:#0e7c8c;font-weight:bold;">' + esc(k) + '</div>' +
        '</div>'
    )
    .join('');
  const planProduct = e.plan && e.plan.product;
  const toolRows = planProduct && TOOL_BY_PRODUCT[planProduct] ? [TOOL_BY_PRODUCT[planProduct]] : TOOL_DOWNLOADS;
  const downloads = toolRows.map(
    ([n, u]) =>
      '<tr><td style="padding:6px 0;font-size:13px;">' + esc(n) +
      ' — <a href="' + u + '" style="color:#0e7c8c;">Download for Windows</a></td></tr>'
  ).join('');
  const expiry =
    issued.expires
      ? metaTable([['License valid until', '<b>' + esc(issued.expires) + '</b> (renews automatically with your subscription)']])
      : '<p style="margin:8px 0;font-size:13px;color:#166534;"><b>Permanent license — never expires.</b></p>';
  return emailShell(
    'Payment confirmed — your license key' + (issued.keys.length > 1 ? 's' : ''),
    '<p style="margin:0 0 6px 0;">Hi ' + esc(e.name || 'there') + ',</p>' +
      '<p style="margin:0 0 4px 0;">We received your payment for <b>' + esc(e.planLabel || 'VidaPay Full Bundle') +
      '</b> (' + esc(e.totalLabel) + '). Your license key is below — keep this email safe.</p>' +
      keyBlocks +
      expiry +
      '<p style="margin:14px 0 4px 0;font-weight:bold;font-size:13px;">Activate in 3 steps:</p>' +
      '<ol style="margin:4px 0 10px 18px;padding:0;font-size:13px;line-height:1.7;">' +
      '<li>Download the tool(s) below and run the installer-free .exe</li>' +
      '<li>Open the app → click <b>Activate</b> (License tab)</li>' +
      '<li>Paste the key above — internet required once for verification</li>' +
      '</ol>' +
      '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 4px 0;">' + downloads + '</table>' +
      '<p style="margin:12px 0 0 0;font-size:12px;color:#6b6880;">One key activates ' +
        (planProduct && TOOL_BY_PRODUCT[planProduct]
          ? esc(TOOL_BY_PRODUCT[planProduct][0]) + ' on one PC'
          : 'all three VidaPay tools on one PC') +
        '. Questions? Reply to this email.</p>'
  );
}

/** Plain ops notification to the seller (refunds, failures, unknown plans, pipeline errors). */
function sellerNoteHtml(title, e, extra) {
  const rows = [
    ['Event', esc(title)],
    ['Order ref', esc(e.ref || '-')],
    ['LS order number', esc(e.orderNumber ?? '-')],
    ['Subscription', esc(e.subId || '-')],
    ['Customer', esc(e.name || '-') + (e.email ? ' &lt;' + esc(e.email) + '&gt;' : '')],
    ['Plan', esc(e.planLabel || (e.variantId ? 'variant ' + e.variantId : '-'))],
    ['Amount', esc(e.totalLabel || '-')],
    ['Status (LS)', esc(e.status || '-')],
    ['Test mode', e.testMode ? 'YES' : 'no'],
    ['Received', esc(new Date().toISOString())],
  ];
  return emailShell(
    title,
    '<p style="margin:0 0 4px 0;">Automated alert from the 3SVerse webhook pipeline.</p>' +
      metaTable(rows) +
      (extra ? '<p style="margin:10px 0 0 0;font-size:13px;">' + extra + '</p>' : '')
  );
}

// ============================================================
// Lemon Squeezy event extraction (defensive: payload shapes vary
// between orders / subscriptions / subscription-invoices)
// ============================================================
export function extractEvent(event) {
  const raw = JSON.stringify(event || {});
  const pick = (re) => {
    const m = raw.match(re);
    return m ? m[1] : '';
  };
  const meta = (event && event.meta) || {};
  const d = (event && event.data) || {};
  const a = d.attributes || {};
  const foi = a.first_order_item || {};
  const fsi = a.first_subscription_item || {};
  const cust = a.customer || {};

  const eventName = meta.event_name || '';
  const testMode = !!meta.test_mode;
  const orderNumber = a.order_number != null ? a.order_number : (d.id != null ? d.id : pick(/"order_number"\s*:\s*(\d+)/));
  const subId =
    a.subscription_id || a.subscription?.id || foi.subscription_id || fsi.subscription_id ||
    pick(/"subscription_id"\s*:\s*(\d+)/) || '';
  const variantId =
    String(a.variant_id || foi.variant_id || fsi.variant_id || fsi.price_id || pick(/"variant_id"\s*:\s*(\d+)/) || '');
  const email = a.user_email || a.customer_email || a.email || cust.email || pick(/"user_email"\s*:\s*"([^"]+)"/) || '';
  const name = a.user_name || a.customer_name || a.name || cust.name || (email ? email.split('@')[0] : '');
  const status = a.status || '';
  const refunded = !!a.refunded;
  const totalCents = a.total != null ? a.total : pick(/"total"\s*:\s*(\d+)/);
  const currency = a.currency || 'USD';
  const renewsAt = a.renews_at || a.renewal_date || pick(/"renews_at"\s*:\s*"(\d{4}-\d{2}-\d{2})/) || '';
  const endsAt = a.ends_at || '';

  const ref = subId ? 'LS-S' + subId : 'LS-' + (orderNumber != null && orderNumber !== '' ? orderNumber : 'NA');
  const plan = PLANS[variantId] || null;

  return {
    eventName, testMode, orderNumber, subId, variantId, email, name, status, refunded,
    totalCents, currency, renewsAt, endsAt, ref, plan,
    planLabel: plan ? plan.label : variantId ? 'Unknown variant ' + variantId : 'VidaPay Full Bundle',
    totalLabel: money(totalCents, currency),
    invoiceNo: 'INV-' + ref,
  };
}

async function verifySignature(env, rawBody, sigHeader) {
  const secret = env.LS_WEBHOOK_SECRET || '';
  if (!secret) return false; // fail-closed: no secret configured -> reject
  if (!sigHeader) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(rawBody));
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return timingSafeEq(hex, String(sigHeader).trim().toLowerCase());
}

// ============================================================
// pipeline paths
// ============================================================
function activationPath(testMode, env, key) {
  const realTests = String(env.ALLOW_TEST_KEYS || 'false').toLowerCase() !== 'true';
  return testMode && realTests ? 'ledger/tests/' + key + '.json' : 'ledger/activations/' + key + '.json';
}
const inboxPath = (ref) => 'ledger/orders_inbox/' + ref + '.json';
const WEBHOOK_ARCHIVE_DIR = 'ledger/webhooks/' + today();
const ERROR_ARCHIVE_DIR = 'ledger/webhooks/errors';

// ============================================================
// core ops: issue / renew / revoke
// ============================================================

/** Issue a fresh license for a paid order (fail-closed on every precondition). */
async function issueLicense(env, e, existingInbox) {
  if (!env.MASTER_SEED) return { err: 'MASTER_SEED not configured — cannot sign keys (fail-closed)' };
  if (!env.GH_LEDGER_TOKEN) return { err: 'GH_LEDGER_TOKEN not configured — cannot write ledger (fail-closed)' };
  if (!e.plan) {
    await sellerAlert(env, e, 'ORDER PAID — PLAN UNKNOWN, NO KEYS ISSUED',
      'Variant <b>' + esc(e.variantId) + '</b> is not mapped in the worker PLANS table. Keys were <b>NOT</b> issued (fail-closed). Map the variant, then issue manually from License Studio.');
    return { err: 'unknown variant ' + e.variantId + ' — fail-closed, no keys' };
  }
  if (!e.email) {
    return { err: 'no customer email in webhook payload — cannot deliver keys (fail-closed)' };
  }

  const key = newLicenseKey();
  const issuedAt = issuedAtNow();
  const expires = e.plan.model === 'expiry' ? (e.renewsAt || addMonths(null, e.plan.months)) : '';
  const licensedProducts = e.plan.product && e.plan.product !== 'bundle' ? [e.plan.product] : PRODUCTS.slice();
  const payload = buildLicensePayload(key, e.name || e.email, e.plan.model, issuedAt, expires, licensedProducts);
  const sig = await signLicense(payload, env.MASTER_SEED);
  const record = buildLedgerRecord(payload, sig, Math.floor(Date.now() / 1000), e.testMode);

  await ghPut(env, activationPath(e.testMode, env, key), record, null,
    'license issued via LS webhook for order ' + e.ref);

  if (!e.testMode) {
    await ordersJsonUpdate(env, e.ref, {
      customer: (e.name || e.email) + ' (Lemon Squeezy)',
      products: licensedProducts.slice(),
      model: e.plan.model,
      expires: e.plan.model === 'expiry' ? expires : null,
      status: 'active',
    });
  }

  const inboxRec = {
    ...(existingInbox || {}),
    status: 'fulfilled',
    fulfilledAt: new Date().toISOString(),
    licenseId: key,
    licensePath: activationPath(e.testMode, env, key),
    ref: e.ref,
    source: 'lemonsqueezy',
    sourceEvent: e.eventName,
    orderNumber: e.orderNumber ?? null,
    subscriptionId: e.subId || null,
    variantId: e.variantId || null,
    plan: e.plan.label,
    model: e.plan.model,
    expires: e.plan.model === 'expiry' ? expires : null,
    total: e.totalLabel,
    customer: { name: e.name || '', email: e.email },
    testMode: e.testMode || undefined,
    keysIssuedAt: new Date().toISOString(),
  };
  await ghPut(env, inboxPath(e.ref), inboxRec, null, 'order ' + e.ref + ' fulfilled (' + key + ')');

  // customer email (test mode -> redirected to seller, [TEST] tag)
  const issuedObj = { keys: [key], expires: e.plan.model === 'expiry' ? expires : '' };
  const custParams = {
    customer_name: (e.testMode ? '[TEST] ' : '') + (e.name || e.email),
    invoice_no: e.invoiceNo,
    order_ref: e.ref,
    total_label: e.totalLabel,
    invoice_html: keysEmailHtml(e, issuedObj),
  };
  const sent = await sendEmailJs(env, customerRecipient(env, e.testMode), custParams);
  // independent seller copy so keys-released ALWAYS lands in the seller inbox
  await sendEmailJs(env, env.SELLER_EMAIL || 'abaduchanna@gmail.com', {
    ...custParams,
    customer_name: 'SELLER COPY — ' + (e.testMode ? '[TEST] ' : '') + (e.name || e.email),
  });

  return { key, expires: issuedObj.expires, emailSent: sent.ok, inboxRec };
}

/** Renew an existing subscription key to the new period end (re-sign required). */
async function renewLicense(env, e, existingInbox, licenseId) {
  if (!env.MASTER_SEED) return { err: 'MASTER_SEED not configured (fail-closed)' };
  if (!e.plan) {
    await sellerAlert(env, e, 'SUBSCRIPTION RENEWAL — PLAN UNKNOWN, KEY NOT EXTENDED',
      'Variant <b>' + esc(e.variantId) + '</b> is not mapped. The existing key keeps its current expiry.');
    return { err: 'unknown variant ' + e.variantId };
  }
  const path = activationPath(e.testMode, env, licenseId);
  const { data: rec, sha } = await ghGet(env, path);
  if (!rec) return { err: 'activation record vanished: ' + path };

  const newExpires = e.renewsAt || (existingInbox && existingInbox.lastKnownRenewsAt) || addMonths(null, e.plan.months);
  const curExpires = String(rec.expires || '');
  if (rec.model === 'expiry' && curExpires && newExpires <= curExpires) {
    return { key: licenseId, expires: curExpires, already: true }; // stale/duplicate webhook
  }
  if (rec.model === 'lifetime') {
    return { key: licenseId, expires: '', already: true }; // lifetime never extends
  }
  if (rec.status === 'revoked') {
    await sellerAlert(env, e, 'RENEWAL ON REVOKED LICENSE',
      'License <b>' + esc(licenseId) + '</b> is revoked; renewed payment received. Re-activate manually if this refund was reversed.');
    return { key: licenseId, revoked: true };
  }

  // re-sign with SAME issued_at/customer, ONLY expires moves (payload must stay in sync with sig)
  const payload = buildLicensePayload(rec.license_id, rec.customer, rec.model, rec.issued_at, newExpires, rec.products);
  const sig = await signLicense(payload, env.MASTER_SEED);
  const next = { ...rec, expires: newExpires, lic_sig: sig, renewed_at: new Date().toISOString() };
  delete next.test_mode;
  if (e.testMode) next.test_mode = true;
  await ghPut(env, path, next, sha, 'license ' + licenseId + ' renewed to ' + newExpires + ' (' + e.ref + ')');

  if (!e.testMode) {
    await ordersJsonUpdate(env, e.ref, {
      customer: rec.customer + ' (Lemon Squeezy)',
      products: rec.products,
      model: rec.model,
      expires: newExpires,
      status: 'active',
    });
  }

  const inboxRec = {
    ...(existingInbox || {}),
    status: 'fulfilled',
    licenseId,
    licensePath: path,
    expires: newExpires,
    lastRenewedAt: new Date().toISOString(),
    payments: ((existingInbox && existingInbox.payments) || 1) + 1,
  };
  await ghPut(env, inboxPath(e.ref), inboxRec, null, 'order ' + e.ref + ' renewed to ' + newExpires);

  const issuedObj = { keys: [licenseId], expires: newExpires };
  const custParams = {
    customer_name: (e.testMode ? '[TEST] ' : '') + (e.name || rec.customer),
    invoice_no: e.invoiceNo,
    order_ref: e.ref,
    total_label: e.totalLabel,
    invoice_html: keysEmailHtml(e, issuedObj),
  };
  const sent = await sendEmailJs(env, customerRecipient(env, e.testMode), custParams);
  await sendEmailJs(env, env.SELLER_EMAIL || 'abaduchanna@gmail.com', {
    ...custParams,
    customer_name: 'SELLER COPY — ' + (e.testMode ? '[TEST] ' : '') + (e.name || rec.customer),
  });

  return { key: licenseId, expires: newExpires, renewed: true, emailSent: sent.ok };
}

/** Revoke on refund (status is NOT part of the signed payload -> no re-sign). */
async function revokeLicense(env, e, licenseId) {
  if (!licenseId) {
    await sellerAlert(env, e, 'REFUND BEFORE KEYS — NOTHING TO REVOKE',
      'Refund arrived for an order that never reached key issuance. No action needed.');
    return { ok: true, none: true };
  }
  for (const path of [activationPath(e.testMode, env, licenseId), 'ledger/activations/' + licenseId + '.json']) {
    const { data: rec, sha } = await ghGet(env, path);
    if (!rec) continue;
    if (rec.status === 'revoked') return { ok: true, key: licenseId, already: true };
    const next = { ...rec, status: 'revoked', revoked_at: new Date().toISOString(), revoked_reason: 'refund (' + e.eventName + ')' };
    delete next.test_mode;
    if (e.testMode) next.test_mode = true;
    await ghPut(env, path, next, sha, 'license ' + licenseId + ' REVOKED (refund, ' + e.ref + ')');
    if (!e.testMode) {
      const { data: orders } = await ghGet(env, 'ledger/orders.json');
      if (orders && orders[e.ref]) await ordersJsonUpdate(env, e.ref, { ...orders[e.ref], status: 'revoked' });
    }
    return { ok: true, key: licenseId };
  }
  await sellerAlert(env, e, 'REFUND — LICENSE RECORD NOT FOUND',
    'Could not find an activation record for <b>' + esc(licenseId) + '</b>. Check the ledger manually.');
  return { err: 'record not found for ' + licenseId };
}

async function sellerAlert(env, e, title, extraHtml) {
  try {
    await sendEmailJs(env, env.SELLER_EMAIL || 'abaduchanna@gmail.com', {
      customer_name: '3SVerse Pipeline',
      invoice_no: e.invoiceNo || '',
      order_ref: e.ref || '',
      total_label: e.totalLabel || '',
      invoice_html: sellerNoteHtml(title, e, extraHtml),
    });
  } catch (err) {
    console.error('seller alert failed:', err.message);
  }
}

// ============================================================
// event handlers
// ============================================================
async function onOrderCreated(env, e) {
  const existing = (await ghGet(env, inboxPath(e.ref))).data;
  const paid = e.status === 'paid';

  // idempotency: keys already issued for this ref -> never double-issue
  if (existing && existing.licenseId && existing.status === 'fulfilled') {
    return { ok: true, skipped: 'already fulfilled', licenseId: existing.licenseId };
  }

  // invoice email FIRST (order aate hi invoice) — even when unpaid
  const invParams = {
    customer_name: (e.testMode ? '[TEST] ' : '') + (e.name || e.email || 'Valued customer'),
    invoice_no: e.invoiceNo,
    order_ref: e.ref,
    total_label: e.totalLabel,
    invoice_html: invoiceEmailHtml(e, paid),
  };
  await sendEmailJs(env, customerRecipient(env, e.testMode), invParams);

  // record the order (pending or paid)
  const inboxRec = {
    ...(existing || {}),
    status: paid ? 'paid' : 'pending',
    ref: e.ref,
    source: 'lemonsqueezy',
    sourceEvent: e.eventName,
    orderNumber: e.orderNumber ?? null,
    subscriptionId: e.subId || null,
    variantId: e.variantId || null,
    plan: e.planLabel,
    total: e.totalLabel,
    currency: e.currency,
    customer: { name: e.name || '', email: e.email || '' },
    testMode: e.testMode || undefined,
    updatedAt: new Date().toISOString(),
  };
  // keep fields from a prior fulfilment (licenseId etc.) if present
  if (existing && existing.licenseId) {
    inboxRec.licenseId = existing.licenseId;
    inboxRec.status = 'fulfilled';
  }
  await ghPut(env, inboxPath(e.ref), inboxRec, null, 'order ' + e.ref + ' received (' + e.status + ')');

  if (!paid) return { ok: true, keys: 'none — payment pending (no payment, no keys)' };
  if (e.subId) return { ok: true, keys: 'deferred to subscription_payment_success' };
  return issueLicense(env, e, inboxRec);
}

async function onSubscriptionPayment(env, e) {
  const existing = (await ghGet(env, inboxPath(e.ref))).data;

  // idempotency for the FIRST payment: order_created already fulfilled it
  if (existing && existing.licenseId && existing.status === 'fulfilled' &&
      e.eventName === 'subscription_payment_success' && !existing.lastRenewedAt &&
      existing.sourceEvent !== 'subscription_payment_success') {
    // first payment double-fire (order_created + payment_success): confirm, do not re-issue
    return renewLicense(env, e, existing, existing.licenseId); // extends expiry safely (no-op if unchanged)
  }
  if (existing && existing.licenseId) {
    return renewLicense(env, e, existing, existing.licenseId);
  }
  return issueLicense(env, e, existing);
}

async function onRefund(env, e) {
  const existing = (await ghGet(env, inboxPath(e.ref))).data;
  const licenseId = existing && existing.licenseId;
  const res = await revokeLicense(env, e, licenseId);
  if (existing) {
    const rec = { ...existing, status: 'refunded', refundedAt: new Date().toISOString() };
    await ghPut(env, inboxPath(e.ref), rec, null, 'order ' + e.ref + ' refunded');
  }
  await sellerAlert(env, e, 'REFUND PROCESSED — LICENSE REVOKED',
    licenseId
      ? 'License <b>' + esc(licenseId) + '</b> has been revoked and download access disabled.'
      : 'No license was attached to this order.');
  return res;
}

// In-memory dedup for duplicate LS webhooks (LS re-fires the same event
// within milliseconds sometimes; both requests land in the same isolate).
// Keyed on event_name|order_ref, 10 minute TTL. Cross-isolate races are still
// caught by the inbox fulfilled-checks; this kills the fast double-fire that
// produced double emails.
const recentEvents = new Map();
function eventAlreadySeen(key) {
  const now = Date.now();
  for (const [k, t] of recentEvents) if (now - t > 600000) recentEvents.delete(k);
  if (recentEvents.has(key)) return true;
  recentEvents.set(key, now);
  return false;
}

async function handleEvent(env, event) {
  const e = extractEvent(event);

  // duplicate-webhook suppression (e.g. the 36ms double order_created in the
  // archive that made a client get the same email twice)
  const dedupKey = (e.eventName || 'unknown') + '|' + (e.ref || '');
  if (e.eventName && e.ref && eventAlreadySeen(dedupKey)) {
    console.log('duplicate event suppressed: ' + dedupKey);
    return { ok: true, skipped: 'duplicate event suppressed (' + dedupKey + ')' };
  }

  await ghArchive(env, WEBHOOK_ARCHIVE_DIR,
    Date.now() + '-' + String(e.eventName || 'unknown').replace(/[^a-z0-9_-]+/gi, '_') + '.json',
    { receivedAt: new Date().toISOString(), testMode: e.testMode, eventName: e.eventName, event });

  switch (e.eventName) {
    case 'order_created':
      return onOrderCreated(env, e);
    case 'subscription_payment_success':
    case 'subscription_payment_recovered':
      return onSubscriptionPayment(env, e);
    case 'order_refunded':
    case 'subscription_payment_refunded':
      return onRefund(env, e);
    case 'subscription_payment_failed':
      await sellerAlert(env, e, 'SUBSCRIPTION PAYMENT FAILED — NO KEYS MOVED',
        'The customer card failed. The license keeps its current expiry; if the payment is not recovered the key simply lapses at the period end (no payment, no keys).');
      return { ok: true, notified: 'seller' };
    case 'subscription_cancelled':
    case 'subscription_expired':
      await sellerAlert(env, e, 'SUBSCRIPTION ' + e.eventName.replace('subscription_', '').toUpperCase(),
        'The key keeps its paid expiry date (expiry model). Lifetime keys are unaffected.');
      return { ok: true, notified: 'seller' };
    case 'subscription_created':
    case 'subscription_updated': {
      // stash the authoritative renews_at so later payment events without it
      // still extend the key to the exact period end
      if (e.renewsAt) {
        const existing = (await ghGet(env, inboxPath(e.ref))).data;
        if (existing) {
          await ghPut(env, inboxPath(e.ref), { ...existing, lastKnownRenewsAt: e.renewsAt, endsAt: e.endsAt || existing.endsAt },
            null, 'order ' + e.ref + ' renews_at -> ' + e.renewsAt);
        }
      }
      return { ok: true, skipped: e.eventName + ' (informational, archived)' };
    }
    default:
      return { ok: true, skipped: 'unhandled event ' + e.eventName };
  }
}

async function handleEventSafe(env, event, raw) {
  try {
    const res = await handleEvent(env, event);
    console.log('event handled:', JSON.stringify(res));
    return res;
  } catch (err) {
    console.error('pipeline error:', err.message);
    try {
      await ghArchive(env, ERROR_ARCHIVE_DIR, Date.now() + '-error.json',
        { at: new Date().toISOString(), error: err.message, raw: String(raw).slice(0, 8000) });
    } catch { /* ignore double failure */ }
    try {
      const e = extractEvent(event);
      await sellerAlert(env, e, 'PIPELINE ERROR — MANUAL CHECK NEEDED',
        'The webhook pipeline threw: <b>' + esc(err.message) + '</b>. The raw event is archived under ledger/webhooks/errors/.');
    } catch { /* ignore */ }
    return { err: err.message };
  }
}

/** Test-mode customer routing helper (emails go to the seller during rehearsals). */
function customerRecipient(env, testMode) {
  const seller = env.SELLER_EMAIL || 'abaduchanna@gmail.com';
  return testMode ? seller : (env._customerEmail || seller);
}

// ============================================================
// router
// ============================================================
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === 'GET' && (url.pathname === '/health' || url.pathname === '/')) {
      return json({ ok: true, service: '3sverse-webhooks', time: new Date().toISOString() });
    }
    if (request.method === 'POST' && url.pathname === '/webhooks/lemonsqueezy') {
      const raw = await request.text();
      const sig = request.headers.get('X-Signature') || '';
      let sigOk = false;
      try {
        sigOk = await verifySignature(env, raw, sig);
      } catch {
        sigOk = false;
      }
      if (!sigOk) return json({ ok: false, error: 'invalid signature' }, 401);
      let event = null;
      try {
        event = JSON.parse(raw);
      } catch {
        return json({ ok: false, error: 'bad json' }, 400);
      }
      // respond fast; heavy work (GitHub + EmailJS) runs in waitUntil
      ctx.waitUntil(handleEventSafe(env, event, raw));
      return json({ ok: true, accepted: (event && event.meta && event.meta.event_name) || 'unknown' });
    }
    return json({ ok: false, error: 'not found' }, 404);
  },
};



--2cdfcc640b5f58d1a3773ff2629405bdee7231d0cb6112c74ce464841e4a--

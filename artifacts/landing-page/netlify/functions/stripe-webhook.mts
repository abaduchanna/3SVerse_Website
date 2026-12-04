// Netlify Function — POST /api/stripe-webhook
//
// Stripe webhook receiver. Standalone: it does not touch the Lemon Squeezy
// webhook path.
//
// What it does:
//   1. Verifies the Stripe-Signature header (HMAC-SHA256 over "t.payload",
//      5-minute tolerance) with Web Crypto. No Stripe SDK, zero npm deps.
//   2. For a PAID checkout (checkout.session.completed or
//      checkout.session.async_payment_succeeded) it stores the order once in
//      the "stripe-orders" blob store, keyed by Checkout Session id, so a
//      Stripe retry never double-records it.
//   3. Emails the seller a short alert (only when RESEND_API_KEY is set).
//
// What it does NOT do: mint or deliver license keys. Keys are signed by the
// existing license pipeline (the 3sverse-webhooks worker writes the private
// ledger). Stored records carry fulfilment: "pending" until that step is wired
// in. Do not treat this endpoint alone as automatic delivery.
//
// Required environment variable:
//   STRIPE_WEBHOOK_SECRET  — signing secret (whsec_...) of this endpoint
// Optional:
//   RESEND_API_KEY  — enables the seller alert email
//   RESEND_FROM     — verified From identity (default connect@3sverse.com)
//   CONTACT_TO      — seller inbox (default Connect@3SVerse.com)
//
// Register the endpoint in the Stripe Dashboard at:
//   https://<site>/api/stripe-webhook
// and subscribe to checkout.session.completed and
// checkout.session.async_payment_succeeded.

import { getStore } from "@netlify/blobs";

const TOLERANCE_SECONDS = 300;
const RESEND_ENDPOINT = "https://api.resend.com/emails";
const RESEND_FROM =
  resolveEnv("RESEND_FROM") ?? "3S Verse Website <connect@3sverse.com>";
const SELLER_EMAIL = resolveEnv("CONTACT_TO") ?? "Connect@3SVerse.com";

const PAID_EVENTS = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
]);

/** Case-insensitive env lookup, same as order.mts. */
function resolveEnv(name: string): string | undefined {
  const exact = process.env[name];
  if (exact) return exact;
  const target = name.toLowerCase();
  for (const key of Object.keys(process.env)) {
    if (key.toLowerCase() === target) return process.env[key];
  }
  return undefined;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Constant-time string compare so the signature check leaks no timing. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Stripe-Signature: t=<unix>,v1=<hex>[,v1=<hex>...]. Any matching v1 passes. */
async function verifySignature(
  payload: string,
  header: string,
  secret: string,
  nowSec: number,
): Promise<boolean> {
  const parts = header.split(",").map((p) => p.trim().split("="));
  const t = parts.find(([k]) => k === "t")?.[1];
  const signatures = parts
    .filter(([k]) => k === "v1")
    .map(([, v]) => v ?? "")
    .filter(Boolean);
  if (!t || signatures.length === 0) return false;

  const ts = Number(t);
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > TOLERANCE_SECONDS) {
    return false;
  }

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${t}.${payload}`),
  );
  const expected = hex(new Uint8Array(mac));
  return signatures.some((sig) => timingSafeEqual(sig, expected));
}

function money(amountCents: unknown, currency: unknown): string {
  if (typeof amountCents !== "number" || typeof currency !== "string") {
    return "unknown amount";
  }
  return `${(amountCents / 100).toFixed(2)} ${currency.toUpperCase()}`;
}

/** Plain-text seller alert. Logs and continues on failure: never blocks the 200. */
async function notifySeller(record: Record<string, unknown>): Promise<void> {
  const apiKey = resolveEnv("RESEND_API_KEY");
  if (!apiKey) {
    console.warn("stripe-webhook: RESEND_API_KEY not set, seller alert skipped");
    return;
  }
  const meta = (record.metadata ?? {}) as Record<string, unknown>;
  const lines = [
    "A Stripe checkout was paid.",
    "",
    `Session:   ${record.sessionId}`,
    `Amount:    ${money(record.amountTotal, record.currency)}`,
    `Customer:  ${record.customerName ?? "-"} <${record.customerEmail ?? "-"}>`,
    `Product:   ${meta.product ?? "-"}`,
    `Model:     ${meta.model ?? "-"}`,
    `PCs:       ${meta.pcs ?? "-"}`,
    "",
    "Fulfilment: PENDING. Issue and send the license key from the",
    "license pipeline, then mark this order fulfilled in stripe-orders.",
  ];
  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: RESEND_FROM,
        to: [SELLER_EMAIL],
        subject: `Stripe paid: ${meta.product ?? "order"} ${record.customerEmail ?? ""}`.trim(),
        text: lines.join("\n"),
      }),
    });
    if (!res.ok) {
      console.error("stripe-webhook: seller alert failed", res.status);
    }
  } catch (err) {
    console.error("stripe-webhook: seller alert error", err);
  }
}

export default async (req: Request): Promise<Response> => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const secret = resolveEnv("STRIPE_WEBHOOK_SECRET");
  if (!secret) {
    console.error("stripe-webhook: STRIPE_WEBHOOK_SECRET is not set");
    return json({ error: "Webhook not configured" }, 500);
  }

  const payload = await req.text();
  const header = req.headers.get("stripe-signature") ?? "";
  const valid = await verifySignature(
    payload,
    header,
    secret,
    Math.floor(Date.now() / 1000),
  );
  if (!valid) return json({ error: "Invalid signature" }, 400);

  let event: { id: string; type: string; created: number; data?: { object?: Record<string, any> } };
  try {
    event = JSON.parse(payload);
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  if (!PAID_EVENTS.has(event.type)) {
    return json({ received: true, ignored: event.type });
  }

  const session = event.data?.object ?? {};
  if (session.payment_status !== "paid") {
    return json({ received: true, skipped: "not paid" });
  }
  if (typeof session.id !== "string") {
    return json({ error: "Missing session id" }, 400);
  }

  const store = getStore("stripe-orders");
  const key = `session-${session.id}`;
  if (await store.get(key)) {
    return json({ received: true, duplicate: true });
  }

  const record = {
    sessionId: session.id,
    eventId: event.id,
    eventType: event.type,
    paidAt: new Date(event.created * 1000).toISOString(),
    amountTotal: session.amount_total ?? null,
    currency: session.currency ?? null,
    customerEmail: session.customer_details?.email ?? session.customer_email ?? null,
    customerName: session.customer_details?.name ?? null,
    metadata: session.metadata ?? {},
    mode: session.mode ?? null,
    fulfilment: "pending",
  };

  await store.setJSON(key, record);
  await notifySeller(record);
  return json({ received: true });
};

export const config = { path: "/api/stripe-webhook" };

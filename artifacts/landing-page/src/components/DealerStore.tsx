import { useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import {
  BadgePercent,
  Check,
  Copy,
  Download,
  FileText,
  Loader2,
  MailCheck,
  Minus,
  Plus,
  Printer,
  ShieldCheck,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import {
  LAUNCH_OFFER,
  activeSale,
  MODELS,
  PAID_DOWNLOAD,
  DELIVERY,
  PER_PC_NOTE,
  PRODUCTS,
  TRIAL_DOWNLOAD,
  TURNSTILE_SITE_KEY,
  discountPercent,
  formatUSD,
  isRecurringModel,
  listPrice,
  lsCheckoutUrl,
  modelBillingNote,
  pcLabel,
  trialDownloadUrl,
  unitPrice,
  type ModelId,
} from '@/lib/catalog';
import { TurnstileWidget } from '@/components/TurnstileWidget';
import { PriceTag, SaleNote } from '@/components/PriceTag';
import TrialGateModal from '@/components/TrialGateModal';
import { savedTrialLead } from '@/lib/trialgate';
import { buildOrderInvoice } from '@/lib/autoinvoice';
import PricingSummaryTable from '@/components/PricingSummaryTable';
import {
  formatDueLong,
  renderInvoiceDocument,
  type InvoiceData,
} from '@/lib/invoice';
import { emailInvoiceHtml, emailjsConfigured } from '@/lib/notify';

const ORDER_EMAIL = 'connect@3sverse.com';

interface Line {
  productId: string;
  model: ModelId;
  pcs: number;
  qty: number;
}

interface OrderResult {
  ref: string;
  totalLabel: string;
  savingsLabel: string;
  viaFallback: boolean;
}

const PAID_MODELS = MODELS.filter((m) => m.id !== 'trial');

const inputClass =
  'w-full rounded-xl border border-border bg-foreground/[.04] px-4 py-3 text-[15px] text-foreground placeholder:text-muted-foreground outline-none transition-colors focus:border-brand-cyan/60';

export default function DealerStore() {
  const [per, setPer] = useState<ModelId>('lifetime');
  const [lines, setLines] = useState<Line[]>([]);
  // Invoice-order click -> order form (cart) renders further down the page;
  // auto-scroll it into view so the customer sees the order happen (owner order 2026-10-05).
  const orderFormRef = useRef<HTMLFormElement | null>(null);
  const [form, setForm] = useState({ name: '', email: '', company: '', messenger: '', notes: '' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<OrderResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [invoice, setInvoice] = useState<InvoiceData | null>(null);
  const [invoiceEmailed, setInvoiceEmailed] = useState(false);
  const [cfToken, setCfToken] = useState('');
  const [cfResetCount, setCfResetCount] = useState(0);
  /* Paid-customer re-download box (order-verified gateway → the official
     portable executable; the license key emailed after checkout unlocks it). */
  const [paidRef, setPaidRef] = useState('');
  const [paidProduct, setPaidProduct] = useState('bundle');
  const [paidBusy, setPaidBusy] = useState(false);
  const [paidError, setPaidError] = useState('');
  /* Trial gate — the card download button starts the lead-form modal; the
     actual download only fires after a successful form submission. */
  const [gateFor, setGateFor] = useState<{ product: string; label: string } | null>(null);

  const total = useMemo(
    () =>
      lines.reduce((sum, l) => {
        const product = PRODUCTS.find((p) => p.id === l.productId);
        return product ? sum + unitPrice(product, l.model, l.pcs) * l.qty : sum;
      }, 0),
    [lines],
  );

  const savings = useMemo(
    () =>
      lines.reduce((sum, l) => {
        const product = PRODUCTS.find((p) => p.id === l.productId);
        return product
          ? sum +
              (listPrice(product, l.model, l.pcs) - unitPrice(product, l.model, l.pcs)) * l.qty
          : sum;
      }, 0),
    [lines],
  );

  /* Distinct products in the cart that include a free trial. */
  const trialProductIds = useMemo(
    () => Array.from(new Set(lines.filter((l) => l.model === 'trial').map((l) => l.productId))),
    [lines],
  );

  /* Paid-customer download: verify the order number through the gateway
     worker (which checks the license ledger) and start the official
     portable executable — the same official build every customer downloads; the
     key emailed after checkout unlocks it. Without a deployed gateway we
     fall back to a pre-filled email so the customer is never stranded. */
  const paidDownload = () => {
    const ref = paidRef.trim().toUpperCase();
    if (!ref) {
      setPaidError('Enter the order number from your invoice (it looks like 3SV-…).');
      return;
    }
    if (!PAID_DOWNLOAD.gatewayUrl) {
      window.location.href =
        `mailto:${PAID_DOWNLOAD.contactEmail}` +
        `?subject=${encodeURIComponent(`Download request — order ${ref}`)}` +
        `&body=${encodeURIComponent(
          `Order number: ${ref}\nProduct: ${paidProduct}\n\n` +
            'Please resend my app download link. Update coverage follows my license plan.',
        )}`;
      return;
    }
    setPaidBusy(true);
    setPaidError('');
    const url = `${PAID_DOWNLOAD.gatewayUrl}?order=${encodeURIComponent(ref)}&product=${encodeURIComponent(paidProduct)}`;
    window.open(url, '_blank', 'noopener');
    window.setTimeout(() => setPaidBusy(false), 1200);
  };

  const addLine = (productId: string) => {
    const sel = { model: per, pcs: 1 };
    setLines((prev) => {
      const existing = prev.find(
        (l) => l.productId === productId && l.model === sel.model && l.pcs === sel.pcs,
      );
      if (existing) {
        return prev.map((l) =>
          l === existing ? { ...l, qty: Math.min(10, l.qty + 1) } : l,
        );
      }
      return [...prev, { productId, model: sel.model, pcs: sel.pcs, qty: 1 }];
    });
    // The "Your order" form only renders once lines exist — give React a
    // beat to mount it, then smooth-scroll the customer down to the cart.
    window.setTimeout(() => {
      orderFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 150);
  };

  const changeQty = (index: number, delta: number) => {
    setLines((prev) =>
      prev
        .map((l, i) => (i === index ? { ...l, qty: Math.min(10, Math.max(0, l.qty + delta)) } : l))
        .filter((l) => l.qty > 0),
    );
  };

  const removeLine = (index: number) => {
    setLines((prev) => prev.filter((_, i) => i !== index));
  };

  const orderSummaryText = (res: OrderResult) =>
    [
      `Order ${res.ref} — 3SVerse Dealer Store`,
      ...lines.map((l) => {
        const product = PRODUCTS.find((p) => p.id === l.productId);
        if (!product) return '';
        return `• ${product.name} · ${MODELS.find((m) => m.id === l.model)?.label} · ${
          pcLabel(l.pcs)
        } × ${l.qty} — ${formatUSD(unitPrice(product, l.model, l.pcs) * l.qty)}`;
      }),
      `Total: ${res.totalLabel}`,
      res.savingsLabel ? `Sale discount: ${res.savingsLabel} off list` : '',
      `Name: ${form.name}`,
      `Email: ${form.email}`,
      form.company ? `Company: ${form.company}` : '',
      form.messenger ? `Telegram/WhatsApp: ${form.messenger}` : '',
      form.notes ? `Notes: ${form.notes}` : '',
    ]
      .filter(Boolean)
      .join('\n');

  const copyOrderSummary = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(orderSummaryText(result));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable — the summary stays visible on screen */
    }
  };

  /* ---------- auto invoice actions ---------- */
  const downloadInvoice = () => {
    if (!invoice) return;
    const blob = new Blob([renderInvoiceDocument(invoice)], {
      type: 'text/html;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${invoice.invoiceNo || '3SVerse-invoice'}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const openInvoicePdf = () => {
    if (!invoice) return;
    // Open the print-ready invoice in a new tab; the browser's print dialog
    // saves it as PDF. A floating button re-opens the dialog any time.
    const doc = renderInvoiceDocument(invoice).replace(
      '</body>',
      `<div onclick="window.print()" style="position:fixed;top:14px;right:14px;z-index:99;background:#0e7c8c;color:#fff;font:600 13px/1.2 -apple-system,'Segoe UI',Roboto,sans-serif;padding:11px 18px;border-radius:999px;cursor:pointer;box-shadow:0 8px 22px rgba(0,0,0,.28);">Save as PDF / Print</div>` +
        `<script>window.addEventListener('load',function(){setTimeout(function(){try{window.print()}catch(e){}},700);});</` + `script>`,
    );
    /* Chrome refuses to render blob: URLs in a `noopener` popup ("Not
       allowed to load local resource" — the invoice page stayed blank).
       Open an about:blank tab first, sever the opener chain ourselves,
       then write the document into it — same-origin, always renders. */
    const win = window.open('', '_blank');
    if (!win) {
      // Popup blocked — fall back to the HTML download, which always works.
      downloadInvoice();
      return;
    }
    win.opener = null;
    win.document.open();
    win.document.write(doc);
    win.document.close();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting || lines.length === 0) return;
    if (TURNSTILE_SITE_KEY && !cfToken) {
      setError('Complete the verification box first, then place the order.');
      return;
    }
    setSubmitting(true);
    setError('');

    const ref = `3SV-${Date.now().toString(36).toUpperCase()}`;
    // The order IS the invoice: auto-build it from the exact lines the
    // customer picked, so no manual invoice step is ever needed.
    const autoInvoice = buildOrderInvoice({
      ref,
      name: form.name.trim(),
      company: form.company.trim(),
      email: form.email.trim(),
      notes: form.notes.trim(),
      lines,
    });
    const placed = (viaFallback: boolean): OrderResult => ({
      ref,
      totalLabel: formatUSD(total),
      savingsLabel: savings > 0 ? formatUSD(savings) : '',
      viaFallback,
    });
    const summary = orderSummaryText(placed(false));

    // File the order into the license-ledger inbox (Cloudflare worker →
    // vidapay-license-server/ledger/orders_inbox/<ref>.json) so the
    // License Studio "Orders" tab shows it to the seller live. The worker
    // ALSO emails the customer the invoice when EmailJS credentials are
    // configured server-side — its response tells us whether that happened
    // so the browser never double-sends. Awaited with a short timeout: a
    // hung worker must not block the order, the FormSubmit relay below is
    // the backup channel.
    let workerInvoiceEmailed = false;
    if (PAID_DOWNLOAD.orderInboxUrl) {
      try {
        const inboxController = new AbortController();
        const inboxTimer = window.setTimeout(() => inboxController.abort(), 6000);
        const inboxRes = await fetch(PAID_DOWNLOAD.orderInboxUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ref,
            name: form.name.trim(),
            email: form.email.trim(),
            company: form.company.trim(),
            messenger: form.messenger.trim(),
            notes: form.notes.trim(),
            items: lines.map((l) => ({
              productId: l.productId,
              model: l.model,
              pcs: l.pcs,
              qty: l.qty,
            })),
            total,
            totalLabel: formatUSD(total),
            ...(cfToken ? { turnstileToken: cfToken } : {}),
          }),
          signal: inboxController.signal,
        });
        window.clearTimeout(inboxTimer);
        if (inboxRes.ok) {
          const inboxPayload = (await inboxRes.json().catch(() => null)) as { invoiceEmailed?: boolean } | null;
          workerInvoiceEmailed = inboxPayload?.invoiceEmailed === true;
        }
      } catch {
        /* ledger unreachable — FormSubmit below still delivers the order */
      }
    }

    // Static hosting (GitHub Pages) has no server functions, so orders go
    // through FormSubmit — the same relay the contact form uses. The very
    // first submission emails a one-time activation link to the seller inbox.
    // _autoresponse: FormSubmit emails THIS text back to the customer's own
    // address instantly — a plain-text receipt/invoice built right here with
    // the live order details (no external mail service needed).
    const autoresponse =
      `3SVERSE — ORDER RECEIVED (this is your receipt/invoice)\n\n` +
      `Order reference: ${ref}\n` +
      `Invoice number: ${autoInvoice.invoiceNo}\n` +
      `Date: ${autoInvoice.date}\n` +
      `Billed to: ${autoInvoice.customer.name}${form.company.trim() ? ` (${form.company.trim()})` : ''} <${autoInvoice.customer.email}>\n\n` +
      `Items:\n` +
      autoInvoice.items.map((i) => `  - ${i.name} — ${i.detail} × ${i.qty} = ${formatUSD(i.unit * i.qty)}`).join('\n') +
      `\n\nTotal: ${formatUSD(total)} USD\n` +
      `Pay by: Wise or PayPal — within 7 days.\n` +
      `Reply to this email (Connect@3SVerse.com) with your payment receipt ` +
      `and order reference ${ref}. License keys + download links are ` +
      `delivered by email right after payment is confirmed.\n\n` +
      `By placing this order you accept our End-User License Agreement, ` +
      `Terms & Conditions and Refund Policy:\n` +
      `  EULA:            https://3sverse.com/eula/\n` +
      `  Terms:           https://3sverse.com/terms/\n` +
      `  Privacy:         https://3sverse.com/privacy/\n` +
      `  Refund policy:   https://3sverse.com/refund/\n\n` +
      `3SVerse · 3sverse.com · Connect@3SVerse.com`;
    const fields: Record<string, string> = {
      order_ref: ref,
      name: form.name.trim().slice(0, 120),
      email: form.email.trim().slice(0, 254),
      company: form.company.trim().slice(0, 160),
      messenger: form.messenger.trim().slice(0, 120),
      notes: form.notes.trim().slice(0, 1000),
      ...Object.fromEntries(
        lines.map((l, i) => {
          const product = PRODUCTS.find((p) => p.id === l.productId);
          if (!product) return [`item_${i + 1}`, 'unknown item'];
          const discounted = discountPercent(product, l.model, l.pcs) > 0;
          const bundleSuffix = l.productId === 'bundle'
            ? ' — all 3 tools on 2 PCs'
            : '';
          return [
            `item_${i + 1}`,
            `${product.name} · ${MODELS.find((m) => m.id === l.model)?.label} · ${
              pcLabel(l.pcs)
            }${bundleSuffix} × ${l.qty} = ${formatUSD(unitPrice(product, l.model, l.pcs) * l.qty)}` +
              (discounted
                ? ` (list ${formatUSD(listPrice(product, l.model, l.pcs) * l.qty)})`
                : ''),
          ];
        }),
      ),
      total_usd: formatUSD(total),
      launch_offer:
        savings > 0 ? `applied — customer saves ${formatUSD(savings)} vs list` : 'n/a',
      _subject: `License order ${ref} — ${formatUSD(total)}`,
      _template: 'table',
      _captcha: 'false',
      _replyto: form.email.trim().slice(0, 254),
      _autoresponse: autoresponse,
    };

    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 10000);
      let response: Response;
      let payload: { success?: string } | null = null;
      try {
        response = await fetch(`https://formsubmit.co/ajax/${ORDER_EMAIL}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(fields),
          signal: controller.signal,
        });
        payload = (await response.json().catch(() => null)) as { success?: string } | null;
      } finally {
        window.clearTimeout(timeoutId);
      }
      if (!response.ok || payload?.success !== 'true') throw new Error('order relay failed');
      setInvoice(autoInvoice);
      setResult(placed(false));
      // Invoice email to the customer: the worker (ledger inbox) already
      // tried server-side; only if it did NOT, the browser sends its own
      // EmailJS copy — never both (no duplicate invoices).
      if (!workerInvoiceEmailed && emailjsConfigured()) {
        void emailInvoiceHtml({
          to: autoInvoice.customer.email,
          name: autoInvoice.customer.name,
          invoiceNo: autoInvoice.invoiceNo,
          orderRef: autoInvoice.orderRef,
          totalLabel: formatUSD(total),
          html: renderInvoiceDocument(autoInvoice),
        }).then((ok) => setInvoiceEmailed(ok));
      } else if (workerInvoiceEmailed) {
        setInvoiceEmailed(true);
      }
    } catch {
      // Relay unreachable — never lose the order: hand it to the visitor's
      // own email client with everything pre-filled.
      try {
        window.location.href = `mailto:${ORDER_EMAIL}?subject=${encodeURIComponent(
          fields._subject,
        )}&body=${encodeURIComponent(summary)}`;
      } catch {
        /* mailto blocked — the order summary is still on screen */
      }
      setInvoice(autoInvoice);
      setResult(placed(true));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="store" className="sec">
      <div className="wrap">
        <header className="sec-head">
          <div>
            <p className="eb">Buy licenses: monthly, annual, or own it forever</p>
            <h2 className="h2">
              Dealer <span className="hl">license store</span>
            </h2>
          </div>
          <p className="lead max-w-2xl">
            One license covers every store you operate. Start with the free 7-day trial, then pick how
            you want to pay. USD billing by card, PayPal or Wise.
          </p>
        </header>
        <SaleNote className="mb-8" />

        <div
          className="toggle"
          role="radiogroup"
          aria-label="Billing"
          style={{ '--k': PAID_MODELS.findIndex((m) => m.id === per) } as CSSProperties}
        >
          {PAID_MODELS.map((m, i) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={per === m.id}
              tabIndex={per === m.id ? 0 : -1}
              onClick={() => setPer(m.id)}
              onKeyDown={(e) => {
                const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
                if (!step) return;
                e.preventDefault();
                const next = (i + step + PAID_MODELS.length) % PAID_MODELS.length;
                setPer(PAID_MODELS[next].id);
                (e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus();
              }}
            >
              {m.label}
            </button>
          ))}
          <i />
        </div>

      {result ? (
        <div className="rounded-3xl border border-brand-cyan/25 bg-card p-8 sm:p-10">
          <div className="mb-6 flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#6ee7ef]/15 text-brand-cyan">
              <Check className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[17px] font-medium text-foreground">Order placed — {result.ref}</p>
              <p className="text-[13.5px] text-foreground/75">
                Total {result.totalLabel} · your invoice is ready below · a copy of these details
                was sent to the 3SVerse team.
              </p>
            </div>
          </div>
          {result.viaFallback ? (
            <p className="mb-6 rounded-xl border border-amber-400/20 bg-amber-400/[.06] px-4 py-3 text-[13px] text-amber-700/90 dark:text-amber-700 dark:text-amber-200/90">
              Your email app just opened with the order pre-filled — press send there so the order
              reaches us.
            </p>
          ) : null}
          <p className="mb-2 text-[13px] font-medium uppercase tracking-[.14em] text-muted-foreground">
            What happens next
          </p>
          <ol className="mb-6 max-w-2xl space-y-2.5 text-[14px] font-light leading-6 text-foreground/75">
            <li className="flex gap-2.5">
              <span className="font-mono-tech text-brand-cyan">1.</span> Your invoice is ready right
              here — download it or open the PDF version below (it is also emailed to you).
            </li>
            <li className="flex gap-2.5">
              <span className="font-mono-tech text-brand-cyan">2.</span> You pay within the due
              window (Wise or PayPal) and share the payment receipt with us.
            </li>
            <li className="flex gap-2.5">
              <span className="font-mono-tech text-brand-cyan">3.</span> Your license key(s) +
              download links are delivered — {DELIVERY.invoice}.
            </li>
          </ol>
          <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-brand-cyan/20 bg-[#6ee7ef]/[.05] px-4 py-3">
            <Download className="h-4 w-4 shrink-0 text-brand-cyan" />
            <p className="text-[13px] leading-5 text-foreground/90">
              Save your free re-download link — it always serves the newest
              compatible build for the update coverage included with your plan:
            </p>
            <a
              href={`/order/${result.ref}`}
              data-testid="link-re-download"
              className="text-[13px] font-semibold text-brand-cyan underline decoration-brand-cyan/40 underline-offset-2 hover:text-foreground"
            >
              3sverse.com/order/{result.ref}
            </a>
          </div>
          {lines.some((l) => isRecurringModel(l.model)) ? (
            <p className="mb-6 rounded-xl border border-brand-periwinkle/20 bg-[#78a6ff]/[.05] px-4 py-3 text-[13px] text-foreground/90">
              Your order includes a monthly or annual plan — it renews automatically and you can
              cancel or switch to lifetime anytime by replying to the invoice email. No lock-in.
            </p>
          ) : null}
          {invoice ? (
            <div
              data-testid="auto-invoice-card"
              className="mb-6 rounded-xl border border-border bg-foreground/[.03] p-4"
            >
              <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                <FileText className="h-4 w-4 text-brand-cyan" />
                <p className="text-[14px] font-medium text-foreground">
                  Invoice {invoice.invoiceNo} — ready
                </p>
                {invoiceEmailed ? (
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#6ee7ef]/10 px-2.5 py-1 text-[12px] font-medium text-brand-cyan">
                    <MailCheck className="h-3.5 w-3.5" /> emailed to {invoice.customer.email}
                  </span>
                ) : null}
              </div>
              <p className="mb-3 text-[13px] font-light text-foreground/75">
                Amount due {result.totalLabel}
                {invoice.validUntil ? ` · pay by ${formatDueLong(invoice.validUntil)}` : ''} — the
                invoice auto-cancels if unpaid by then.
              </p>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={openInvoicePdf}
                  className="inline-flex items-center gap-2 rounded-xl bg-acc px-4 py-2.5 text-[13.5px] font-semibold text-accink transition-transform hover:scale-[1.02]"
                >
                  <Printer className="h-4 w-4" /> Open PDF (new tab)
                </button>
                <button
                  type="button"
                  onClick={downloadInvoice}
                  className="inline-flex items-center gap-2 rounded-xl border border-input px-4 py-2.5 text-[13.5px] font-medium text-foreground transition-colors hover:border-foreground/40"
                >
                  <Download className="h-4 w-4" /> Download invoice
                </button>
              </div>
              <p className="mt-2 text-[12px] text-muted-foreground">
                PDF opens print-ready in a new tab — choose “Save as PDF”. Keep it for your
                accounts.
              </p>
            </div>
          ) : null}
          {result.savingsLabel ? (
            <p className="mb-6 flex items-center gap-2 text-[13.5px] text-brand-cyan">
              <BadgePercent className="h-4 w-4" /> Sale discount applied — you save{' '}
              {result.savingsLabel} vs list price.
            </p>
          ) : null}
          {trialProductIds.length > 0 ? (
            <div
              data-testid="trial-download-success"
              className="mb-6 rounded-xl border border-brand-cyan/30 bg-[#6ee7ef]/[.06] p-4"
            >
              <p className="text-[14px] font-medium text-foreground">Your order includes a free trial.</p>
              <p className="mb-3 mt-1 text-[13px] font-light leading-5 text-foreground/75">{TRIAL_DOWNLOAD.note}</p>
              <div className="flex flex-wrap gap-2.5">
                {trialProductIds.map((pid) => {
                  const product = PRODUCTS.find((p) => p.id === pid);
                  return (
                    <a
                      key={pid}
                      href={trialDownloadUrl(pid)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-xl bg-acc px-4 py-2.5 text-[13.5px] font-semibold text-accink transition-transform hover:scale-[1.02]"
                    >
                      <Download className="h-4 w-4" />
                      <span className="min-w-0">{product ? product.name : 'Tool'} — download</span>
                    </a>
                  );
                })}
              </div>
              <p className="mt-2 text-[12px] text-muted-foreground">
                The 7-day clock starts on first run — always the newest build, no stale links.
              </p>
            </div>
          ) : null}
          <button
            type="button"
            onClick={copyOrderSummary}
            className="inline-flex items-center gap-2 rounded-xl border border-input px-5 py-3 text-[14px] font-medium text-foreground transition-colors hover:border-foreground/40"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Copied' : 'Copy order summary'}
          </button>
        </div>
      ) : (
        <div className="plans grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {PRODUCTS.map((product) => {
            const bundle = product.id === 'bundle';
            const checkout = lsCheckoutUrl(product.id, per);
            return (
              <article key={product.id} className={`plan${bundle ? ' best' : ''}`}>
                {bundle ? <p className="badge">Recommended, best value</p> : null}
                <h3 className="text-xl font-semibold">{product.name}</h3>
                <p className="mt-1.5">{product.tagline}</p>
                <div className="mt-6">
                  <PriceTag product={product} model={per} />
                </div>
                <p className="mt-2 text-sm">
                  {bundle ? 'All 3 tools on 2 Windows PCs' : '1 PC, unlimited stores'} ·{' '}
                  {modelBillingNote(per, product)}
                </p>
                <div className="mt-5 grid grid-cols-2 gap-2">
                  {checkout ? (
                    <a
                      href={checkout}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid={`buy-${product.id}`}
                      aria-label={`Buy ${product.name} now`}
                      className="btn btn-p !px-3"
                    >
                      <span>Buy now</span>
                    </a>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => addLine(product.id)}
                    data-testid={`invoice-${product.id}`}
                    aria-label={`Order ${product.name} by invoice`}
                    className="btn btn-s !px-3"
                  >
                    <span>Invoice order</span>
                  </button>
                </div>
                <ul className="mt-6 grid gap-2.5">
                  {product.features.map((feature) => (
                    <li key={feature} className="flex gap-2.5 text-[.95rem]">
                      <Check className="mt-1 size-4 shrink-0 text-acc" aria-hidden="true" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-auto pt-6 text-sm">
                  <button
                    type="button"
                    data-testid={`trial-link-${product.id}`}
                    onClick={() => {
                      if (savedTrialLead()) {
                        window.location.href = trialDownloadUrl(product.id);
                        return;
                      }
                      setGateFor({ product: product.id, label: product.name });
                    }}
                    className="lnk min-h-8 text-left"
                  >
                    <span>Start the free 7-day trial, no card</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {!result && lines.length > 0 ? (
        <form
          ref={orderFormRef}
          onSubmit={submit}
          className="mt-8 scroll-mt-24 rounded-3xl border border-border bg-card p-6 sm:p-8"
        >
          <p className="mb-4 text-[13px] font-medium uppercase tracking-[.14em] text-muted-foreground">
            Your order
          </p>
          <div className="mb-6 space-y-2">
            {lines.map((line, index) => {
              const product = PRODUCTS.find((p) => p.id === line.productId)!;
              const lineTotal = unitPrice(product, line.model, line.pcs) * line.qty;
              return (
                <div
                  key={`${line.productId}|${line.model}|${line.pcs}`}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-foreground/[.02] px-4 py-3"
                >
                  <span className="min-w-0 flex-1 text-[14px] text-foreground">
                    {product.name}
                    <span className="ml-2 text-[12px] text-muted-foreground">
                      {MODELS.find((m) => m.id === line.model)?.label} ·{' '}
                      {pcLabel(line.pcs)}
                    </span>
                  </span>
                  <span className="font-mono-tech text-[13px] text-foreground">
                    {formatUSD(lineTotal)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label="Decrease quantity"
                      onClick={() => changeQty(index, -1)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-input text-foreground hover:border-foreground/40"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-6 text-center text-[14px] text-foreground">{line.qty}</span>
                    <button
                      type="button"
                      aria-label="Increase quantity"
                      onClick={() => changeQty(index, 1)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-input text-foreground hover:border-foreground/40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Remove item"
                      onClick={() => removeLine(index)}
                      className="ml-1 flex h-8 w-8 items-center justify-center rounded-lg border border-input text-brand-magenta hover:border-brand-magenta/60"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
            {savings > 0 ? (
              <div className="flex items-center justify-between px-1 pt-1">
                <span className="flex items-center gap-1.5 text-[13px] text-brand-cyan">
                  <BadgePercent className="h-3.5 w-3.5" /> {activeSale()?.label ?? LAUNCH_OFFER.label} — you save
                </span>
                <span className="text-[14px] font-medium text-brand-cyan">
                  {formatUSD(savings)}
                </span>
              </div>
            ) : null}
            <div className="flex items-center justify-between px-1 pt-1">
              <span className="text-[14px] text-foreground/75">Total (USD)</span>
              <span className="text-[20px] font-light text-foreground">{formatUSD(total)}</span>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-[12.5px] font-medium text-foreground/75">Name *</span>
              <input
                required
                maxLength={120}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={inputClass}
                placeholder="Full name"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[12.5px] font-medium text-foreground/75">Email *</span>
              <input
                required
                type="email"
                maxLength={254}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={inputClass}
                placeholder="you@company.com"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[12.5px] font-medium text-foreground/75">
                Company
              </span>
              <input
                maxLength={160}
                value={form.company}
                onChange={(e) => setForm({ ...form, company: e.target.value })}
                className={inputClass}
                placeholder="Store / company name"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[12.5px] font-medium text-foreground/75">
                Telegram / WhatsApp
              </span>
              <input
                maxLength={120}
                value={form.messenger}
                onChange={(e) => setForm({ ...form, messenger: e.target.value })}
                className={inputClass}
                placeholder="@handle or number"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1.5 block text-[12.5px] font-medium text-foreground/75">Notes</span>
              <textarea
                maxLength={1000}
                rows={3}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className={inputClass}
                placeholder="Anything we should know"
              />
            </label>
          </div>

          {error ? (
            <p className="mt-4 rounded-xl border border-rose-400/25 bg-rose-400/[.06] px-4 py-3 text-[13.5px] text-rose-700 dark:text-rose-200">
              {error}
            </p>
          ) : null}

          {TURNSTILE_SITE_KEY && <TurnstileWidget key={cfResetCount} onToken={setCfToken} />}

          <div className="mt-6 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
              <ShieldCheck className="h-4 w-4 text-brand-cyan" />
              License key and download link arrive {DELIVERY.invoice}
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-acc px-6 py-3 text-[15px] font-semibold text-accink transition-transform hover:scale-[1.02] disabled:opacity-60"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShoppingCart className="h-4 w-4" />}
              {submitting ? 'Placing order…' : `Place order — ${formatUSD(total)}`}
            </button>
          </div>
        </form>
      ) : null}

        <div className="mt-16">
          <PricingSummaryTable />
          <p className="mt-6 max-w-4xl text-sm text-mute">{PER_PC_NOTE}</p>
        </div>

        <form
          className="redo"
          onSubmit={(e) => {
            e.preventDefault();
            paidDownload();
          }}
        >
          <div>
            <h3 className="text-lg font-semibold">Already purchased? Re-download your software</h3>
            <p className="mt-1.5 text-sm text-mute">
              Enter the order number printed on your invoice. We check it against your license before
              the app downloads. Monthly and annual plans include updates while active; lifetime
              includes 1 year of updates.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-medium">
              Order number
              <input
                className="fld"
                placeholder="3SV-…"
                value={paidRef}
                onChange={(e) => {
                  setPaidRef(e.target.value);
                  setPaidError('');
                }}
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Product
              <select className="fld" value={paidProduct} onChange={(e) => setPaidProduct(e.target.value)}>
                {PRODUCTS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" disabled={paidBusy} className="btn btn-p sm:col-span-2">
              {paidBusy ? <Loader2 className="size-5 animate-spin" /> : <Download className="size-5" />}
              <span>{PAID_DOWNLOAD.label}</span>
            </button>
            <p role="alert" className="text-sm text-sale sm:col-span-2">
              {paidError}
            </p>
            {!PAID_DOWNLOAD.gatewayUrl ? (
              <p className="text-sm text-mute sm:col-span-2">
                The button opens your email app with the request to {PAID_DOWNLOAD.contactEmail}. We
                verify the order and reply {DELIVERY.invoice}.
              </p>
            ) : null}
          </div>
        </form>

      <TrialGateModal
        open={gateFor !== null}
        productName={gateFor?.label ?? ''}
        onClose={() => setGateFor(null)}
        onUnlocked={() => {
          if (gateFor) window.location.href = trialDownloadUrl(gateFor.product);
        }}
      />
      </div>
    </section>
  );
}

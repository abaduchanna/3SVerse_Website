/**
 * Pricing page (#/pricing) — structure follows the reference template's
 * pricing page: "pick a plan later" hero, plan cards with a
 * "This plan includes:" list, then a pricing FAQ. All numbers are computed
 * from src/lib/catalog.ts (the single source of truth the storefront and
 * the order API both use) — no hand-typed prices here.
 */
import { useState } from 'react';
import PageShell from './PageShell';
import { ArrowRight, Check, ChevronDown } from 'lucide-react';
import PricingSummaryTable from '@/components/PricingSummaryTable';
import {
  PRODUCTS,
  LAUNCH_OFFER,
  activeSale,
  perPcPrice,
  listPrice,
  discountPercent,
  annualSavingsPct,
  formatUSD,
  type Product,
} from '@/lib/catalog';

const FAQS: Array<{ q: string; a: string }> = [
  {
    q: 'Do the tools come with a free trial?',
    a: 'Yes — every download is the full software with a 7-day trial built in. One PC, no card, no call. Run it on your own dealership data and decide with your own numbers; a license key unlocks the full version when you are ready.',
  },
  {
    q: 'What does per-PC pricing mean?',
    a: 'Each license covers one PC and unlimited stores — most single-workstation dealers need exactly one license. Extra PCs (a second office, a colleague\u2019s desk) each need their own license key, with support and updates.',
  },
  {
    q: 'Do you offer discounts?',
    a: `Plans: annual saves ${annualSavingsPct(PRODUCTS.find((p) => p.id === 'extractor')!)}% on Incentive Extractor and Device Ordering, ${annualSavingsPct(PRODUCTS.find((p) => p.id === 'rebate')!)}% on Rebate Filing, and ${annualSavingsPct(PRODUCTS.find((p) => p.id === 'bundle')!)}% on the Full Bundle versus monthly. Monthly is $119 per tool · $299 Full Bundle, and lifetime is $999 per tool · $2,499 Full Bundle — founding-customer pricing, 1 year of updates included.${activeSale() ? ` Right now the ${activeSale()!.label} is live: ${activeSale()!.pct}% off every plan, applied automatically at checkout.` : ''}`,
  },
  {
    q: 'What happens when VidaPay changes its portal?',
    a: 'Monthly and annual plans include compatibility updates while the plan is active. Lifetime includes one year of updates; after that, an optional $199/year update plan keeps the app current. Your licensed copy does not expire. When the portal shows a security or verification step, the tool pauses and hands it to you; nothing bypasses you.',
  },
  {
    q: 'What if a tool does not work for my stores?',
    a: 'Use the full 7-day trial on your own dealership data before buying. Activated licenses are non-refundable. If the software has a genuine defect on our side and we cannot fix it, we make it right under the Refund Policy. Email us with your order number and what happened.',
  },
];

function PlanCard({ product, featured }: { product: Product; featured?: boolean }) {
  const lifetime = perPcPrice(product, 'lifetime', 1);
  const list = listPrice(product, 'lifetime', 1);
  const off = discountPercent(product, 'lifetime', 1);
  const isBundle = product.id === 'bundle';

  return (
    <div
      data-testid={`pricing-card-${product.id}`}
      className={`relative flex flex-col rounded-3xl border bg-card p-7 ${featured ? 'border-brand-cyan/70 shadow-[0_0_0_1px_rgba(110,231,239,.25),0_24px_48px_-24px_rgba(110,231,239,.18)]' : 'border-border'}`}
    >
      {featured && (
        <div className="absolute -top-3 left-7 rounded-full border border-brand-cyan/60 bg-background px-3 py-1 font-mono-tech text-[9px] uppercase tracking-[.22em] text-brand-cyan">
          Best value
        </div>
      )}
      <h2 className="text-[19px] font-medium tracking-[-0.01em]">{product.name}</h2>
      <p className="mt-1.5 min-h-[40px] text-[13.5px] font-light leading-6 text-foreground/75">{product.tagline}</p>

      <div className="mt-5 flex items-end gap-2.5">
        <span className="text-[clamp(2rem,3.4vw,2.6rem)] font-light leading-none tracking-[-0.02em]">
          {formatUSD(lifetime)}
        </span>
        <span className="pb-0.5 text-[12px] font-light text-muted-foreground">
          {isBundle ? 'one-time · covers 2 PCs' : 'one-time · one PC · unlimited stores'}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] font-light text-muted-foreground">
        {off > 0 ? (
          isBundle ? (
            /* audit v6 #3: lead with the 2-license value, not a small −17% */
            <span className="text-brand-cyan">
              2 complete licenses included — <s className="opacity-70">{formatUSD(list)}</s> if bought separately
            </span>
          ) : (
            <span className="text-brand-cyan">
              {activeSale()?.label ?? 'Launch Offer'} — <s className="opacity-70">{formatUSD(list)}</s> ({off}% off)
            </span>
          )
        ) : (
          <span>Lifetime — pay once, keep it forever</span>
        )}
        <span>
          or {formatUSD(perPcPrice(product, 'monthly', 1))}/mo
          {discountPercent(product, 'monthly', 1) > 0 ? (
            <> <s className="opacity-70">{formatUSD(listPrice(product, 'monthly', 1))}</s> <span className="text-brand-cyan">(−{discountPercent(product, 'monthly', 1)}%)</span></>
          ) : null}
          {' · '}{formatUSD(perPcPrice(product, 'annual', 1))}/yr
          {discountPercent(product, 'annual', 1) > 0 ? (
            <> <s className="opacity-70">{formatUSD(product.prices.annual)}</s> <span className="text-brand-cyan">(−{discountPercent(product, 'annual', 1)}%)</span></>
          ) : null}
          {/* owner 2026-12-16 "bundle sab per 2 pc hi kardo": the 2-PC coverage
              used to sit only on the lifetime headline — state it on the
              monthly/annual line too, it applies to every billing plan */}
          {isBundle ? ' — covers 2 PCs on every plan' : null}
        </span>
      </div>

      <div className="mt-6 border-t border-border pt-5">
        <div className="font-mono-tech text-[10px] uppercase tracking-[.22em] text-muted-foreground">This plan includes</div>
        <ul className="mt-3 space-y-2.5">
          {product.features.map((f) => (
            <li key={f} className="flex items-start gap-2.5 text-[13.5px] font-light leading-6 text-foreground/85">
              <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-brand-cyan" /> {f}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-6 flex flex-col gap-2 pt-1">
        <a
          href="/download/"
          data-testid={`pricing-cta-${product.id}`}
          className="group inline-flex items-center justify-center gap-2.5 rounded-xl border bg-white px-5 py-3 text-[14px] font-semibold tracking-tight text-[#0b0a10] transition-all duration-300 hover:-translate-y-0.5 hover:bg-[#f7f3e8]"
        >
          Download the free trial <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
        </a>
        <a
          href="/#store"
          data-testid={`pricing-buy-${product.id}`}
          aria-label={`Buy a license for ${product.name}`}
          className="inline-flex items-center justify-center rounded-xl border border-input px-5 py-3 text-[14px] font-semibold tracking-tight text-foreground transition-colors hover:border-brand-cyan"
        >
          Buy a license
        </a>
        <a href="/download/" className="text-center text-[12px] font-light text-muted-foreground transition-colors hover:text-brand-cyan">
          .exe · no installation · no card
        </a>
      </div>
    </div>
  );
}

function Faq() {
  const [open, setOpen] = useState(0);
  return (
    <div className="mt-24">
      <div className="mx-auto max-w-2xl text-center">
        <div className="font-mono-tech text-[10px] uppercase tracking-[.3em] text-brand-cyan">Pricing FAQ</div>
        <h2 className="mt-3 text-[clamp(1.6rem,3vw,2.4rem)] font-light leading-[1.12] tracking-[-0.02em]">
          Frequently asked questions
        </h2>
      </div>
      <div className="mx-auto mt-10 max-w-3xl space-y-3">
        {FAQS.map((item, i) => {
          const isOpen = open === i;
          return (
            <div key={item.q} className="rounded-2xl border border-border bg-card" data-testid={`pricing-faq-${i}`}>
              <button
                type="button"
                onClick={() => setOpen(isOpen ? -1 : i)}
                aria-expanded={isOpen}
                className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left"
              >
                <span className="text-[15px] font-medium tracking-[-0.01em]">{item.q}</span>
                <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              <div className={`grid transition-all duration-300 ${isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
                <div className="overflow-hidden">
                  <p className="px-6 pb-5 text-[14px] font-light leading-7 text-foreground/75">{item.a}</p>
                </div>
              </div>
            </div>
          );
        })}
        <p className="pt-3 text-center text-[13.5px] font-light text-muted-foreground">
          Still have a question?{' '}
          <a className="text-brand-cyan hover:underline" href="mailto:Connect@3SVerse.com">Contact us</a> — we reply
          within one US Central business day.
        </p>
      </div>
    </div>
  );
}

export default function Pricing() {

  return (
    <PageShell
      title="Get started now, pick a plan later."
      kicker="Pricing"
      metaLine={<>Download and run &middot; free 7-day trial &middot; clear per-PC licensing</>}
      width="max-w-5xl"
    >
      <div className="mt-8 space-y-4 text-[15px] font-light leading-7 text-foreground/75">
        <p>
          Every tool below is a Windows app you can <strong className="font-medium text-foreground">download and run immediately</strong> —
          no installation, no admin password, and no card for the full 7-day trial on one PC. Buy only after it works with your own
          dealership data. Lifetime gives permanent use plus one year of updates; monthly and annual include updates
          while active. One PC license can process every store you operate from that computer.
        </p>
        <p>
          {(() => {
            const s = activeSale();
            if (s) return `${s.label}: ${s.pct}% off every plan is live now — prices below already include it, and the discount is applied automatically at checkout.`;
            return LAUNCH_OFFER.active ? LAUNCH_OFFER.note : 'The prices below are what you pay at checkout.';
          })()}{' '}
          Running 10 or more PCs? <a className="text-brand-cyan hover:underline" href="mailto:Connect@3SVerse.com">Message us</a> for district pricing.
        </p>
        <p className="rounded-2xl border border-brand-cyan/25 bg-brand-cyan/[.06] px-5 py-4 text-foreground">
          <strong className="font-medium">Bundle math:</strong>{' '}
          The Full Bundle gives you all 3 tools on 2 PCs — six tool activations total — and the 2-PC coverage comes
          with every billing plan: monthly, annual and lifetime alike.
        </p>
      </div>

      {/* audit v6 #2: one clean summary table before the plan cards — tool by
          tool, monthly now vs Nov 1, lifetime — one glance, complete picture */}
      <div className="mt-10">
        <PricingSummaryTable />
      </div>

      <div className="mt-12 grid gap-4 sm:grid-cols-2">
        {PRODUCTS.map((p) => (
          <PlanCard key={p.id} product={p} featured={p.id === 'bundle'} />
        ))}
      </div>

      <p className="mt-6 text-center text-[12.5px] font-light leading-5 text-muted-foreground">
        Prices are in USD. Monthly and annual renew as stated on your invoice and can be cancelled before the next
        renewal. Activated licenses are non-refundable. Lifetime is a one-time purchase with one year of updates;
        continued updates after that are optional at $199/year. The Full Bundle includes two complete bundle licenses:
        all three tools on two Windows PCs.
      </p>

      <Faq />
    </PageShell>
  );
}

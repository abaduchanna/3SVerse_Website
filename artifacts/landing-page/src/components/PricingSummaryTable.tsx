/**
 * One-glance pricing summary table (audit v6 #2: pricing numbers were spread
 * across sections — "one clean table that answers every pricing question in
 * 10 seconds"). Rendered at the top of the storefront and the Pricing page.
 *
 * All values are computed from catalog.ts — launch-aware, so the Monthly
 * column always shows the rate in force right now and flips itself on Nov 1
 * with no manual edits.
 *
 * SIMPLIFIED (owner 2026-10-08, deep-audit: "too many options, tabs and
 * pricing cards"): the old "Monthly (now)" vs "Monthly (Nov 1)" split columns
 * are gone — one honest Monthly column + a one-line footnote carries the
 * Nov 1 change. Countdown-style urgency was removed from the store the same
 * day; the table stays pure pricing information. 3 billing options:
 * Monthly | Annual | Lifetime.
 *
 * Owner 2026-12-16 ("bundle sab per 2 pc hi kardo"): the bundle's
 * "· covers 2 PCs" note used to sit ONLY next to the lifetime price, which
 * read as if the 2-PC coverage were a lifetime-only perk. The deal is
 * plan-independent (LS bundle SKUs on monthly, annual AND lifetime all
 * state "2 licenses of each tool — 6 licenses total"), so the note now
 * shows on all three columns. Same day: the Annual cell computes through
 * perPcPrice() like the others, so US-sale-calendar pricing shows here too.
 */
import { PriceTag } from '@/components/PriceTag';
import { PRODUCTS, activeSale } from '@/lib/catalog';

/** The bundle's 2-PC note — shown on EVERY billing column (owner
 *  2026-12-16: it must not read as a lifetime-only perk). */
function TwoPcsNote() {
  return (
    <span className="ml-1.5 whitespace-nowrap text-[11.5px] text-muted-foreground">· covers 2 PCs</span>
  );
}

export default function PricingSummaryTable() {
  return (
    <div data-testid="pricing-summary-table" className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="relative overflow-x-auto">
        <table className="w-full text-left text-[13.5px] max-sm:block">
          <thead className="max-sm:hidden">
            <tr className="border-b border-border font-mono-tech text-[10px] uppercase tracking-[.18em] text-muted-foreground">
              <th className="px-5 py-3.5 font-normal">Tool</th>
              <th className="px-5 py-3.5 font-normal">Monthly</th>
              <th className="px-5 py-3.5 font-normal">Annual</th>
              <th className="px-5 py-3.5 font-normal">Lifetime</th>
            </tr>
          </thead>
          <tbody className="max-sm:block">
            {PRODUCTS.map((p) => {
              const isBundle = p.id === 'bundle';
              return (
                <tr key={p.id} className="border-b border-border last:border-b-0 max-sm:block max-sm:py-3" data-testid={`pricing-row-${p.id}`}>
                  <td className="px-5 py-3.5 font-medium text-foreground max-sm:block max-sm:py-1.5">{p.name}</td>
                  <td data-label="Monthly" className="px-5 py-3.5 text-foreground/85 max-sm:flex max-sm:flex-wrap max-sm:gap-x-2 max-sm:py-1.5 max-sm:before:w-20 max-sm:before:text-muted-foreground max-sm:before:content-[attr(data-label)]"><PriceTag product={p} model="monthly" compact />{isBundle ? <TwoPcsNote /> : null}</td>
                  <td data-label="Annual" className="px-5 py-3.5 text-foreground/85 max-sm:flex max-sm:flex-wrap max-sm:gap-x-2 max-sm:py-1.5 max-sm:before:w-20 max-sm:before:text-muted-foreground max-sm:before:content-[attr(data-label)]"><PriceTag product={p} model="annual" compact />{isBundle ? <TwoPcsNote /> : null}</td>
                  <td data-label="Lifetime" className="px-5 py-3.5 text-foreground/85 max-sm:flex max-sm:flex-wrap max-sm:gap-x-2 max-sm:py-1.5 max-sm:before:w-20 max-sm:before:text-muted-foreground max-sm:before:content-[attr(data-label)]">
                    <PriceTag product={p} model="lifetime" compact />
                    {isBundle ? <TwoPcsNote /> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {activeSale() ? (
        <p className="border-t border-border px-5 py-3 text-[11.5px] font-light leading-5 text-brand-cyan">
          {activeSale()!.label}: {activeSale()!.pct}% off is live now — sale prices are shown next to the regular price. The discount is applied automatically at checkout (code {activeSale()!.code}).
        </p>
      ) : null}
      <p className="border-t border-border px-5 py-3 text-[11.5px] font-light leading-5 text-muted-foreground">
        One row per product — the whole price picture in one glance. Annual = billed once a year, cancel before
        renewal, every update included while active. Lifetime = one-time payment, permanent use, 1 year of updates
        included.
      </p>
    </div>
  );
}

import {
  activeListPrice,
  activeSale,
  formatUSD,
  modelPriceSuffix,
  perPcPrice,
  saleEndLabel,
  type ModelId,
  type Product,
} from '@/lib/catalog';

/** One price, everywhere: sale price, struck list price, percent off, end date. */
export function PriceTag({ product, model, compact = false }: { product: Product; model: ModelId; compact?: boolean }) {
  const now = perPcPrice(product, model, 1);
  const list = activeListPrice(product, model);
  const sale = activeSale();
  const off = list > now;
  const [whole, cents] = formatUSD(now).split('.');
  if (compact) {
    return (
      <span>
        <b>{formatUSD(now)}{modelPriceSuffix(model)}</b>
        {off ? (
          <>
            {' '}
            <s className="text-muted-foreground"><span className="sr-only">was </span>{formatUSD(list)}</s>
          </>
        ) : null}
      </span>
    );
  }
  return (
    <>
      {off && sale ? (
        <p className="inline-block rounded-full bg-sale px-3 py-1 text-xs font-semibold text-saleink">
          {sale.label} −{sale.pct}%
        </p>
      ) : null}
      <p className="mt-3 flex flex-wrap items-baseline gap-x-2">
        <span className="price">
          {whole}
          <small>
            {cents ? `.${cents}` : ''}
            {modelPriceSuffix(model)}
          </small>
        </span>
        {off ? <s><span className="sr-only">was </span>{formatUSD(list)}</s> : null}
      </p>
      {off && sale ? <p className="mt-1 text-sm">Sale price through {saleEndLabel(sale)}</p> : null}
    </>
  );
}

/** Sale banner line. Renders nothing when no sale is live. */
export function SaleNote({ className = '' }: { className?: string }) {
  const sale = activeSale();
  if (!sale) return null;
  return (
    <p data-testid="sale-note" className={`w-fit rounded-2xl bg-sale px-4 py-2.5 font-semibold text-saleink ${className}`}>
      {sale.label}: {sale.pct}% off every plan through {saleEndLabel(sale)}. Applied automatically at checkout.
    </p>
  );
}

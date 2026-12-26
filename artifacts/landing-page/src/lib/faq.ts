import { DELIVERY, PRODUCTS, annualFrom, formatUSD, perPcPrice, type ModelId } from '@/lib/catalog';

/** Home FAQ. The page and the FAQPage structured data both read this list. */
export function homeFaq(): Array<{ q: string; a: string }> {
  const price = (model: ModelId, bundle: boolean) =>
    formatUSD(
      Math.min(...PRODUCTS.filter((p) => (p.id === 'bundle') === bundle).map((p) => perPcPrice(p, model, 1))),
    );
  return [
    { q: 'Do the tools run under my own VidaPay login?', a: 'Yes. Everything runs on your own Windows PC under your own dealer login. Your VidaPay credentials and extracted data stay on your machine; the tools never send them anywhere.' },
    { q: 'I run multiple stores. Will it keep up?', a: 'That is what the tools were built for. Per-store dashboards, per-store ordering quantities and bulk claim filing are the default. Each license is one PC with unlimited stores.' },
    { q: 'Is this a subscription?', a: `Only if you want it to be. Monthly is ${price('monthly', false)} per tool or ${price('monthly', true)} for the Full Bundle, cancel anytime. Annual starts at ${formatUSD(annualFrom())} per tool, or ${price('annual', true)} for the Full Bundle. Lifetime is one payment, from ${price('lifetime', false)} per tool or ${price('lifetime', true)} for the Full Bundle, with 1 year of updates included and an optional $199/yr update plan after that.` },
    { q: 'What is the difference between the free trial and a paid license?', a: 'The trial is the full software, free for 7 days on 1 PC, with no card and no feature locks. A paid license key removes the time limit from the same app.' },
    { q: 'How do payment and delivery work?', a: `Pay by card or PayPal at checkout, or order by invoice and pay with Wise or PayPal. Your license key and download link arrive ${DELIVERY.instant}. Invoice orders are delivered ${DELIVERY.invoice}, once the payment is confirmed.` },
    { q: 'My laptop died or was replaced. Do I have to buy the license again?', a: 'No. Use “Deactivate this PC” in the app, then activate the same key on the new machine. If the old PC is dead, contact us and we release the seat. A key can move by itself once every 14 days; if you need to move it sooner, email us.' },
    { q: 'What happens when VidaPay updates their portal?', a: 'We update the tools. Monthly and annual licenses always include updates while active. Lifetime includes 1 year of updates, and your installed build keeps working after that.' },
    { q: 'What do I need to run it?', a: 'A Windows 10 or 11 PC, your VidaPay dealer login, and Excel for the outputs. Download the .exe, open it without installing, activate with your key, and run.' },
    { q: 'Windows shows a security warning when I run the tool. Is it safe?', a: 'Windows SmartScreen may warn on the first run because the app is not yet signed by a widely recognized publisher. Download only from 3SVerse, compare the SHA-256 checksum on the download page, and follow your company security policy.' },
    { q: 'What if it does not work out for my dealership?', a: 'Use the free 7-day trial on your own data before you pay anything. Once a license is activated it is non-refundable. Genuine defects on our side are made right; the exact terms are in our refund policy.' },
    { q: 'How fast is support, and who answers?', a: 'WhatsApp and email are answered by the people who built the tools, the same day on business days (US Central time) and the next business day at the latest.' },
  ];
}

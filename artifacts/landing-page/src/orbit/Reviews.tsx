import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Star } from 'lucide-react';
import { TurnstileWidget } from '@/components/TurnstileWidget';
import { PAID_DOWNLOAD, REVIEWS, TURNSTILE_SITE_KEY, type DealerReview } from '@/lib/catalog';

const CONTACT_EMAIL = 'Connect@3SVerse.com';
const LABEL = 'grid gap-1.5 text-sm font-medium';
const REVIEW_TOOLS = [
  'VidaPay Incentive Extractor',
  'VidaPay Device Ordering',
  'VidaPay Rebate Filing',
  'VidaPay Full Bundle',
];

function ReviewQuote({ review }: { review: DealerReview }) {
  return (
    <figure data-testid={`review-${review.initials}`} className="flex h-full flex-col justify-between rounded-2xl border border-line bg-panel p-7">
      <div>
        <div className="flex gap-1 text-acc" role="img" aria-label={`${review.stars} out of 5 stars`}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Star key={n} aria-hidden="true" className={`size-4 ${n <= review.stars ? 'fill-current' : 'opacity-25'}`} />
          ))}
        </div>
        <blockquote className="mt-5 text-lg">“{review.quote}”</blockquote>
      </div>
      <figcaption className="mt-7 border-t border-line pt-5">
        <span className="font-semibold">{review.name}</span>
        <span className="mt-1 block text-sm text-mute">{review.org} · {review.date}</span>
      </figcaption>
    </figure>
  );
}

export default function Reviews() {
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', store: '', tool: REVIEW_TOOLS[0], rating: '5', text: '', website: '' });
  const [status, setStatus] = useState<'idle' | 'sending' | 'success' | 'error'>('idle');
  const [note, setNote] = useState('');
  const [cfToken, setCfToken] = useState('');
  const [cfResetCount, setCfResetCount] = useState(0);

  const clean = (v: string) => v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const name = clean(form.name);
    const store = clean(form.store);
    const text = clean(form.text);
    const email = clean(form.email);
    if (!name || !email || !store || !text) return;
    if (TURNSTILE_SITE_KEY && !cfToken) {
      setStatus('error');
      setNote('complete the verification box first');
      return;
    }
    setStatus('sending');
    setNote('');
    const fields = {
      name,
      email,
      store,
      tool: form.tool,
      rating: `${form.rating} / 5`,
      review: text,
      _subject: `New dealer review — ${form.tool} — ${store} — ${form.rating}/5`,
      _template: 'table',
      _captcha: 'false',
      _replyto: email,
      _autoresponse: 'Thanks for your 3SVerse review! We verify every review against license records before publishing. We may reply here to confirm a detail or two.',
      _honey: form.website,
      website: form.website,
      ...(cfToken ? { 'cf-turnstile-response': cfToken, turnstileToken: cfToken } : {}),
    };
    // Same protected chain as the contact form: /api/review (same-origin
    // function — SAVES the review to the review-inbox blob store AND emails
    // it) → worker /contact (Turnstile verified server-side) → FormSubmit
    // direct → mailto fallback.
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      let delivered = false;
      // 0. same-origin function — stores + emails the review
      try {
        const res = await fetch('/api/review', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(fields),
          signal: controller.signal,
        });
        const payload = (await res.json().catch(() => null)) as { ok?: boolean } | null;
        delivered = res.ok && Boolean(payload?.ok);
      } catch {
        delivered = false;
      }
      // 1. capture worker — STORES the review in the ledger repo (full
      //    history) + emails a copy; silently skipped while it is offline
      if (!delivered) {
        try {
          const res = await fetch(PAID_DOWNLOAD.captureReviewUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(fields),
            signal: controller.signal,
          });
          const payload = (await res.json().catch(() => null)) as { ok?: boolean } | null;
          delivered = res.ok && Boolean(payload?.ok);
        } catch {
          delivered = false;
        }
      }
      // 2. worker relay — Turnstile verified server-side
      if (!delivered) {
        try {
          const res = await fetch(PAID_DOWNLOAD.contactRelayUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(fields),
            signal: controller.signal,
          });
          const payload = (await res.json().catch(() => null)) as { ok?: boolean } | null;
          delivered = res.ok && Boolean(payload?.ok);
        } catch {
          delivered = false;
        }
      }
      // 3. FormSubmit direct
      if (!delivered) {
        const response = await fetch('https://formsubmit.co/ajax/connect@3sverse.com', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(fields),
          signal: controller.signal,
        });
        const payload = (await response.json().catch(() => null)) as { success?: string } | null;
        if (!response.ok || payload?.success !== 'true') throw new Error('review submit failed');
      }
      clearTimeout(timeoutId);
      setForm({ name: '', email: '', store: '', tool: REVIEW_TOOLS[0], rating: '5', text: '', website: '' });
      setCfToken('');
      setCfResetCount((count) => count + 1);
      setStatus('success');
    } catch {
      // Relay unreachable — hand the review to the dealer's own email client
      const subject = encodeURIComponent(fields._subject);
      const body = encodeURIComponent(
        `Name: ${name}\nEmail: ${email}\nStore / city: ${store}\nTool: ${form.tool}\nRating: ${form.rating}/5\n\n${text}`,
      );
      window.location.href = `mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`;
      setNote('your email app just opened with the review pre-filled — press send there');
      setStatus('error');
    }
  };

  const set = (key: keyof typeof form) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { value } = event.target;
    setForm((current) => ({ ...current, [key]: value }));
    setStatus('idle');
  };
  return (
    <section id="reviews" className="sec">
      <div className="wrap">
        <header className="sec-head">
          <div><p className="eb">Dealer feedback</p><h2 className="h2" data-split>What a dealer <span className="hl">told us.</span></h2></div>
          <p className="lead max-w-xl">Each review is checked against license records before it goes up. We don’t publish anonymous quotes or paid testimonials.</p>
        </header>
        <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
          {REVIEWS.map((r) => <ReviewQuote key={r.initials + r.date} review={r} />)}
          <div className="grid gap-4 rounded-2xl border border-line bg-panel p-7">
            <h3 className="text-lg font-semibold">Running a tool?</h3>
            <p className="text-mute">Tell us what changed for your stores, good or bad.</p>
            <button type="button" onClick={() => setFormOpen((open) => !open)} aria-expanded={formOpen} data-testid="button-review-toggle" className="btn btn-s w-fit">
              <span>{formOpen ? 'Close' : 'Write a review'}</span>
            </button>
          </div>
        </div>
        {formOpen ? (
          <form onSubmit={submit} data-testid="form-review" className="cform mt-8">
            <div aria-hidden="true" className="pointer-events-none absolute -left-[9999px] h-px w-px overflow-hidden">
            <label htmlFor="review-website">Leave this field empty</label>
            <input id="review-website" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} />
          </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={LABEL}><span>Name</span>
              <input required maxLength={120} autoComplete="name" placeholder="First and last name" value={form.name} onChange={set('name')} data-testid="input-review-name" className="fld" />
            </label>
              <label className={LABEL}><span>Email (not published)</span>
              <input required maxLength={254} type="email" autoComplete="email" placeholder="Used only for verification" value={form.email} onChange={set('email')} data-testid="input-review-email" className="fld" />
            </label>
              <label className={LABEL}><span>Store / city</span>
              <input required maxLength={160} placeholder="Store name, city" value={form.store} onChange={set('store')} data-testid="input-review-store" className="fld" />
            </label>
              <label className={LABEL}><span>Tool you use</span>
              <select value={form.tool} onChange={set('tool')} data-testid="select-review-tool" className="fld">{REVIEW_TOOLS.map((o) => <option key={o}>{o}</option>)}</select>
            </label>
            </div>
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium">Rating</legend>
              <div className="flex gap-2">
                {['5', '4', '3', '2', '1'].map((v) => (
                  <button key={v} type="button" aria-pressed={form.rating === v} aria-label={`${v} out of 5`} data-testid={`review-rating-${v}`} onClick={() => setForm((c) => ({ ...c, rating: v }))} className={`min-h-11 flex-1 rounded-xl border ${form.rating === v ? 'border-acc text-acc' : 'border-line2'}`}>
                    {v}★
                  </button>
                ))}
              </div>
            </fieldset>
            <label className={LABEL}><span>Your experience</span>
              <textarea required maxLength={2000} rows={4} placeholder="What did the tool change for your stores?" value={form.text} onChange={set('text')} data-testid="textarea-review-text" className="fld" />
            </label>
            {TURNSTILE_SITE_KEY && <TurnstileWidget key={cfResetCount} onToken={setCfToken} />}
            <div className="flex flex-wrap items-center gap-4">
              <button type="submit" disabled={status === 'sending'} data-testid="button-review-submit" className="btn btn-p">
                <span>{status === 'sending' ? 'Sending...' : 'Submit review'}</span>
              </button>
              <span aria-live="polite" className="text-sm">
                {status === 'success' ? 'Review received, thank you. It goes up after we check it.' : status === 'error' ? `${note || 'Couldn’t send'}. Email ${CONTACT_EMAIL} directly.` : 'Checked against license records before publishing.'}
              </span>
            </div>
          </form>
        ) : null}
      </div>
    </section>
  );
}

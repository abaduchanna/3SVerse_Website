import { useState, type ChangeEvent, type FormEvent } from 'react';
import { TurnstileWidget } from '@/components/TurnstileWidget';
import { PAID_DOWNLOAD, TURNSTILE_SITE_KEY } from '@/lib/catalog';
import { SocialLinks } from './Chrome';

const CONTACT_EMAIL = 'Connect@3SVerse.com';
const LABEL = 'grid gap-1.5 text-sm font-medium';
const LOCATIONS = ['Just exploring', '1 store', '2–5 stores', '6–15 stores', '16+ stores'];
const INTERESTS = [
  'Dealer tools (Extractor / Ordering / Rebate)',
  'Custom automation for my dealership',
  'More PCs / district pricing',
  'Something else',
];

export default function Contact() {
  const [form, setForm] = useState({ name: '', email: '', organization: '', locations: '1 store', interest: 'Dealer tools (Extractor / Ordering / Rebate)', message: '', website: '' });
  const [submitStatus, setSubmitStatus] = useState<'idle' | 'sending' | 'success' | 'error'>('idle');
  const [serverNote, setServerNote] = useState('');
  const [cfToken, setCfToken] = useState('');
  const [cfResetCount, setCfResetCount] = useState(0);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (TURNSTILE_SITE_KEY && !cfToken) {
      setSubmitStatus('error');
      setServerNote('complete the verification box first');
      return;
    }
    setSubmitStatus('sending');
    setServerNote('');

    // Static hosting (GitHub Pages) has no server functions, so the form
    // posts through FormSubmit, which emails the same inbox
    // (Connect@3SVerse.com) the old /api/contact Netlify function targeted.
    // First-ever submission sends a one-time activation link to that inbox.
    // Primary path is AJAX for an inline success state; if the relay's
    // edge blocks the cross-origin call for a visitor, we fall back to a
    // classic full-page POST (no CORS involved) that redirects back with
    // ?sent=1 so the UI can still show the success message.
    const oneline = (value: string) => value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
    const cleanName = oneline(form.name).slice(0, 120);
    const cleanOrganization = oneline(form.organization).slice(0, 160);
    const cleanEmail = form.email.trim().slice(0, 254);
    const cleanMessage = form.message.trim().slice(0, 5000);
    const fields: Record<string, string> = {
      name: cleanName,
      email: cleanEmail,
      organization: cleanOrganization,
      locations: form.locations,
      interest: form.interest,
      message: cleanMessage,
      _subject: `New inquiry — ${cleanName}${cleanOrganization ? ` (${cleanOrganization})` : ''} · ${form.locations}`,
      _template: 'table',
      _captcha: 'false',
      _replyto: cleanEmail,
      _honey: form.website,
      website: form.website,
      ...(cfToken ? { 'cf-turnstile-response': cfToken, turnstileToken: cfToken } : {}),
    };

    // POST chain, most-protected first:
    //   0. /api/contact (same-origin Netlify function) — SAVES the inquiry
    //      to the contact-inbox blob store (seller's full history in /admin)
    //      AND emails it — active when the site is hosted on Netlify
    //   1. capture worker — stores the inquiry in the ledger repo
    //   2. worker /contact — verifies the Turnstile token server-side
    //   3. FormSubmit AJAX — direct fallback when the workers are unreachable
    //   4. mailto — never lose the inquiry
    const postJson = async (url: string, signal: AbortSignal) => {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(fields),
        signal,
      });
      return { res, payload: await res.json().catch(() => null) as { success?: string; ok?: boolean; message?: string } | null };
    };

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      let delivered = false;
      let relayNote = '';
      // 0. same-origin function — stores + emails the inquiry
      try {
        const { res, payload } = await postJson('/api/contact', controller.signal);
        if (res.ok && payload?.ok) delivered = true;
        else relayNote = 'relay';
      } catch {
        relayNote = 'relay';
      }
      // 1. capture worker — STORES the inquiry in the ledger repo (full
      //    history) + emails a copy; silently skipped while it is offline
      if (!delivered) {
        try {
          const { res, payload } = await postJson(PAID_DOWNLOAD.captureContactUrl, controller.signal);
          if (res.ok && payload?.ok) delivered = true;
          else relayNote = 'relay';
        } catch {
          relayNote = 'relay';
        }
      }
      // 2. worker relay — verifies the Turnstile token server-side
      if (!delivered) {
        try {
          const { res, payload } = await postJson(PAID_DOWNLOAD.contactRelayUrl, controller.signal);
          if (res.ok && payload?.ok) delivered = true;
          else relayNote = 'relay';
        } catch {
          relayNote = 'relay';
        }
      }
      // 3. FormSubmit direct
      if (!delivered) {
        // Worker unreachable (or its env not live yet) — go direct.
        const { res, payload } = await postJson('https://formsubmit.co/ajax/connect@3sverse.com', controller.signal);
        if (!res.ok || payload?.success !== 'true') {
          setServerNote(payload?.message ?? '');
          throw new Error('Contact submission failed');
        }
      }
      clearTimeout(timeoutId);

      setForm({ name: '', email: '', organization: '', locations: '1 store', interest: 'Dealer tools (Extractor / Ordering / Rebate)', message: '', website: '' });
      setCfToken('');
      setCfResetCount((count) => count + 1);
      setSubmitStatus('success');
    } catch {
      // Relay unreachable — never lose the inquiry: hand it to the visitor's
      // own email client with the message pre-filled.
      try {
        const subject = encodeURIComponent(fields._subject);
        const body = encodeURIComponent(
          `Name: ${form.name}\nEmail: ${form.email}\nOrganization: ${form.organization || '—'}\nLocations: ${form.locations}\nInterested in: ${form.interest}\n\n${form.message}`,
        );
        window.location.href = `mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`;
        setServerNote('your email app just opened with the message pre-filled — press send there');
        setCfToken('');
        setCfResetCount((count) => count + 1);
        setSubmitStatus('error');
      } catch {
        setSubmitStatus('error');
      }
    }
  };

  const set = (key: keyof typeof form) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { value } = event.target;
    setForm((current) => ({ ...current, [key]: value }));
    setSubmitStatus('idle');
  };
  return (
    <section id="contact" className="sec contact">
      <div className="wrap grid gap-12 lg:grid-cols-[1fr_1.1fr]">
        <div className="relative">
          <p className="eb">Ready when you are</p>
          <h2 className="h2" data-split>Bring us the <span className="hl">bottleneck.</span></h2>
          <p className="mt-6 max-w-md text-lg">
            Tell us where the hours go in your front office, and we will show you which tool or custom
            automation gets them back.
          </p>
          <div className="mt-8"><SocialLinks /></div>
          <img src="/orbit/shape-v3.webp" alt="" loading="lazy" className="cshape mt-8 hidden w-56 lg:block" />
        </div>
        <form onSubmit={handleSubmit} data-testid="form-contact" className="cform">
          <div aria-hidden="true" className="pointer-events-none absolute -left-[9999px] h-px w-px overflow-hidden">
            <label htmlFor="contact-website">Leave this field empty</label>
            <input id="contact-website" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={LABEL}><span>Name</span>
              <input required maxLength={120} name="name" autoComplete="name" placeholder="Your name" value={form.name} onChange={set('name')} data-testid="input-contact-name" className="fld" />
            </label>
            <label className={LABEL}><span>Email</span>
              <input required maxLength={254} type="email" name="email" autoComplete="email" placeholder="you@company.com" value={form.email} onChange={set('email')} data-testid="input-contact-email" className="fld" />
            </label>
          </div>
          <label className={LABEL}><span>Organization</span>
              <input required maxLength={160} name="organization" autoComplete="organization" placeholder="Company or organization" value={form.organization} onChange={set('organization')} data-testid="input-contact-organization" className="fld" />
            </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={LABEL}><span>Locations you run</span>
              <select value={form.locations} onChange={set('locations')} data-testid="select-contact-locations" className="fld">{LOCATIONS.map((o) => <option key={o}>{o}</option>)}</select>
            </label>
            <label className={LABEL}><span>I&apos;m interested in</span>
              <select value={form.interest} onChange={set('interest')} data-testid="select-contact-interest" className="fld">{INTERESTS.map((o) => <option key={o}>{o}</option>)}</select>
            </label>
          </div>
          <label className={LABEL}><span>Message</span>
              <textarea required maxLength={5000} rows={4} name="message" placeholder="What should we automate first?" value={form.message} onChange={set('message')} data-testid="textarea-contact-message" className="fld" />
            </label>
          {TURNSTILE_SITE_KEY && <TurnstileWidget key={cfResetCount} onToken={setCfToken} />}
          <div className="flex flex-wrap items-center gap-4">
            <button type="submit" disabled={submitStatus === 'sending'} data-testid="button-contact-submit" className="btn btn-p btn-lg">
              <span>{submitStatus === 'sending' ? 'Sending...' : 'Send message'}</span>
            </button>
            <span aria-live="polite" className="text-sm">
              {submitStatus === 'success'
                ? 'Message sent. We’ll be in touch.'
                : submitStatus === 'error'
                  ? `${serverNote || 'Couldn’t send'}. Email ${CONTACT_EMAIL} directly.`
                  : 'We reply within one US Central business day.'}
            </span>
          </div>
          <p className="text-sm">
            By sending you agree to our <a href="/privacy/" data-testid="link-contact-privacy" className="lnk">Privacy Policy</a>. Your
            details are used only to answer this enquiry and are never sold.
          </p>
        </form>
      </div>
    </section>
  );
}

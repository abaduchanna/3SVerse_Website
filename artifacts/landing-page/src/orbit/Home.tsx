import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronDown, Download, Play, X } from 'lucide-react';
import DealerStore from '@/components/DealerStore';
import { PriceTag, SaleNote } from '@/components/PriceTag';
import { DEMOS, PRODUCTS, YOUTUBE_URL } from '@/lib/catalog';
import { homeFaq } from '@/lib/faq';
import { WHATSAPP_URL } from './Chrome';
import { startMotion } from './motion';

const bundle = PRODUCTS.find((p) => p.id === 'bundle')!;

const MARQUEE = ['VidaPay Incentive Extractor', 'VidaPay Device Ordering', 'VidaPay Rebate Filing', 'Free 7-day trial', 'Custom dealer automation'];

function Hero() {
  return (
    <>
      <section className="hero">
        <img src="/orbit/shape-v1.webp" alt="" className="ring" />
        <div className="wrap relative">
          <p className="in text-mute">Windows automation for Total Wireless dealers using VidaPay</p>
          <h1 className="h1 in mt-5">
            Finish incentive reports, device orders, and rebate claims <span className="hl">in minutes, not hours.</span>
          </h1>
          <p className="in mx-auto mt-6 max-w-2xl text-lg text-mute">
            3SVerse runs the repetitive VidaPay work for you, so your team gets hours back and makes fewer
            retyping errors. Full 7-day trial, no card needed.
          </p>
          <div className="in mt-8 flex flex-wrap justify-center gap-3">
            <a href="/download/" className="btn btn-p btn-lg"><Download className="size-5" aria-hidden="true" /><span>Download the free trial</span></a>
            <a href="#demo" className="btn btn-s btn-lg"><Play className="size-5" aria-hidden="true" /><span>Watch the demo</span></a>
          </div>
          <SaleNote className="in mx-auto mt-6 text-sm" />
          <div className="stage">
            <div className="lid">
              <img
                src="/orbit/extractor-dark.webp"
                srcSet="/orbit/extractor-dark-800.webp 800w, /orbit/extractor-dark.webp 1600w"
                sizes="(min-width: 1280px) 1216px, 94vw"
                alt="VidaPay Incentive Extractor showing incentive totals by store"
                width={1600}
                height={868}
                fetchPriority="high"
                className="w-full"
              />
            </div>
          </div>
          <ul className="checks mt-10 grid gap-3 text-left sm:grid-cols-2 lg:grid-cols-4">
            {['Windows 10/11. Download and run, no installation or admin password', 'Credentials and dealership data stay on your PC', 'One license covers every store you operate'].map((t) => (
              <li key={t} className="flex items-start gap-2 text-sm text-mute"><Check className="mt-0.5 size-4 shrink-0 text-acc" aria-hidden="true" /><span>{t}</span></li>
            ))}
            <li className="flex items-start gap-2 text-sm text-mute">
              <Check className="mt-0.5 size-4 shrink-0 text-acc" aria-hidden="true" />
              <span>Full Bundle, all 3 tools on 2 PCs: <PriceTag product={bundle} model="lifetime" compact /> once</span>
            </li>
          </ul>
        </div>
      </section>
      <div className="marquee mt-14 border-y border-line py-6 text-mute" aria-hidden="true">
        {[0, 1].map((k) => (
          <div className="track" key={k}>{MARQUEE.map((t) => <span key={t}>{t}</span>)}</div>
        ))}
      </div>
    </>
  );
}

const DEMO_CARDS = [
  { id: '0QHZuXLBk74', to: '/watch/rebate-filing/', title: 'VidaPay Rebate Filing: 27 claims in about 18 minutes', time: '1:03', text: 'Put your claims in one Excel sheet and press Start Filing. In this recording the app filed 27 claims in about 18 minutes: 27 submitted, 0 failed.' },
  { id: 'FM31jxPrjFA', to: '/watch/incentive-extractor/', title: 'VidaPay Incentive Extractor: four store reports in about seven minutes', time: '1:01', text: 'One button signs in to each store, sets the dates and exports the report. In this recording four stores were done in about seven minutes: 4 successful, 0 failed.' },
  { id: 'L9dbwAIElOM', to: '/watch/device-ordering/', title: 'VidaPay Device Ordering: 12 phones for two stores from one list', time: '1:02', text: 'Build the order one time and the app finds each phone, checks stock, fills the cart and submits it. In this recording: two stores and 12 phones from one list.' },
];

function Demo() {
  return (
    <section id="demo" className="sec">
      <div className="wrap">
        <header className="sec-head">
          <div><p className="eb">Live proof</p><h2 className="h2" data-split>Watch the tools <span className="hl">drive VidaPay.</span></h2></div>
          <p className="lead max-w-xl">Three one-minute videos recorded from the real apps: rebates filed, reports pulled and phones ordered.</p>
        </header>
        <div className="grid gap-5 md:grid-cols-3" data-stagger>
          {DEMO_CARDS.map((d) => (
            <a key={d.id} href={d.to} className="vid group">
              <span className="relative block overflow-hidden rounded-[inherit]">
                <img src={`/orbit/yt-${d.id}.webp`} alt="" width={1000} height={563} loading="lazy" className="aspect-video w-full object-cover transition duration-700 group-hover:scale-[1.04]" />
                <span className="playb absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"><Play className="size-6" aria-hidden="true" /></span>
                <span className="absolute bottom-3 right-3 rounded-md bg-black/80 px-2 py-1 text-xs tabular-nums text-white">{d.time}</span>
              </span>
              <span className="block p-5"><strong className="block text-lg font-semibold leading-snug">{d.title}</strong><span className="mt-1.5 block text-mute">{d.text}</span></span>
            </a>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap gap-3">
          <a href="/demo/" className="btn btn-s"><span>All {DEMOS.length} demos</span></a>
          <a href={YOUTUBE_URL} target="_blank" rel="noopener noreferrer" className="btn btn-s"><span>YouTube channel</span></a>
          <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="btn btn-s"><span>WhatsApp us</span></a>
        </div>
      </div>
    </section>
  );
}

const STEPS = [
  ['Launch the portable .exe', 'Download once, double-click, run. No installation, no admin rights, no setup wizard. One file per tool, on any Windows 10/11 PC.', 'extractor'],
  ['Log in to your own VidaPay session', 'The tool pauses while you type your dealer login and OTP into the real portal. Your credentials stay on your PC.', 'ordering'],
  ['Export clean Excel, or let it file', 'Incentives land in a formatted workbook, bulk device orders submit store by store, and rebate claims are filed with a status record.', 'rebate'],
] as const;

function How() {
  const [on, setOn] = useState(0);
  useEffect(() => {
    const f = (e: Event) => setOn((e as CustomEvent<number>).detail);
    window.addEventListener('orbit:step', f);
    return () => window.removeEventListener('orbit:step', f);
  }, []);
  return (
    <section id="how" className="how-pin">
      <div className="wrap flex flex-col justify-center py-20 lg:min-h-svh">
        <header className="sec-head"><div><p className="eb">How it works</p><h2 className="h2" data-split>Three steps to your <span className="hl">first clean export.</span></h2></div></header>
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <ol className="grid gap-3">
            {STEPS.map(([title, text], i) => (
              <li key={title} className={`pstep${on === i ? ' on' : ''}`} onMouseEnter={() => setOn(i)}>
                <p className="eb !mb-2">Step {i + 1}</p><h3 className="h3">{title}</h3><p className="mt-2 text-mute">{text}</p>
              </li>
            ))}
          </ol>
          <div className="pstage relative" aria-hidden="true">
            {STEPS.map(([, , img], i) => (
              <img key={img} src={`/orbit/${img}-dark-800.webp`} alt="" width={800} height={434} loading="lazy" className={`pshot${on === i ? ' on' : ''}`} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

const TOOLS = [
  { key: 'extractor', name: 'VidaPay Incentive Extractor', text: 'Pull incentive and activation details for selected stores into one Excel workbook, instead of opening reports, copying IMEIs, and combining spreadsheets.', pts: ['Incentives and activations by store', 'IMEI matched automatically', 'Spiff totals by store in one column', 'Export-ready in one click'], more: '/watch/incentive-extractor/' },
  { key: 'ordering', name: 'VidaPay Device Ordering', text: 'Prepare and run store-by-store device orders from one screen. You choose products and quantities; the tool handles the repetitive portal steps and you keep control of verification.', pts: ['Bulk ordering', 'Per-store quantities', 'Order history', 'Fewer wrong-store and wrong-SKU orders'], more: '/watch/device-ordering/' },
  { key: 'rebate', name: 'VidaPay Rebate Filing', text: 'Import claim information from Excel, check required fields, file claims, and keep a status record for follow-up.', pts: ['Bulk filing', 'Templates and validation', 'Per-claim status', 'Claims retained for follow-up'], more: '/vidapay-rebate-filing/' },
];

function Tools({ zoom }: { zoom: (src: string, alt: string) => void }) {
  return (
    <section id="tools" className="sec">
      <div className="wrap">
        <header className="sec-head">
          <div><p className="eb">Dealer tools</p><h2 className="h2" data-split>Built for the <span className="hl">front office</span></h2></div>
          <p className="lead max-w-xl">Born inside a real multi-store wireless operation. Commissions, ordering, and rebates run on these tools while your reps keep selling.</p>
        </header>
        <div className="grid gap-20">
          {TOOLS.map((t, i) => (
            <article key={t.key} className="tool grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
              <div className={i % 2 ? 'lg:order-2' : ''}>
                <h3 className="h3 !text-3xl md:!text-4xl">{t.name}</h3>
                <p className="mt-4 max-w-xl text-lg text-mute">{t.text}</p>
                <ul className="mt-6 grid gap-x-6 gap-y-3 sm:grid-cols-2">
                  {t.pts.map((p) => <li key={p} className="flex gap-2.5"><Check className="mt-0.5 size-5 shrink-0 text-acc" aria-hidden="true" /><span>{p}</span></li>)}
                </ul>
                <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
                  <a href="/download/" className="btn btn-p"><Download className="size-5" aria-hidden="true" /><span>Download free trial</span></a>
                  <a href={t.more} className="lnk" aria-label={`See how ${t.name} works`}><span>See how it works</span></a>
                </div>
              </div>
              <button type="button" className="shot" onClick={() => zoom(`/orbit/${t.key}-dark.webp`, t.name)} aria-label={`Zoom the ${t.name} screenshot`}>
                <img src={`/orbit/${t.key}-dark-800.webp`} srcSet={`/orbit/${t.key}-dark-800.webp 800w, /orbit/${t.key}-dark.webp 1600w`} sizes="(min-width: 1024px) 580px, 94vw" alt="" width={1600} height={868} loading="lazy" />
                <span className="cap">Click to zoom</span>
              </button>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Stores() {
  const [n, setN] = useState(10);
  return (
    <section className="sec !pt-0">
      <div className="wrap">
        <div className="band">
          <div className="grid items-end gap-10 lg:grid-cols-[1.3fr_1fr]">
            <div>
              <p className="eb">Unlimited stores, one license</p>
              <h2 className="h2 !text-[clamp(1.9rem,4vw,3.4rem)]">Whether you own <span className="hl">2 stores or 50 stores</span>, your price stays the same.</h2>
              <p className="mt-5 max-w-xl text-lg">Every merchant ID you operate runs from one licensed back-office PC.</p>
            </div>
            <div className="stores">
              <div className="doors" aria-hidden="true">{Array.from({ length: 100 }, (_, i) => <i key={i} className={i < n ? 'on' : ''} />)}</div>
              <label className="mt-5 block">
                <span className="block"><strong className="text-2xl tabular-nums">{n}</strong> {n === 1 ? 'store' : 'stores'}, one licensed PC, $0 for extra stores</span>
                <input type="range" min={1} max={100} value={n} onChange={(e) => setN(Number(e.target.value))} className="rng mt-4 w-full" />
              </label>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Faq() {
  return (
    <section id="faq" className="sec">
      <div className="wrap grid gap-10 lg:grid-cols-[1fr_1.6fr]">
        <div className="lg:sticky lg:top-32 lg:self-start">
          <p className="eb">Straight answers</p>
          <h2 className="h2" data-split>Questions dealers <span className="hl">actually ask.</span></h2>
        </div>
        <div>
          {homeFaq().map((f, i) => (
            <details key={f.q} className="qa" open={i === 0}>
              <summary><span>{f.q}</span><ChevronDown className="qi size-6 shrink-0" aria-hidden="true" /></summary>
              <div className="qb"><p>{f.a}</p></div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function Custom() {
  return (
    <section className="sec custom">
      <div className="wrap grid items-center gap-12 lg:grid-cols-2">
        <div className="cshape"><img src="/orbit/shape-v2.webp" alt="" loading="lazy" className="mx-auto w-full max-w-xs" /></div>
        <div>
          <p className="eb">Beyond the three tools</p>
          <h2 className="h2" data-split>Automation built around <span className="hl">your dealership.</span></h2>
          <p className="mt-6 max-w-xl text-lg text-mute">We also build custom automation around how your back office already works. Projects <b className="text-acc">typically start at $1,500</b>, scoped after a free call.</p>
          <a href="/front-office-automation/" className="btn btn-s btn-lg mt-8"><span>See front office automation</span><ArrowRight className="size-5" aria-hidden="true" /></a>
        </div>
      </div>
    </section>
  );
}

export default function OrbitHome({ reviews, contact }: { reviews: React.ReactNode; contact: React.ReactNode }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [shot, setShot] = useState<{ src: string; alt: string } | null>(null);
  useEffect(() => { startMotion().catch(() => undefined); }, []);
  const zoom = (src: string, alt: string) => { setShot({ src, alt }); dlg.current?.showModal(); };
  return (
    <main id="main">
      <span id="top" />
      <Hero />
      <Demo />
      <Tools zoom={zoom} />
      <How />
      <Stores />
      <DealerStore />
      <Faq />
      {reviews}
      <Custom />
      {contact}
      <dialog id="zoom" ref={dlg} aria-label="Screenshot" onClick={() => dlg.current?.close()}>
        <button type="button" aria-label="Close"><X className="size-6" aria-hidden="true" /></button>
        {shot ? <img src={shot.src} alt={shot.alt} /> : null}
      </dialog>
    </main>
  );
}

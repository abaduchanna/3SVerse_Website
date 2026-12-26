import { useEffect, useRef } from 'react';
import { Menu, Moon, Sun } from 'lucide-react';
import { WHATSAPP_NUMBER, YOUTUBE_URL } from '@/lib/catalog';

export const LINKEDIN_URL = 'https://www.linkedin.com/company/3sverse';
export const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
  'Hi 3SVerse, I have a question about the VidaPay dealer tools.',
)}`;

const NAV = [
  ['Tools', '/#tools'],
  ['Pricing', '/#store'],
  ['Demos', '/demo/'],
  ['FAQ', '/#faq'],
  ['Contact', '/#contact'],
] as const;

function toggleTheme() {
  const dark = document.documentElement.classList.toggle('dark');
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#07070c' : '#fbfbfe');
  try {
    localStorage.setItem('3sv-theme', dark ? 'dark' : 'light');
  } catch {
    // Storage is blocked: the choice lasts for this page only.
  }
}

export function Header() {
  const menu = useRef<HTMLDetailsElement>(null);
  const hdr = useRef<HTMLElement>(null);
  useEffect(() => {
    const onScroll = () => hdr.current?.classList.toggle('stuck', window.scrollY > 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !menu.current?.open) return;
      menu.current.open = false;
      menu.current.querySelector('summary')?.focus();
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('keydown', onKey);
    };
  }, []);
  return (
    <>
      <a href="#main" className="skip">Skip to content</a>
      <header className="hdr" id="hdr" ref={hdr}>
        <div className="wrap">
          <a href="/" className="shrink-0">
            <img src="/orbit/logo-240.webp" alt="3SVerse home" width={789} height={240} className="h-8 w-auto" />
          </a>
          <nav className="navl" aria-label="Main">
            {NAV.map(([label, href]) => (
              <a key={href} href={href}><span>{label}</span></a>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <button type="button" className="themebtn" onClick={toggleTheme} aria-label="Switch between light and dark theme" title="Light / dark theme" data-testid="theme-toggle">
              <Sun className="hidden size-5 dark:block" aria-hidden="true" />
              <Moon className="size-5 dark:hidden" aria-hidden="true" />
            </button>
            <a href="/download/" className="btn btn-p"><span>Free 7-day trial</span></a>
            <details
              ref={menu}
              className="mnav relative lg:hidden"
              onToggle={(e) =>
                e.currentTarget.querySelector('summary')?.setAttribute('aria-expanded', String(e.currentTarget.open))
              }
            >
              <summary className="grid size-11 cursor-pointer place-items-center" aria-label="Menu" aria-expanded={false}>
                <Menu className="size-5" aria-hidden="true" />
              </summary>
              <nav aria-label="Mobile" className="absolute right-0 top-13 z-50 grid w-60 gap-1 rounded-2xl border border-line bg-panel p-3 text-ink shadow-xl">
                {NAV.map(([label, href]) => (
                  <a
                    key={href}
                    href={href}
                    className="rounded-lg px-3 py-2.5 hover:bg-soft"
                    onClick={() => { if (menu.current) menu.current.open = false; }}
                  >
                    <span>{label}</span>
                  </a>
                ))}
              </nav>
            </details>
          </div>
        </div>
      </header>
    </>
  );
}

const FOOT: ReadonlyArray<readonly [string, ReadonlyArray<readonly [string, string]>]> = [
  ['Explore', [['Tools', '/#tools'], ['How it works', '/#how'], ['Pricing', '/pricing/'], ['Security', '/security/'], ['About', '/about/']]],
  ['Solutions', [['VidaPay rebate filing', '/vidapay-rebate-filing/'], ['Front office automation', '/front-office-automation/'], ['Watch the demos', '/demo/']]],
  ['Support', [['FAQ', '/#faq'], ['Contact', '/#contact'], ['Check my order', '/#/order-status'], ['Download', '/download/'], ['Connect@3SVerse.com', 'mailto:Connect@3SVerse.com']]],
];
const LEGAL = [['Privacy', '/privacy/'], ['Terms', '/terms/'], ['Refund', '/refund/'], ['EULA', '/eula/']] as const;

export function SocialLinks() {
  const links = [
    ['WhatsApp', WHATSAPP_URL],
    ['YouTube', YOUTUBE_URL],
    ['LinkedIn', LINKEDIN_URL],
    ['Instagram', 'https://www.instagram.com/3s.verse/'],
    ['Facebook', 'https://www.facebook.com/3sverse/'],
  ];
  return (
    <p className="flex flex-wrap items-center gap-x-5 gap-y-2">
      {links.map(([label, href]) => (
        <a key={label} href={href} target="_blank" rel="noopener noreferrer" className="lnk"><span>{label}</span></a>
      ))}
    </p>
  );
}

export function Footer() {
  return (
    <footer className="foot">
      <div className="wrap">
        <div className="grid gap-10 md:grid-cols-[1.6fr_1fr_1.2fr_1fr]">
          <div>
            <img src="/orbit/logo-240.webp" alt="3SVerse" width={789} height={240} loading="lazy" className="h-9 w-auto" />
            <p className="mt-5 max-w-xs">
              VidaPay dealer tools and custom dealership automation, built by people who have run wireless
              retail operations themselves.
            </p>
          </div>
          {FOOT.map(([title, links]) => (
            <div key={title}>
              <p className="mb-3 font-semibold">{title}</p>
              <ul className="grid gap-1">
                {links.map(([label, href]) => (
                  <li key={label}><a href={href} className="lnk2 inline-block py-1"><span>{label}</span></a></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="mt-12 max-w-4xl text-sm">
          3SVerse is an independent software provider and is not affiliated with, endorsed by, or sponsored by
          VidaPay, T-CETRA, Total Wireless, or their parent companies. Product names and trademarks belong to
          their respective owners. Use of the tools remains subject to the dealer’s applicable agreements and
          policies.
        </p>
        <div className="mt-8 flex flex-wrap justify-between gap-4 border-t border-line pt-6 text-sm">
          <span>3SVerse 2026 © All rights reserved</span>
          <span className="flex flex-wrap gap-x-5">
            {LEGAL.map(([label, href]) => (
              <a key={label} href={href} className="lnk2 inline-block py-1"><span>{label}</span></a>
            ))}
          </span>
        </div>
      </div>
    </footer>
  );
}

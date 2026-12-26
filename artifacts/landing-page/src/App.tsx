import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Route, Switch, Router as WouterRouter } from 'wouter';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Footer, Header } from '@/orbit/Chrome';
import Contact from '@/orbit/Contact';
import OrbitHome from '@/orbit/Home';
import Reviews from '@/orbit/Reviews';
import NotFound from '@/pages/not-found';

const OrderStatusPage = lazy(() => import('@/pages/OrderStatus'));
const LegalPage = lazy(() => import('@/pages/Legal'));
const DownloadPage = lazy(() => import('@/pages/DownloadPage'));
const DemoPage = lazy(() => import('@/pages/DemoPage'));
const WatchPage = lazy(() => import('@/pages/WatchPage'));
const AboutPage = lazy(() => import('@/pages/About'));
const PricingPage = lazy(() => import('@/pages/Pricing'));
const RebateFilingPage = lazy(() => import('@/pages/RebateFiling'));
const FrontOfficePage = lazy(() => import('@/pages/FrontOffice'));
const InvoiceStudioPage = lazy(() => import('@/pages/InvoiceStudio'));

const queryClient = new QueryClient();

function Home() {
  // Safety net for "always start on the hero": some engines restore the
  // scroll position asynchronously after load, and a layout shift can also
  // move the viewport before the first paint settles. The pre-paint script
  // in index.html runs first; this re-asserts the same state after mount.
  //
  // Chrome additionally completes the initial fragment navigation
  // asynchronously: opening /#services directly scrolls to the section and
  // re-writes the hash AFTER mount. We neutralize that for a short window
  // after load. Real user navigation is untouched — a click/keypress is
  // required to reach an anchor link, and that interaction disables the
  // neutralizer before the hashchange event can fire.
  useEffect(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    const stripToHero = () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      if (window.location.hash) {
        history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    };
    if (window.__SECTION__) {
      const el = document.getElementById(window.__SECTION__.slice(1));
      window.__SECTION__ = undefined;
      if (el) {
        el.scrollIntoView({ behavior: 'instant' });
        return;
      }
    }
    stripToHero();
    let userInteracted = false;
    const markInteraction = () => { userInteracted = true; };
    const onEarlyHashChange = () => { if (!userInteracted) stripToHero(); };
    window.addEventListener('pointerdown', markInteraction, { capture: true, once: true });
    window.addEventListener('keydown', markInteraction, { capture: true, once: true });
    window.addEventListener('hashchange', onEarlyHashChange);
    const stop = window.setTimeout(() => window.removeEventListener('hashchange', onEarlyHashChange), 2000);
    return () => {
      window.clearTimeout(stop);
      window.removeEventListener('hashchange', onEarlyHashChange);
      window.removeEventListener('pointerdown', markInteraction, { capture: true });
      window.removeEventListener('keydown', markInteraction, { capture: true });
    };
  }, []);

  // Mobile fix: native fragment navigation is unreliable on mobile browsers —
  // the hash updates but scrollY stays 0 (reproduced: Contact from the mobile
  // menu never reached the form), and where native scroll does work the
  // section lands beneath the fixed 76px header. All in-page anchor links are
  // now scrolled from JS with a header offset; CSS scroll-padding-top +
  // section scroll-margin-top (index.css) covers the remaining native paths.
  // Load/refresh behavior stays with the neutralizer above (always hero).
  useEffect(() => {
    const HEADER_OFFSET = 92;
    const scrollToHash = (hash: string): boolean => {
      const id = hash.replace(/^#/, '');
      if (!id) return false;
      const el = document.getElementById(id);
      if (!el) return false;
      const top = id === 'top' ? 0 : Math.max(0, el.getBoundingClientRect().top + window.scrollY - HEADER_OFFSET);
      window.scrollTo({ top, behavior: 'smooth' });
      return true;
    };
    const onClick = (e: globalThis.MouseEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      const anchor = target && target.closest ? (target.closest('a[href^="#"]') as HTMLAnchorElement | null) : null;
      if (!anchor) return;
      const href = anchor.getAttribute('href');
      if (!href || href === '#') return;
      // Hash-routed app views (e.g. #/download) need native fragment
      // navigation so the hashchange event fires and App() can remount.
      if (href.startsWith('#/')) return;
      // A smooth scroll started in the same tick as the mobile menu's exit
      // animation gets canceled before it moves (reproduced: scrollY stayed
      // 0). Update the URL instantly, then scroll — immediately for normal
      // links, and only after the menu has closed for header (mobile menu)
      // links.
      e.preventDefault();
      if (window.history && history.replaceState) history.replaceState(null, '', href);
      if (anchor.closest('header')) {
        window.setTimeout(() => scrollToHash(href), 320);
      } else {
        scrollToHash(href);
      }
    };
    document.addEventListener('click', onClick);
    return () => { document.removeEventListener('click', onClick); };
  }, []);
  return (
    <div className="v-1 orbit">
      <Header />
      <OrbitHome reviews={<Reviews />} contact={<Contact />} />
      <Footer />
    </div>
  );
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/order" component={OrderStatusPage} />
      <Route path="/order/:id" component={OrderStatusPage} />
      <Route path="/invoice" component={InvoiceStudioPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

declare global {
  interface Window { __VIEW__?: string; __SECTION__?: string }
}

/** The page to show: a #/ route wins, then the view set by a generated page such as /pricing/. */
const currentView = () => (window.location.hash.startsWith('#/') ? window.location.hash : (window.__VIEW__ ?? window.location.hash));

function App({ view = '' }: { view?: string }) {
  // Legal, download and order views are hash-routed so they stay
  // static-safe on GitHub Pages (no SPA fallback needed for deep links).
  const [hash, setHash] = useState(() => (typeof window === 'undefined' ? view : currentView()));
  useEffect(() => {
    const onHashChange = () => {
      const next = window.location.hash;
      // A link to a section of the page on screen (such as "Skip to content") does not change the page.
      if (next && !next.startsWith('#/') && document.getElementById(next.slice(1))) return;
      setHash(currentView());
    };
    // On a page with its own URL, "#section" links mean sections of the home page.
    const onClick = (event: MouseEvent) => {
      // From a "#/" page such as /#/order, "/#section" only changes the hash: show home at that section.
      const section = (event.target as Element | null)?.closest?.('a[href^="/#"]')?.getAttribute('href')?.slice(1);
      if (section && !section.startsWith('#/') && !window.__VIEW__ && window.location.hash.startsWith('#/') && !event.defaultPrevented) {
        event.preventDefault();
        window.__SECTION__ = section;
        window.history.pushState(null, '', '/');
        setHash('');
        return;
      }
      const href = (event.target as Element | null)?.closest?.('a[href^="#"]')?.getAttribute('href');
      if (!href || !window.__VIEW__ || event.defaultPrevented) return;
      if (href.length > 1 && !href.startsWith('#/') && document.getElementById(href.slice(1))) return;
      event.preventDefault();
      window.location.assign(`/${href}`);
    };
    window.addEventListener('hashchange', onHashChange);
    document.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      document.removeEventListener('click', onClick);
    };
  }, []);
  if (hash.startsWith('#/about')) {
    return (
      <Suspense fallback={
        <div className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">
          Loading…
        </div>
      }>
        <AboutPage />
      </Suspense>
    );
  }
  if (hash.startsWith('#/pricing')) {
    return (
      <Suspense fallback={
        <div className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">
          Loading…
        </div>
      }>
        <PricingPage />
      </Suspense>
    );
  }
  if (hash.startsWith('#/rebate-filing')) {
    return (
      <Suspense fallback={
        <div className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">
          Loading…
        </div>
      }>
        <RebateFilingPage />
      </Suspense>
    );
  }
  if (hash.startsWith('#/front-office')) {
    return (
      <Suspense fallback={
        <div className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">
          Loading…
        </div>
      }>
        <FrontOfficePage />
      </Suspense>
    );
  }
  const legalMatch = hash.match(/^#\/(privacy|terms|refund|eula|security)$/);
  if (legalMatch) {
    return (
      <Suspense fallback={
        <div className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">
          Loading…
        </div>
      }>
        <LegalPage kind={legalMatch[1] as 'privacy' | 'terms' | 'refund' | 'eula' | 'security'} />
      </Suspense>
    );
  }
  if (hash.startsWith('#/download')) {
    return (
      <Suspense fallback={
        <div className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">
          Loading…
        </div>
      }>
        <DownloadPage />
      </Suspense>
    );
  }
  // #/order — order tracking / free re-download. Hash-routed like the views
  // above so it works on GitHub Pages, where a clean /order path would hit
  // the 404 shim (the shim maps /order -> /#/order).
  // #/demo — dedicated video watch page (generated at /demo/ via
    // generate-routes + sitemap; videos are the main content there).
    if (hash.startsWith('#/demo')) {
      return (
        <Suspense fallback={
          <div className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">
            Loading…
          </div>
        }>
          <DemoPage />
        </Suspense>
      );
    }
  // #/watch/<slug> — ONE video per page: the watch pages Google's video
  // indexing requires (GSC: "Video isn't on a watch page"). Generated as
  // real /watch/<slug>/ index.html files by generate-routes.mjs, which
  // also injects the VideoObject JSON-LD into each page head.
    if (hash.startsWith('#/watch/')) {
      const watchSlug = hash.replace('#/watch/', '').replace(/\/+$/, '');
      return (
        <Suspense fallback={
          <div className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">
            Loading…
          </div>
        }>
          <WatchPage slug={watchSlug} />
        </Suspense>
      );
    }
  if (hash.startsWith('#/order')) {
    return (
      <Suspense fallback={
        <div className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">
          Loading…
        </div>
      }>
        <OrderStatusPage />
      </Suspense>
    );
  }
  // #/invoice — Invoice Studio (seller-only, password-gated inside the
  // page). Hash-routed like the views above; the /invoice path shortcut
  // maps here via the GitHub Pages 404 shim.
  if (hash.startsWith('#/invoice')) {
    return (
      <Suspense fallback={
        <div className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">
          Loading…
        </div>
      }>
        <InvoiceStudioPage />
      </Suspense>
    );
  }
  return <QueryClientProvider client={queryClient}><TooltipProvider><WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')} ssrPath="/"><Router /></WouterRouter><Toaster /></TooltipProvider></QueryClientProvider>;
}

export default App;

/**
 * PageShell — shared chrome for standalone hash-routed pages (About,
 * Pricing). Same visual language as the legal pages: sticky mini-header,
 * kicker + H1 + meta line, centered readable column.
 */
import { useEffect, type ReactNode } from 'react';
import { Footer, Header } from '@/orbit/Chrome';

interface PageShellProps {
  title: string;
  kicker?: string;
  metaLine?: ReactNode;
  children: ReactNode;
  /** Max width of the content column (tailwind class). */
  width?: string;
}

export default function PageShell({ title, kicker, metaLine, children, width = 'max-w-3xl' }: PageShellProps) {
  useEffect(() => {
    document.title = `${title} — 3SVerse`;
    window.scrollTo(0, 0);
  }, [title]);

  return (
    <div className="v-1 orbit subpage flex min-h-screen flex-col">
      <Header />
      <main id="main" tabIndex={-1} className={`mx-auto w-full flex-1 ${width} px-5 pb-24 pt-16`}>
        {kicker && <p className="text-[15px] font-semibold text-acc">{kicker}</p>}
        <h1 className="mt-3">{title}</h1>
        {metaLine && <p className="mt-5 text-[15px] text-mute">{metaLine}</p>}
        {children}
      </main>
      <Footer />
    </div>
  );
}

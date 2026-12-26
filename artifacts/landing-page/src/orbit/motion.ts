/* Orbit page motion. Everything is visible in the HTML; motion is added on top
   and skipped entirely for visitors who ask for reduced motion. */
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const load = (src: string) =>
  new Promise<void>((ok, fail) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => ok();
    s.onerror = () => fail(new Error(src));
    document.head.appendChild(s);
  });

export async function startMotion(): Promise<void> {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  await load('/orbit/js/gsap.min.js');
  await Promise.all([load('/orbit/js/ScrollTrigger.min.js'), load('/orbit/js/SplitText.min.js')]);
  const { gsap, ScrollTrigger, SplitText } = window as Any;
  gsap.registerPlugin(ScrollTrigger, SplitText);
  const all = (sel: string): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>(sel));
  const wide = matchMedia('(min-width: 1024px)').matches;

  all('.lid').forEach((x) =>
    gsap.fromTo(x, { rotateX: 34, scale: 0.92 }, { rotateX: 0, scale: 1, ease: 'none', scrollTrigger: { trigger: '.stage', start: 'top 92%', end: 'top 18%', scrub: 0.5 } }),
  );
  await document.fonts.ready;
  const below = (x: Element) => x.getBoundingClientRect().top > innerHeight;
  all('[data-split]').filter(below).forEach((x) =>
    SplitText.create(x, {
      type: 'lines',
      mask: 'lines',
      autoSplit: true,
      onSplit: (s: Any) =>
        gsap.from(s.lines, { yPercent: 105, duration: 0.95, stagger: 0.09, ease: 'power4.out', scrollTrigger: { trigger: x, start: 'top 88%', once: true } }),
    }),
  );
  all('[data-stagger]').filter(below).forEach((x) =>
    gsap.from(x.children, { y: 46, opacity: 0, duration: 0.85, stagger: 0.09, ease: 'power3.out', clearProps: 'transform,opacity', scrollTrigger: { trigger: x, start: 'top 84%', once: true } }),
  );
  all('[data-bars] i').forEach((x) =>
    gsap.from(x, { scaleX: 0, duration: 1.4, ease: 'power3.out', scrollTrigger: { trigger: x, start: 'top 90%', once: true } }),
  );
  all('.cshape').forEach((x) =>
    gsap.to(x.tagName === 'IMG' ? x : x.firstElementChild, { rotate: 50, ease: 'none', scrollTrigger: { trigger: x, start: 'top bottom', end: 'bottom top', scrub: 1 } }),
  );
  if (wide && document.querySelector('.how-pin')) {
    ScrollTrigger.create({
      trigger: '.how-pin',
      start: 'top top',
      end: '+=1200',
      pin: true,
      onUpdate: (s: Any) =>
        window.dispatchEvent(new CustomEvent('orbit:step', { detail: Math.min(2, Math.floor(s.progress * 3)) })),
    });
  }
  all('details.qa').forEach((d) => d.addEventListener('toggle', () => ScrollTrigger.refresh()));
  ScrollTrigger.refresh();
}

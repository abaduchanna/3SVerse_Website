import PageShell from './PageShell';

/* Customer-facing 404 — the previous copy ("Did you forget to add the page
   to the router?") was a developer-facing question that leaked onto the
   public site. Customers land here from broken/mistyped links, so the page
   now explains what happened in plain language and offers the three routes
   a dealer most likely wants: home, the download page, and contact. */
export default function NotFound() {
  return (
    <PageShell title="Page not found">
          <p className="mt-4 text-base leading-7 text-foreground/75">
            The page you were looking for doesn&apos;t exist or has moved. It
            was probably our fault, not yours — a link we changed or retired.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <a
              href="/"
              className="btn btn-p"
            >
              Go to the home page
            </a>
            <a
              href="/download/"
              className="btn btn-s"
            >
              Download the tools
            </a>
            <a
              href="mailto:Connect@3SVerse.com"
              className="btn btn-s"
            >
              Email us
            </a>
          </div>
    </PageShell>
  );
}

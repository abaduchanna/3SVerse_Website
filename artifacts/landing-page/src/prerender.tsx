import { prerenderToNodeStream } from 'react-dom/static';

import App from './App';

/** Static HTML of one page, for generate-routes.mjs. Waits for lazy pages. */
export async function render(view: string): Promise<string> {
  const { prelude } = await prerenderToNodeStream(<App view={view} />);
  let html = '';
  for await (const chunk of prelude) html += chunk;
  return html;
}

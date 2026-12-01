import relay from './index.js';
import template from '../../../site/pages/503886-app.html';
import { renderPilotMiniApp } from './pilot-mini-app.js';

export { RelayQueue } from './index.js';

const pageHeaders = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex',
  'Referrer-Policy': 'no-referrer',
};

export default {
  ...relay,
  async fetch(request, env, ctx) {
    if (new URL(request.url).pathname !== '/mini-app') return relay.fetch(request, env, ctx);
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 });
    if (env.MINI_APP_ENABLED !== '1') return new Response(null, { status: 404 });
    let html;
    try { html = renderPilotMiniApp(template, env.BOT_EXEC_URL, env.MINI_APP_BOT_USERNAME); }
    catch { return new Response(null, { status: 503 }); }
    return new Response(request.method === 'HEAD' ? null : html, { headers: pageHeaders });
  },
};

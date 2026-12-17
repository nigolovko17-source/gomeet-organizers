import { createFixture } from './fixture.js?v=b6a261c1c3cc';
import { eventIds, ticketCodes } from './entry-fixture.js?v=b6a261c1c3cc';

const fixture = createFixture();
const fetchResource = window.fetch.bind(window);
const sessionKey = 'sb-gomeet-auth-token';
const apiPath = /^\/(?:auth|rest|api|storage|functions)\//;

window.fetch = async (input, options) => {
  const request = new Request(input, options);
  const url = new URL(request.url);
  const fixtureOrigin = url.origin === location.origin || url.origin === 'https://gomeet.su';
  if (!fixtureOrigin || !apiPath.test(url.pathname)) {
    if (url.origin === location.origin) return fetchResource(request);
    throw new TypeError('Only demo resources are available');
  }
  request.signal.throwIfAborted();
  const rawBody = ['GET', 'HEAD'].includes(request.method) ? '' : await request.text();
  let body = null;
  try {
    body = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    return Response.json({ code: 'DEMO_UNSUPPORTED_BODY' }, { status: 415 });
  }
  const result = fixture.respond(url, request.method, body, Object.fromEntries(request.headers));
  if (result.asset) return fetchResource(result.asset, { signal: request.signal });
  return new Response(request.method === 'HEAD' || result.status === 204 ? null : JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json', ...result.headers },
  });
};

class DemoSocket extends EventTarget {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;

  readyState = DemoSocket.CONNECTING;

  close() {
    this.readyState = DemoSocket.CLOSED;
    const event = new CloseEvent('close', { code: 1000, wasClean: true });
    this.dispatchEvent(event);
    this.onclose?.(event);
  }
}
window.WebSocket = DemoSocket;

const open = window.open.bind(window);
window.open = (input, ...args) => {
  if (input && new URL(input, location.href).origin !== location.origin) return null;
  return open(input, ...args);
};

document.addEventListener('click', event => {
  const anchor = event.target instanceof Element && event.target.closest('a[href]');
  if (anchor && new URL(anchor.href, location.href).origin !== location.origin) event.preventDefault();
}, true);

const legacyPaths = new Map([
  ['/', '/organizer/events'],
  ['/OrgEvents', '/organizer/events'],
  ['/OrgSummary', '/organizer/summary'],
  ['/OrgScan', '/organizer/scan'],
  ['/Create', '/create'],
  ['/Messages', '/messages'],
]);
const path = location.pathname.replace(/\/$/, '') || '/';
const params = new URLSearchParams(location.search);
const oldEntry = path === '/profile' && params.has('demo_version');
params.delete('demo_version');
const route = oldEntry ? '/organizer/events' : legacyPaths.get(path) ?? path;
history.replaceState(history.state, '', route + (params.size ? '?' + params : '') + location.hash);

document.querySelector('#demo-guide-open').addEventListener('click', () => {
  document.querySelector('#demo-guide').showModal();
});
document.querySelector('#demo-entry').href = '/organizer/scan/?eventId=' + eventIds.main;
document.querySelector('#demo-ticket-code').value = ticketCodes.direct;
document.querySelector('#demo-copy-ticket').addEventListener('click', async () => {
  const code = document.querySelector('#demo-ticket-code');
  const status = document.querySelector('#demo-copy-status');
  try {
    await navigator.clipboard.writeText(code.value);
    status.textContent = 'Код скопирован.';
  } catch {
    code.select();
    status.textContent = 'Выделенный код можно скопировать вручную.';
  }
});

try {
  // The fake login and UI preferences are isolated to the current tab.
  const demoStorage = window.sessionStorage;
  Object.defineProperty(window, 'localStorage', { get: () => demoStorage });
  for (const suffix of ['-code-verifier', '-user', '-logout-intent']) localStorage.removeItem(sessionKey + suffix);
  localStorage.setItem(sessionKey, JSON.stringify(fixture.session));
  const app = document.createElement('script');
  app.src = document.querySelector('#demo-shell').dataset.app;
  app.onerror = () => { document.querySelector('#demo-error').hidden = false; };
  document.body.append(app);
} catch {
  document.querySelector('#demo-error').hidden = false;
}

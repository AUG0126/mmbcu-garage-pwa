const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const workerSource = fs.readFileSync(path.join(root, 'dist/sw.js'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'dist/app.js'), 'utf8');

function workerHarness(cachedDocument) {
  const handlers = {};
  const calls = { network: 0, deleted: [], claimed: false, skipWaiting: false };
  const document = new Response('cached app');
  // Model a successful response reached through /index.html -> /.
  Object.defineProperty(document, 'redirected', { value: true });
  const offline = new Response('offline fallback');
  const cache = {
    match: async key => key === './' ? (cachedDocument ? document : undefined) : offline
  };
  const context = {
    URL, Set, Response, Headers,
    self: {
      location: { origin: 'https://garage.example', href: 'https://garage.example/sw.js' },
      addEventListener: (name, handler) => { handlers[name] = handler; },
      clients: { claim: async () => { calls.claimed = true; } },
      skipWaiting: async () => { calls.skipWaiting = true; }
    },
    caches: {
      open: async () => cache,
      keys: async () => ['mmbcu-garage-v1.9.2', workerSource.match(/const CACHE='([^']+)'/)[1], 'another-app'],
      delete: async key => { calls.deleted.push(key); }
    },
    fetch: async () => { calls.network++; throw new Error('network unavailable'); }
  };
  vm.runInNewContext(workerSource, context);
  return { handlers, calls, cache, context };
}

async function testWorkerStartup() {
  const warm = workerHarness(true);
  let response;
  warm.handlers.fetch({
    request: { method: 'GET', mode: 'navigate', url: 'https://garage.example/?source=pwa' },
    respondWith: value => { response = value; }
  });
  const navigationResponse = await response;
  assert.equal(navigationResponse.redirected, false, 'cached redirects must be removed before navigation');
  assert.equal(await navigationResponse.text(), 'cached app');
  assert.equal(warm.calls.network, 0, 'a warm launch must not wait for a network request');

  const cold = workerHarness(false);
  cold.handlers.fetch({
    request: { method: 'GET', mode: 'navigate', url: 'https://garage.example/' },
    respondWith: value => { response = value; }
  });
  assert.equal(await (await response).text(), 'offline fallback');

  const unavailable = workerHarness(true);
  unavailable.context.caches.open = async () => { throw new Error('cache unavailable'); };
  unavailable.context.fetch = async () => new Response('network app');
  unavailable.handlers.fetch({
    request: { method: 'GET', mode: 'navigate', url: 'https://garage.example/?source=pwa' },
    respondWith: value => { response = value; }
  });
  assert.equal(await (await response).text(), 'network app');

  unavailable.context.fetch = async () => { throw new Error('offline'); };
  unavailable.handlers.fetch({
    request: { method: 'GET', mode: 'navigate', url: 'https://garage.example/' },
    respondWith: value => { response = value; }
  });
  assert.equal((await response).status, 503, 'total failure must return a readable response');

  let intercepted = false;
  warm.handlers.fetch({
    request: { method: 'GET', url: 'https://garage.example/api/private' },
    respondWith: () => { intercepted = true; }
  });
  assert.equal(intercepted, false, 'private requests must remain outside the app-shell cache');

  let lifecycle;
  warm.handlers.activate({ waitUntil: value => { lifecycle = value; } });
  await lifecycle;
  assert.deepEqual(warm.calls.deleted, ['mmbcu-garage-v1.9.2']);
  assert.equal(warm.calls.claimed, true);

  warm.cache.addAll = async () => { throw new Error('incomplete download'); };
  warm.handlers.install({ waitUntil: value => { lifecycle = value; } });
  await assert.rejects(lifecycle);
  assert.equal(warm.calls.skipWaiting, false, 'an incomplete version must not activate');
}

function testLazyScreens() {
  const calls = [];
  const state = { view: 'home' };
  const context = {
    state,
    renderHome: () => calls.push('home'),
    renderRecords: () => calls.push('records'),
    renderReminders: () => calls.push('reminders'),
    configureStatsControls: () => calls.push('stats-controls'),
    renderStats: () => calls.push('stats')
  };
  const start = appSource.indexOf('  function renderActiveView()');
  const end = appSource.indexOf('  function renderAll()', start);
  vm.runInNewContext(appSource.slice(start, end), context);
  context.renderActiveView();
  assert.deepEqual(calls, ['home']);
  calls.length = 0;
  state.view = 'stats';
  context.renderActiveView();
  assert.deepEqual(calls, ['stats-controls', 'stats']);
}

(async () => {
  await testWorkerStartup();
  testLazyScreens();
  console.log('startup tests passed');
})().catch(error => { console.error(error); process.exitCode = 1; });

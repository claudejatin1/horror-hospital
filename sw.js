// Keeps a copy of The Last Ward on the device, so that it can be installed and played without a connection.
//
// Online, files come from the network and the copies are refreshed. A new push shows up on the next launch, and
// there is no version number to change here. Offline, or when the connection hangs, the copies are used.
//
// All the sites on claudejatin1.github.io share one cache store. Only touch the cache named here.
const CACHE = 'last-ward';

// Saved on the first visit. A file missing from this list is still saved as soon as the game loads it.
const START = `
  ./ manifest.webmanifest icons/icon-192.png style.css game.js vendor/three.min.js
  fonts/anton-latin-400-normal.woff2 fonts/barlow-condensed-latin-500-normal.woff2
  fonts/barlow-condensed-latin-700-normal.woff2 fonts/special-elite-latin-400-normal.woff2
`.trim().split(/\s+/);

const HOME = new URL('./', self.location).href;
const KINDS = /(\/|\.(html|js|css|json|webmanifest|svg|png|jpg|webp|woff2?|mp3|glb|bin|gz|prop))$/;

// A copy is kept under its address without ?query, and a page under its folder instead of index.html.
const name = (address) => { const u = new URL(address, HOME); return u.origin === self.location.origin ? u.origin + u.pathname.replace(/\/index\.html$/, '/') : u.href; };
const ours = (key) => key.startsWith(HOME) && KINDS.test(key);
const get = (key, how) => fetch(key, how);
const same = (copy, res) => { const tag = res.headers.get('etag'); return !!copy && !!tag && copy.headers.get('etag') === tag; };
const size = (res) => res.headers.get('content-length') || res.headers.get('etag');
const keep = (e, cache, key, res) => e.waitUntil(cache.put(key, res.clone()).catch(() => {}));

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(save(START, 'start')); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const q = e.request, key = name(q.url);
  if (q.method !== 'GET' || q.cache === 'no-store' || q.headers.has('range') || !ours(key)) return; // live checks and other sites go straight out
  e.respondWith(q.mode === 'navigate' ? open(e, key) : load(e, key));
});

let onCopies = false; // this launch runs on the copies, because the page itself had to

async function open(e, key) {
  const cache = await caches.open(CACHE), own = await cache.match(key), copy = own || await cache.match(HOME);
  onCopies = false;
  try {
    // no-cache asks whether the file has changed; without it browsers reuse the old one for ten minutes
    const net = fetch(e.request.url, { cache: 'no-cache', redirect: 'manual' });
    const res = await (copy ? Promise.race([net, new Promise((_, no) => setTimeout(no, 5000, new Error('slow')))]) : net);
    if (res.status === 200) {
      if (!same(own, res)) { keep(e, cache, key, res); if (key === HOME) await cache.delete(HOME + '?start'); }
      e.waitUntil(save(START, 'start'));
      return res;
    }
    if (!copy || res.type === 'opaqueredirect') return res;
  } catch (err) { if (!copy) throw err; }
  onCopies = true;
  return copy;
}

// The rest of the files follow the page: all from the network, or all from the copies. Mixing an old file with a new
// one can stop the game from starting, so here only a failed download falls back to a copy.
async function load(e, key) {
  const q = e.request, cache = await caches.open(CACHE), copy = await cache.match(key);
  if (copy && onCopies) return copy;
  try {
    const res = await fetch(/\.(js|css|json)$/.test(key) && q.cache === 'default' ? new Request(q, { cache: 'no-cache' }) : q);
    if (res.status === 200 && !same(copy, res)) keep(e, cache, key, res);
    return res.ok || !copy ? res : copy;
  } catch (err) { if (copy) return copy; throw err; }
}

// Saves the files that have no copy yet, four at a time. After a push the copies are also checked, and those whose
// size changed are replaced. The mark remembers that a list is complete; whatever fails is tried again next launch.
async function save(list, mark) {
  const cache = await caches.open(CACHE), done = !mark || await cache.match(HOME + '?' + mark), left = [...new Set(list.map(name))].filter(ours); let ok = true;
  const work = async () => {
    for (let key; (key = left.shift());) try {
      const copy = await cache.match(key);
      if (copy && done) continue;
      if (copy) { const now = await get(key, { method: 'HEAD', cache: 'no-cache' }); if (now.ok && size(now) === size(copy)) continue; }
      const res = await get(key); if (res.status !== 200) continue;
      await cache.put(key, res);
    } catch { ok = false; }
  };
  await Promise.all([work(), work(), work(), work()]);
  if (mark && ok) await cache.put(HOME + '?' + mark, new Response());
}

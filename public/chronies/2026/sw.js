// Serves the decrypted show from Cache Storage at show/…, where the gate page put it.
// Everything outside show/ (the gate, pack.json, the packs) goes to the network as usual.
// one cache per show folder, so /chronies/2027/ never clears /chronies/2026/
const CACHE = `chronies:${new URL(self.registration.scope).pathname}`;
const SHOW = new URL('show/', self.registration.scope).pathname;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || !url.pathname.startsWith(SHOW)) return;
  e.respondWith(serve(e.request, url));
});

async function serve(req, url) {
  const key = url.origin + (url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname);
  const res = await (await caches.open(CACHE)).match(key);
  if (!res) {
    // not unlocked on this device (or wiped): back to the gate, keeping ?s= and friends
    if (req.mode === 'navigate') return Response.redirect(self.registration.scope + url.search, 302);
    return new Response('Not found', { status: 404 });
  }
  if (req.method === 'HEAD') return new Response(null, { status: 200, headers: res.headers });
  const range = req.headers.get('range');
  if (!range) return res;
  // audio and video ask for byte ranges, and Safari will not play media served without them
  const blob = await res.blob();
  const m = /bytes=(\d*)-(\d*)/.exec(range);
  let start = m && m[1] ? Number(m[1]) : 0;
  let end = m && m[2] ? Number(m[2]) : blob.size - 1;
  if (m && !m[1] && m[2]) { start = Math.max(0, blob.size - Number(m[2])); end = blob.size - 1; }
  end = Math.min(end, blob.size - 1);
  if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${blob.size}` } });
  const headers = new Headers(res.headers);
  headers.set('Content-Range', `bytes ${start}-${end}/${blob.size}`);
  headers.set('Content-Length', String(end - start + 1));
  headers.set('Accept-Ranges', 'bytes');
  return new Response(blob.slice(start, end + 1), { status: 206, headers });
}

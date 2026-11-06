const CACHE='mmbcu-garage-v1.9.2';
const SHELL=['./','./index.html','./styles.css?v=1.9.2','./app.js?v=1.9.2','./config.js?v=1.9.2','./sheets-adapter.js?v=1.9.2','./reminder-utils.js?v=1.9.2','./gesture-utils.js?v=1.9.2','./analytics-utils.js?v=1.9.2','./fuel-utils.js?v=1.9.2','./manifest.webmanifest?v=1.9.2','./offline.html','./assets/icon.svg?v=1.9.2','./assets/icon-192.png?v=1.9.2','./assets/icon-512.png?v=1.9.2'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',event=>{
  const req=event.request;if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin!==self.location.origin){event.respondWith(fetch(req).catch(()=>new Response('',{status:503})));return}
  if(req.mode==='navigate'){event.respondWith(fetch(req).then(res=>{const copy=res.clone();caches.open(CACHE).then(c=>c.put('./index.html',copy));return res}).catch(()=>caches.match('./index.html').then(r=>r||caches.match('./offline.html'))));return}
  event.respondWith(caches.match(req).then(cached=>cached||fetch(req).then(res=>{if(res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put(req,copy))}return res})))
});

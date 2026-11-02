const CACHE='mmbcu-garage-v1.7.0';
const SHELL=['./','./index.html','./styles.css?v=1.7.0','./app.js?v=1.7.0','./config.js?v=1.7.0','./sheets-adapter.js?v=1.7.0','./reminder-utils.js?v=1.7.0','./gesture-utils.js?v=1.7.0','./analytics-utils.js?v=1.7.0','./fuel-utils.js?v=1.7.0','./manifest.webmanifest','./offline.html','./assets/icon.svg','./assets/icon-192.png','./assets/icon-512.png'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',event=>{
  const req=event.request;if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin!==self.location.origin){event.respondWith(fetch(req).catch(()=>new Response('',{status:503})));return}
  if(req.mode==='navigate'){event.respondWith(fetch(req).then(res=>{const copy=res.clone();caches.open(CACHE).then(c=>c.put('./index.html',copy));return res}).catch(()=>caches.match('./index.html').then(r=>r||caches.match('./offline.html'))));return}
  event.respondWith(caches.match(req).then(cached=>cached||fetch(req).then(res=>{if(res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put(req,copy))}return res})))
});

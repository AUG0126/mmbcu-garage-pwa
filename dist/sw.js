const CACHE='mmbcu-garage-v1.15.0';
const SHELL=[
  './',
  './styles.css?v=1.15.0',
  './app.js?v=1.15.0',
  './config.js?v=1.15.0',
  './sheets-adapter.js?v=1.15.0',
  './reminder-utils.js?v=1.15.0',
  './gesture-utils.js?v=1.15.0',
  './analytics-utils.js?v=1.15.0',
  './fuel-utils.js?v=1.15.0',
  './manifest.webmanifest?v=1.15.0',
  './offline.html',
  './assets/icon.svg?v=1.9.2',
  './assets/icon-192.png?v=1.9.2',
  './assets/icon-512.png?v=1.9.2'
];

self.addEventListener('install',event=>{
  event.waitUntil(
    caches.open(CACHE)
      .then(cache=>cache.addAll(SHELL))
      .then(()=>self.skipWaiting())
  );
});

self.addEventListener('activate',event=>{
  event.waitUntil(
    caches.keys()
      .then(keys=>Promise.all(
        keys.filter(key=>key.startsWith('mmbcu-garage-')&&key!==CACHE)
          .map(key=>caches.delete(key))
      ))
      .then(()=>self.clients.claim())
  );
});

self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin)return;

  // Pair the document with this worker's fully installed asset version.
  // The page checks for a new worker after showing locally stored data.
  if(request.mode==='navigate'){
    event.respondWith((async()=>{
      // Cache storage can fail, and hosting may redirect a precached URL.
      // A synthetic response removes redirect metadata rejected by navigation.
      let cache;
      try{
        cache=await caches.open(CACHE);
        const document=await cache.match('./');
        if(document&&document.ok){
          const headers=new Headers(document.headers);
          headers.delete('content-encoding');
          headers.delete('content-length');
          return new Response(await document.blob(),{
            status:document.status,statusText:document.statusText,headers
          });
        }
      }catch(_){}
      try{
        const response=await fetch(request);
        if(response.ok)return response;
      }catch(_){}
      try{
        const fallback=cache&&await cache.match('./offline.html');
        if(fallback)return fallback;
      }catch(_){}
      return new Response('目前離線，請連線後重試。',{
        status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}
      });
    })());
    return;
  }

  // Cache this version's public shell assets, excluding account/API responses.
  const shellUrls=new Set(SHELL.map(path=>new URL(path,self.location.href).href));
  if(!shellUrls.has(url.href))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const cached=await cache.match(request);
    if(cached)return cached;
    const response=await fetch(request);
    if(response.ok)await cache.put(request,response.clone());
    return response;
  })());
});

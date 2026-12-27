// Scope-specific caches: never delete another GitHub Pages project's cache.
const scope=self.registration.scope,prefix='gcc-community-'+encodeURIComponent(scope)+'-',cacheName=prefix+'v7.2';
const shell=['./','./index.html','./assets/dashboard.css?v=5','./assets/dashboard.js?v=7.2','./assets/animated-ui.css?v=5.2','./assets/animated-ui.js?v=7.0','./assets/community-v6.css?v=6.1','./assets/aurora.css?v=7.2','./assets/intelligence.css?v=7.1','./manifest.webmanifest','./assets/gcc-icon-192.png','./assets/gcc-icon-512.png','./assets/dbd.jpg','./assets/ddv.jpg','./assets/poe2.jpg','./assets/palia.jpg','./assets/phasmo.jpg','./assets/7dtd.jpg'];
const shellURLs=new Set(shell.map(p=>new URL(p,scope).href));
const dataURLs=new Set(['dashboard-data.json','community-data.json'].map(p=>new URL(p,scope).href));
self.addEventListener('install',e=>e.waitUntil((async()=>{const cache=await caches.open(cacheName);await cache.addAll(shell);await Promise.allSettled([...dataURLs].map(async url=>{const r=await fetch(url);if(eligible(r))await cache.put(url,r.clone())}));await self.skipWaiting()})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==cacheName)await caches.delete(key);await self.clients.claim()})()));
const eligible=r=>r.ok&&r.type!=='opaque';
async function networkFirst(request,fallback){const cache=await caches.open(cacheName);try{const r=await fetch(request);if(eligible(r)){await cache.put(fallback,r.clone());return r}const saved=await cache.match(fallback)||await cache.match(request);return saved||r}catch(e){const saved=await cache.match(fallback)||await cache.match(request);return saved||new Response('Offline – no saved data available',{status:503,headers:{'Content-Type':'text/plain'}})}}
self.addEventListener('fetch',e=>{
 const r=e.request;if(r.method!=='GET'||!r.url.startsWith(scope))return;
 const u=new URL(r.url),withoutQuery=new URL(u.pathname,u.origin).href;
 // Only intercept the main dashboard navigation, data snapshots and known local assets.
 if(r.mode==='navigate'&&(withoutQuery===scope||withoutQuery===new URL('index.html',scope).href)){e.respondWith(networkFirst(r,new URL('index.html',scope).href));return}
 if(dataURLs.has(withoutQuery)){e.respondWith(networkFirst(r,withoutQuery));return}
 if(shellURLs.has(r.url)){e.respondWith((async()=>{const cache=await caches.open(cacheName),saved=await cache.match(r);if(saved)return saved;const response=await fetch(r);if(eligible(response))await cache.put(r,response.clone());return response})())}
});

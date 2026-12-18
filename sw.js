const CACHE='playlistmanager-v054';
const FILES=['./','./index.html','./app.js?v=054','./youtube-config.js?v=054','./youtube-search.js?v=054','./library-import.js?v=054','./spotify-connect.js?v=054','./artwork-tools.js?v=054','./spotify-privacy.html','./spotify-logo-white.png','./manifest.json','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('playlistmanager')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||!/^https?:/.test(u.protocol)||u.origin!==self.location.origin)return;
 // OAuth redirects are one-use and must never be cached, including offline fallbacks.
 if(['code','state','error','error_description'].some(k=>u.searchParams.has(k))){
  e.respondWith(fetch(e.request,{cache:'no-store'}));return;
 }
 e.respondWith((async()=>{
  const c=await caches.open(CACHE);
  try{const r=await fetch(e.request,{cache:'no-cache'});if(r.ok)await c.put(e.request,r.clone()).catch(()=>{});return r}
  catch{return await c.match(e.request,{ignoreSearch:true})||(e.request.mode==='navigate'&&await c.match('./index.html'))||new Response('Offline',{status:503})}
 })())
});

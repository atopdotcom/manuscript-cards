// A changed release.js is detected by the service worker update algorithm.
importScripts('./release.js');
const VERSION=globalThis.MANUSCRIPT_VERSION;
const CACHE='manuscript-cards-release-'+VERSION;
const ASSETS=['./index.html','./style.css','./release.js','./app.js','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
const indexURL=new URL('./index.html',self.registration.scope).href;
const assetURLs=new Set(ASSETS.map(path=>new URL(path,self.registration.scope).href));

self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  // Cache a complete release before replacing the previous offline copy.
  await cache.addAll(ASSETS.map(path=>new Request(new URL(path,self.registration.scope),{cache:'reload'})));
  const release=await cache.match(new URL('./release.js',self.registration.scope));
  const source=await release.text();
  if(source.trim()!=="globalThis.MANUSCRIPT_VERSION = '"+VERSION+"';")throw new Error('Release changed during download.');
  await self.skipWaiting();
 })());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  await self.clients.claim();
  const keys=await caches.keys();
  await Promise.all(keys.filter(key=>key.startsWith('manuscript-cards-')&&key!==CACHE).map(key=>caches.delete(key)));
 })());
});
self.addEventListener('message',event=>{
 if(event.data?.type==='GET_RELEASE'&&event.ports[0])event.ports[0].postMessage({version:VERSION});
});
self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method!=='GET')return;
 const url=new URL(request.url);
 if(!url.href.startsWith(self.registration.scope))return;
 if(request.mode==='navigate'){
  event.respondWith(caches.open(CACHE).then(cache=>cache.match(indexURL)).then(response=>response||fetch(request)));
 }else if(assetURLs.has(url.href)){
  event.respondWith(caches.open(CACHE).then(cache=>cache.match(request)).then(response=>response||fetch(request)));
 }
});

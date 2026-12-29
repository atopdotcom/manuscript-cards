// A changed release.js is detected by the service worker update algorithm.
importScripts('./release.js');
const VERSION=globalThis.MANUSCRIPT_VERSION;
const PREFIX='editor:'+self.registration.scope+':';
const CACHE=PREFIX+VERSION;
// The previous updater auto-activated releases and could not apply a waiting worker.
// Allow a one-time automatic transition from those versions; subsequent releases wait.
const MANUAL_UPDATES_FROM='20261222-1541';
const ASSETS=['./index.html','./merge.js','./conflict-ui.js','./module-bridge.js','./update-probe.js','./install.js','./style.css','./release.js','./app.js','./model.js','./sync.js','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
const indexURL=new URL('./index.html',self.registration.scope).href;
const assetURLs=new Set(ASSETS.map(path=>new URL(path,self.registration.scope).href));
function activeRelease(worker){
 return new Promise(resolve=>{
  if(!worker){resolve(null);return}
  const channel=new MessageChannel();
  const timer=setTimeout(()=>{channel.port1.close();resolve(null)},1500);
  channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();resolve(e.data?.version||null)};
  try{worker.postMessage({type:'GET_RELEASE'},[channel.port2])}catch{clearTimeout(timer);channel.port1.close();resolve(null)}
 });
}


self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const previousKeys=await caches.keys();
  const active=self.registration.active,activeVersion=await activeRelease(active);
  if(active&&(!activeVersion||activeVersion===VERSION)&&previousKeys.includes(CACHE))throw Error('Release version must change');
  const manifestResponse=await fetch(new URL('./bundle-hashes.json',self.registration.scope),{cache:'no-store'});
  if(!manifestResponse.ok)throw Error('Missing release manifest');
  const manifest=await manifestResponse.json();
  if(manifest.version!==VERSION||!manifest.files||Object.keys(manifest.files).length!==ASSETS.length)throw Error('Invalid release manifest');
  const cache=await caches.open(CACHE);
  try{
   for(const path of ASSETS){
    const expected=manifest.files[path];
    if(!/^[a-f0-9]{64}$/.test(expected))throw Error('Invalid asset hash');
    const url=new URL(path,self.registration.scope),response=await fetch(url,{cache:'no-store'});
    if(!response.ok)throw Error('Incomplete release');
    const digest=await crypto.subtle.digest('SHA-256',await response.clone().arrayBuffer());
    const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
    if(hash!==expected)throw Error('Release asset mismatch');
    await cache.put(url,response);
   }
  }catch(e){await caches.delete(CACHE);throw e}
  const release=await cache.match(new URL('./release.js',self.registration.scope));
  const source=await release.text();
  if(source.trim()!=="globalThis.MANUSCRIPT_VERSION = '"+VERSION+"';")throw new Error('Release changed during download.');
  const legacy=activeVersion?activeVersion<MANUAL_UPDATES_FROM:previousKeys.some(key=>key.startsWith('manuscript-cards-')&&key!==CACHE&&(!key.startsWith('manuscript-cards-release-')||key.slice('manuscript-cards-release-'.length)<MANUAL_UPDATES_FROM));
  if(!active||legacy||(activeVersion&&activeVersion<'20261228-1136'))await self.skipWaiting();
 })());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  await self.clients.claim();
  const keys=await caches.keys();
  const retained=keys.filter(key=>key.startsWith(PREFIX)).sort().reverse();
  await Promise.all(retained.slice(6).filter(key=>key!==CACHE).map(key=>caches.delete(key)));
 })());
});
self.addEventListener('message',event=>{
 if(event.data?.type==='GET_RELEASE'&&event.ports[0])event.ports[0].postMessage({version:VERSION});
 if(event.data?.type==='APPLY_UPDATE')event.waitUntil(self.skipWaiting());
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


// Only activate from a probe when no application window is using this scope.
self.addEventListener('message',event=>{
 if(event.data?.type!=='APPLY_IF_UNUSED')return;
 const expected='card-editor-writer';
 event.waitUntil((async()=>{
  const reply=ok=>event.ports[0]?.postMessage({ok});
  if(event.data.lock!==expected||!self.navigator?.locks){reply(false);return}
  try{
   await self.navigator.locks.request(expected,{ifAvailable:true},async lock=>{
    if(!lock){reply(false);return}
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    if(windows.some(w=>w.url.startsWith(self.registration.scope))){reply(false);return}
    await self.skipWaiting();reply(true);
   });
  }catch{reply(false)}
 })());
});

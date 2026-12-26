const CACHE='slova-static-v69-frequency-5000';
const ASSETS=['./frequency.mjs?v=3','./sheet-scan.mjs?v=1','./trial-vocabulary.mjs?v=1','./','./index.html','./style.css?v=375','./app.js?v=391','./stable.mjs?v=3','./stable-map.mjs','./sheet-profile.mjs?v=2','./engine.mjs?v=374','./local-store.mjs?v=2','./vocabulary-growth.mjs?v=2','./word-identity.mjs?v=1','./cloud-api.mjs?v=32','./sync-merge.mjs?v=32','./word-flags.mjs?v=34','./manifest.webmanifest','./icon.svg','./apple-touch-icon.png','./config.js','./version.json','./frequency-catalogs/everyday-es.json?v=3','./sync-outbox.mjs?v=32'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('slova-static-')&&k!==CACHE).map(k=>caches.delete(k)))));self.clients.claim()});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(u.origin!==self.location.origin||e.request.method!=='GET')return;
 e.respondWith(fetch(e.request,{cache:'no-store'}).then(r=>{if(r.ok){const copy=r.clone();e.waitUntil(caches.open(CACHE).then(c=>c.put(e.request,copy)))}return r}).catch(async()=>await caches.match(e.request)||Response.error()));
});

self.addEventListener('message',e=>{if(e.data?.type==='SKIP_WAITING')self.skipWaiting()});

const APP_BASE='/live-factory-ground-zero/';
const CACHE_PREFIX='live-factory-ground-zero-';
const BUILD_ID='__BUILD_VERSION__';
const CACHE_NAME=CACHE_PREFIX+BUILD_ID;
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE_NAME);
    const shell=await fetch(APP_BASE,{cache:'reload'});
    if(!shell.ok)throw new Error('Unable to cache application shell');
    const info=await fetch(APP_BASE+'build-info.json',{cache:'no-store'});
    if(!info.ok)throw new Error('Unable to cache build metadata');
    await cache.put(APP_BASE,shell);
    await cache.put(APP_BASE+'build-info.json',info);
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const names=(await caches.keys()).filter(name=>name.startsWith(CACHE_PREFIX));
    const previous=names.filter(name=>name!==CACHE_NAME).sort((a,b)=>(Number(b.split('-').at(-1))||0)-(Number(a.split('-').at(-1))||0));
    const keep=new Set([CACHE_NAME,...previous.slice(0,1)]);
    await Promise.all(names.filter(name=>!keep.has(name)).map(name=>caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener('message',event=>{if(event.data?.type==='SKIP_WAITING')self.skipWaiting()});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin||!url.pathname.startsWith(APP_BASE))return;
  if(request.mode==='navigate'){
    event.respondWith((async()=>{
      try{const response=await fetch(request,{cache:'no-store'});if(response.ok){const cache=await caches.open(CACHE_NAME);await cache.put(APP_BASE,response.clone())}return response}
      catch{return(await caches.match(request))||(await caches.match(APP_BASE))}
    })());return;
  }
  if(url.pathname.endsWith('/build-info.json')){
    event.respondWith((async()=>{
      try{const response=await fetch(request,{cache:'no-store'});if(response.ok){const cache=await caches.open(CACHE_NAME);await cache.put(request,response.clone())}return response}
      catch{return(await caches.match(request))||Response.error()}
    })());return;
  }
  event.respondWith((async()=>{
    const cached=await caches.match(request);if(cached)return cached;
    try{const response=await fetch(request);if(response.ok&&response.type==='basic'){const cache=await caches.open(CACHE_NAME);await cache.put(request,response.clone())}return response}
    catch{return Response.error()}
  })());
});

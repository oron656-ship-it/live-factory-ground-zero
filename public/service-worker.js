const APP_BASE='/live-factory-ground-zero/';
const CACHE_PREFIX='live-factory-ground-zero-';
const BUILD_ID='__BUILD_VERSION__';
const CACHE_NAME=CACHE_PREFIX+BUILD_ID;
const ROLLBACK_KEY='__rollback_to_previous__';
async function cacheNames(){return(await caches.keys()).filter(name=>name.startsWith(CACHE_PREFIX)).sort((a,b)=>(Number(b.split('-').at(-1))||0)-(Number(a.split('-').at(-1))||0))}
async function previousCacheName(){
  const names=(await cacheNames()).filter(name=>name!==CACHE_NAME);
  for(const name of names){
    const cache=await caches.open(name);
    const marker=await cache.match(ROLLBACK_KEY);
    if(!marker)continue;
    try{
      const data=await marker.json();
      if(data.previous&&names.includes(data.previous))return data.previous;
    }catch{}
  }
  return names[0]||null;
}
async function rollbackTarget(){
  const cache=await caches.open(CACHE_NAME);
  const marker=await cache.match(ROLLBACK_KEY);
  if(!marker)return null;
  try{
    const data=await marker.json();
    return data.previous||null;
  }catch{return null}
}
async function validateAndCacheBuild(cache){
  const shellResponse=await fetch(APP_BASE+'?lf_build='+encodeURIComponent(BUILD_ID),{cache:'no-store'});
  if(!shellResponse.ok)throw new Error('Application shell failed validation');
  const html=await shellResponse.clone().text();
  if(!/type=["']module["']/.test(html)||!/(?:\.js|\.css)/.test(html))throw new Error('Built HTML does not reference production assets');
  await cache.put(APP_BASE,shellResponse);
  const manifestResponse=await fetch(APP_BASE+'manifest.json',{cache:'no-store'});
  if(!manifestResponse.ok)throw new Error('Vite asset manifest is missing');
  const manifest=await manifestResponse.json();
  const assets=new Set();
  for(const entry of Object.values(manifest)){
    if(entry.file&&/\.(?:js|css)$/.test(entry.file))assets.add(entry.file);
    for(const file of entry.css||[])assets.add(file);
  }
  if(!assets.size)throw new Error('No JavaScript or CSS assets were found');
  for(const asset of assets){
    const url=new URL(asset, self.location.origin+APP_BASE).href;
    const response=await fetch(url,{cache:'reload'});
    if(!response.ok)throw new Error('Asset validation failed: '+asset);
    const type=response.headers.get('content-type')||'';
    if(asset.endsWith('.js')&&!/(javascript|ecmascript)/i.test(type))throw new Error('Invalid JavaScript content type: '+asset);
    if(asset.endsWith('.css')&&!/text\/css/i.test(type))throw new Error('Invalid CSS content type: '+asset);
    const body=await response.clone().arrayBuffer();
    if(!body.byteLength)throw new Error('Empty asset: '+asset);
    await cache.put(url,response);
  }
  const info=await fetch(APP_BASE+'build-info.json',{cache:'no-store'});
  if(!info.ok)throw new Error('Build metadata failed validation');
  const metadata=await info.clone().json();
  if(metadata.buildId!==BUILD_ID)throw new Error('Build metadata does not match this worker');
  await cache.put(APP_BASE+'build-info.json',info);
}
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE_NAME);
    try{await validateAndCacheBuild(cache)}
    catch(error){await caches.delete(CACHE_NAME);throw error}
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const names=await cacheNames();
    const previous=names.filter(name=>name!==CACHE_NAME);
    const keep=new Set([CACHE_NAME,...previous.slice(0,2)]);
    for(const name of names){
      const cache=await caches.open(name);
      const marker=await cache.match(ROLLBACK_KEY);
      if(!marker)continue;
      try{
        const data=await marker.json();
        if(data.previous&&names.includes(data.previous))keep.add(data.previous);
      }catch{}
    }
    await Promise.all(names.filter(name=>!keep.has(name)).map(name=>caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener('message',event=>{
  if(event.data?.type==='SKIP_WAITING'){self.skipWaiting();return}
  if(event.data?.type==='ROLLBACK'){
    event.waitUntil((async()=>{
      try{
        if(event.data.approved!==true){
          event.ports?.[0]?.postMessage({ok:false,reason:'explicit-approval-required'});
          return;
        }
        const previous=await previousCacheName();
        if(!previous){
          event.ports?.[0]?.postMessage({ok:false,reason:'no-previous-build'});
          return;
        }
        const oldCache=await caches.open(previous);
        const shell=await oldCache.match(APP_BASE);
        if(!shell){
          event.ports?.[0]?.postMessage({ok:false,reason:'previous-shell-missing'});
          return;
        }
        const cache=await caches.open(CACHE_NAME);
        await cache.put(ROLLBACK_KEY,new Response(JSON.stringify({previous,reason:event.data.reason||'runtime-error',at:Date.now()})));
        event.ports?.[0]?.postMessage({ok:true,previous});
      }catch(error){
        event.ports?.[0]?.postMessage({ok:false,reason:String(error&&error.message||error)});
      }
    })());
  }
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin||!url.pathname.startsWith(APP_BASE))return;
  // Only the application shell navigation may use the cached HTML fallback.
  // Requests to service-worker.js and other files must reach the network unchanged.
  if(request.mode==='navigate'&&url.pathname!==new URL(APP_BASE,self.location.origin).pathname)return;
  // Build metadata must bypass the old worker cache so the running app can report the deployed build.
  if(url.pathname===APP_BASE+'build-info.json'){
    event.respondWith((async()=>{
      try{return await fetch(request,{cache:'no-store'})}
      catch{
        const cache=await caches.open(CACHE_NAME);
        return await cache.match(request)||Response.error();
      }
    })());
    return;
  }
  event.respondWith((async()=>{
    const rollback=await rollbackTarget();
    if(rollback){
      const previous=rollback;
      if(previous){
        const oldCache=await caches.open(previous);
        const old=await oldCache.match(request.mode==='navigate'?APP_BASE:request);
        if(old)return old;
      }
    }
    const cache=await caches.open(CACHE_NAME);
    if(request.mode==='navigate'){
      const shell=await cache.match(APP_BASE);
      try{const response=await fetch(request,{cache:'no-store'});if(response.ok&&!rollback){await cache.put(APP_BASE,response.clone());return response}}catch{}
      return shell||Response.error();
    }
    const cached=await cache.match(request);
    if(cached)return cached;
    try{const response=await fetch(request);if(response.ok&&!rollback&&response.type==='basic')await cache.put(request,response.clone());return response}catch{return Response.error()}
  })());
});

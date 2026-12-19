// Makes the page cross-origin isolated on hosts that cannot send headers
// (GitHub Pages), so the threaded WASM build can use SharedArrayBuffer.
self.addEventListener('install',()=>self.skipWaiting())
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch',e=>{
  const r=e.request
  if(r.cache==='only-if-cached'&&r.mode!=='same-origin')return
  // Revalidate with the server every time (a 304 costs little): otherwise a
  // cached app.js from the last version can run against a new index.html.
  const same=new URL(r.url).origin===self.location.origin
  const go=!same?fetch(r):r.mode==='navigate'?fetch(r.url,{cache:'no-cache',credentials:'same-origin'}):fetch(r,{cache:'no-cache'})
  e.respondWith(go.then(res=>{
    if(res.status===0)return res
    const h=new Headers(res.headers)
    h.set('Cross-Origin-Embedder-Policy','require-corp')
    h.set('Cross-Origin-Opener-Policy','same-origin')
    h.set('Cross-Origin-Resource-Policy','cross-origin')
    return new Response(res.body,{status:res.status,statusText:res.statusText,headers:h})
  }).catch(err=>new Response(String(err),{status:503})))
})


const version="monetary-note-"+"f3fc1e19e9449e60";
const files=["assets/browser-09JRhywd.js","assets/browser-Bm6BvCpE.js","assets/dist-BLm7Vzq0.js","assets/index-D17iDscP.css","assets/index-vuTKNnuN.js","assets/manrope-cyrillic-wght-normal-DfGDO6bq.woff2","assets/manrope-greek-wght-normal-DYTlBpHj.woff2","assets/manrope-latin-ext-wght-normal-C-cYlMBm.woff2","assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","assets/manrope-vietnamese-wght-normal-CYN2vEce.woff2","assets/pdf-DihbHJfl.js","assets/pdf.worker.min-B5Yc7dP4.mjs","assets/pdf.worker.min-BVK-8imx.js","assets/src-HqTsWq2Q.js","icon-192.png","icon-512.png","index.html","manifest.webmanifest","note.svg","ocr/Apache-2.0.txt","ocr/Manrope-LICENSE.txt","ocr/idb-LICENSE.txt","ocr/ind.traineddata.gz","ocr/lucide-react-LICENSE.txt","ocr/react-LICENSE.txt","ocr/react-dom-LICENSE.txt","ocr/tesseract-core-lstm.wasm.js","ocr/tesseract-core-relaxedsimd-lstm.wasm.js","ocr/tesseract-core-simd-lstm.wasm.js","ocr/worker.min.js","ocr/worker.min.js.LICENSE.txt"];
const assets=new Set(files.map(p=>new URL(p,self.registration.scope).href));
self.addEventListener("install",event=>event.waitUntil(caches.open(version).then(cache=>cache.addAll(files.filter(p=>!p.startsWith("ocr/")&&!p.startsWith("assets/pdf"))))));
self.addEventListener("activate",event=>event.waitUntil((async()=>{
 for(const name of await caches.keys())if(name.startsWith("monetary-note-")&&name!==version)await caches.delete(name);
 await self.clients.claim();
})()));
self.addEventListener("push",event=>{
 const messages={daily:"Time to log your spending.",budget80:"Your monthly budget is nearing its limit.",budget100:"Your monthly budget has reached its limit."};
 let kind;
 try{kind=event.data?.json()?.kind}catch{}
 const body=Object.hasOwn(messages,kind)?messages[kind]:"Open Monetary Note to review your alerts.";
 event.waitUntil(self.registration.showNotification("Monetary Note",{body,icon:new URL("icon-192.png",self.registration.scope).href,tag:"mn-"+kind}));
});
self.addEventListener("notificationclick",event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const scope=self.registration.scope;
  const windows=await self.clients.matchAll({type:"window",includeUncontrolled:true});
  const target=windows.find(w=>w.url.startsWith(scope));
  return target?target.focus():self.clients.openWindow(scope);
 })());
});
self.addEventListener("fetch",event=>{
 const req=event.request;
 const url=new URL(req.url);
 if(req.method!=="GET"||url.search||req.headers.has("authorization"))return;
 const key=req.url===self.registration.scope?new URL("index.html",self.registration.scope).href:req.url;
 if(!assets.has(key))return;
 event.respondWith((async()=>{
 const cache=await caches.open(version);
 const match=await cache.match(key);
 if(match)return match;
 const response=await fetch(req);
 if(response.ok&&!response.redirected)await cache.put(key,response.clone());
 return response;
 })());
});
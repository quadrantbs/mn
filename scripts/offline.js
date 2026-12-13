import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

// Only cache known public app files. Never cache sign-in callbacks, requests
// to the backend, or file/blob URLs containing a user's records.
const files = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => (f.parentPath + "/" + f.name).replaceAll("\\", "/").replace(/^dist\//, ""))
  .filter((x) => x !== "sw.js" && x !== ".nojekyll")
  .sort();
const hash = createHash("sha256").update(readFileSync(new URL(import.meta.url)));
for (const path of files) hash.update(path).update(readFileSync("dist/" + path));
writeFileSync(
  "dist/sw.js",
  `
const version="monetary-note-"+${JSON.stringify(hash.digest("hex").slice(0, 16))};
const files=${JSON.stringify(files)};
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
});`
);

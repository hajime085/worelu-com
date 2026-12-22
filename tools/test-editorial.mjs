import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { onRequest } from "../functions/_middleware.js";
const files=["public/index.html","public/onsen/hakone/index.html"];
let injected=0;
globalThis.HTMLRewriter=class {
  on(selector, {element}) {assert.equal(selector,"head");element({append(markup,opts){
    assert.equal(opts.html,true);
    assert.match(markup,/editorial\.css/);assert.match(markup,/editorial\.js/);assert.match(markup,/geography\.js/);
    injected++;
  }});return this;}
  transform(response){return response;}
};
for(const path of ["/","/index.html","/onsen/hakone/","/feature/yukimi/","/onsen/hakone/index.html","/api/coupons","/assets/photo.webp","/s/hakone/"]) {
  const status=injected;
  const response=new Response("ok",{headers:{"content-type":"text/html;charset=utf-8"}});
  assert.equal(await onRequest({request:new Request("https://worelu.com"+path),next:async()=>response}),response);
  assert.equal(injected-status,path.startsWith("/onsen/")||path.startsWith("/feature/")?1:0,path);
}
for(const path of ["/","/onsen/hakone/"]){
  const status=injected;
  await onRequest({request:new Request("https://worelu.com"+path),next:async()=>new Response("json",{headers:{"content-type":"application/json"}})});
  await onRequest({request:new Request("https://worelu.com"+path,{method:"HEAD"}),next:async()=>new Response("ok",{headers:{"content-type":"text/html"}})});
  assert.equal(injected,status);
}
const sandbox={window:{}};
vm.runInNewContext(fs.readFileSync("public/assets/worelu-design/geography.js","utf8"),sandbox);
const regions=sandbox.window.WoreluGeography;
assert.equal(Object.keys(regions).length,9);
assert.equal(Object.values(regions).reduce((n,r)=>n+r.paths.length,0),71);
for(const [id,r] of Object.entries(regions)){
  assert.ok(r.paths.length>0,id);assert.equal(r.label.length,5);
  assert.ok(r.paths.every(p=>/^m\s/i.test(p.d)),id);
}
const index=fs.readFileSync(files[0],"utf8");
for(const selector of ["hero-photo","search-top","mapTour","tourReplay","tourSkip","guidePanel","kwInput","ippaiWalk5","ippaiNight","carTrack","carousel","innPopBody","mapPins","rankList"])assert.ok(index.includes(selector),selector);
assert.equal((index.match(/href="\/assets\/worelu-design\/editorial\.css\?v=3"/g)||[]).length,1);
assert.doesNotMatch(index,/heroNightGo|hero-night|wr-night/);
assert.ok(index.includes('id="ippaiNight"'));
assert.ok(index.includes('id="rankNight"'));
assert.ok(index.includes('#search.search-top{margin-top:16px!important;}'));
const hakone=fs.readFileSync(files[1],"utf8");
assert.ok(hakone.includes("ホテル河鹿荘"));
assert.ok(hakone.includes('rel="sponsored noopener"'));
const routes=JSON.parse(fs.readFileSync("public/_routes.json","utf8"));
assert.ok(routes.include.includes("/api/*"));
assert.ok(routes.exclude.includes("/assets/*"));
console.log("PASS: middleware scope, 9 regions/71 paths, required existing UI/data hooks, existing affiliate link, route exclusions");

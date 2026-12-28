import assert from "node:assert/strict";
import { LANGS, t, detectLang, persistLang } from "../frontend/src/i18n/index.ts";
import { readFileSync } from "node:fs";
const labels = readFileSync(new URL("../frontend/src/i18n/index.ts", import.meta.url),"utf8");
const ids = LANGS.map(l=>l.id);
assert.deepEqual(ids,["mn","en","zh","fr","ru","es","de","pt"]);
globalThis.localStorage = new Map();
localStorage.getItem = localStorage.get.bind(localStorage);
localStorage.setItem = localStorage.set.bind(localStorage);
globalThis.document = {documentElement:{}};
globalThis.window = {location:new URL("https://example.test/?keep=1"),history:{replaceState(_,__,url){window.location=url;}}};
for(const id of ids){
  persistLang(id);
  assert.equal(document.documentElement.lang,id);
  assert.equal(window.location.searchParams.get("keep"),"1");
  assert.equal(detectLang(),id);
  for(const [,key] of labels.matchAll(/^  (\w+): \{/gm)) assert.ok(t(id,key).trim(),key);
}
console.log("Studio locale checks passed");

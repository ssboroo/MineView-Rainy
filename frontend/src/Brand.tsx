import type { Lang } from "./types";

export function Mark(){
  return <><img src="/favicon.svg" width="36" height="36" alt=""/><span>MineView<small>BY RAINY STUDIO</small></span></>
}

const base = "mineview.rainy.studio"
export type Site = "app"|"api"|"docs"|"admin"|"home"
export function link(site:Site, lang:Lang){
  const host = location.hostname
  const prod = host===base || host.endsWith("."+base)
  const origin = prod ? "https://"+(site==="home"?"":site+".")+base : ""
  return origin+"/"+(prod || site==="home"?"":site)+"?lang="+lang
}

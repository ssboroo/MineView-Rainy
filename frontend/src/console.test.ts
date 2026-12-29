// @vitest-environment jsdom
import React,{createElement as h,act} from 'react'
import {createRoot} from 'react-dom/client'
import {test,expect,vi} from 'vitest'
import {Plate} from './Workspace'
import Portal from './Portal'
import {LANGS} from './i18n'
Object.assign(globalThis,{React,IS_REACT_ACT_ENVIRONMENT:true})
const el=document.createElement('div')
document.body.append(el)
const root=createRoot(el)
test('localized model plates',async()=>{
for(const {id} of LANGS)for(const name of ['studio','split','section','csv','report']){
 await act(async()=>root.render(h(Plate,{lang:id,title:name,name})))
 expect(el.textContent).not.toMatch(/NaN|undefined|Infinity/)
 expect(el.querySelector('img')?.getAttribute('src')).toBe('/workspace/'+name+'.jpg')
}
})
test('project change, access gate and schema',async()=>{
let role='admin'
const api=vi.fn(async(url:string,_opts:RequestInit)=>({ok:true,json:async()=>({'auth/me':{role},roles:{roles:['viewer']},projects:{items:[{name:'Alpha',id:'abc',description:'demo',usedBytes:0,quotaBytes:1024}]},'openapi.json':{info:{version:1},paths:{'/projects':{get:{responses:{}}}}}}[url.slice(8).split('?')[0]]||{items:[]})}))
vi.stubGlobal('fetch',api)
const render=async(site:'admin'|'api')=>act(async()=>root.render(h(Portal,{site,key:role+site})))
const click=async()=>act(async()=>el.querySelectorAll<HTMLButtonElement>('.mv-admin nav button')[1].click())
await render('admin');await click()
const form=el.querySelectorAll('form')[1]
expect(form.querySelector('input')?.value).toBe('Alpha')
await act(async()=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
expect(api.mock.calls.some(([url,o])=>url.endsWith('/projects/abc')&&o.method==='PATCH')).toBeTruthy()
role='viewer';await render('admin')
expect(el.textContent).toContain('403')
await render('api');await click()
expect(el.textContent).toContain('/projects')
vi.unstubAllGlobals()
})

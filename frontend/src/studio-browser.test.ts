import {existsSync} from "node:fs"
import {test,expect} from "vitest"
import {chromium} from "playwright-core"
import {createServer} from "vite"

const chrome=process.env.CHROME_PATH||"/usr/bin/google-chrome"
test.skipIf(!existsSync(chrome))("empty WebGL workspace, real import, grade filter and report",async()=>{
 const server=await createServer({server:{host:"127.0.0.1",port:0,open:false}})
 await server.listen()
 try{
  const browser=await chromium.launch({executablePath:chrome,args:["--enable-unsafe-swiftshader","--use-angle=swiftshader"]})
  try{
   const page=await browser.newPage({viewport:{width:1440,height:900}})
   const errors:string[]=[],calls:string[]=[]
   page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)})
   await page.route("**/api/v1/**",async route=>{
     const path=new URL(route.request().url()).pathname
     calls.push(path)
     await route.fulfill({json:path.endsWith("health")?{privateStudio:false}:{}})
   })
   await page.goto(server.resolvedUrls!.local[0]+"app?lang=en")
   await page.locator(".stage button").filter({hasText:/Drag and drop/i}).waitFor()
   expect(calls.some(p=>/openpit|drillholes|gis/.test(p))).toBe(false)
   const csv="x,y,z,dx,dy,dz,cu,density,lithology\n500000,5300000,1200,1,1,1,0.1,2,WST\n500002,5300000,1200,2,1,1,0.5,3,ORE\n500005,5300000,1200,3,2,1,1.5,4,ORE"
   await page.locator('input[type=file]').setInputFiles([
     {name:"test.csv",mimeType:"text/csv",buffer:Buffer.from(csv)},
     {name:"surface.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify({
       vertices:[[500000,5300000,1180],[500010,5300000,1180],[500005,5300010,1180]],faces:[[0,1,2]]
     }))},
     {name:"track.geojson",mimeType:"application/geo+json",buffer:Buffer.from(JSON.stringify({
       type:"LineString",coordinates:[[105,47.85,1180],[105.001,47.851,1180]]
     }))}
   ])
   const report=page.getByTestId("block-report")
   await report.locator('input[type=number]').fill('0.5')
   await report.getByText("30 t",{exact:true}).waitFor()
   expect(await report.innerText()).toContain("1.3 %")
   expect(await report.innerText()).toContain("0.39 t")
   const event=page.waitForEvent("download")
   await report.getByRole("button",{name:"CSV",exact:true}).click()
   expect((await event).suggestedFilename()).toBe("test-filtered.csv")
   await page.setViewportSize({width:390,height:844})
   await page.locator(".workspace aside[data-open=false]").first().waitFor()
   const stage=await page.locator(".stage").boundingBox()
   expect(stage!.width).toBeGreaterThan(320)
   await page.locator(".workspace aside").last().locator("button").first().click()
   await report.waitFor()
   expect(await report.innerText()).toContain("1.3 %")
   await page.setViewportSize({width:1440,height:900})
   await page.route("https://server.arcgisonline.com/**",route=>route.abort())
   page.on("console",m=>{if(m.type()==="error"&&!m.text().includes("Failed to load resource"))console.error(m.text().slice(0,500))})
   const earth=page.waitForResponse(r=>r.url().includes("NaturalEarthII/tilemapresource.xml"))
   await page.getByRole("button",{name:"Globe",exact:true}).first().click()
   const panel=page.locator(".mapPanel")
   expect((await earth).ok()).toBe(true)
   await panel.getByText("▣ 2 / 2").waitFor()
   await panel.getByText(/Natural Earth/).waitFor()
   expect(await panel.getByTestId("geo-count").allTextContents()).toEqual(["▣ 2 / 2","3","2"])
   await panel.getByRole("checkbox",{name:"X-Ray"}).uncheck()
   await panel.getByRole("checkbox",{name:"X-Ray"}).check()
   await panel.getByRole("spinbutton").fill("1")
   await panel.getByText("▣ 1 / 1").click()
   await panel.getByText("Plan",{exact:true}).click()
   const canvas=page.locator(".cesium-widget canvas").first()
   await canvas.click()
   await panel.locator("output").filter({hasText:"500005"}).waitFor()
   await panel.getByText("＋").click()
   await panel.getByText("−").click()
   const toggle=panel.getByRole("checkbox",{name:/test.csv/})
   await toggle.uncheck()
   await panel.getByText("—",{exact:true}).waitFor()
   await toggle.check()
   await panel.getByText("▣ 1 / 1").waitFor()
   await page.getByTestId("geo-section").click()
   await page.locator(".quadrants").waitFor()
   expect(await canvas.count()).toBe(0)
   await page.route("**/api/v1/**",async route=>{
     const path=new URL(route.request().url()).pathname.split("/api/v1/")[1]
     if(path==="storage/objects/datasets/qa/model.csv")return route.fulfill({body:csv,contentType:"application/octet-stream"})
     const replies:Record<string,unknown>={
       health:{privateStudio:true},"auth/me":{role:"engineer"},
       projects:{items:[{name:"QA",id:"qa",epsg:32719,quotaBytes:2048,usedBytes:csv.length}]},
       "large-blocks":[],
       "projects/qa/datasets":{items:[{id:"one",name:"model.csv",size:csv.length,objectKey:"datasets/qa/model.csv",createdAt:"2026-01-01"}]}
     }
     await route.fulfill({json:replies[path]??{}})
   })
   await page.goto(server.resolvedUrls!.local[0]+"app?lang=en&project=qa&epsg=32719")
   await page.getByRole("checkbox",{name:/model.csv/}).check()
   await page.getByRole("button",{name:/Open selection/}).click()
   await report.getByText("32 t",{exact:true}).waitFor()
   await page.goto(server.resolvedUrls!.local[0]+"?lang=mn")
   for(const lang of ["mn","en","zh","fr","ru","es","de","pt"]){
     await page.getByRole("combobox",{name:"Language"}).selectOption(lang)
     expect(await page.locator("html").getAttribute("lang")).toBe(lang)
     await page.locator(".mv-tabs button").last().click()
     expect(await page.locator(".mv-shot>button img").getAttribute("src")).toBe("/workspace/report.jpg")
   }
   expect(errors).toEqual([])
  }finally{await browser.close()}
 }finally{await server.close()}
},120000)

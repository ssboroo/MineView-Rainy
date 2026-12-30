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
   const csv="x,y,z,dx,dy,dz,cu,density,lithology\n0,0,0,1,1,1,0.1,2,WST\n2,0,0,2,1,1,0.5,3,ORE\n5,0,0,3,2,1,1.5,4,ORE"
   await page.locator('input[type=file]').setInputFiles({name:"test.csv",mimeType:"text/csv",buffer:Buffer.from(csv)})
   const report=page.getByTestId("block-report")
   await report.locator('input[type=number]').fill('0.5')
   await report.getByText("30 t",{exact:true}).waitFor()
   expect(await report.innerText()).toContain("1.3 %")
   expect(await report.innerText()).toContain("0.39 t")
   const event=page.waitForEvent("download")
   await report.getByRole("button",{name:"CSV",exact:true}).click()
   expect((await event).suggestedFilename()).toBe("test-filtered.csv")
   expect(errors).toEqual([])
  }finally{await browser.close()}
 }finally{await server.close()}
},120000)

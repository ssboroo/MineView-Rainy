import playwright from "../frontend/node_modules/playwright-core/index.js";
const {chromium}=playwright;
import assert from "node:assert/strict";

const browser = await chromium.launch({
  executablePath:process.env.CHROME_PATH || "/usr/bin/google-chrome",
  args:["--enable-precise-memory-info","--enable-unsafe-swiftshader","--use-angle=swiftshader"],
});
try {
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.setDefaultTimeout(300000);
  await page.goto("http://127.0.0.1:8000/app?lang=en");
  await page.locator(".studio-head").waitFor();
  const input=page.locator('input[type="file"]');
  const t=Date.now();
  page.on("response",async r=>{
    if(r.url().includes("large-blocks")){
      console.log(Date.now()-t,r.status(),r.url());
      if(!r.ok())console.log(await r.text());
    }
  });
  const scale=process.env.BILLION?10:1;
  if(process.env.BILLION){
    await page.getByRole("button",{name:"Import",exact:true}).first().click();
    for(let i=0;i<10;i++){
      await page.getByRole("checkbox",{name:"Basin-0"+i,exact:true}).check();
    }
    const name="Combined "+Date.now();
    await page.getByTestId("combine").locator("..").locator("input").fill(name);
    await page.getByTestId("combine").click();
    await page.getByRole("button",{name:new RegExp(name+" · 1,000,000,000")}).click();
  }else if(process.env.REOPEN){
    await page.getByRole("button",{name:"Import",exact:true}).first().click();
    await page.getByRole("button",{name:/100,000,000 ↗/}).first().click();
  }else await input.setInputFiles(process.env.MODEL_PATH || "Basin100M.parquet");
  const count=page.getByTestId("large-count");
  await count.getByText(new RegExp("8192 / "+100000000*scale+"$")).waitFor();
  const panel=page.getByTestId("block-report");
  const verifyMass=async n=>assert.ok((await panel.innerText()).includes((n*scale).toLocaleString("en")+" t"));
  await verifyMass(31250000000);
  console.log("ready",Date.now()-t);
  await page.route("https://server.arcgisonline.com/**",route=>route.abort());
  await page.getByText("CesiumJS 3D",{exact:true}).click();
  const check=async n=>page.waitForFunction(n=>document.querySelector('[data-testid="geo-count"]')?.textContent.endsWith("8192 / "+n),n*scale);
  await check(100000000);
  console.log("map",Date.now()-t);
  const bar=page.getByTestId("schedule");
  await bar.locator('[aria-label="Stage"]').selectOption({label:"2"});
  await check(10000000);console.log("period",Date.now()-t);
  await bar.locator('[aria-label="4D"]').selectOption("cumulative");
  await check(20000000);console.log("cumulative",Date.now()-t);
  await verifyMass(6250000000);
  await bar.locator('[aria-label="4D"]').selectOption("remaining");
  await check(80000000);
  await verifyMass(25000000000);
  assert.deepEqual(errors,[]);
  console.log("PASS",Date.now()-t,"JS heap bytes",await page.evaluate(()=>performance.memory.usedJSHeapSize));
}finally{await browser.close()}

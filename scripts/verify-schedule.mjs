import playwright from "../frontend/node_modules/playwright-core/index.js";
const {chromium}=playwright;
import assert from "node:assert/strict";

const browser = await chromium.launch({
  executablePath:process.env.CHROME_PATH || "/usr/bin/google-chrome",
  args:["--enable-unsafe-swiftshader","--use-angle=swiftshader"],
});
try {
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.setDefaultTimeout(60000);
  await page.goto("http://127.0.0.1:8000/app?lang=en");
  await page.locator(".studio-head").waitFor();
  const input=page.locator('input[type="file"]');
  const csv="X,Y,Z,DX,DY,DZ,Cu,Density,Stage\n500000,4800000,1000,2,2,2,1,3,10\n500010,4800000,1010,1,1,1,2,2,2\n500020,4800000,1020,1,2,1,3,2,1";
  await input.setInputFiles({name:"mine.csv",mimeType:"text/csv",buffer:Buffer.from(csv)});
  const bar=page.getByTestId("schedule");
  await bar.locator('[aria-label="Speed"]').selectOption("4");
  await bar.getByRole("button",{name:"Play"}).click();
  await page.waitForFunction(()=>document.querySelector('[aria-label="Stage"]')?.value==="2");
  await bar.locator('[aria-label="Stage"]').selectOption({label:"2"});
  await bar.locator('[aria-label="4D"]').selectOption("cumulative");
  assert.match(await bar.innerText(),/6 t/);
  await page.route("https://server.arcgisonline.com/**",route=>route.abort());
  await page.getByText("CesiumJS 3D",{exact:true}).click();
  const check=async n=>page.waitForFunction(n=>document.querySelector('[data-testid="geo-count"]')?.textContent.includes(n),n,{timeout:35000});
  try{
    await check("2 / 2");
    await bar.locator('[aria-label="4D"]').selectOption("remaining");
    await check("1 / 1");
    assert.match(await bar.innerText(),/24 t/);
    await page.getByRole("button",{name:"Share",exact:true}).first().click();
    const created=page.waitForResponse(r=>r.url().endsWith("/api/v1/shares/files") && r.request().method()==="POST");
    await page.getByRole("button",{name:"Create link"}).click();
    const {id}=await (await created).json();
    assert.ok(id);
    await page.goto("http://127.0.0.1:8000/share/"+id+"?lang=en");
    await bar.waitFor();
    assert.equal(await bar.locator('[aria-label="4D"]').inputValue(),"remaining");
    assert.match(await bar.innerText(),/24 t/);
    assert.deepEqual(errors,[]);
    console.log("PASS: 4D schedule, tonnage and Cesium selection with satellite offline");
  }catch(e){console.log(errors,(await page.locator('body').innerText()).slice(0,700));throw e}
}finally{await browser.close()}

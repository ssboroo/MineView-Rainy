import playwright from "../frontend/node_modules/playwright-core/index.js";
const {chromium}=playwright;
import {readFile} from "node:fs/promises";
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
  const csv="x,y,z,dx,dy,dz,cu,density,lithology\n0,0,0,1,1,1,0.1,2,WST\n2,0,0,2,1,1,0.5,3,ORE\n5,0,0,3,2,1,1.5,4,ORE";
  const file=(name,text)=>({name,mimeType:"text/csv",buffer:Buffer.from(text)});
  await input.setInputFiles([file("first.csv",csv),file("second.csv",csv.replace("1.5,4","1.5,"))]);
  const panel=page.getByTestId("block-report");
  await panel.waitFor();
  assert.match(await panel.innerText(),/Missing density/);
  await panel.locator("select").first().selectOption({index:0});
  await panel.locator('input[type="number"]').fill("0.5");
  await panel.locator("select").last().selectOption({label:"ORE"});
  const content=await panel.innerText();
  console.log(content);
  assert.match(content,/2 \/ 3/);
  assert.match(content,/30 t/);
  assert.match(content,/1.3 %/);
  for(const format of ["JSON","CSV","PARQUET"]){
    const download=page.waitForEvent("download");
    await panel.getByRole("button",{name:format,exact:true}).click();
    const result=await download;
    const data=await readFile(await result.path());
    assert.ok(result.suggestedFilename().startsWith("first-filtered."));
    if(format==="JSON") assert.equal(JSON.parse(data).tonnage,30);
    if(format==="CSV") assert.equal(data.toString().trim().split("\r\n").length,3);
    if(format==="PARQUET") assert.equal(data.toString("ascii",0,4),"PAR1");
  }
  await page.getByRole("button",{name:"Share",exact:true}).first().click();
  const created=page.waitForResponse(r=>r.url().endsWith("/api/v1/shares/files") && r.request().method()==="POST");
  await page.getByRole("button",{name:"Create link"}).click();
  const {id}=await (await created).json();
  assert.ok(id);
  await page.goto("http://127.0.0.1:8000/share/"+id+"?lang=en");
  await panel.waitFor();
  assert.match(await panel.innerText(),/30 t/);
  assert.equal(await panel.locator('input[type="number"]').inputValue(),"0.5");
  assert.equal(await panel.locator("button").filter({hasText:"CSV"}).count(),0);
  assert.deepEqual(errors,[]);
  console.log("PASS: multi-file import, density warning, grade and lithology filter, CSV/JSON/Parquet, share restore");
} finally {
  await browser.close();
}

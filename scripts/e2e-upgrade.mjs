import playwright from "../frontend/node_modules/playwright-core/index.js";
const { chromium } = playwright;
import { mkdir } from "node:fs/promises";

const outDir = "/opt/cursor/artifacts";
await mkdir(outDir, { recursive: true });
const errors = [];
const httpErrors = [];
const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--use-gl=angle", "--ignore-gpu-blocklist", "--enable-webgl"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
});
page.on("response", (res) => {
  const status = res.status();
  const url = res.url();
  if (status >= 400 && !url.includes("favicon")) httpErrors.push(`${status} ${url}`);
});

await page.goto("http://127.0.0.1:5173/?lang=mn", { waitUntil: "networkidle" });
await page.getByText("Студи нээх").first().waitFor({ timeout: 15000 });
await page.screenshot({ path: `${outDir}/landing_mn.png` });

await page.goto("http://127.0.0.1:5173/app?lang=mn", { waitUntil: "networkidle" });
await page.waitForSelector("canvas", { timeout: 20000 });
await page.waitForFunction(() => /Octree хавтан\s+[1-9]/.test(document.body.innerText), null, { timeout: 20000 });
await page.screenshot({ path: `${outDir}/octree_studio_mn.png` });

await page.getByRole("button", { name: "Геологи" }).click();
await page.getByText("JORC ангилал").waitFor({ timeout: 15000 });
await page.getByText("Swath график").waitFor({ timeout: 15000 });
await page.screenshot({ path: `${outDir}/geology_jorc_nsr_mn.png` });

await page.getByRole("button", { name: /AI туслах|^AI$/ }).click();
await page.locator("textarea").last().fill("Cu > 0.8 AND Au > 0.4");
await page.getByRole("button", { name: "Илгээх" }).click();
await page.getByText("SQL ил тод байдал").waitFor({ timeout: 15000 });
await page.getByText("SQL ил тод байдал").click();
await page.screenshot({ path: `${outDir}/ai_sql_actions_mn.png` });
await page.getByRole("button", { name: "Хаах" }).last().click();

await page.getByRole("button", { name: /Импорт/ }).click();
await page.getByRole("button", { name: "blocks.csv" }).first().click();
await page.waitForTimeout(800);

await page.getByRole("button", { name: /Хуваалцах/ }).click();
await page.getByRole("button", { name: /Холбоос үүсгэх/ }).click();
await page.waitForSelector("input[readonly]", { timeout: 10000 });
const shareUrl = await page.locator("input[readonly]").first().inputValue();
if (!shareUrl.includes("/share/")) throw new Error(`bad share ${shareUrl}`);
await page.goto(shareUrl, { waitUntil: "networkidle" });
await page.waitForSelector("canvas", { timeout: 20000 });
await page.waitForTimeout(1200);
await page.screenshot({ path: `${outDir}/share_viewer_mn.png` });

await browser.close();
if (errors.length || httpErrors.length) {
  console.error(JSON.stringify({ errors, httpErrors }, null, 2));
  process.exit(1);
}
console.log(JSON.stringify({ ok: true, shareUrl, shots: outDir }, null, 2));

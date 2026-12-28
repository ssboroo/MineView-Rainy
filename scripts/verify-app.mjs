import playwright from "../frontend/node_modules/playwright-core/index.js";
const { chromium } = playwright;
import { mkdir } from "node:fs/promises";
import path from "node:path";

const outDir = "/tmp/mineview-shots";
await mkdir(outDir, { recursive: true });
const errors = [];
const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--use-gl=angle", "--ignore-gpu-blocklist", "--enable-webgl"],
});
const page = await browser.newPage({ viewport: { width: 1500, height: 940 } });
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
});

async function shot(name) {
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
}

await page.goto("http://127.0.0.1:5173/?lang=mn", { waitUntil: "networkidle" });
await page.waitForSelector("canvas", { timeout: 20000 });
await page.waitForTimeout(1800);
await shot("01_openpit_mn");

const layers = await page.locator(".side-title").first().innerText();
if (!/давхаргууд/i.test(layers)) throw new Error(`MN default failed: ${layers}`);

await page.locator('select[aria-label="Language"]').selectOption("en");
await page.waitForTimeout(300);
await shot("02_openpit_en");

await page.locator("select.project-select").selectOption("underground");
await page.waitForTimeout(1200);
await shot("03_underground");

await page.locator("select.project-select").selectOption("exploration");
await page.waitForTimeout(1200);
await shot("04_exploration");

await page.locator("select.project-select").selectOption("openpit");
await page.waitForTimeout(1200);

await page.getByRole("button", { name: /Color by Grade|Агуулгаар будах/ }).click();
await page.getByRole("button", { name: /Cutoff grade|Хязгаарын агуулга/ }).click();
await page.getByRole("button", { name: "FE" }).click();
await page.waitForTimeout(400);
await shot("05_fe_cutoff");

await page.getByRole("button", { name: /Cross section|Зүсэлт/ }).click();
await page.locator('input[type="checkbox"]').nth(0).check().catch(() => {});
await page.waitForTimeout(300);
await shot("06_section");

await page.getByRole("button", { name: /Measurement|Хэмжилт/ }).first().click();
const canvas = page.locator("canvas").first();
const box = await canvas.boundingBox();
await page.mouse.click(box.x + box.width * 0.46, box.y + box.height * 0.52);
await page.mouse.click(box.x + box.width * 0.58, box.y + box.height * 0.48);
await page.waitForTimeout(400);
await shot("07_measurement");

await page.getByRole("button", { name: /Geospatial globe|Газарзүйн/ }).click();
await page.waitForTimeout(2500);
await shot("08_cesium");

await page.getByRole("button", { name: /Point cloud|Цэгийн үүл/ }).click();
await page.waitForTimeout(2500);
await shot("09_pointcloud");

await page.getByRole("button", { name: /Scientific 3D|Шинжлэх/ }).click();
await page.waitForTimeout(2500);
await shot("10_vtk");

await page.getByRole("button", { name: /Local mine 3D|Уурхайн 3D/ }).click();
await page.waitForTimeout(600);
await page.getByRole("button", { name: /Import|Импорт/ }).click();
await page.getByRole("button", { name: "strings.str" }).first().click();
await page.waitForTimeout(800);
await page.getByRole("button", { name: /Import|Импорт/ }).click();
await page.getByRole("button", { name: "pit.dtm" }).first().click();
await page.waitForTimeout(800);
await shot("11_str_dtm");

await page.getByRole("button", { name: /Share|Хуваалцах/ }).click();
await page.getByRole("button", { name: /Create link|Холбоос үүсгэх/ }).click();
await page.waitForSelector('.modal input[readonly]', { timeout: 10000 });
const shareUrl = await page.locator('.modal input[readonly]').inputValue();
if (!shareUrl.includes("/share/")) throw new Error(`bad share ${shareUrl}`);
await shot("12_share");

await page.goto(shareUrl, { waitUntil: "networkidle" });
await page.waitForTimeout(1500);
const badge = page.locator(".viewer-badge");
await badge.waitFor();
const badgeBox = await badge.boundingBox();
const toolbarBox = await page.locator(".toolbar").boundingBox();
if (badgeBox && toolbarBox) {
  const overlap = !(badgeBox.x + badgeBox.width <= toolbarBox.x || toolbarBox.x + toolbarBox.width <= badgeBox.x || badgeBox.y + badgeBox.height <= toolbarBox.y || toolbarBox.y + toolbarBox.height <= badgeBox.y);
  if (overlap) throw new Error("Viewer badge overlaps toolbar");
}
await shot("13_share_viewer");

await page.goto("http://127.0.0.1:5173/?lang=ru", { waitUntil: "networkidle" });
await page.waitForTimeout(800);
const ru = await page.locator('select[aria-label="Language"]').inputValue();
if (ru !== "ru") throw new Error("lang query param failed");

await browser.close();
if (errors.length) console.warn(errors.slice(0, 8).join("\n"));
console.log(JSON.stringify({ ok: true, shareUrl, shots: outDir }, null, 2));

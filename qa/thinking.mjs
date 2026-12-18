import { chromium } from "@playwright/test";

const base = process.env.BASE ?? "http://localhost:3311";
const question = process.argv[2] ?? "How does a vaccine booster change immunity over time?";
const t0 = Date.now();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
const requests = [];
page.on("request", (r) => r.url().includes("/api/") && requests.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${r.method()} ${new URL(r.url()).pathname}`));
page.on("requestfailed", (r) => requests.push(`FAILED ${new URL(r.url()).pathname} ${r.failure()?.errorText}`));
await page.goto(`${base}/try?q=${encodeURIComponent(question)}`);
let firstThought = null;
let sample = "";
const deadline = Date.now() + Number(process.env.WAIT ?? 120_000);
while (Date.now() < deadline) {
  const th = page.locator(".m-thinking .label");
  if (firstThought === null && (await th.count())) {
    firstThought = (Date.now() - t0) / 1000;
    await page.screenshot({ path: "qa/shots/thinking-desk-light.png" });
    sample = (await page.locator(".m-thinking").innerText()).slice(0, 240);
  }
  if (await page.locator(".m-toolbar").count()) break;
  await page.waitForTimeout(250);
}
const built = (await page.locator(".m-toolbar").count()) > 0;
await page.screenshot({ path: "qa/shots/thinking-done-desk-light.png" });
console.log(JSON.stringify({ firstThought, built, total: (Date.now() - t0) / 1000, sample, errors, requests: requests.filter((r) => !r.includes("/api/me")) }, null, 1));
await browser.close();
process.exit(firstThought !== null && firstThought < 6 && built && !errors.length ? 0 : 1);

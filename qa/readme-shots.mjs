import { chromium } from "@playwright/test";

const base = process.env.BASE ?? "http://localhost:3311";
const out = new URL("../docs/images/", import.meta.url).pathname;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1100, height: 1000 }, deviceScaleFactor: 2 });
await page.goto(`${base}/f/coffee-shop`, { waitUntil: "networkidle" });
await page.locator(".m-timeline select").selectOption("4").catch(() => {});
await page.waitForFunction(() => document.querySelector('.m-timeline button[aria-label="Replay"]'), null, { timeout: 30000 });
const rc = page.locator(".m-reality").first();
await rc.scrollIntoViewIfNeeded();
await rc.evaluate((el) => {
  el.style.maxHeight = "900px";
  el.style.overflow = "hidden";
  el.style.padding = "16px";
});
await rc.screenshot({ path: `${out}reality-check.png` });
await browser.close();

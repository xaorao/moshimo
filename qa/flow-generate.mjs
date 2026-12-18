import { chromium } from "@playwright/test";
const base = process.env.BASE ?? "http://localhost:3311";
const prompt = process.argv[2] ?? "How does a flu spread through a school of 600 students?";
const tag = process.argv[3] ?? "gen";
const out = new URL("./shots/", import.meta.url).pathname;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 300)); });
page.on("pageerror", (e) => errors.push("pageerror " + e.message));
const t0 = Date.now();
const log = (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${s}`);
await page.goto(base + "/");
await page.getByLabel("Your question").pressSequentially(prompt, { delay: 5 });
await page.getByRole("button", { name: "Try it" }).click();
log("submitted");
const outcome = await Promise.race([
  page.getByRole("button", { name: "Build the world" }).waitFor({ timeout: 90000 }).then(() => "questions"),
  page.locator(".m-world").waitFor({ timeout: 90000 }).then(() => "world"),
  page.locator(".m-error-card").waitFor({ timeout: 90000 }).then(() => "error"),
]);
log(`first: ${outcome}`);
await page.screenshot({ path: `${out}${tag}-1.png`, fullPage: false });
if (outcome === "error") { console.log("ERROR CARD:", await page.locator(".m-error-card").textContent()); console.log("errors:", errors.join("\n") || "none"); await browser.close(); process.exit(1); }
if (outcome === "questions") {
  await page.getByRole("button", { name: "Build the world" }).click();
  await page.locator(".m-world").waitFor({ timeout: 90000 });
  log("world shell visible");
}
let firstReady = null;
for (let i = 0; i < 200; i++) {
  const ready = await page.locator(".m-readout .num").first().textContent().catch(() => null);
  if (!firstReady && ready && ready !== "—") { firstReady = (Date.now() - t0) / 1000; log(`first engine number on screen: ${ready}`); await page.screenshot({ path: `${out}${tag}-2-streaming.png` }); }
  if (await page.locator(".m-toolbar").count()) break;
  if (await page.locator(".m-error-card").count()) { log("ERROR CARD: " + (await page.locator(".m-error-card").textContent())); break; }
  await page.waitForTimeout(500);
}
log("generation finished (toolbar visible)");
await page.waitForTimeout(3000);
await page.screenshot({ path: `${out}${tag}-3-ready.png`, fullPage: true });
const notice = await page.locator(".m-notice").allTextContents();
if (notice.length) log("notice: " + notice.join(" | "));
console.log("errors:", errors.length ? errors.join("\n") : "none");
await browser.close();

import { chromium } from "@playwright/test";
const base = process.env.BASE ?? "http://localhost:3311";
const [, , path = "/", name = "page", waitMs = "2500", only] = process.argv;
const out = new URL("./shots/", import.meta.url).pathname;
const browser = await chromium.launch();
const combos = [
  { vp: { width: 1440, height: 900 }, scheme: "light", tag: "desk-light" },
  { vp: { width: 1440, height: 900 }, scheme: "dark", tag: "desk-dark" },
  { vp: { width: 390, height: 844 }, scheme: "light", tag: "mob-light" },
  { vp: { width: 390, height: 844 }, scheme: "dark", tag: "mob-dark" },
].filter((c) => !only || c.tag === only);
let errors = [];
for (const c of combos) {
  const ctx = await browser.newContext({ viewport: c.vp, colorScheme: c.scheme, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(`${c.tag} ${m.type()}: ${m.text().slice(0, 300)}`); });
  page.on("pageerror", (e) => errors.push(`${c.tag} pageerror: ${e.message}`));
  page.on("response", (r) => { if (r.status() >= 400) errors.push(`${c.tag} HTTP ${r.status()}: ${r.url()}`); });
  page.on("requestfailed", (r) => errors.push(`${c.tag} requestfailed: ${r.url()} ${r.failure()?.errorText}`));
  await page.goto(base + path, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(Number(waitMs));
  await page.screenshot({ path: `${out}${name}-${c.tag}.png`, fullPage: true });
  await ctx.close();
}
await browser.close();
console.log(errors.length ? errors.join("\n") : "no console errors");

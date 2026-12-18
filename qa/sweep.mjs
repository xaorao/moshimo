import { chromium } from "@playwright/test";
const base = process.env.BASE ?? "http://localhost:3311";
const out = new URL("./shots/", import.meta.url).pathname;
const pages = process.argv.slice(2);
const combos = [
  { vp: { width: 1440, height: 900 }, scheme: "light", tag: "desk-light" },
  { vp: { width: 1440, height: 900 }, scheme: "dark", tag: "desk-dark" },
  { vp: { width: 390, height: 844 }, scheme: "light", tag: "mob-light" },
  { vp: { width: 390, height: 844 }, scheme: "dark", tag: "mob-dark" },
];
const slug = (p) => (p === "/" ? "home" : p.slice(1).replace(/\//g, "-"));
const browser = await chromium.launch();
const report = {};
for (const p of pages) {
  const flagship = p.startsWith("/f/") || p.startsWith("/embed/");
  for (const c of combos) {
    const key = `${p} ${c.tag}`;
    const errs = []; const posts = [];
    const ctx = await browser.newContext({ viewport: c.vp, colorScheme: c.scheme, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errs.push(`${m.type()}: ${m.text().slice(0, 300)}`); });
    page.on("pageerror", (e) => errs.push(`pageerror: ${e.message.slice(0, 300)}`));
    page.on("requestfailed", (r) => errs.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`));
    page.on("response", (r) => { if (r.status() >= 400) errs.push(`HTTP ${r.status()}: ${r.url()}`); });
    page.on("request", (r) => { if (r.method() !== "GET") posts.push(`${r.method()} ${r.url()}`); });
    const name = `${out}${process.env.PREFIX ?? "sweep"}-${slug(p)}-${c.tag}`;
    try {
      await page.goto(base + p, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${name}.png`, fullPage: true });
      await page.screenshot({ path: `${name}-viewport.png` });
      if (flagship) {
        const tl = page.locator('.m-timeline').first();
        if (await tl.count()) {
          await page.locator('select[aria-label="Speed"]').first().selectOption("4").catch(() => {});
          const play = page.locator('.m-timeline button[aria-label="Play"]').first();
          if (await play.count()) await play.click();
          await page.waitForTimeout(400);
          await page.screenshot({ path: `${name}-playing.png` });
          await page.locator('.m-timeline button[aria-label="Replay"]').first().waitFor({ timeout: 60000 }).catch(() => errs.push("NOTE: Replay never appeared"));
          await page.waitForTimeout(800);
          await page.screenshot({ path: `${name}-end.png` });
          await page.screenshot({ path: `${name}-end-full.png`, fullPage: true });
        } else errs.push("NOTE: no timeline");
        const rc = page.locator(".m-reality").first();
        if (await rc.count()) {
          await rc.scrollIntoViewIfNeeded();
          await page.waitForTimeout(300);
          await page.screenshot({ path: `${name}-reality.png` });
        } else errs.push("NOTE: no Reality check section");
      }
      if (c.tag.startsWith("mob")) {
        const mb = page.locator(".m-menu-btn").first();
        if (await mb.count() && await mb.isVisible()) {
          await page.evaluate(() => window.scrollTo(0, 0));
          await mb.click();
          await page.waitForTimeout(400);
          await page.screenshot({ path: `${name}-menu.png` });
        }
      }
    } catch (e) { errs.push(`HARNESS: ${e.message.slice(0, 200)}`); }
    report[key] = { errs, posts };
    await ctx.close();
  }
}
await browser.close();
console.log(JSON.stringify(report, null, 1));

import { chromium } from "@playwright/test";
import fs from "node:fs";
const base = process.env.BASE ?? "http://localhost:3311";
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const p = await ctx.newPage();
const errs = []; p.on("console", (m) => m.type() === "error" && errs.push(m.text().slice(0, 200))); p.on("pageerror", (e) => errs.push(e.message));
const res = [];
const rec = (n, ok, d = "") => { res.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n}${d ? " — " + d : ""}`); };
for (const slugName of ["coffee-shop", "ecosystem"]) {
  await p.goto(`${base}/f/${slugName}`); await p.locator(".m-toolbar").waitFor(); await p.waitForTimeout(2500);
  for (const [item, ext, check] of [["Picture of the stage (PNG)", "png", (buf) => buf.slice(1, 4).toString() === "PNG"], ["Numbers over time (CSV)", "csv", (buf) => /time \(/.test(buf.toString().split("\n")[0])], ["The model, written out (Markdown)", "md", (buf) => /^# /.test(buf.toString()) && /## Inputs/.test(buf.toString())], ["Animation of the run (GIF)", "gif", (buf) => buf.slice(0, 3).toString() === "GIF"]]) {
    await p.getByRole("button", { name: "Export" }).click();
    const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 60000 }), p.getByRole("menuitem", { name: item }).click()]);
    const path = `qa/shots/export-${slugName}.${ext}`;
    await dl.saveAs(path);
    const buf = fs.readFileSync(path);
    rec(`${slugName} export ${ext}`, check(buf) && buf.length > 200, `${buf.length} bytes`);
  }
}
await p.goto(`${base}/embed/projectile`); await p.waitForTimeout(3500);
rec("embed page renders the world without the toolbar", (await p.locator(".m-world").count()) === 1 && (await p.locator(".m-toolbar").count()) === 0);
rec("exports + embed: zero console errors", errs.length === 0, errs.join(" | "));
await b.close();
process.exit(res.every(Boolean) ? 0 : 1);

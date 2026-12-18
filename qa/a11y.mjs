import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
const base = process.env.BASE ?? "http://localhost:3311";
const pages = ["/", "/discover", "/library", "/f/projectile", "/f/coffee-shop", "/f/free-transit", "/f/prisoners-dilemma", "/f/pm-interview", "/f/ecosystem", "/f/startup-offer", "/try?k=missing", "/signin", "/class", "/offline", "/embed/projectile"];
const b = await chromium.launch();
let total = 0;
for (const scheme of ["light", "dark"]) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme });
  for (const path of pages) {
    const p = await ctx.newPage();
    await p.goto(base + path);
    await p.waitForTimeout(path.startsWith("/f/") ? 4000 : 1500);
    const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude("nextjs-portal").exclude("[data-openui-devtools]").analyze();
    const v = r.violations.filter((x) => x.impact !== "minor");
    total += v.length;
    if (v.length) {
      console.log(`${scheme} ${path}: ${v.length} violations`);
      for (const x of v) console.log(`   [${x.impact}] ${x.id}: ${x.help} (${x.nodes.length}) e.g. ${x.nodes[0].target.join(" ")} ${x.nodes[0].failureSummary?.split("\n")[1] ?? ""}`);
    } else console.log(`${scheme} ${path}: clean`);
    await p.close();
  }
  await ctx.close();
}
await b.close();
console.log(`total violations: ${total}`);

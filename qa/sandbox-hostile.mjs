import { chromium } from "@playwright/test";
const base = process.env.BASE ?? "http://localhost:3311";
const mk = (code) => `root = World("Hostile", "experiment", [sb], Canvas("sb"), [], [Readout("X", "sb.x", "")], [RealityCheck([], [], [], [])])
sb = Sandbox("sb", ${JSON.stringify(code)}, ["x"], 5, 0.1)`;
const cases = {
  "loop at top level": "while (true) {}\nconst init = () => ({ x: 0 });\nconst step = (s) => s;",
  "loop in draw": "const init = () => ({ x: 0 });\nconst step = (s, p, dt) => ({ x: s.x + dt });\nconst draw = () => { while (true) {} };",
  "navigate away": "try { location.href = 'https://example.com'; } catch (e) {}\nconst init = () => ({ x: 0 });\nconst step = (s, p, dt) => ({ x: s.x + dt });\nconst draw = (ctx, s, w, h) => { ctx.fillRect(0, 0, 10, 10); };",
  "fetch out": "fetch('https://example.com').catch(() => {});\nconst init = () => ({ x: 0 });\nconst step = (s, p, dt) => ({ x: s.x + dt });",
};
const b = await chromium.launch();
for (const [name, code] of Object.entries(cases)) {
  const res = await fetch(`${base}/api/worlds`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: name, program: mk(code) }) });
  const d = await res.json();
  if (!d.id) { console.log(name, "save refused:", d.error); continue; }
  const p = await b.newPage({ viewport: { width: 1200, height: 800 } });
  const ext = []; p.on("request", (r) => { if (!r.url().startsWith(base) && !r.url().startsWith("data:") && !r.url().startsWith("blob:") && !r.url().startsWith("about:")) ext.push(r.url()); });
  await p.goto(`${base}/w/${d.id}`); await p.waitForTimeout(5000);
  const t0 = Date.now(); const alive = await p.evaluate(() => 1 + 1).catch(() => 0); const lag = Date.now() - t0;
  const err = await p.locator(".m-engine-error").first().textContent().catch(() => null);
  const frames = p.frames().map((f) => f.url()).filter((u) => u.startsWith("http") && !u.startsWith(base));
  console.log(`${name}: page responsive=${alive === 2 && lag < 1000} (${lag} ms), error="${(err ?? "none").slice(0, 70)}", frame navigated=${frames.length > 0}, external requests=${ext.length} ${ext.join(" ")}`);
  await p.close();
}
await b.close();

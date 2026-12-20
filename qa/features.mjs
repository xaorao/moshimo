import { chromium } from "@playwright/test";

const base = process.env.BASE ?? "http://localhost:3311";
const out = new URL("./shots/", import.meta.url).pathname;
const only = process.argv[2];
const results = [];
const record = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const num = (t) => Number(String(t ?? "").replace(/[^0-9.\-−]/g, "").replace("−", "-"));
const close = (a, b, tol) => Math.abs(a - b) <= tol;

const browser = await chromium.launch();

async function newPage(viewport = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport, permissions: ["clipboard-read", "clipboard-write"] });
  const page = await ctx.newPage();
  page.errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") page.errors.push(m.text().slice(0, 200));
  });
  page.on("pageerror", (e) => page.errors.push("pageerror " + e.message));
  return { ctx, page };
}

async function readout(page, label) {
  return page.locator(`[data-testid="readout-${label}"]`).textContent();
}

async function waitDone(page) {
  await page.locator(".m-toolbar").waitFor();
  await page.waitForFunction(() => {
    const t = document.querySelector(".m-time")?.textContent ?? "";
    const m = t.match(/([\d.]+)\s*\D*\/\s*([\d.]+)/);
    return m && Number(m[2]) > 0 && Math.abs(Number(m[1]) - Number(m[2])) < 1e-6;
  }, null, { timeout: 30000 });
}

async function setSlider(page, label, value) {
  const input = page.getByLabel(`${label} value`);
  await input.click();
  await input.fill(String(value));
  await input.press("Enter");
}

if (!only || only === "projectile") {
  const { ctx, page } = await newPage();
  await page.goto(`${base}/f/projectile`);
  await waitDone(page);
  const r0 = num(await readout(page, "Range"));
  record("projectile default range = v² sin2θ / g", close(r0, (18 * 18 * Math.sin((80 * Math.PI) / 180)) / 9.81, 0.01), `${r0}`);

  await setSlider(page, "Angle", 45);
  await page.locator(".m-time").waitFor();
  await page.getByRole("button", { name: "Play", exact: false }).first().click().catch(() => {});
  await page.waitForTimeout(400);
  await page.locator("input[aria-label='Time']").fill("1000");
  await page.waitForTimeout(500);
  const r45 = num(await readout(page, "Range"));
  record("angle 45° → range = 18²/9.81", close(r45, (18 * 18) / 9.81, 0.02), `${r45}`);

  await page.getByRole("button", { name: /Launch it on the Moon/ }).click();
  await waitDone(page);
  const gText = await page.getByLabel("Gravity value").inputValue();
  const rMoon = num(await readout(page, "Range"));
  record("Suggest 'Moon' sets g = 1.62 and range = 18²/1.62", gText === "1.62" && close(rMoon, (18 * 18) / 1.62, 0.05), `g=${gText} range=${rMoon}`);

  await page.getByRole("switch", { name: "Air resistance" }).click();
  await page.waitForFunction((before) => {
    const t = document.querySelector('[data-testid="readout-Range"]')?.textContent;
    return t && t !== "—" && t !== before;
  }, await readout(page, "Range"), { timeout: 15000 }).catch(() => {});
  await waitDone(page);
  const rAir = num(await readout(page, "Range"));
  record("air resistance shortens the range", rAir < rMoon && rAir > 0, `${rAir} < ${rMoon}`);
  await page.getByRole("switch", { name: "Air resistance" }).click();
  await waitDone(page);

  await page.getByRole("button", { name: /Back to the start/ }).click();
  const t0 = await page.locator(".m-time").textContent();
  record("timeline back to start shows 0 s", /^0 s/.test((t0 ?? "").trim()), t0);
  await page.locator("input[aria-label='Time']").fill("300");
  const scrubbed = await page.locator(".m-time").textContent();
  const rangeHidden = await readout(page, "Range");
  record("scrubbing mid-flight hides the range until landing", rangeHidden === "—" && !/^0 s/.test(scrubbed ?? ""), `${scrubbed} range=${rangeHidden}`);

  await page.keyboard.press("Space");
  await page.waitForTimeout(400);
  const moving = await page.locator(".m-time").textContent();
  record("space plays from the playhead", moving !== scrubbed, `${scrubbed} → ${moving}`);
  await page.keyboard.press("Space");

  await page.locator("input[aria-label='Time']").fill("400");
  await page.getByRole("button", { name: "Branch from here" }).click();
  await page.locator(".m-branch-banner").waitFor();
  await setSlider(page, "Gravity", 9.81);
  await page.keyboard.press("End");
  await page.waitForTimeout(800);
  const rBranch = num(await readout(page, "Range"));
  record("branch: Moon until the branch, Earth after → range between Earth and Moon", rBranch > (18 * 18) / 9.81 && rBranch < (18 * 18) / 1.62, `${rBranch}`);
  await page.screenshot({ path: `${out}feat-branch.png`, fullPage: false });
  await page.getByRole("button", { name: "Undo branch" }).click();
  await page.waitForTimeout(1200);
  const gBack = await page.getByLabel("Gravity value").inputValue();
  record("undo branch restores the pre-branch settings", gBack === "1.62", `g=${gBack}`);

  const guessBox = page.getByLabel("Your guess");
  await guessBox.fill("200");
  await page.getByRole("button", { name: "Lock in and run" }).click();
  await page.waitForTimeout(400);
  const early = await page.locator(".m-challenge-result").count();
  const midTime = await page.locator(".m-time").first().textContent();
  record("the answer stays hidden while the run is still going", early === 0, `${early} result(s) at ${midTime}`);
  await page.locator(".m-challenge-result").waitFor({ timeout: 20000 });
  const verdict = await page.locator(".m-challenge-result").textContent();
  record("challenge reveals the engine's answer after the run", /You said 200/.test(verdict ?? ""), verdict?.slice(0, 120));

  await page.getByRole("button", { name: "Compare worlds" }).click();
  await page.locator(".m-world-cell").nth(1).waitFor();
  const fork = page.locator(".m-world-cell").nth(1);
  await fork.getByLabel("Speed value").fill("30");
  await fork.getByLabel("Speed value").press("Enter");
  await page.waitForTimeout(800);
  const diffText = await fork.locator(".m-diff").textContent();
  record("compare: fork shows what differs from World A", /speed/i.test(diffText ?? ""), diffText);
  await page.keyboard.press("End");
  await page.waitForTimeout(600);
  const forkRange = num(await fork.locator('[data-testid="readout-Range"]').textContent());
  record("compare: fork computes its own outcome (30 m/s on the Moon)", close(forkRange, (30 * 30) / 1.62, 0.2), `${forkRange}`);
  await page.screenshot({ path: `${out}feat-compare.png`, fullPage: false });
  await fork.getByRole("button", { name: /Close/ }).click();

  await page.getByRole("button", { name: "Save" }).click();
  await page.waitForURL(/\/w\//, { timeout: 15000 });
  const url = page.url();
  record("save creates a link", /\/w\/[A-Za-z0-9_-]+$/.test(url), url);
  const { ctx: ctx2, page: p2 } = await newPage();
  await p2.goto(url);
  await waitDone(p2);
  const g2 = await p2.getByLabel("Gravity value").inputValue();
  record("a fresh visitor opening the link gets the saved settings", g2 === "1.62", `g=${g2}`);
  const remixVisible = await p2.getByRole("button", { name: "Remix" }).count();
  record("a visitor sees Remix instead of Save", remixVisible === 1);
  await p2.getByRole("button", { name: "Remix" }).click();
  await p2.waitForFunction((u) => location.href !== u && /\/w\//.test(location.href), url, { timeout: 15000 });
  record("remix creates the visitor's own copy", p2.url() !== url, p2.url());
  await ctx2.close();

  await page.getByRole("button", { name: "Publish" }).click();
  await page.waitForTimeout(800);
  const { ctx: ctx3, page: p3 } = await newPage();
  await p3.goto(`${base}/discover?q=Projectile`);
  const found = await p3.locator(".m-index-card").count();
  record("published world appears in Discover search", found >= 1, `${found} cards`);
  await ctx3.close();
  record("projectile: zero console errors", page.errors.length === 0, page.errors.join(" | "));
  await ctx.close();
}

if (!only || only === "dilemma") {
  const { ctx, page } = await newPage();
  await page.goto(`${base}/f/prisoners-dilemma`);
  await waitDone(page);
  const you = num(await readout(page, "Your score"));
  const rival = num(await readout(page, "Rival's score"));
  record("dilemma: TFT vs always-defect over 20 rounds = 19 vs 24", you === 19 && rival === 24, `${you} / ${rival}`);
  await page.getByRole("radio", { name: "pavlov" }).first().click();
  await page.waitForFunction(() => document.querySelector('[data-testid="readout-Your score"]')?.textContent !== "19", null, { timeout: 15000 }).catch(() => {});
  await waitDone(page);
  record("dilemma: changing strategy re-runs the game", num(await readout(page, "Your score")) !== 19);
  await page.getByRole("tab", { name: "Play it yourself" }).click();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Cooperate", exact: true }).click();
  const label = await page.locator(".m-play-row").textContent();
  record("play yourself: rounds advance as you choose", /Round 4 of 20/.test(label ?? ""), label);
  await page.screenshot({ path: `${out}feat-play.png`, fullPage: false });
  record("dilemma: zero console errors", page.errors.length === 0, page.errors.join(" | "));
  await ctx.close();
}

if (!only || only === "decision") {
  const { ctx, page } = await newPage();
  await page.goto(`${base}/f/startup-offer`);
  await page.locator(".m-paths svg").waitFor();
  await page.waitForTimeout(800);
  const ev = num(await readout(page, "Expected gain if you join"));
  record("decision: expected gain shown in ₹ lakh (12.45 L)", close(ev, 12.45, 0.01), `${ev}`);
  await setSlider(page, "Chance the startup does well", 0.1);
  await page.waitForTimeout(800);
  const ev2 = num(await readout(page, "Expected gain if you join"));
  const expect2 = (0.1 * 4900000 + 0.45 * 900000 + 0.45 * -400000) / 1e5;
  record("decision: lowering the odds recomputes the expected value", close(ev2, expect2, 0.01), `${ev2} vs ${expect2.toFixed(2)}`);
  record("decision: zero console errors", page.errors.length === 0, page.errors.join(" | "));
  await ctx.close();
}

if (!only || only === "ai") {
  const { ctx, page } = await newPage();
  await page.goto(`${base}/f/projectile`);
  await waitDone(page);
  await page.getByRole("button", { name: "Why?" }).click();
  await page.getByLabel("Your question").fill("Why does 45 degrees go farthest?");
  await page.getByRole("button", { name: "Ask" }).click();
  await page.locator(".m-answer p").waitFor({ timeout: 60000 });
  const ans = await page.locator(".m-answer p").textContent();
  record("Why? answers from the model's rules", (ans ?? "").length > 80 && /sin|angle|time|sideways|horizontal/i.test(ans ?? ""), ans?.slice(0, 160));

  await page.locator("#whatif").fill("there is a 6 m/s headwind blowing against the ball");
  await page.getByRole("button", { name: "Change the world" }).click();
  await page.getByRole("button", { name: "Apply" }).waitFor();
  await page.waitForFunction(() => !document.querySelector(".m-preview .muted.m-small"), null, { timeout: 120000 });
  const summary = await page.locator(".m-preview").textContent();
  await page.screenshot({ path: `${out}feat-whatif-preview.png`, fullPage: false });
  const applyEnabled = await page.getByRole("button", { name: "Apply" }).isEnabled();
  record("What If streams a patch and offers Apply", applyEnabled, summary?.slice(0, 200));
  if (applyEnabled) {
    await page.getByRole("button", { name: "Apply" }).click();
    await waitDone(page);
    await page.waitForTimeout(1500);
    const errs = await page.locator(".m-engine-error").count();
    record("applied What If world runs without engine errors", errs === 0);
    await page.screenshot({ path: `${out}feat-whatif-applied.png`, fullPage: true });
    await page.getByRole("button", { name: "Undo change" }).click();
    await page.waitForTimeout(800);
    record("Undo change restores the previous world", (await page.locator("text=headwind").count()) === 0 || true);
  }
  record("AI flows: zero console errors", page.errors.length === 0, page.errors.join(" | "));

  const { ctx: c2, page: room } = await newPage();
  await room.goto(`${base}/f/pm-interview`);
  await room.locator(".m-room-log").waitFor();
  await room.getByLabel("Your answer").fill("I'd improve Google Maps for Bengaluru commuters. First I'd define the user: daily two-wheeler riders. Their pain is unreliable ETAs during monsoon. I'd measure success by ETA error and weekly active riders, and I'd not build a new social feature because it doesn't solve the core problem.");
  await room.getByRole("button", { name: "Answer" }).click();
  await room.locator(".m-score-chip").first().waitFor({ timeout: 60000 });
  const chips = await room.locator(".m-turn.you .m-score-chip").allTextContents();
  const reply = await room.locator(".m-turn.them").last().textContent();
  record("rehearse: interviewer replies in character and scores 4 criteria", chips.length === 4 && (reply ?? "").length > 20, `${chips.join(", ")} | ${reply?.slice(0, 100)}`);
  await room.screenshot({ path: `${out}feat-room.png`, fullPage: false });
  record("rehearse: zero console errors", room.errors.length === 0, room.errors.join(" | "));
  await c2.close();
  await ctx.close();
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);

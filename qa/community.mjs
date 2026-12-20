import { chromium } from "@playwright/test";

const base = process.env.BASE ?? "http://localhost:3311";
const out = new URL("./shots/", import.meta.url).pathname;
const results = [];
const rec = (n, ok, d = "") => {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${d ? " — " + d : ""}`);
};

const browser = await chromium.launch();

async function person(name) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.errors = [];
  page.on("console", (m) => m.type() === "error" && page.errors.push(m.text().slice(0, 160)));
  page.on("pageerror", (e) => page.errors.push(e.message));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await page.goto(`${base}/signin`);
  await page.getByLabel("Your name, as others will see it").fill(name);
  await page.getByRole("button", { name: "Create a passkey" }).click();
  await page.waitForURL(`${base}/`, { timeout: 20000 });
  await page.locator(".m-account:visible").waitFor({ timeout: 10000 });
  return { ctx, page };
}

const teacher = await person("Ms Rao");
rec("teacher signs up with a passkey and sees her name", (await teacher.page.locator(".m-account:visible").textContent())?.includes("Ms Rao"));

await teacher.page.goto(`${base}/class`);
await teacher.page.getByPlaceholder("Class 11 B, Physics").fill("Class 11 B");
await teacher.page.getByRole("button", { name: "Create a class" }).click();
await teacher.page.waitForURL(/\/class\/[A-Za-z0-9_-]+$/);
const classUrl = teacher.page.url();
const code = (await teacher.page.locator(".m-code:visible").textContent())?.trim();
rec("teacher creates a class and gets a join code", /^[A-Z0-9]{6}$/.test(code ?? ""), code);
await teacher.page.getByLabel("World link").fill(`${base}/f/projectile`);
await teacher.page.getByRole("button", { name: "Add world" }).click();
await teacher.page.locator(".m-index-card:visible").first().waitFor();
rec("teacher assigns a world by pasting its link", (await teacher.page.locator(".m-index-card:visible").first().textContent())?.includes("Launch a ball"));

const student = await person("Arjun");
await student.page.goto(`${base}/class`);
await student.page.getByPlaceholder("K7M2QX").fill(code);
await student.page.getByRole("button", { name: "Join the class" }).click();
await student.page.waitForURL(classUrl);
rec("student joins with the code and sees the class", (await student.page.locator("h1:visible").textContent())?.includes("Class 11 B"));
const codeLeak = await student.page.locator(".m-code:visible").count();
rec("student does not see the class code or member list", codeLeak === 0);

await student.page.locator(".m-index-card:visible").first().click();
await student.page.waitForURL(/\/f\/projectile/);
await student.page.locator(".m-toolbar:visible").waitFor();
await student.page.getByLabel("Your guess").fill("30");
await student.page.getByRole("button", { name: "Lock in and run" }).click();
await student.page.locator(".m-challenge-result:visible").waitFor({ timeout: 20000 });
await student.page.waitForTimeout(1500);

await teacher.page.reload();
await teacher.page.locator(".m-table tbody tr:visible").first().waitFor({ timeout: 15000 });
const row = await teacher.page.locator(".m-table tbody tr:visible").first().textContent();
rec("teacher sees the student's prediction against the engine", /Arjun/.test(row ?? "") && /30/.test(row ?? "") && /32\.53/.test(row ?? "") && /Close/.test(row ?? ""), row);
await teacher.page.screenshot({ path: `${out}class-teacher.png`, fullPage: true });

await student.page.getByRole("button", { name: "Notes" }).click();
await student.page.locator("input[aria-label='Time']").fill("500");
await student.page.getByLabel("Your note").fill("The ball is at its highest here, and it is still moving sideways.");
await student.page.getByRole("button", { name: "Pin note here" }).click();
await student.page.locator(".m-notes-list li:visible").first().waitFor();
const moment = await student.page.locator(".m-note-moment:visible").first().textContent();
rec("student pins a note to a moment", /s$/.test(moment ?? ""), moment);
await teacher.page.goto(`${base}/f/projectile`);
await teacher.page.locator(".m-toolbar:visible").waitFor();
await teacher.page.getByRole("button", { name: "Notes" }).click();
await teacher.page.locator(".m-notes-list li:visible").first().waitFor();
rec("another person sees the note", (await teacher.page.locator(".m-notes-list:visible").textContent())?.includes("highest"));
const dots = await teacher.page.locator(".m-scrub-note:visible").count();
rec("the note shows as a marker on the timeline", dots >= 1, `${dots}`);
await teacher.page.locator(".m-note-moment:visible").first().click();
const t = await teacher.page.locator(".m-time:visible").textContent();
rec("clicking the note jumps to its moment", !/^2\.36 s/.test(t ?? "") && !/^0 s/.test(t ?? ""), t);
await teacher.page.locator(".m-timeline:visible button[aria-label='Back to the start']").click();
await teacher.page.locator(".m-scrub-note:visible").first().click();
const t2 = await teacher.page.locator(".m-time:visible").textContent();
rec("clicking the marker on the timeline jumps to the note", (t2 ?? "").trim().startsWith((t ?? "").trim().split(" ")[0]), `${t2} vs ${t}`);

await teacher.page.getByRole("button", { name: "Collect" }).click();
teacher.page.once("dialog", (d) => d.accept("Mechanics"));
await teacher.page.getByRole("menuitem", { name: "New collection…" }).click();
await teacher.page.waitForTimeout(800);
await teacher.page.locator(".m-account:visible").click();
await teacher.page.locator(".m-index-card:visible", { hasText: "Mechanics" }).click();
await teacher.page.waitForURL(/\/c\//);
rec("collection page lists the collected world", (await teacher.page.locator(".m-index:visible").first().textContent())?.includes("Launch a ball"));

await teacher.page.goto(`${base}/f/coffee-shop`);
await teacher.page.locator(".m-toolbar:visible").waitFor();
await teacher.page.getByRole("button", { name: "Save" }).click();
await teacher.page.waitForURL(/\/w\//);
const owned = teacher.page.url();
await teacher.page.evaluate(() => localStorage.removeItem("moshimo:worlds"));
await teacher.page.reload();
await teacher.page.locator(".m-toolbar:visible").waitFor();
rec("owner can still edit after the device's edit key is gone (account ownership)", (await teacher.page.getByRole("button", { name: "Save" }).count()) === 1 && (await teacher.page.getByRole("button", { name: "Remix" }).count()) === 0);
const patch = await teacher.page.evaluate(async (u) => {
  const id = u.split("/w/")[1];
  const r = await fetch(`/api/worlds/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: "Owner rename" }) });
  return r.status;
}, owned);
rec("owner PATCH without an edit key is allowed by the server", patch === 200, `${patch}`);
const stranger = await student.page.evaluate(async (u) => {
  const id = u.split("/w/")[1];
  const r = await fetch(`/api/worlds/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: "Hijack" }) });
  return r.status;
}, owned);
rec("another signed-in person cannot change it", stranger === 403, `${stranger}`);
student.page.errors = student.page.errors.filter((e) => !e.includes("403"));

await student.page.goto(owned);
await student.page.locator(".m-toolbar:visible").waitFor();
student.page.once("dialog", (d) => d.accept("Testing the report flow"));
await student.page.getByRole("button", { name: "Report" }).click();
await student.page.waitForTimeout(800);
rec("a visitor can report a world", (await student.page.locator(".m-toast:visible").textContent())?.includes("reported"));

await student.page.getByRole("link", { name: /Arjun/ }).click();
await student.page.getByRole("button", { name: "Sign out" }).click();
await student.page.waitForURL(`${base}/`);
const signedOut = await student.page.getByRole("link", { name: "Sign in" }).waitFor({ timeout: 10000 }).then(() => true, () => false);
const me = await student.page.evaluate(async () => (await (await fetch("/api/me")).json()).user);
rec("sign out works", signedOut && me === null);
await student.page.goto(`${base}/signin`);
await student.page.getByRole("button", { name: "Sign in with a passkey" }).click();
await student.page.waitForURL(`${base}/`, { timeout: 20000 });
rec("signing back in with the same passkey works", (await student.page.locator(".m-account:visible").textContent())?.includes("Arjun"));

rec("teacher: zero console errors", teacher.page.errors.length === 0, teacher.page.errors.join(" | "));
rec("student: zero console errors", student.page.errors.length === 0, student.page.errors.join(" | "));
await browser.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);

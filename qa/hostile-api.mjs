const base = process.env.BASE ?? "http://localhost:3311";
const results = [];
const rec = (name, ok, note = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${note ? `  — ${note}` : ""}`); };
const post = (path, body, headers = {}) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": headers.ip ?? "203.0.113.9", ...headers }, body: JSON.stringify(body) });
const flagship = await fetch(base + "/f/projectile").then((r) => r.text());
const saved = await fetch(base + "/api/worlds?limit=50").then((r) => r.json());
let tiny = null;
for (const w of saved.worlds ?? []) {
  const full = await fetch(base + "/api/worlds/" + w.id).then((r) => r.json());
  if (/Motion\(/.test(full.program ?? "") && /duration|Motion\("lab"/.test(full.program)) { tiny = full.program; break; }
}
if (!tiny) throw new Error("No saved projectile world to use; run qa/features.mjs projectile first.");
void flagship;

let r = await post("/api/worlds", { title: "x", program: "a".repeat(200_001) }, { ip: "198.51.100.1" });
rec("oversized program is refused", r.status === 413, String(r.status));
r = await post("/api/worlds", { title: "x", program: tiny, state: { big: "a".repeat(60_000) } }, { ip: "198.51.100.2" });
rec("oversized state is refused", r.status === 413, String(r.status));

const t0 = Date.now();
const bomb = tiny.replace(/lab = Motion\("lab", \d+(?:\.\d+)?,/, 'lab = Motion("lab", 100000,').replace(/ball = Body\("ball"[^\n]*\n/, (m) => m + Array.from({ length: 30 }, (_, i) => `x${i} = Body("x${i}", 1, 0.1, ${i}, 10, 5, 45, "sumi")`).join("\n") + "\n").replace("[ball]", `[ball, ${Array.from({ length: 30 }, (_, i) => `x${i}`).join(", ")}]`);
if (bomb === tiny) throw new Error("Could not set the duration in the test world.");
r = await post("/api/worlds", { title: "bomb", program: bomb }, { ip: "198.51.100.3" });
const ms = Date.now() - t0;
const d0 = await r.json();
rec("a 100,000 s motion run validates quickly instead of hanging", ms < 15000, `${ms} ms, status ${r.status}${d0.error ? `: ${JSON.stringify(d0.issues ?? d0.report?.issues ?? d0).slice(0, 160)}` : ""}`);
const long = tiny.replace(/lab = Motion\("lab", \d+(?:\.\d+)?,/, 'lab = Motion("lab", 100000,');
const t2 = Date.now();
r = await post("/api/worlds", { title: "long", program: long }, { ip: "198.51.100.10" });
rec("a single body over 100,000 s is computed within budget", Date.now() - t2 < 8000, `${Date.now() - t2} ms, status ${r.status}`);

const evt = `root = World("E", "understand", [sf], Chart("Count", ["sf.C"]), [], [Readout("C", "sf.C", "")], [RealityCheck([], [], [], [])])
sf = Model("sf", "Months", 10000, [C, E], 1)
C = Stock("C", 0)
E = Event("E", "every", 0.0001, "[C] <- [C] + 1")`;
const okRun = await post("/api/worlds", { title: "ok", program: tiny }, { ip: "198.51.100.9" });
rec("the real world used by these tests saves normally", okRun.status === 200, String(okRun.status));
const t1 = Date.now();
r = await post("/api/worlds", { title: "evt", program: evt }, { ip: "198.51.100.4" });
const d1 = await r.json();
rec("a tiny repeating event does not crash the server", Date.now() - t1 < 15000 && (await fetch(base + "/").then((x) => x.status)) === 200, `${Date.now() - t1} ms, ${r.status} ${JSON.stringify(d1.issues ?? d1).slice(0, 160)}`);

let codes = [];
for (let i = 0; i < 35; i++) codes.push((await post("/api/worlds", { title: "r", program: tiny }, { ip: `198.51.100.${100 + i}` })).status);
rec("saving is rate limited even when the client rotates forwarded-for headers", codes.includes(429) && codes.filter((c) => c === 200).length <= 30, `${codes.filter((c) => c === 200).length} ok, ${codes.filter((c) => c === 429).length} limited`);

codes = [];
for (let i = 0; i < 25; i++) codes.push((await post("/api/explain", { program: tiny, question: "why" }, { ip: "198.51.100.78", "x-moshimo-provider": "anthropic", "x-moshimo-key": "sk-ant-not-a-real-key-for-tests" })).status);
rec("AI routes are rate limited per address", codes.includes(429), codes.slice(-6).join(","));

r = await post("/api/generate", { prompt: "a ball", attachments: Array.from({ length: 5 }, () => ({ name: "a", kind: "text", text: "x" })) }, { ip: "198.51.100.5" });
rec("too many attachments are refused before any model call", r.status === 400, String(r.status));

r = await post("/api/auth/register", { step: "verify", response: {} }, { ip: "198.51.100.6" });
rec("registration without its own challenge is refused", r.status >= 400, String(r.status));

const opt = await fetch(base + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ step: "options" }) });
const challengeCookie = (opt.headers.get("set-cookie") ?? "").split(";")[0];
const replay = () => fetch(base + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json", cookie: challengeCookie }, body: JSON.stringify({ step: "verify", response: { id: "unknown-credential", rawId: "unknown-credential", type: "public-key", response: {} } }) }).then((x) => x.json());
const firstUse = await replay();
const secondUse = await replay();
rec("a passkey challenge works once and cannot be replayed", /not known/.test(firstUse.error ?? "") && /timed out/.test(secondUse.error ?? ""), `${firstUse.error} / ${secondUse.error}`);

r = await fetch(base + "/api/worlds?q=" + encodeURIComponent("a),owner_id.eq.x,(title.ilike.*"));
rec("search text with filter syntax does not break the list", r.status === 200, String(r.status));

r = await fetch(base + "/");
const h = Object.fromEntries(r.headers);
rec("pages send a content security policy and refuse framing", /frame-ancestors 'none'/.test(h["content-security-policy"] ?? "") && h["x-frame-options"] === "DENY");
r = await fetch(base + "/embed/projectile");
rec("embed pages may be framed", /frame-ancestors \*/.test(r.headers.get("content-security-policy") ?? "") && !r.headers.get("x-frame-options"));
r = await fetch(base + "/sandbox.html");
rec("the sandbox page allows no network", /default-src 'none'/.test(r.headers.get("content-security-policy") ?? "") && !/connect-src/.test(r.headers.get("content-security-policy") ?? ""));

console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);

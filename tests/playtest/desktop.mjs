// Desktop competitive playtest: real buttons, keyboard + mouse, screenshots to out/playtest/desktop.
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { createRequire } from "node:module";
import { existsSync, readdirSync } from "node:fs";
const req = createRequire(process.cwd() + "/package.json");
let chromium;
for (const p of [".", ...readdirSync("..").map((d) => "../" + d)]) {
  try { ({ chromium } = createRequire(join(process.cwd(), p, "x.js"))("playwright-core")); break; } catch {}
}
const root = process.cwd(), out = "out/playtest/desktop";
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ogg": "audio/ogg", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".wasm": "application/wasm", ".ts": "text/plain", ".glb": "model/gltf-binary", ".webp": "image/webp", ".ktx2": "application/octet-stream" };
const server = createServer(async (rq, rs) => {
  try {
    let p = decodeURIComponent(new URL(rq.url, "http://x").pathname); if (p === "/") p = "/index.html";
    const n = normalize(p).replace(/^[/\\]+/, "");
    if (n.startsWith("tests/") || n.startsWith("tools/") || n.startsWith("node_modules") || n.split("/").some((s) => s.startsWith("."))) { rs.writeHead(404); rs.end(); return; }
    const d = await readFile(join(root, n)); rs.writeHead(200, { "content-type": MIME[extname(n)] || "application/octet-stream" }); rs.end(d);
  } catch { rs.writeHead(404); rs.end(); }
});
await new Promise((r) => server.listen(8139, "127.0.0.1", r));
await mkdir(out, { recursive: true });
const errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ["--no-sandbox", "--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required", "--enable-blink-features=SpeakerSelection", ...(process.env.CHROME_EXTRA_ARGS ? JSON.parse(process.env.CHROME_EXTRA_ARGS) : [])] });
const gc = { close: () => browser.close() };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
const page = await ctx.newPage();
page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/No available adapters|GL Driver/.test(m.text())) errors.push(m.type() + ": " + m.text()); });
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("response", (r) => { if (r.status() >= 400) console.log("HTTP", r.status(), r.url()); });
page.on("requestfailed", (r) => console.log("REQFAIL", r.url(), r.failure()?.errorText));
let n = 0;
const shot = async (label) => { n++; const f = String(n).padStart(2, "0"); await page.screenshot({ path: `${out}/${f}.png`, timeout: 120000 }); console.log(f, label, "|", (await texts()).slice(0, 160)); };
const texts = async () => page.evaluate(() => [...document.querySelectorAll("button,[aria-live]")].map((e) => (e.getAttribute("aria-label") || e.textContent || "").trim()).filter(Boolean).join(" / ")).catch(() => "");
const btn = async (name, t = 8000) => { const l = page.getByRole("button", { name }).first(); await l.waitFor({ timeout: t, state: "attached" }); await l.focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(1500); };
const key = async (k, w = 250) => { await page.keyboard.press(k); await page.waitForTimeout(w); };
try {
  await page.goto(`http://127.0.0.1:8139/?webgl2=1&quality=quantum`, { waitUntil: "load", timeout: 90000 });
  await page.waitForFunction(() => { const s = document.getElementById("starhermit-status"); return document.documentElement.dataset.starhermit === "error" || (s && s.hidden); }, null, { timeout: 120000 }).catch(() => console.log("start wait timed out"));
  console.log("state", await page.evaluate(() => document.documentElement.dataset.starhermit));
  for (let i = 0; i < 40; i++) { const t = await page.evaluate(() => document.body.innerText + " " + [...document.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label")).join("|")); if (/Play/.test(t) && !/Loading Timber/.test(t.slice(0, 40))) { console.log("ready", i * 3); break; } if (i % 5 === 0) console.log("waiting", t.slice(0, 200)); await page.waitForTimeout(3000); }
  console.log("DOM", (await page.evaluate(() => document.body.innerHTML)).slice(0, 1500));
  await page.waitForTimeout(1500); await shot("title");
  await btn(/^Play/); await shot("modes");
  await btn(/Practice/i); await shot("practice");
  const pb = await page.getByRole("button").evaluateAll((e) => e.map((x) => x.getAttribute("aria-label"))); console.log("buttons", JSON.stringify(pb));
  { const l = page.getByRole("button", { name: /—/ }).first(); await l.focus(); await page.keyboard.press("Enter"); } await page.waitForTimeout(1200);
  const st = page.getByRole("button", { name: /^Start/ }); if (await st.count()) { await st.first().focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(1200); }
  await shot("game start");
  // Phase 1: keyboard + hint autoplay, shots every 4 moves
  let moves = 0;
  for (; moves < 60; moves++) {
    await key("h", 300); await key("Enter", 500);
    if (moves % 4 === 3) await shot("hint-play " + moves);
    if (/game over|no (piece|move)|final|new best|play again/i.test(await texts())) break;
  }
  await shot("after hint play");
  // Phase 2: mouse - click centre area of board, try cells
  for (let i = 0; i < 6; i++) { await key(String(1 + (i % 3))); await page.mouse.move(520 + i * 40, 420 + i * 20); await page.waitForTimeout(250); await page.mouse.click(520 + i * 40, 420 + i * 20); await page.waitForTimeout(500); }
  await shot("mouse clicks");
  await btn(/Undo/i).catch(() => {}); await shot("undo");
  // Phase 3: lose on purpose - spam arbitrary placements
  for (let i = 0; i < 150; i++) {
    await key(["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"][i % 4], 40); await key(String(1 + (i % 3)), 40); await key("Enter", 120);
    if (i % 10 === 9) await shot("spam " + i);
    if (/game over|final|play again|new best|results/i.test(await texts())) { await page.waitForTimeout(1500); await shot("end"); break; }
  }
  await shot("final state");
  await key("Escape"); await shot("pause");
} catch (e) { console.log("ERR", e.message); await shot("error").catch(() => {}); }
console.log("errors:", JSON.stringify(errors.slice(0, 10)));
await gc.close(); server.close();

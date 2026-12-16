import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright-core";

const root = ".", port = 8141, dir = "out/playtest/phone";
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".json": "application/json", ".png": "image/png", ".ogg": "audio/ogg", ".wasm": "application/wasm", ".ts": "text/plain", ".jpg": "image/jpeg", ".webp": "image/webp", ".ktx2": "application/octet-stream" };
const loader = await readFile("index.html", "utf8");
const config = JSON.parse(loader.match(/<script type="application\/json" id="starhermit-config">([^<]+)<\/script>/)[1]);
const engineScript = loader.match(/<script type="module" src="([^"]+)"/)[1];
const engineBase = new URL("./", engineScript).href;
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p === "/") p = "/index.html";
    const norm = normalize(p).replace(/^([/\\])+/, "");
    if (norm.startsWith("tests/") || norm.startsWith("out/") || norm.split("/").some((s) => s.startsWith("."))) { res.writeHead(404); return res.end(); }
    const data = await readFile(join(root, norm));
    res.writeHead(200, { "content-type": MIME[extname(norm)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(data);
  } catch { res.writeHead(404); res.end(); }
}).listen(port, "127.0.0.1");

await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ["--no-sandbox", "--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required", "--enable-blink-features=SpeakerSelection"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "en-US", deviceScaleFactor: 1 });
const release = process.env.STARHERMIT_WEB_RELEASE;
if (release) await ctx.route(engineBase + "**", async (route) => {
  const path = route.request().url().slice(engineBase.length).split("?")[0];
  await route.fulfill({ body: await readFile(join(release, path)), contentType: MIME[extname(path)] || "application/octet-stream", headers: { "access-control-allow-origin": "*", "cross-origin-resource-policy": "cross-origin" } });
});
const page = await ctx.newPage();
page.on("console", (m) => { if (["error", "warning"].includes(m.type())) console.log("console", m.type(), m.text().slice(0, 200)); });
page.on("pageerror", (e) => console.log("pageerror", e.message));
let n = 0;
const shot = async (label = "") => { n++; const f = `${dir}/${String(n).padStart(2, "0")}.png`; await page.screenshot({ path: f }); console.log("shot", f, label); };
const dump = async () => {
  const items = await page.evaluate(() => [...document.querySelectorAll("[role],[aria-label],button")].map((e) => { const r = e.getBoundingClientRect(); return `${e.getAttribute("role") || e.tagName}|${e.getAttribute("aria-label") || e.textContent.trim().slice(0, 40)}|${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)}x${Math.round(r.height)}`; }));
  console.log(items.join("\n"));
  return items;
};
try {
  await page.goto(`http://127.0.0.1:${port}/?webgl2=1&quality=quantum`, { waitUntil: "load", timeout: 90000 });
  await page.waitForTimeout(15000);
  await shot("title");
  const tap = async (name) => { const b = page.getByRole("button", { name, exact: true }).first(); await b.waitFor({ timeout: 20000 }); await b.tap(); await page.waitForTimeout(1200); };
  await tap("Play"); await tap("Learn"); await page.waitForTimeout(3000); await shot("learn"); await dump();
  const st = page.getByRole("button", { name: "Start", exact: true }); if (await st.count()) { await tap("Start"); }
  await page.waitForTimeout(2000);
  const rowY = [370, 396, 423, 451, 479, 508, 537, 567, 600];
  const cellXY = (r, c) => { const t = (rowY[r] - 357) / 260; const l = 50 + (32 - 50) * t, rr = 340 + (358 - 340) * t; return [l + (rr - l) * (c + 0.5) / 9, rowY[r]]; };
  const tapXY = async (x, y) => { await page.touchscreen.tap(x, y); await page.waitForTimeout(700); };
  const decoder = page;
  // centroid of pale "ghost/highlight" pixels on the board area
  const ghost = async () => {
    const buf = (await page.screenshot()).toString("base64");
    return await decoder.evaluate(async (b64) => {
      const img = await createImageBitmap(await (await fetch("data:image/png;base64," + b64)).blob());
      const c = new OffscreenCanvas(img.width, img.height), g = c.getContext("2d"); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 340, img.width, 290).data; let sx = 0, sy = 0, k = 0;
      for (let i = 0; i < d.length; i += 4) { if (d[i + 2] > 170 && d[i] > 200) { const p = i / 4; sx += p % img.width; sy += Math.floor(p / img.width) + 340; k++; } }
      return k > 60 ? [sx / k, sy / k, k] : null;
    }, buf);
  };
  const pieces = () => page.getByRole("button", { name: /Select piece/ });
  const text = async () => (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, " ").slice(0, 300);
  let turns = 0;
  while (turns < 40) {
    const cnt = await pieces().count();
    if (!cnt) { console.log("no pieces at turn", turns); break; }
    await pieces().first().tap(); await page.waitForTimeout(600);
    await page.getByRole("button", { name: "Hint", exact: true }).tap(); await page.waitForTimeout(1800);
    const g = await ghost(); console.log("turn", turns, "pieces", cnt, "ghost", g && g.map(Math.round));
    if (g) await page.touchscreen.tap(g[0], g[1]);
    await page.waitForTimeout(1800);
    turns++;
    if (turns % 2 === 0) await shot("turn " + turns);
  }
  await shot("end"); await dump();
} finally { await browser.close(); server.close(); }

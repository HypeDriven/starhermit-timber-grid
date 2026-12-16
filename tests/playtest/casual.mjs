import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright-core";
const root = ".", out = "out/playtest/casual";
await mkdir(out, { recursive: true });
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ogg": "audio/ogg", ".wav": "audio/wav", ".mp3": "audio/mpeg", ".ts": "text/plain" };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname); if (p === "/") p = "/index.html";
    const n = normalize(p).replace(/^[/\\]+/, "");
    if (/^(tests|tools|out)\//.test(n) || n.split("/").some((s) => s.startsWith("."))) { res.writeHead(404).end(); return; }
    const d = await readFile(join(root, n)); res.writeHead(200, { "content-type": MIME[extname(n)] || "application/octet-stream" }).end(d);
  } catch { if (!res.headersSent) res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const extra = process.env.CHROME_EXTRA_ARGS ? JSON.parse(process.env.CHROME_EXTRA_ARGS) : [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ["--no-sandbox", "--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required", ...extra] });
const close = () => browser.close();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
const page = await ctx.newPage();
page.on("console", (m) => { if (m.type() === "error") console.log("console error:", m.text()); });
page.on("pageerror", (e) => console.log("pageerror:", e.message));
let n = 0;
const shot = async (tag = "") => { try { await page.screenshot({ path: `${out}/${String(n).padStart(2, "0")}.png`, timeout: 120000 }); } catch (e) { console.log("shot failed", e.message.split("\n")[0]); } n++; console.log("shot", n - 1, tag); };
const act = async (tag, f, wait = 700) => { await f(); await page.waitForTimeout(wait); await shot(tag); };
await page.goto(`http://127.0.0.1:${server.address().port}/?webgl2=1&quality=quantum`, { waitUntil: "load", timeout: 180000 });
await page.waitForTimeout(45000); await shot("title");
const steps = JSON.parse(process.env.STEPS || "[]");
for (const [x, y, tag] of steps) await act(tag || `click ${x},${y}`, () => page.mouse.click(x, y));
await close(); server.close();

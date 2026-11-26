// Builds the shareable promo image and the README overview from e2e screenshots.
// Usage: npm run images   (runs the browser tests with screenshots, then this script)
import { createRequire } from "node:module";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const shots = path.resolve(process.argv[2] || ".screenshots");
const out = path.resolve("docs/images");
mkdirSync(out, { recursive: true });

const img = (name) => {
  const file = path.join(shots, `${name}.png`);
  if (!existsSync(file)) throw new Error(`Missing screenshot ${file} – run "npm run images"`);
  return `data:image/png;base64,${readFileSync(file).toString("base64")}`;
};

const fonts = `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Berkshire+Swash&family=Nunito:wght@400;700;800&display=block">`;

const snow = Array.from({ length: 70 }, (_, i) => {
  const x = (i * 137.5) % 100;
  const y = (i * 61.8) % 100;
  const size = 2 + ((i * 7) % 5);
  const o = 0.12 + ((i * 13) % 30) / 100;
  return `<i style="left:${x}%;top:${y}%;width:${size}px;height:${size}px;opacity:${o}"></i>`;
}).join("");

const base = `
  * { box-sizing: border-box; margin: 0; }
  body { width: 1600px; height: 900px; overflow: hidden; font-family: Nunito, sans-serif; color: #fff9ef;
    background:
      radial-gradient(900px 500px at 78% 30%, rgba(226,176,74,.22), transparent 70%),
      radial-gradient(700px 500px at 10% 110%, rgba(193,39,45,.30), transparent 70%),
      linear-gradient(160deg, #124536, #082219 70%); position: relative; }
  .snow i { position: absolute; border-radius: 50%; background: #fff; }
  .candy { position: absolute; left: 0; right: 0; top: 0; height: 14px;
    background: repeating-linear-gradient(-45deg, #c1272d 0 18px, #fff9ef 18px 36px); }
  .phone { position: absolute; width: 300px; height: 624px; border-radius: 44px; padding: 11px;
    background: #10161a; box-shadow: 0 40px 80px rgba(0,0,0,.55), 0 0 0 2px #2c3a36 inset; }
  .phone .screen { width: 100%; height: 100%; border-radius: 36px; overflow: hidden; background: #0c3327; }
  .phone img { width: 100%; display: block; }
  .phone::after { content: ""; position: absolute; top: 20px; left: 50%; width: 86px; height: 24px;
    transform: translateX(-50%); border-radius: 20px; background: #10161a; }
`;

const promo = `<!doctype html><html lang="en"><head><meta charset="utf-8">${fonts}<style>${base}
  .text { position: absolute; left: 96px; top: 140px; width: 600px; }
  .badge { display: inline-block; padding: 6px 16px; border-radius: 999px; background: rgba(255,249,239,.12);
    font-weight: 800; letter-spacing: .08em; text-transform: uppercase; font-size: 15px; }
  h1 { font-family: "Berkshire Swash", serif; font-weight: 400; font-size: 86px; line-height: 1.02;
    color: #f3d489; margin: 22px 0 20px; text-shadow: 0 3px 0 rgba(0,0,0,.25); }
  .lead { font-size: 26px; line-height: 1.45; color: rgba(255,249,239,.92); }
  ul { list-style: none; padding: 0; margin-top: 34px; display: grid; gap: 14px; }
  li { display: flex; align-items: center; gap: 14px; font-size: 21px; font-weight: 700; }
  li b { width: 40px; height: 40px; display: grid; place-items: center; border-radius: 12px;
    background: rgba(255,249,239,.12); font-size: 21px; }
  .p1 { left: 735px; top: 178px; transform: rotate(-6deg); }
  .p2 { left: 1265px; top: 178px; transform: rotate(6deg); }
  .p3 { left: 1000px; top: 128px; z-index: 2; }
</style></head><body>
  <div class="snow">${snow}</div><div class="candy"></div>
  <div class="text">
    <span class="badge">🎄 Free &amp; open source</span>
    <h1>Christmas<br>Gift Draw</h1>
    <p class="lead">A family Secret Santa that runs on your phone. Write your wishes, draw your people, and never buy the same gift twice.</p>
    <ul>
      <li><b>💌</b>Wish lists – or ask for a surprise</li>
      <li><b>🎁</b>Reserve the gift you'll buy, live</li>
      <li><b>🔗</b>No sign-ups: everyone gets a private link</li>
      <li><b>🌍</b>English &amp; Polish · Firebase free tier</li>
    </ul>
  </div>
  <div class="phone p1"><div class="screen"><img src="${img("promo-letter")}"></div></div>
  <div class="phone p2"><div class="screen"><img src="${img("promo-covers")}"></div></div>
  <div class="phone p3"><div class="screen"><img src="${img("promo-results")}"></div></div>
</body></html>`;

const browser = await chromium.launch(
  process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {},
);
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });
await page.setContent(promo, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: path.join(out, "promo-en.png") });

// README overview: five screens side by side (English)
const overview = ["en-01-start", "en-02-panel", "en-03-letter", "en-04-covers", "en-05-results"];
await page.setViewportSize({ width: 1500, height: 640 });
await page.setContent(
  `<!doctype html><body style="margin:0;padding:20px;background:#082219;display:flex;gap:20px;align-items:flex-start">
  ${overview.map((n) => `<img src="${img(n)}">`).join("")}
  <style>img{width:276px;height:598px;object-fit:cover;object-position:top;border-radius:22px;box-shadow:0 8px 24px #0008}</style></body>`,
);
await page.screenshot({ path: path.join(out, "overview-en.png") });
await browser.close();
console.log(`Written: ${path.join(out, "promo-en.png")}, ${path.join(out, "overview-en.png")}`);

/**
 * Renders the site's brand images from the XORR mark (src/components/XorrMark.tsx) and the agent art:
 *
 *   src/app/icon.png, apple-icon.png, favicon.ico   the mark on black, as the old icons were laid out;
 *   src/app/opengraph-image.jpg, twitter-image.jpg  the hero as a 1200x630 card: the wordmark, the coin film's
 *                                                   first frame, the agent at its desk and the headline.
 *
 * Icons go through sharp (SVG to PNG). The card is HTML rendered by Playwright's Chromium, which this app does not
 * depend on, so point PLAYWRIGHT at an install:
 *
 *   PLAYWRIGHT=/path/to/node_modules/playwright/index.mjs node scripts/brand-images.mjs
 *
 * The card loads Inter and Plus Jakarta Sans from Google Fonts, so it needs the network.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const APP = path.join(ROOT, "src/app");
const PUBLIC = path.join(ROOT, "public");

const LAVENDER = "#AB9FF2";
const WHITE = "#F7F7F8";

/** The mark's strokes in its 100-unit box, the gap knocked out of the falling stroke. */
function markSvg(id = "m") {
  return `
    <defs>
      <mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
        <rect width="100" height="100" fill="#fff"/>
        <line x1="25" y1="75" x2="73" y2="27" stroke="#000" stroke-width="27" stroke-linecap="round"/>
      </mask>
    </defs>
    <line x1="25" y1="27" x2="73" y2="75" stroke="${LAVENDER}" stroke-width="17" stroke-linecap="round" mask="url(#${id})"/>
    <line x1="25" y1="75" x2="73" y2="27" stroke="${WHITE}" stroke-width="17" stroke-linecap="round"/>
    <circle cx="84" cy="16" r="6.5" fill="${LAVENDER}"/>`;
}

/**
 * The mark centred on black. `fill` is the share of the side the glyph spans (the X with its caps and the point,
 * 74 units square, centred on 53.5, 46.5).
 */
function iconSvg(size, fill) {
  const span = 74 / fill;
  const x = 53.5 - span / 2;
  const y = 46.5 - span / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${x} ${y} ${span} ${span}">
    <rect x="${x}" y="${y}" width="${span}" height="${span}" fill="#000"/>${markSvg()}</svg>`;
}

async function png(size, fill) {
  return sharp(Buffer.from(iconSvg(size, fill))).png({ compressionLevel: 9 }).toBuffer();
}

/** A .ico of PNG entries (Vista and later read PNG inside ICO). */
function ico(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  const dir = Buffer.alloc(16 * entries.length);
  let offset = 6 + dir.length;
  entries.forEach(({ size, data }, i) => {
    const o = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, o);
    dir.writeUInt8(size >= 256 ? 0 : size, o + 1);
    dir.writeUInt8(0, o + 2);
    dir.writeUInt8(0, o + 3);
    dir.writeUInt16LE(1, o + 4);
    dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(data.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += data.length;
  });
  return Buffer.concat([header, dir, ...entries.map((e) => e.data)]);
}

async function icons() {
  // The old icons spanned about 60% of the side; the tiny favicon sizes run larger so the interlock still reads.
  await writeFile(path.join(APP, "icon.png"), await png(512, 0.6));
  await writeFile(path.join(APP, "apple-icon.png"), await png(180, 0.6));
  const favicon = await Promise.all(
    [
      [16, 0.86],
      [32, 0.78],
      [48, 0.72],
    ].map(async ([size, fill]) => ({ size, data: await png(size, fill) })),
  );
  await writeFile(path.join(APP, "favicon.ico"), ico(favicon));
}

async function dataUrl(file, type) {
  return `data:${type};base64,${(await readFile(file)).toString("base64")}`;
}

async function card() {
  const playwright = process.env.PLAYWRIGHT;
  if (!playwright) throw new Error("Set PLAYWRIGHT to a Playwright install's index.mjs to render the Open Graph card.");
  const { chromium } = await import(playwright);
  const poster = await dataUrl(path.join(PUBLIC, "media/hero-poster.webp"), "image/webp");
  const agent = await dataUrl(path.join(PUBLIC, "media/agent/agent-desk.webp"), "image/webp");
  const html = `<!doctype html><html><head><meta charset="utf-8">
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@700&family=Plus+Jakarta+Sans:wght@500&display=block" rel="stylesheet">
  <style>
    * { margin: 0; box-sizing: border-box; }
    html, body { width: 1200px; height: 630px; background: #060608; overflow: hidden; }
    .ground { position: absolute; inset: 0; background:
      radial-gradient(85% 60% at 50% -8%, rgba(47,91,255,0.5) 0%, rgba(28,52,180,0.2) 42%, transparent 72%),
      radial-gradient(40% 36% at 90% 10%, rgba(183,166,255,0.13), transparent 70%); }
    .art { position: absolute; inset: 0 0 auto 0; height: 76%; background: url(${poster}) 50% 42% / cover no-repeat;
      -webkit-mask-image: linear-gradient(180deg, #000 0%, #000 46%, transparent 96%); mask-image: linear-gradient(180deg, #000 0%, #000 46%, transparent 96%); }
    .shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(6,6,8,0.15) 0%, rgba(6,6,8,0) 30%, rgba(6,6,8,0.55) 62%, #060608 88%); }
    .wordmark { position: absolute; top: 34px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; }
    .wordmark svg { width: 34px; height: 34px; }
    .wordmark span { font: 700 27px/1 Inter, sans-serif; letter-spacing: 0.02em; color: ${WHITE}; margin-left: -4px; }
    .agent { position: absolute; left: 50%; top: 150px; width: 300px; transform: translateX(-50%); }
    .agent::before { content: ""; position: absolute; inset: -12% -16% -16%; z-index: -1; filter: blur(24px); background:
      radial-gradient(44% 13% at 50% 84%, rgba(171,159,242,0.6), transparent),
      radial-gradient(30% 36% at 40% 44%, rgba(171,159,242,0.24), transparent),
      radial-gradient(closest-side, rgba(6,6,8,0.92), rgba(6,6,8,0.6) 60%, transparent); }
    .agent img { display: block; width: 100%; filter: drop-shadow(0 18px 28px rgba(0,0,0,0.55)); }
    h1 { position: absolute; left: 0; right: 0; bottom: 58px; text-align: center; color: #f3f0e8;
      font: 500 60px/1.04 "Plus Jakarta Sans", sans-serif; letter-spacing: -0.045em; }
  </style></head><body>
    <div class="ground"></div><div class="art"></div><div class="shade"></div>
    <div class="wordmark"><svg viewBox="0 0 100 100">${markSvg("w")}</svg><span>ORR</span></div>
    <div class="agent"><img src="${agent}" alt=""></div>
    <h1>A bot that trades while you<br>get on with your life</h1>
  </body></html>`;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    await page.setContent(html, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    const shot = await page.screenshot({ type: "png" });
    const jpg = await sharp(shot).jpeg({ quality: 88, progressive: true, mozjpeg: true }).toBuffer();
    await writeFile(path.join(APP, "opengraph-image.jpg"), jpg);
    await writeFile(path.join(APP, "twitter-image.jpg"), jpg);
  } finally {
    await browser.close();
  }
}

await icons();
await card();
console.log("Wrote icon.png, apple-icon.png, favicon.ico, opengraph-image.jpg and twitter-image.jpg in src/app.");

import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

const SRC = "assets/src";
const OUT = "assets/img";

const IMAGES = [
  { name: "scene-ink", widths: [640, 960, 1280, 1920, 2560] },
  { name: "scene-ink-p", widths: [640, 960, 1280] },
  { name: "scene-night", widths: [640, 960, 1280, 1920, 2560] },
  { name: "scene-night-p", widths: [640, 960, 1280] },
  { name: "card-home", widths: [400, 800] },
  { name: "card-blog", widths: [400, 800] },
];

const OG = { file: "scene-ink.jpg", out: "og.jpg", width: 1200, height: 630 };

const FORMATS = {
  avif: (img) => img.avif({ quality: 52, effort: 6 }),
  webp: (img) => img.webp({ quality: 74, effort: 6 }),
  jpg: (img) => img.jpeg({ quality: 76, mozjpeg: true, progressive: true }),
};

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

for (const { name, widths } of IMAGES) {
  const input = join(SRC, `${name}.jpg`);
  const meta = await sharp(input).metadata();
  const sizes = [...new Set(widths.map((w) => Math.min(w, meta.width)))];

  const { dominant } = await sharp(input).stats();
  const hex = "#" + [dominant.r, dominant.g, dominant.b].map((c) => c.toString(16).padStart(2, "0")).join("");

  const report = [];
  for (const w of sizes) {
    for (const [ext, encode] of Object.entries(FORMATS)) {
      const info = await encode(sharp(input).resize({ width: w, withoutEnlargement: true })).toFile(join(OUT, `${name}-${w}.${ext}`));
      report.push(`${w}.${ext}=${Math.round(info.size / 1024)}k`);
    }
  }
  console.log(`${name} (${meta.width}x${meta.height}, dominant ${hex}): ${report.join(" ")}`);
}

const og = await sharp(join(SRC, OG.file))
  .resize({ width: OG.width, height: OG.height, fit: "cover", position: "right" })
  .jpeg({ quality: 80, mozjpeg: true })
  .toFile(join("assets", OG.out));
console.log(`og: assets/${OG.out} ${Math.round(og.size / 1024)}k`);

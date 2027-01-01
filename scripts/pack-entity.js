#!/usr/bin/env node
/**
 * pack-entity.js  —  sprite atlas packer
 *
 * Usage:
 *   node scripts/pack-entity.js <ENTITY> [--states IDLE,WALKING,...] [--src <dir>] [--preview]
 *
 * Input folder structure (default: staging/<ENTITY>/):
 *   staging/PEASANT/
 *     IDLE/        frame_01.png  frame_02.png ...
 *     WALKING/     frame_01.png  ...
 *     ATTACKING/   ...
 *     EATING/      ... (optional)
 *     WORKING/     ... (optional)
 *
 * Output:
 *   public/res/<ENTITY>.png   — packed atlas image
 *   public/res/<ENTITY>.json  — Phaser-compatible TexturePacker Hash JSON
 *
 * Layout: one row per animation state, states stacked vertically.
 * Atlas width snaps to nearest power-of-2.
 */

import fs        from 'fs';
import path      from 'path';
import { toWebp } from './to-webp.js';
import sharp     from 'sharp';
import { fileURLToPath } from 'url';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const ROOT  = path.resolve(__dir, '..');

const ALL_STATES = ['IDLE', 'WALKING', 'ATTACKING', 'EATING', 'WORKING', 'STAGGERING', 'DRINKING', 'MOONING', 'CHEERING', 'SWOONING', 'WEEPING', 'DYING', 'DEAD'];
const PAD = 2;  // pixel gap between frames

// --- args ------------------------------------------------------------------
const args   = process.argv.slice(2);
const entity = args[0]?.toUpperCase();

if (!entity) {
  console.error('Usage: node scripts/pack-entity.js <ENTITY> [--states IDLE,WALKING,...] [--src <dir>] [--preview]');
  process.exit(1);
}

const statesIdx = args.indexOf('--states');
const statesArg = statesIdx > -1 ? args[statesIdx + 1] : null;

const srcIdx = args.indexOf('--src');
const srcDir = srcIdx > -1 ? path.resolve(args[srcIdx + 1]) : path.join(ROOT, 'staging', entity);
const preview = args.includes('--preview');

// Besides the usual states, pack any other folder found: an entity's own `acts`
const extras = fs.existsSync(srcDir)
  ? fs.readdirSync(srcDir).filter(d => /^[A-Z]+$/.test(d) && !ALL_STATES.includes(d)).sort()
  : [];
const states = statesArg ? statesArg.split(',').map(s => s.trim().toUpperCase()) : [...ALL_STATES, ...extras];

if (!fs.existsSync(srcDir)) {
  console.error(`Staging folder not found: ${srcDir}`);
  console.error(`Create staging/${entity}/ with subfolders per state, then re-run.`);
  process.exit(1);
}

// --- collect frames --------------------------------------------------------
console.log(`\nPacking atlas for: ${entity}`);

const stateFrames = [];  // [{ state, frames: [{ file, meta }] }]

for (const state of states) {
  const stateDir = path.join(srcDir, state);
  if (!fs.existsSync(stateDir)) {
    console.log(`  ${state}: (no folder — skipping)`);
    continue;
  }

  const files = fs.readdirSync(stateDir)
    .filter(f => /\.(png|jpg|jpeg|webp)$/i.test(f) && !f.startsWith('._'))
    .sort();

  if (!files.length) {
    console.log(`  ${state}: (empty — skipping)`);
    continue;
  }

  // read metadata for each frame
  const frames = [];
  for (const file of files) {
    const full = path.join(stateDir, file);
    const meta = await sharp(full).metadata();
    frames.push({ file: full, w: meta.width, h: meta.height });
  }

  console.log(`  ${state}: ${frames.length} frames  (${frames[0].w}×${frames[0].h})`);
  stateFrames.push({ state, frames });
}

if (!stateFrames.length) {
  console.error('No frames found in any state folder.');
  process.exit(1);
}

// --- compute layout --------------------------------------------------------
// Each state = one row. Frames placed left-to-right with PAD gap.
// Row height = tallest frame in that state.

let atlasW = 0;
let atlasH = 0;

const rows = stateFrames.map(({ state, frames }) => {
  const rowW  = frames.reduce((sum, f) => sum + f.w + PAD, 0) - PAD;
  const rowH  = Math.max(...frames.map(f => f.h));
  atlasW      = Math.max(atlasW, rowW);
  const y     = atlasH;
  atlasH     += rowH + PAD;
  return { state, frames, rowW, rowH, y };
});

// snap to nearest power of 2
const nextPow2 = n => Math.pow(2, Math.ceil(Math.log2(n)));
atlasW = nextPow2(atlasW);
atlasH = nextPow2(atlasH);

console.log(`\nAtlas size: ${atlasW} × ${atlasH}`);

// --- build atlas JSON + composite ------------------------------------------
const jsonFrames = {};
const composites = [];

for (const { state, frames, rowH, y } of rows) {
  let x = 0;
  frames.forEach((frame, i) => {
    const key = `${entity}_${state}_${String(i).padStart(2, '0')}`;
    const fy  = y + Math.floor((rowH - frame.h) / 2);  // center vertically in row

    jsonFrames[key] = {
      frame:           { x, y: fy, w: frame.w, h: frame.h },
      rotated:         false,
      trimmed:         false,
      spriteSourceSize:{ x: 0, y: 0, w: frame.w, h: frame.h },
      sourceSize:      { w: frame.w, h: frame.h },
    };

    composites.push({ input: frame.file, left: x, top: fy });
    x += frame.w + PAD;
  });
}

const atlasJSON = {
  frames: jsonFrames,
  meta: {
    app:   'peasant-packer',
    image: `${entity}.png`,
    size:  { w: atlasW, h: atlasH },
    scale: '1',
  },
};

// --- write output ----------------------------------------------------------
const outDir  = path.join(ROOT, 'public', 'res');
const pngPath = path.join(outDir, `${entity}.png`);
const jsonPath= path.join(outDir, `${entity}.json`);

fs.mkdirSync(outDir, { recursive: true });

await sharp({
  create: { width: atlasW, height: atlasH, channels: 4, background: { r:0,g:0,b:0,alpha:0 } }
})
  .composite(composites)
  .png()
  .toFile(pngPath);

await toWebp(pngPath);   // what the game loads
fs.writeFileSync(jsonPath, JSON.stringify(atlasJSON, null, 2));

console.log(`\nWrote: public/res/${entity}.png`);
console.log(`Wrote: public/res/${entity}.json`);

// --- optional HTML preview -------------------------------------------------
if (preview) {
  const previewPath = path.join(ROOT, `preview_${entity}.html`);
  const animBlocks  = rows.map(({ state, frames }) => {
    const keys = frames.map((_, i) => `${entity}_${state}_${String(i).padStart(2,'0')}`);
    return `
      <div style="margin:16px 0">
        <strong>${state}</strong> (${frames.length} frames)<br>
        <canvas id="c_${state}" width="${frames[0]?.w||100}" height="${frames[0]?.h||100}"
          style="margin-top:6px;border:1px solid #4a3509;background:#1a0f07"></canvas>
      </div>
      <script>
      (function(){
        const atlas = window._atlas;
        const img   = window._atlasImg;
        const c     = document.getElementById('c_${state}');
        const ctx   = c.getContext('2d');
        const keys  = ${JSON.stringify(keys)};
        let cur = 0;
        setInterval(() => {
          const f = atlas.frames[keys[cur % keys.length]]?.frame;
          if (f && img.complete) {
            c.width = f.w; c.height = f.h;
            ctx.clearRect(0,0,f.w,f.h);
            ctx.drawImage(img, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
          }
          cur++;
        }, 100);
      })();
      </script>`;
  }).join('');

  fs.writeFileSync(previewPath, `<!DOCTYPE html>
<html><head><title>Atlas Preview — ${entity}</title>
<style>body{background:#1a0f07;color:#c8a84b;font-family:monospace;padding:20px}
  img.atlas{max-width:100%;border:1px solid #4a3509;margin-top:20px}</style>
</head><body>
<h2>${entity} Atlas Preview</h2>
${animBlocks}
<h3 style="margin-top:30px">Full Atlas</h3>
<img class="atlas" src="public/res/${entity}.png">
<script>
  window._atlas = ${JSON.stringify(atlasJSON)};
  window._atlasImg = new Image();
  window._atlasImg.src = 'public/res/${entity}.png';
</script>
</body></html>`);

  console.log(`Preview: open ${path.relative(ROOT, previewPath)} (serve from project root)`);
}

console.log('\nDone.\n');

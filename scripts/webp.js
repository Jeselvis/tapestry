#!/usr/bin/env node
// Makes the small .webp copy of every .png the game loads.
//   node scripts/webp.js              everything under public/
//   node scripts/webp.js a.png b.png  just these
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { toWebp } from './to-webp.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(f =>
  f.isDirectory() ? walk(path.join(dir, f.name)) : [path.join(dir, f.name)]);

const files = process.argv.length > 2 ? process.argv.slice(2)
  : walk(path.join(ROOT, 'public')).filter(f => f.endsWith('.png'));
for (const f of files) await toWebp(f);
console.log(`Wrote ${files.length} .webp files`);

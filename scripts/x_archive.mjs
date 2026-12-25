#!/usr/bin/env node
/* v118: adds a checked X round (x_now.json) to data/x-archive.json, newest first, keeping 7 days. Run by .github/workflows/x-gate.yml
   after scripts/check_x.mjs passed. A round with the same id replaces the old one (a re-run of the same slot).
   node scripts/x_archive.mjs [x_now.json] [data/x-archive.json] */
import fs from 'node:fs';

const [src = 'x_now.json', dst = 'data/x-archive.json'] = process.argv.slice(2);
const KEEP = 7 * 864e5;
const r = JSON.parse(fs.readFileSync(src, 'utf8'));
let a = { rounds: [] };
try { a = JSON.parse(fs.readFileSync(dst, 'utf8')); if (!Array.isArray(a.rounds)) a.rounds = []; } catch (e) { /* first round */ }
const rounds = [r, ...a.rounds.filter((x) => x.id !== r.id)].sort((x, y) => Date.parse(y.generated_at) - Date.parse(x.generated_at));
const newest = Date.parse(rounds[0].generated_at);
const out = {
  _help: 'X narratives, one entry per round (08:00, 16:00, 23:00 JST), newest first, 7 days. Written by .github/workflows/x-gate.yml from the ai/x branch; see docs/grok-x-now.md.',
  updated: new Date().toISOString(),
  rounds: rounds.filter((x) => newest - Date.parse(x.generated_at) <= KEEP)
};
fs.mkdirSync(dst.replace(/\/[^/]*$/, '') || '.', { recursive: true });
fs.writeFileSync(dst, JSON.stringify(out, null, 1) + '\n');
console.log(`x-archive: ${out.rounds.length} round(s), newest ${out.rounds[0].id}`);

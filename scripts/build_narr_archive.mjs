// News archive (v92): narrative.json keeps 14 editions (7 days); data/narrative-archive.json keeps a compact copy of every edition
// (titles, direction, story id, coins the bot named, news time) for 180 days, so the News page can follow a story further back.
// Usage: node scripts/build_narr_archive.mjs [--git]   (--git also reads every past narrative.json in git history: the first fill)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const N = createRequire(import.meta.url)('../narr-core.js');
const OUT = 'data/narrative-archive.json', KEEP_DAYS = 180;

export function build(prev, versions) {
  const by = new Map((prev && Array.isArray(prev.editions) ? prev.editions : []).map((e) => [e.id, e]));
  for (const v of versions) for (const e of (v && Array.isArray(v.editions) ? v.editions : [])) if (e && e.id && e.generated_at) by.set(e.id, N.compact(e));
  const eds = [...by.values()].sort((a, b) => Date.parse(b.generated_at) - Date.parse(a.generated_at));
  const newest = eds.length ? Date.parse(eds[0].generated_at) : 0;
  return eds.filter((e) => newest - Date.parse(e.generated_at) <= KEEP_DAYS * 864e5);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const prev = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null;
  const versions = [];
  if (process.argv.includes('--git')) {
    const hs = execFileSync('git', ['log', '--format=%H', '--reverse', '--', 'narrative.json'], { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
    for (const h of hs) { try { versions.push(JSON.parse(execFileSync('git', ['show', h + ':narrative.json'], { encoding: 'utf8', maxBuffer: 64 << 20 }))); } catch (e) { console.warn('skip', h.slice(0, 8), e.message.split('\n')[0]); } }
  }
  versions.push(JSON.parse(readFileSync('narrative.json', 'utf8')));
  const editions = build(prev, versions);
  if (prev && JSON.stringify(prev.editions) === JSON.stringify(editions)) { console.log('unchanged', editions.length, 'editions'); process.exit(0); }
  mkdirSync('data', { recursive: true });
  writeFileSync(OUT, JSON.stringify({ schema: 1, updated: new Date().toISOString(), editions }));
  console.log('wrote', OUT, editions.length, 'editions', editions.length ? editions.at(-1).id + ' → ' + editions[0].id : '');
}

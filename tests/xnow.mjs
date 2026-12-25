// v118: X card (xnow.js schedule/state/unread), scripts/check_x.mjs and scripts/x_archive.mjs. No network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { round } from './lib/xfix.mjs';

/* schedule and state */
const s = fs.readFileSync('xnow.js', 'utf8'), c = {}; vm.createContext(c);
vm.runInContext(s.slice(s.indexOf('const XN_SLOTS'), s.indexOf('/* ---- end of pure block ---- */')) + ';this.due=xnDue;this.next=xnNext;this.state=xnState;this.unread=xnUnread;this.at=xnAt;', c);
const T = (x) => Date.parse(x), J = (t) => new Date(t + 9 * 36e5).toISOString().slice(0, 16);
assert.equal(J(c.due(T('2026-12-25T08:59:00+09:00'))), '2026-12-24T23:00', 'before 08:00 + grace the due round is last night 23:00');
assert.equal(J(c.due(T('2026-12-25T09:00:00+09:00'))), '2026-12-25T08:00');
assert.equal(J(c.due(T('2026-12-25T23:30:00+09:00'))), '2026-12-25T16:00');
assert.equal(J(c.due(T('2026-12-26T00:00:00+09:00'))), '2026-12-25T23:00');
assert.equal(J(c.due(T('2026-12-24T23:45:00+09:00'))), '2026-12-24T16:00', '23:00 is not due until 24:00');
assert.equal(J(c.next(T('2026-12-25T09:40:00+09:00'))), '2026-12-25T16:00');
assert.equal(J(c.next(T('2026-12-25T23:10:00+09:00'))), '2026-12-26T08:00');
assert.equal(c.state(null, T('2026-12-25T09:00:00+09:00')), 'none');
assert.equal(c.state('2026-12-25T08:04:00+09:00', T('2026-12-25T09:40:00+09:00')), 'fresh');
assert.equal(c.state('2026-12-25T07:50:00+09:00', T('2026-12-25T09:40:00+09:00')), 'fresh', 'a run up to 15 min early counts');
assert.equal(c.state('2026-12-25T08:04:00+09:00', T('2026-12-25T16:59:00+09:00')), 'fresh', 'the 16:00 round is not late before 17:00');
assert.equal(c.state('2026-12-25T08:04:00+09:00', T('2026-12-25T17:01:00+09:00')), 'missed');
assert.equal(c.state('2026-12-25T08:04:00+09:00', T('2026-12-25T20:05:00+09:00')), 'stale', 'older than 12 h: Telegram fallback');
assert.equal(c.state('2026-12-24T16:04:00+09:00', T('2026-12-25T09:40:00+09:00')), 'stale');

/* unread since the last visit: a narrative over several rounds shows once, ended ones are marked */
const r1 = round('2026-12-24', 8, '2026-12-24T08:04:00+09:00', 3, ['a', 'b', 'c']);
const r2 = round('2026-12-24', 16, '2026-12-24T16:04:00+09:00', 3, ['a', 'b', 'd']);
const r3 = round('2026-12-24', 23, '2026-12-24T23:04:00+09:00', 2, ['a', 'e']);
const r4 = round('2026-12-25', 8, '2026-12-25T08:04:00+09:00', 2, ['a', 'd']);
const rs = [r4, r3, r2, r1];
let u = c.unread(rs, r1.generated_at);
assert.equal(JSON.stringify(u.missed.map((r) => r.id)), '["2026-12-24-23","2026-12-24-16"]');
assert.equal(u.items.map((e) => e.n.id).sort().join(), 'a,b,d,e');
const a = u.items.find((e) => e.n.id === 'a'), b = u.items.find((e) => e.n.id === 'b'), d = u.items.find((e) => e.n.id === 'd');
assert.equal(a.rounds, 4); assert.equal(a.first, r1.generated_at); assert.equal(a.ended, false);
assert.equal(b.ended, true, 'b left after 16:00'); assert.equal(d.rounds, 2);
assert.ok(u.items.indexOf(b) > u.items.indexOf(a), 'ended narratives come last');
u = c.unread(rs, r4.generated_at); assert.equal(u.items.length, 0); assert.equal(u.missed.length, 0);
assert.equal(c.at(rs, '2026-12-24', 16).id, '2026-12-24-16'); assert.equal(c.at(rs, '2026-12-25', 16), undefined);

/* check_x */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xnow-'));
const run = (obj, now = '2026-12-25T08:10:00+09:00') => { const f = path.join(tmp, 'x.json'); fs.writeFileSync(f, JSON.stringify(obj)); try { return { ok: true, out: execFileSync('node', ['scripts/check_x.mjs', f, '--now', now], { encoding: 'utf8' }) }; } catch (e) { return { ok: false, out: String(e.stdout) }; } };
const good = round('2026-12-25', 8, '2026-12-25T08:04:00+09:00', 10);
let r = run(good); assert.ok(r.ok, r.out); assert.match(r.out, /OK check_x \(10 narratives/);
assert.ok(run({ ...good, narratives: [] }).ok, 'a quiet round may be empty');
const bad = (mut, re, now) => { const x = structuredClone(good); mut(x); const o = run(x, now); assert.ok(!o.ok, 'should fail: ' + re); assert.match(o.out, re); };
bad((x) => x.narratives.push(structuredClone(x.narratives[0])), /at most 10/);
bad((x) => { x.narratives[6].detail = x.narratives[0].detail; }, /only the top 5/);
bad((x) => { x.narratives[0].posts[0].u = 'https://x.com/someone_else/status/123456789'; }, /does not match the link/);
bad((x) => { x.narratives[0].posts[0].u = 'https://t.co/abc'; }, /must be https:\/\/x.com/);
bad((x) => { x.narratives[0].posts = x.narratives[0].posts.slice(0, 1); }, /2-3 X posts/);
bad((x) => { x.narratives[1].confirm_src = { n: 'X', u: 'https://x.com/a/status/1234567' }; }, /not an X post/);
bad((x) => { x.narratives[0].confirmed = true; delete x.narratives[0].confirm_src; }, /confirm_src needs/);
bad((x) => { x.narratives[0].summary.en = 'HYPE will rise after this.'; }, /wording not allowed/);
bad((x) => { x.narratives[0].title.th = 'English only'; }, /no Thai letters/);
bad((x) => { x.narratives[0].trend = 'hot'; }, /trend must be/);
bad((x) => { x.narratives[1].id = x.narratives[0].id; }, /used twice/);
bad((x) => { x.id = '2026-12-25-09'; }, /id must be/);
bad((x) => { x.slot = 9; }, /slot must be/);
bad(() => {}, /not the time of this run/, '2026-12-25T13:00:00+09:00');
const bl = JSON.parse(fs.readFileSync('sources_tiers.json', 'utf8')).blocklist[0];
bad((x) => { x.narratives[0].posts[0].h = bl; x.narratives[0].posts[0].u = `https://x.com/${bl}/status/123456789`; }, /blocklist/);

/* x_archive: newest first, same id replaces, 7 days kept */
const arc = path.join(tmp, 'data', 'x-archive.json'), put = (x) => { const f = path.join(tmp, 'n.json'); fs.writeFileSync(f, JSON.stringify(x)); execFileSync('node', ['scripts/x_archive.mjs', f, arc]); return JSON.parse(fs.readFileSync(arc, 'utf8')); };
put(round('2026-12-16', 8, '2026-12-16T08:04:00+09:00', 1));
put(r1); put(r2);
let A = put({ ...r2, narratives: [] });
assert.deepEqual(A.rounds.map((x) => x.id), ['2026-12-24-16', '2026-12-24-08']);
assert.equal(A.rounds[0].narratives.length, 0, 'a re-run of the same slot replaces it');
A = put(r4); assert.equal(A.rounds[0].id, '2026-12-25-08');
console.log('PASS X card state, unread merge, check_x, x_archive');

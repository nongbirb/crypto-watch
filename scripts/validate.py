#!/usr/bin/env python3
"""Sanity checks for the data files built by GitHub Actions. Exit 1 = do not commit."""
import json, sys, datetime as dt
def die(m): print('FAIL:', m); sys.exit(1)
def fresh(d, h=3):
    t = dt.datetime.fromisoformat(d['updated'].replace('Z', '+00:00'))
    if (dt.datetime.now(dt.timezone.utc) - t).total_seconds() > h * 3600: die('updated is stale: ' + d['updated'])
k = sys.argv[1]
if k == 'thai':  # light guard: warn on known-bad calques in generated Thai (see docs/thai_style.md)
    import os
    R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    bad = [l.strip() for l in open(os.path.join(R, 'scripts/thai_blocklist.txt'), encoding='utf-8') if l.strip() and not l.startswith('#')]
    def walk(o, p, out):
        if isinstance(o, dict):
            for a, b in o.items(): walk(b, p + '.' + a, out) if a != 'th' else walk_th(b, p + '.th', out)
        elif isinstance(o, list): [walk(b, f'{p}[{i}]', out) for i, b in enumerate(o)]
    def walk_th(o, p, out):
        if isinstance(o, str):
            for w in bad + [';']:
                if w in o: out.append((p, w, o[:80]))
        elif isinstance(o, dict): [walk_th(b, p + '.' + a, out) for a, b in o.items()]
        elif isinstance(o, list): [walk_th(b, f'{p}[{i}]', out) for i, b in enumerate(o)]
    hits = []
    nar = json.load(open(os.path.join(R, 'narrative.json')))
    walk(nar['editions'][0], 'narrative[0]', hits)
    walk(json.load(open(os.path.join(R, 'judgment.json'))), 'judgment', hits)
    for h in hits: print('WARN thai:', *h)
    import random; random.seed()
    lines = []
    walk_s = lambda o: [lines.append(o)] if isinstance(o, str) and len(o) > 25 else [walk_s(v) for v in (o.values() if isinstance(o, dict) else o if isinstance(o, list) else [])]
    walk_s(nar['editions'][0].get('top', {}).get('th', []) + [x.get('body', {}).get('th', '') for sec in ('narratives', 'hacks') for x in nar['editions'][0].get(sec, [])])
    print('Spot check (read these 3 lines):'); [print('  -', l) for l in random.sample(lines, min(3, len(lines)))]
    print('OK thai' if not hits else f'WARN thai: {len(hits)} item(s) to rewrite'); sys.exit(0)
if k in ('ledger', 'verdict_bt'):  # Proof Layer (docs/architect-proof-layer.md §2.2-2.3): schema, size caps, locked ledger fields
    import os, re, subprocess
    R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    opt = lambda n, d=None: sys.argv[sys.argv.index(n) + 1] if n in sys.argv else d
    num = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)
    def cap(p, kb):
        z = os.path.getsize(p)
        if z > kb * 1024: die(f'{p}: {z / 1024:.1f} KB is over the {kb} KB cap')
    def stat(o, where):  # {n, nEff, med, p25, p75, pos, ci, ciPos}; nEff never above n; interval ordered
        if not isinstance(o, dict) or not num(o.get('n')) or not num(o.get('nEff')): die(where + ': n / nEff missing')
        if o['nEff'] > o['n'] or o['nEff'] < 0: die(where + ': nEff must be between 0 and n')
        if o['n'] and not all(num(o.get(x)) for x in ('med', 'p25', 'p75', 'pos')): die(where + ': stats missing')
        for c in ('ci', 'ciPos'):
            v = o.get(c)
            if v is not None and o['nEff'] < 20: die(where + f': {c} must be null when nEff < 20 (audit F7)')
            if v is not None and (not isinstance(v, list) or len(v) != 2 or not all(num(x) for x in v) or v[0] > v[1]): die(where + ': bad ' + c)
    if k == 'verdict_bt':
        p = opt('--file', os.path.join(R, 'verdict_backtest.json')); cap(p, 300); d = json.load(open(p))
        if not isinstance(d.get('updated'), str) or not isinstance(d.get('method'), dict) or not isinstance(d.get('tokens'), dict): die('verdict_backtest: updated / method / tokens missing')
        if len(d['tokens']) < 3: die('verdict_backtest: fewer than 3 tokens')
        for s_, t in d['tokens'].items():
            for f_ in ('from', 'years', 'short', 'states', 'baseline', 'train', 'test'):
                if f_ not in t: die(f'verdict_backtest {s_}: {f_} missing')
            if t['short'] != (t['years'] < 2): die(f'verdict_backtest {s_}: short flag does not match years')
            for part, blk in (('full', t), ('train', t['train']), ('test', t['test'])):
                for h in ('h1', 'h7', 'h30'): stat(blk['baseline'][h], f'{s_} {part} baseline {h}')
                for st in ('Long', 'Wait', 'Avoid'):
                    for h in ('h1', 'h7', 'h30'): stat(blk['states'][st][h], f'{s_} {part} {st} {h}')
        print('OK verdict_bt', len(d['tokens']), 'tokens', f'{os.path.getsize(p) / 1024:.1f} KB'); sys.exit(0)
    # ledger: data/ledger/YYYY-MM.json (cap 200 KB each) + summary.json (cap 100 KB)
    D = opt('--dir', os.path.join(R, 'data/ledger')); base = opt('--base', 'HEAD'); prev_dir = opt('--prev-dir')
    LOCKED = ('id', 't', 'sym', 'kind', 'from', 'to', 'px', 'ctx'); KINDS = ('verdict', 'pattern', 'funding_regime', 'oi_regime', 'sm_flow')
    TS = re.compile(r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$')
    # git runs inside the ledger folder (REV:./file), so the same checks work in this repo and in a test repo
    gitd = lambda *a: subprocess.run(['git', *a], cwd=D if os.path.isdir(D) else R, capture_output=True, text=True)
    def prev_of(rel):
        if prev_dir:
            q = os.path.join(prev_dir, os.path.basename(rel)); return json.load(open(q)) if os.path.exists(q) else None
        try: return json.loads(subprocess.run(['git', 'show', f'{base}:./{os.path.basename(rel)}'], cwd=D, capture_output=True, check=True).stdout)
        except Exception: return None
    # Audit F3: no future entries, no early grades, no unknown fields, no forged proofs
    NOW = dt.datetime.fromisoformat(opt('--now').replace('Z', '+00:00')) if opt('--now') else dt.datetime.now(dt.timezone.utc)
    ts = lambda v: dt.datetime.fromisoformat(v.replace('Z', '+00:00'))
    KEYS = set(LOCKED) | {'r1', 'r7', 'r30', 'proof'}
    shallow = (gitd('rev-parse', '--is-shallow-repository').stdout.strip() != 'false') if not prev_dir else True
    in_git = not prev_dir and gitd('rev-parse', '--git-dir').returncode == 0
    def check_proof(e, w, fname):
        pr = e.get('proof')
        if pr is None: return
        if not isinstance(pr, dict) or set(pr) != {'commit', 'pushed_at', 'ref'}: die(w + ': proof must be {commit, pushed_at, ref}')
        if not isinstance(pr['commit'], str) or not re.match(r'^[0-9a-f]{40}$', pr['commit']): die(w + ': proof commit must be a full sha')
        if not (pr['ref'] is None or isinstance(pr['ref'], str)): die(w + ': proof ref')
        try: pa = ts(pr['pushed_at'])
        except Exception: die(w + ': proof pushed_at must be an ISO time')
        if pa < ts(e['t']): die(w + ': proof pushed_at is before t')
        if pa > NOW: die(w + ': proof pushed_at is in the future')
        if in_git:  # the commit must be in history and must already hold this entry
            if gitd('cat-file', '-e', pr['commit'] + '^{commit}').returncode != 0:
                if not shallow: die(w + ': proof commit is not in the repository history')
            else:
                if gitd('merge-base', '--is-ancestor', pr['commit'], 'HEAD').returncode != 0: die(w + ': proof commit is not an ancestor of HEAD')
                body = gitd('show', f"{pr['commit']}:./{fname}")
                if body.returncode != 0 or ('"id":' + json.dumps(e['id'])) not in body.stdout: die(w + ': proof commit does not contain this entry')
    files = sorted(f for f in os.listdir(D) if re.match(r'^\d{4}-\d{2}\.json$', f)) if os.path.isdir(D) else []
    ids, last_t, n = set(), '', 0
    for f in files:
        p = os.path.join(D, f); cap(p, 200); m = json.load(open(p))
        if m.get('month') != f[:7] or not isinstance(m.get('entries'), list): die(f + ': month / entries')
        for e in m['entries']:
            w = f + ' ' + str(e.get('id'))
            if not isinstance(e, dict) or any(x not in e for x in LOCKED): die(w + ': missing locked field')
            if not isinstance(e['id'], str) or e['id'] in ids: die(w + ': id missing or duplicated')
            ids.add(e['id'])
            if not isinstance(e['t'], str) or not TS.match(e['t']) or e['t'][:7] != f[:7]: die(w + ': t must be ISO UTC in this month')
            if e['t'] < last_t: die(w + ': t must not decrease')
            last_t = e['t']
            if e['kind'] not in KINDS: die(w + ': unknown kind ' + str(e['kind']))
            if e['kind'] == 'funding_regime' and (e['to'] not in ('high', 'low', 'normal') or e['from'] not in (None, 'high', 'low', 'normal')): die(w + ': funding_regime entries use high / low / normal')
            if e['kind'] == 'oi_regime' and (e['to'] not in ('building', 'unwinding', 'normal') or e['from'] not in (None, 'building', 'unwinding', 'normal')): die(w + ': oi_regime entries use building / unwinding / normal')
            if e['kind'] == 'sm_flow' and (e['to'] not in ('net_buy', 'net_sell', 'flat') or e['from'] not in (None, 'net_buy', 'net_sell', 'flat')): die(w + ': sm_flow entries use net_buy / net_sell / flat')
            if e['kind'] == 'verdict' and (e['to'] not in ('Long', 'Wait', 'Avoid', 'Insufficient') or e['from'] not in (None, 'Long', 'Wait', 'Avoid', 'Insufficient')): die(w + ': verdict entries use the stored state codes')
            if not isinstance(e['sym'], str) or not isinstance(e['to'], str) or not (e['from'] is None or isinstance(e['from'], str)): die(w + ': sym / from / to')
            if not num(e['px']) or e['px'] <= 0 or not isinstance(e['ctx'], dict): die(w + ': px / ctx')
            extra = set(e) - KEYS
            if extra: die(w + ': unknown field(s) ' + ', '.join(sorted(extra)))
            t_ = ts(e['t'])
            if t_ > NOW: die(w + ': t is in the future')
            seen = e['ctx'].get('seen')
            if seen is not None:
                try: sv = ts(seen)
                except Exception: die(w + ': ctx.seen must be an ISO time')
                if sv < t_ or sv > NOW: die(w + ': ctx.seen must be between t and now')
            for h in ('r1', 'r7', 'r30'):
                if e.get(h) is not None and not num(e[h]): die(w + ': ' + h + ' must be a number')
                if e.get(h) is not None and t_ + dt.timedelta(days=int(h[1:])) > NOW: die(w + ': ' + h + ' is filled before it is due')
            check_proof(e, w, f)
            n += 1
        pv = prev_of(os.path.relpath(p, R) if not prev_dir else f)
        if pv:  # append-only: the previous entries are an unchanged prefix (locked fields), grades and proofs never change once set
            pe = pv.get('entries', [])
            if len(pe) > len(m['entries']): die(f + ': entries were removed')
            for a, b in zip(pe, m['entries']):
                for x in LOCKED:
                    if a.get(x) != b.get(x): die(f'{f} {a.get("id")}: locked field changed: {x}')
                for x in ('r1', 'r7', 'r30', 'proof'):
                    if a.get(x) is not None and a.get(x) != b.get(x): die(f'{f} {a.get("id")}: {x} changed after it was set')
    if prev_dir: before = sorted(os.listdir(prev_dir))
    else:
        r_ = subprocess.run(['git', 'ls-tree', '--name-only', base, './'], cwd=D, capture_output=True, text=True) if os.path.isdir(D) else None
        before = [os.path.basename(x) for x in r_.stdout.split()] if r_ and r_.returncode == 0 else []
    for f in before:
        if re.match(r'^\d{4}-\d{2}\.json$', f) and f not in files: die(f + ': ledger month file was removed')
    sp = os.path.join(D, 'summary.json')
    if os.path.exists(sp):
        cap(sp, 100); s_ = json.load(open(sp))
        if not isinstance(s_.get('updated'), str) or not isinstance(s_.get('rows'), list): die('summary: updated / rows')
        for r in s_['rows']:
            if r.get('kind') not in KINDS: die('summary: bad kind')
            for h in ('h1', 'h7', 'h30'): stat(r[h], f'summary {r["kind"]} {r["to"]} {r["sym"]} {h}')
    print('OK ledger', len(files), 'month file(s),', n, 'entries'); sys.exit(0)
if k == 'lev':  # Phase 4 leverage history (docs/architect-proof-layer.md §5): data/lev/ schema, size caps, closed days never change
    import os, re, subprocess
    R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    opt = lambda n, d=None: sys.argv[sys.argv.index(n) + 1] if n in sys.argv else d
    D = opt('--dir', os.path.join(R, 'data/lev')); base = opt('--base', 'HEAD'); prev_dir = opt('--prev-dir')
    NOW = opt('--now') or dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    num = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)
    def cap(p, kb):
        z = os.path.getsize(p)
        if z > kb * 1024: die(f'{p}: {z / 1024:.1f} KB is over the {kb} KB cap')
    def prev_of(name):
        if prev_dir:
            q = os.path.join(prev_dir, name); return json.load(open(q)) if os.path.exists(q) else None
        try: return json.loads(subprocess.run(['git', 'show', f'{base}:./{name}'], cwd=D, capture_output=True, check=True).stdout)
        except Exception: return None
    if not os.path.isdir(D): print('OK lev (no data/lev yet)'); sys.exit(0)
    nd = 0
    for f in sorted(x for x in os.listdir(D) if re.match(r'^daily-\d{4}\.json$', x)):
        p = os.path.join(D, f); cap(p, 300); Y = json.load(open(p))
        if Y.get('year') != int(f[6:10]) or not isinstance(Y.get('days'), dict) or Y.get('cols') != ['px', 'mc', 'okx', 'hyperliquid']: die(f + ': year / cols / days')
        for day, row in Y['days'].items():
            w = f + ' ' + day
            if not re.match(r'^\d{4}-\d{2}-\d{2}$', day) or day[:4] != f[6:10] or day > NOW[:10]: die(w + ': day key (or a future day)')
            for s_, t in row.items():
                if not isinstance(t, list) or len(t) != 4 or not all(x is None or (num(x) and x > 0) for x in t[:2]): die(w + f' {s_}: row must be [px, mc, okx, hyperliquid]')
                for v in t[2:]:
                    if v is None: continue
                    if not isinstance(v, list) or len(v) != 5: die(w + f' {s_}: venue row must be [f, fx, n, oi, oiHour]')
                    if (v[0] is None) != (v[1] is None) or not all(x is None or num(x) for x in v[:2]) or not (isinstance(v[2], int) and v[2] >= 0) or (v[0] is None) != (v[2] == 0): die(w + f' {s_}: funding / settlements')
                    if v[0] is not None and abs(v[0]) > 50000: die(w + f' {s_}: funding out of range')
                    if v[0] is not None and abs(v[1] - (v[0] - 100)) > 0.02: die(w + f' {s_}: fx must be f - 100 (measured against the venue default, audit M3)')
                    if (v[3] is None) != (v[4] is None) or (v[3] is not None and not (num(v[3]) and v[3] > 0 and isinstance(v[4], int) and 0 <= v[4] <= 24)): die(w + f' {s_}: open interest / hour (0-24)')
            nd += 1
        fin, pend = Y.get('final', {}), Y.get('pending', {})
        if any(d >= NOW[:10] for d in fin): die(f + ': a day is final before it ended')
        if any(d in fin for d in pend) or any(d not in Y['days'] for d in pend) or any(not (isinstance(v, str) and v <= NOW) for v in pend.values()): die(f + ': pending days must be open days of this file, first written before now (audit H1)')
        pv = prev_of(f)
        if pv and Y.get('hlOneSide') and not pv.get('hlOneSide'):  # v108: the one-time halving of Hyperliquid's two-sided OI is the only change allowed
            sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import lev_hist; pv = lev_hist.hl_one_side(json.loads(json.dumps(pv)), True)
        if pv:
            for d in pv.get('final', {}):
                if d in pv.get('days', {}) and pv['days'][d] != Y['days'].get(d): die(f'{f} {d}: a closed day changed')
    rp = os.path.join(D, 'recent.json')
    if os.path.exists(rp):
        cap(rp, 150); Rj = json.load(open(rp))
        if Rj.get('unit') != 'kUSD' or not isinstance(Rj.get('hours'), dict): die('lev recent: unit / hours')
        hs = list(Rj['hours'])
        if hs != sorted(hs) or any(not re.match(r'^\d{4}-\d{2}-\d{2}T\d{2}$', h) or h > NOW[:13] for h in hs): die('lev recent: hour keys must be sorted UTC hours, none in the future')
        for h, row in Rj['hours'].items():
            for s_, v in row.items():
                if not isinstance(v, list) or len(v) != 2 or not all(x is None or (num(x) and x > 0) for x in v): die(f'lev recent {h} {s_}: [okx, hyperliquid] kUSD')
    print('OK lev', nd, 'days'); sys.exit(0)
if k == 'health':  # Market Health (docs/market-health-p6.md): health.json schema/ranges, history append-only, categories cache
    import os, re, subprocess
    R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    opt = lambda n, d=None: sys.argv[sys.argv.index(n) + 1] if n in sys.argv else d
    D = opt('--dir', R); base = opt('--base', 'HEAD')
    NOW = opt('--now') or dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    num = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)
    pct = lambda v: v is None or (num(v) and 0 <= v <= 100)
    SB, LB = {'Strong', 'Healthy', 'Mixed', 'Weak'}, {'Low', 'Normal', 'Elevated', 'High', 'Extreme'}
    hp = os.path.join(D, 'health.json')
    if not os.path.exists(hp): print('OK health (no health.json yet)'); sys.exit(0)
    if os.path.getsize(hp) > 200 * 1024: die('health.json over 200 KB')
    h = json.load(open(hp)); o = h.get('official') or {}; lv = h.get('leverage') or {}
    if h.get('v') != 1 or not isinstance(h.get('formula'), str) or not re.match(r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$', str(h.get('updated'))) or h['updated'] > NOW: die('health: v / formula / updated (or in the future)')
    if not re.match(r'^\d{4}-\d{2}-\d{2}$', str(o.get('day'))) or o['day'] >= NOW[:10]: die('health: official.day must be a closed UTC day')
    ids = [c.get('id') for c in o.get('coins', [])]
    if len(ids) != len(set(ids)) or o.get('n') != len(ids) or len(ids) > 100: die('health: official coins unique, n = count, at most 100')
    if not pct(o.get('score')) or (o.get('score') is not None and (o.get('missing') or o['n'] < 90 or o.get('band') not in SB)): die('health: a spot score needs no missing parts, >= 90 coins and a band')
    if o.get('score') is None and o.get('band') is not None: die('health: band without a score')
    for c_, v in (o.get('comp') or {}).items():
        if v is not None and not pct(v.get('v')): die(f'health: spot component {c_} out of 0-100')
    if not pct(lv.get('score')) or (lv.get('score') is None) != (lv.get('band') is None) or (lv.get('band') is not None and lv['band'] not in LB): die('health: leverage score / band')
    for c_, v in (lv.get('comp') or {}).items():
        if v is not None and not pct(v.get('v')): die(f'health: leverage component {c_} out of 0-100')
    cids = [c.get('id') for c in h.get('coins', [])]
    if cids != ids: die('health: intraday coins must be the official universe, same order (each coin once)')
    for c in h['coins']:
        if not all(c.get(f) is None or num(c[f]) for f in ('p', 'mc', 'v', 'c1h', 'c24', 'c7', 'c30')): die('health: coin numbers ' + str(c.get('id')))
        if c.get('img') is not None and not re.match(r'^https://(coin-images|assets)\.coingecko\.com/', str(c['img'])): die('health: coin logo must be a CoinGecko image URL ' + str(c.get('id')))
    ip = os.path.join(D, 'data/health/history.json'); nr = 0
    if os.path.exists(ip):
        if os.path.getsize(ip) > 2 * 1024 * 1024: die('history.json over 2 MB')  # shortcut: one file, ~0.6 MB/year; split by year before it nears the cap
        H = json.load(open(ip)); rows = H.get('rows')
        if H.get('v') != 1 or not isinstance(rows, list): die('history: v / rows')
        ds = [r.get('d') for r in rows]
        if ds != sorted(set(ds)) or any(not re.match(r'^\d{4}-\d{2}-\d{2}$', str(x)) or x >= NOW[:10] for x in ds): die('history: days unique, ascending, closed')
        for r in rows:
            if not isinstance(r.get('f'), str) or not pct(r.get('spot')) or not pct(r.get('lev')) or not isinstance(r.get('uni'), list) or len(r['uni']) != r.get('n') or len(set(r['uni'])) != len(r['uni']): die('history ' + str(r.get('d')) + ': formula / scores / universe list')
        try: prev = json.loads(subprocess.run(['git', 'show', f'{base}:data/health/history.json'], cwd=D, capture_output=True, check=True).stdout)
        except Exception: prev = None
        if prev and rows[:len(prev.get('rows', []))] != prev.get('rows', []): die('history: append-only, an earlier row changed or was removed')
        nr = len(rows)
    cp = os.path.join(D, 'data/health/categories.json')
    if os.path.exists(cp):
        C = json.load(open(cp))
        if not re.match(r'^\d{4}-\d{2}-\d{2}$', str(C.get('fetched'))) or not isinstance(C.get('mem'), dict) or not all(isinstance(v, list) for v in C['mem'].values()): die('categories: fetched / mem')
    print('OK health', o['day'], 'n', o['n'], 'spot', o.get('score'), 'lev', lv.get('score'), 'history rows', nr); sys.exit(0)
if k == 'pulse':  # Business Pulse (Phase 5, docs/business-pulse-p5.md): schema, size cap, closed days never change, cards = stored history
    import os, re, subprocess
    R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(R, 'scripts')); import pulse as PU
    opt = lambda n, d=None: sys.argv[sys.argv.index(n) + 1] if n in sys.argv else d
    F = opt('--file', os.path.join(R, 'data/pulse.json')); base = opt('--base', 'HEAD'); prev_file = opt('--prev')
    NOW = opt('--now') or dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    num = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)
    if not os.path.exists(F): print('OK pulse (no data/pulse.json yet)'); sys.exit(0)
    z = os.path.getsize(F)
    if z > 150 * 1024: die(f'pulse: {z / 1024:.1f} KB is over the 150 KB cap')
    P = json.load(open(F))
    if P.get('schema') != 1 or P.get('keep') != PU.KEEP or not isinstance(P.get('days'), dict) or not isinstance(P.get('cards'), dict): die('pulse: schema / keep / days / cards')
    if not (isinstance(P.get('updated'), str) and P['updated'] <= NOW): die('pulse: updated missing or in the future')
    signed = {'btc.exnet', 'eth.exnet', 'eth.l2net'}; pcts = {'sol.stake', 'near.stake', 'pendle.lock'}
    known = set(PU.DAILY) | {k_ for v in PU.PROTO.values() for k_ in v if k_} | {s_ + '.mcap' for s_ in PU.CGIDS} | {'HYPE.px', 'HYPE.circ', 'mon.unlock', 'near.active'} | signed | pcts
    first = PU.add_days(P['updated'][:10], -PU.KEEP)
    for d_, row in P['days'].items():
        if not re.match(r'^\d{4}-\d{2}-\d{2}$', d_) or d_ > P['updated'][:10] or d_ < first: die(f'pulse {d_}: day key outside the kept window (or in the future)')
        for k_, v in row.items():
            if k_ not in known: die(f'pulse {d_}: unknown key {k_}')
            if not num(v) or (k_ not in signed and v < 0) or (k_ in pcts and v > 100): die(f'pulse {d_} {k_}: value {v!r} out of range')
    fin, pend = P.get('final', {}), P.get('pending', {})
    if any(d_ >= P['updated'][:10] or d_ not in P['days'] for d_ in fin): die('pulse: a final day must be a closed day of the file')
    if any(d_ in fin or d_ not in P['days'] or not (isinstance(v, str) and v <= NOW) for d_, v in pend.items()): die('pulse: pending days must be open days, first written before now')
    # cards must be exactly what the stored history gives (no number from anywhere else)
    pos = None
    try: pos = json.load(open(os.path.join(R, 'positioning.json')))
    except Exception: pass
    mon_ev = next((x.get('event') for x in P['cards'].get('MON', []) if x.get('key') == 'mon.unlock'), None)
    want = PU.cards(P['days'], {'pos': pos, 'mon_ev': mon_ev})
    for s_, lines in P['cards'].items():
        if len(lines) > 3: die(f'pulse {s_}: more than 3 numbers')
        w = {x['key']: x for x in want.get(s_, [])}
        for x in lines:
            if x.get('kind') not in ('pct', 'pp', 'abs') or not num(x.get('v')) or x.get('day') not in P['days'] or not (x.get('chg') is None or num(x['chg'])): die(f'pulse {s_} {x.get("key")}: line fields')
            if not x.get('src') or not all(isinstance(q, dict) and q.get('label') and str(q.get('url', '')).startswith('https://') for q in x['src']): die(f'pulse {s_} {x.get("key")}: every number needs a source link')
            y = w.get(x['key'])
            if not y or y['v'] != x['v'] or y['chg'] != x['chg'] or y['day'] != x['day']: die(f'pulse {s_} {x.get("key")}: card value differs from the stored history')
        if set(w) != {x['key'] for x in lines}: die(f'pulse {s_}: a number the history supports is missing, or one it does not support is shown')
    # a closed (final) day never changes; days that left the kept window may be dropped
    pv = None
    if prev_file: pv = json.load(open(prev_file)) if os.path.exists(prev_file) else None
    else:
        try: pv = json.loads(subprocess.run(['git', 'show', f'{base}:./{os.path.basename(F)}'], cwd=os.path.dirname(F), capture_output=True, check=True).stdout)
        except Exception: pv = None
    if pv:
        for d_ in pv.get('final', {}):
            if d_ >= first and pv['days'].get(d_) != P['days'].get(d_): die(f'pulse {d_}: a closed day changed')
            if d_ >= first and not fin.get(d_): die(f'pulse {d_}: a final day lost its final mark')
    print('OK pulse', len(P['days']), 'days', len(fin), 'final', sum(len(v) for v in P['cards'].values()), 'numbers'); sys.exit(0)
if k == 'sm':  # Smart Money v2 (docs/architect-proof-layer.md §3): data/sm/ schema, size caps, frozen panel, no flow before selection
    import os, re, subprocess
    R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    opt = lambda n, d=None: sys.argv[sys.argv.index(n) + 1] if n in sys.argv else d
    D = opt('--dir', os.path.join(R, 'data/sm')); SMJ = opt('--smart', os.path.join(R, 'smart_money.json')); base = opt('--base', 'HEAD'); prev_dir = opt('--prev-dir')
    NOW = opt('--now'); NOW = NOW or dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    TS = re.compile(r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$'); isT = lambda v: isinstance(v, str) and bool(TS.match(v))
    num = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)
    def cap(p, kb):
        z = os.path.getsize(p)
        if z > kb * 1024: die(f'{p}: {z / 1024:.1f} KB is over the {kb} KB cap')
    def prev_of(name):
        if prev_dir:
            q = os.path.join(prev_dir, name); return json.load(open(q)) if os.path.exists(q) else None
        try: return json.loads(subprocess.run(['git', 'show', f'{base}:./{name}'], cwd=D, capture_output=True, check=True).stdout)
        except Exception: return None
    if not os.path.isdir(D): print('OK sm (no data/sm yet)'); sys.exit(0)
    pp = os.path.join(D, 'panel.json'); P = None
    if os.path.exists(pp):
        cap(pp, 60); P = json.load(open(pp))
        if not isT(P.get('selected')) or not isT(P.get('week')) or not isinstance(P.get('wallets'), list) or not isinstance(P.get('rule'), str): die('panel: selected / week / rule / wallets')
        if not (P['week'] <= P['selected'] < (dt.datetime.fromisoformat(P['week'][:-1]) + dt.timedelta(days=7)).strftime('%Y-%m-%dT%H:%M:%SZ')): die('panel: selected must fall in its week')
        if dt.datetime.fromisoformat(P['week'][:-1]).weekday() != 0 or not P['week'].endswith('T00:00:00Z'): die('panel: week must be a Monday 00:00 UTC')
        if P['selected'] > NOW: die('panel: selected is in the future')
        if not 1 <= len(P['wallets']) <= P.get('params', {}).get('n', 300): die('panel: wallet count')
        A = [w.get('a') for w in P['wallets']]
        if len(set(A)) != len(A) or not all(isinstance(a, str) and re.match(r'^0x[0-9a-fA-F]{40}$', a) for a in A): die('panel: wallet addresses missing, malformed or duplicated')
        pv = prev_of('panel.json')
        if pv and pv.get('selected') != P['selected']:
            if P['week'] <= pv.get('week', ''): die('panel: reselected inside the same week (the panel is frozen until the next Monday 00:00 UTC)')
        elif pv and pv.get('wallets') != P['wallets']: die('panel: members changed without a new selection (frozen between selections)')
    sels = {P['selected']} if P else set()
    import importlib.util as _iu  # audit L5: data/sm/panels-YYYY.json, append-only, rebuilds to panel.json for the current selection
    _sp = _iu.spec_from_file_location('sm_lib', os.path.join(R, 'scripts', 'sm_lib.py')); SL = _iu.module_from_spec(_sp); _sp.loader.exec_module(SL)
    for f in sorted(x for x in os.listdir(D) if re.match(r'^panels-\d{4}\.json$', x)):
        p = os.path.join(D, f); cap(p, 400); Hj = json.load(open(p))
        if Hj.get('year') != int(f[7:11]) or not isinstance(Hj.get('weeks'), list): die(f + ': year / weeks')
        for i, w in enumerate(Hj['weeks']):
            if not isT(w.get('week')) or not isT(w.get('selected')) or w['week'][:4] != f[7:11] or (i and w['selected'] <= Hj['weeks'][i - 1]['selected']): die(f + f' week {i}: week / selected (increasing)')
            if ('full' in w) != (i == 0): die(f + f' week {i}: only the first week stores the full list')
        ms = SL.panels_members(Hj)
        if any(len(m) != w['n'] for (_, _, m), w in zip(ms, Hj['weeks'])): die(f + ': member count does not match n')
        if P and ms and ms[-1][1] == P['selected'] and ms[-1][2] != {w['a'] for w in P['wallets']}: die(f + ': the latest week does not match panel.json')
        pv = prev_of(f)
        if pv and pv.get('weeks') != Hj['weeks'][:len(pv.get('weeks', []))]: die(f + ': an earlier week changed (append-only)')
    rp = os.path.join(D, 'recent.json')
    if os.path.exists(rp):
        cap(rp, 200); Rj = json.load(open(rp))
        if Rj.get('v') not in (1, 2) or Rj.get('unit') != 'kUSD' or not isinstance(Rj.get('runs'), list) or (Rj['v'] == 2 and Rj.get('flowUnit') != 'USD'): die('recent: v / unit / flowUnit / runs')
        last = ''
        for r in Rj['runs']:
            w = 'recent ' + str(r.get('t'))
            if not isT(r.get('t')) or r['t'] <= last: die(w + ': t must be ISO UTC and increasing')
            last = r['t']
            if r['t'] > NOW: die(w + ': t is in the future')
            if not isT(r.get('panel')) or r['panel'] > r['t']: die(w + ': snapshot before its panel selection')
            if r.get('t0') is not None and (not isT(r['t0']) or r['t0'] >= r['t'] or r['t0'] < r['panel']): die(w + ': flow interval must start after the panel selection and before t')
            if r.get('t0') is None and any(v[5] is not None for v in r.get('c', {}).values()): die(w + ': flow without a previous snapshot')
            for c, v in r.get('c', {}).items():
                if not isinstance(v, list) or len(v) != 6 or not all(num(x) for x in v[:5]): die(w + f' {c}: row must be [nL, nS, vL, vS, mark, flow]')
                if v[5] is not None and (not isinstance(v[5], list) or len(v[5]) != len(Rj.get('flowCols', [])) or not all(num(x) for x in v[5])): die(w + f' {c}: flow row')
    for f in sorted(x for x in os.listdir(D) if re.match(r'^daily-\d{4}\.json$', x)):
        p = os.path.join(D, f); cap(p, 300); Dj = json.load(open(p))
        if Dj.get('year') != int(f[6:10]) or Dj.get('unit') != 'kUSD' or not isinstance(Dj.get('days'), dict): die(f + ': year / unit / days')
        for day, x in Dj['days'].items():
            w = f + ' ' + day
            if not re.match(r'^\d{4}-\d{2}-\d{2}$', day) or day[:4] != f[6:10]: die(w + ': day key')
            if not all(isT(x.get(k)) for k in ('panel', 'first', 'last')) or not (x['panel'] <= x['first'] <= x['last']) or x['first'][:10] != day or x['last'][:10] != day: die(w + ': panel <= first <= last, all in that day')
            if x['last'] > NOW: die(w + ': last is in the future')
            if x.get('flowFrom') is not None and (not isT(x['flowFrom']) or x['flowFrom'] < x['panel']): die(w + ': flow measured before the panel selection')
            if not num(x.get('runs')) or not num(x.get('flowRuns')) or x['flowRuns'] > x['runs']: die(w + ': runs / flowRuns')
            for c, v in x.get('c', {}).items():
                if not isinstance(v, list) or len(v) != 7 or not all(num(y) for y in v): die(w + f' {c}: row must be [nL, nS, vL, vS, mark, dL, dS]')
        pv = prev_of(f)
        if pv:  # closed days are history: a day before the newest previous day must not change
            done = sorted(pv.get('days', {}))[:-1]
            for day in done:
                if pv['days'][day] != Dj['days'].get(day): die(f'{f} {day}: a closed day changed')
    if os.path.exists(SMJ):
        cap(SMJ, 700); S_ = json.load(open(SMJ)); pc = S_.get('cohorts', {}).get('panel')
        if pc:
            u = pc.get('universe', {})
            if not isT(u.get('selected')) or not num(u.get('wallets')) or not num(u.get('members')) or u['wallets'] > u['members']: die('smart_money panel: selected / wallets <= members')
            if P and u['selected'] != P['selected']: die('smart_money panel: selection differs from data/sm/panel.json')
            fl = S_.get('flows') or {}
            for h in ('h24', 'd7'):
                x = fl.get(h)
                if x and (not isT(x.get('from')) or x['from'] < u['selected'] or x['to'] > S_['updated']): die(f'smart_money flows {h}: measured before the panel selection or after the snapshot')
                if x and 'gaps' in x and (not isinstance(x['gaps'], int) or isinstance(x['gaps'], bool) or x['gaps'] < 0): die(f'smart_money flows {h}: gaps must be a whole number >= 0 (audit M1)')
            for c, x in pc.get('coins', {}).items():
                lq = x.get('liq')
                if lq and any(not (num(b.get('lo')) and num(b.get('hi')) and b['lo'] < b['hi'] and num(b.get('long')) and num(b.get('short'))) for b in lq.get('bins', [])): die(f'smart_money panel {c}: liq bins')
    print('OK sm', 'panel' if P else 'no panel', os.path.basename(SMJ), f'{os.path.getsize(SMJ) / 1024:.0f} KB' if os.path.exists(SMJ) else ''); sys.exit(0)
if k == 'liqhist':  # v99 hourly market-quality history (scripts/build_liq_hist.mjs): fresh, sorted, numbers in range, slip grows with size
    import os, math
    num = lambda x: isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)
    P_ = 'data/premium.json'; d = json.load(open(P_)); fresh(d, 3)
    if os.path.getsize(P_) > 500 * 1024: die('premium: over 500 KB')
    R = d['rows']; ts = [r['t'] for r in R]
    if ts != sorted(set(ts)) or not R: die('premium: rows not sorted / duplicated / empty')
    for r in R[-3:]:
        for c, x in r['c'].items():
            if not (isinstance(x, list) and len(x) == 4 and all(v is None or (num(v) and -30 < v < 30) for v in x)): die(f'premium {c}: bad row {x}')
    if 'BTC' not in R[-1]['c'] or R[-1]['c']['BTC'][0] is None: die('premium: no BTC Coinbase premium this hour')
    ok = 0
    for f in sorted(os.listdir('data/liqhist')):
        F = 'data/liqhist/' + f; h = json.load(open(F))
        if os.path.getsize(F) > 400 * 1024: die(f'{F}: over 400 KB')
        rows = h['rows']; ts = [r['t'] for r in rows]
        if ts != sorted(set(ts)): die(f'{F}: rows not sorted / duplicated')
        if not rows: continue
        for n, x in rows[-1]['v'].items():
            if not (isinstance(x, list) and len(x) == 6): die(f'{F} {n}: bad row {x}')
            sp, a, b, c, dep, ax = x
            if not (num(sp) and 0 <= sp < 1000): die(f'{F} {n}: spread {sp}')
            if not all(v is None or (num(v) and 0 <= v < 2000) for v in (a, b, c)): die(f'{F} {n}: slip {x}')
            if ax == 0 and None not in (a, b, c) and not (a <= b + 0.01 <= c + 0.02): die(f'{F} {n}: slip falls with size {x}')
            if dep is not None and not (num(dep) and dep >= 0): die(f'{F} {n}: depth {dep}')
        if f == 'BTC.json' and len(rows[-1]['v']) < 3: die('liqhist BTC: fewer than 3 venues this hour')
        ok += 1
    if ok < 3: die('liqhist: fewer than 3 coins')
    print('OK liqhist', d['updated'], 'coins', ok, 'premium rows', len(R)); sys.exit(0)
if k in ('hlliq', 'ltliq'):  # v65 Hyperliquid (scripts/build_hl_liq.py) / v101 Lighter (scripts/build_lt_liq.py) on-chain liquidation map: fresh, enough accounts, bins inside the range, real numbers only
    import os
    P_, K_ = f'data/{k}.json', k
    MINASK, MINREAD, MINC = (1000, 0.9, 20) if k == 'hlliq' else (300, 0.8, 10)
    if os.path.getsize(P_) > 600 * 1024: die(f'{K_}: over 600 KB')
    d = json.load(open(P_)); fresh(d, float(sys.argv[2]) if len(sys.argv) > 2 else 3)
    num = lambda x: isinstance(x, (int, float)) and not isinstance(x, bool) and x == x
    a = d.get('accounts') or {}
    if not (num(a.get('read')) and num(a.get('asked')) and a['asked'] >= MINASK and a['read'] >= MINREAD * a['asked']): die(f'{K_}: too few accounts read {a}')
    st, rg = d.get('step'), d.get('range')
    if not (num(st) and num(rg) and 0 < st <= 2 and 5 <= rg <= 50): die(f'{K_}: bad step / range')
    C = d.get('coins') or {}
    if len(C) < MINC or 'BTC' not in C or 'ETH' not in C: die(f'{K_}: only {len(C)} coins')
    lo, hi = -int(rg / st), int(rg / st)
    for c, x in C.items():
        if not (num(x.get('mark')) and x['mark'] > 0 and num(x.get('n')) and x['n'] > 0 and num(x.get('long')) and num(x.get('short')) and x['long'] >= 0 and x['short'] >= 0): die(f'{K_} {c}: bad totals')
        if x.get('cov') is not None and not (num(x['cov']) and 0 <= x['cov'] <= 101): die(f'{K_} {c}: coverage {x.get("cov")} outside 0-100 %')
        for sd in ('L', 'S'):
            prev = None
            for b in x.get(sd) or []:
                if not (isinstance(b, list) and len(b) == 2 and isinstance(b[0], int) and lo <= b[0] < hi and num(b[1]) and b[1] > 0): die(f'{K_} {c} {sd}: bad bin {b}')
                if prev is not None and b[0] <= prev: die(f'{K_} {c} {sd}: bins out of order')
                prev = b[0]
        if x.get('hot') is not None:  # v93 live layer: hot positions point at real addresses and real bins, and are part of the totals
            AD = d.get('addrs') or []
            if not all(isinstance(h, list) and len(h) == 4 and isinstance(h[0], int) and 0 <= h[0] < len(AD) and h[1] in (0, 1) and num(h[2]) and h[2] > 0 and (h[3] is None or (isinstance(h[3], int) and lo <= h[3] < hi)) for h in x['hot']): die(f'{K_} {c}: bad hot row')
            if sum(h[2] for h in x['hot']) > x['long'] + x['short'] + len(x['hot']): die(f'{K_} {c}: hot positions exceed the totals')
        binned = sum(v for _, v in (x.get('L') or []) + (x.get('S') or [])) + sum(x['noLiq'][s] + x['outside'][s] for s in ('long', 'short'))
        if abs(binned - x['long'] - x['short']) > 2 + 1e-6 * (x['long'] + x['short']) + len(x.get('L') or []) + len(x.get('S') or []): die(f'{K_} {c}: bins + noLiq + outside != long + short')
    print('OK', K_, d['updated'], 'accounts', a['read'], 'of', a['asked'], 'coins', len(C), f"BTC cov {C['BTC'].get('cov')}%", f'{os.path.getsize(P_) / 1024:.0f} KB'); sys.exit(0)
if k == 'telegram':  # v114 Telegram channel previews (scripts/build_telegram.py): fresh, real t.me links, at least half the channels read
    import os, re
    d = json.load(open('data/telegram.json', encoding='utf-8')); fresh(d, 2)
    ch = {c['h']: c for c in d['channels']}; ok = [h for h, c in ch.items() if c['ok']]
    if len(ok) * 2 < len(ch): die(f'only {len(ok)} of {len(ch)} channels read')
    seen = set()
    for p in d['posts']:
        if p['ch'] not in ch or p['tier'] != ch[p['ch']]['tier']: die(f"post from unknown channel {p['ch']}")
        if p['u'] != f"https://t.me/{p['ch']}/{p['id']}" or (p['ch'], p['id']) in seen: die(f"bad or duplicate post link {p['u']}")
        if not re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ', p['at']) or p['at'] > d['updated']: die(f"bad time {p['at']} on {p['u']}")
        if not all(isinstance(u, str) and u.startswith(('http://', 'https://')) for u in p['links']): die(f"bad link on {p['u']}")
        seen.add((p['ch'], p['id']))
    if os.path.getsize('data/telegram.json') > 600_000: die('telegram.json over 600 KB')
    print('OK telegram', d['updated'], f"{len(ok)}/{len(ch)} channels", len(d['posts']), 'posts'); sys.exit(0)
d = json.load(open({'screener': 'screener.json', 'news': 'news.json', 'onchain': 'onchain.json', 'flows': 'flows.json', 'smart': 'smart_money.json'}[k]))
fresh(d, float(sys.argv[2]) if len(sys.argv) > 2 else 3)
if k == 'screener':
    c = d['coins']; n = sum(1 for x in c if x.get('rsi') is not None)
    print(f'coins={len(c)} with_candles={n}')
    if len(c) < 190: die('fewer than 190 coins')
    if n < 120: die('fewer than 120 coins with exchange candles (exchange API blocked?)')
    btc = next((x for x in c if x.get('s') == 'BTC' or x.get('sym') == 'BTC' or x.get('symbol') == 'BTC'), None)
    if btc and btc.get('rsi') is None: die('BTC has no candles')
elif k == 'news':
    t = d['tokens']; tot = sum(len(v) if isinstance(v, list) else len(v.get('items', [])) for v in t.values())
    print(f'tokens={len(t)} items={tot}')
    if len(t) < 5 or tot < 25: die('too few news items')
elif k == 'onchain':
    print(f"chains={len(d['chains'])} days={len(d['days'])}")
    if len(d['chains']) != 15: die('expected 15 chains')
    if len(d['days']) < 300: die('history too short')
elif k == 'flows':
    print(f"chains={len(d['chains'])}", {s: {w: round(v.get(w, 0) / 1e6, 1) if isinstance(v.get(w, 0), (int, float)) else v.get(w) for w in ('1d', '7d', '30d')} for s, v in d['totals'].items()})
    if len(d['chains']) != 15: die('expected 15 chains')
    live = [s for s, v in d['totals'].items() if isinstance(v.get('7d'), (int, float)) and v['7d'] > 0]
    if len(live) < 3: die('fewer than 3 bridge sources returned data: ' + str(live))
elif k == 'smart':
    print(f"wallets={d['universe']['wallets']} coins={len(d['coins'])}")
    if d['universe']['wallets'] < 200: die('too few wallets')
    if 'BTC' not in d['coins'] or d['coins']['BTC']['traders'] < 20: die('BTC aggregate missing/too small')
    for ck in ('profit', 'size'):
        c = d.get('cohorts', {}).get(ck)
        if not c or c['universe']['wallets'] < 200 or 'BTC' not in c['coins']: die('cohort missing/too small: ' + ck)
print('OK', k)

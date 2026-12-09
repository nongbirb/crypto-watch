#!/usr/bin/env python3
"""v97 On-chain liquidation heatmap history: data/hlh/<COIN>.json, one file per coin, the last 7 days of hourly snapshots of
data/hlliq.json (scripts/build_hl_liq.py). Each snapshot keeps the time, the mark and the long / short bins as [i, usd] with i in
`step` % from that mark (the same bins as hlliq.json), usd rounded to 3 significant figures, bins under $1,000 left out.
One snapshot per hour: a later run in the same hour replaces it. Files of coins with no snapshot in 7 days are removed.

Usage:
  python3 scripts/build_hl_hist.py              # append data/hlliq.json (run by .github/workflows/hl_liq.yml after the build)
  python3 scripts/build_hl_hist.py --backfill   # rebuild from every version of data/hlliq.json in git over the last 7 days
"""
import json, os, re, subprocess, sys, time
from datetime import datetime

OUT = 'data/hlh'
KEEP_MS = 7 * 24 * 3600 * 1000 + 2 * 3600 * 1000
MIN_USD = 1000
H = 3600 * 1000


def fname(coin):
    return re.sub(r'[^A-Za-z0-9_-]', '_', coin)  # liqheat.js uses the same mapping


def r3(v):
    v = float(f'{v:.3g}')
    return int(v) if v >= 100 else v


def ms(iso):
    return int(datetime.fromisoformat(iso.replace('Z', '+00:00')).timestamp() * 1000)


def bins(a):
    return [[int(i), r3(v)] for i, v in (a or []) if v and v >= MIN_USD]


def load(coin, step):
    p = os.path.join(OUT, fname(coin) + '.json')
    try:
        h = json.load(open(p))
        if h.get('step') == step and h.get('coin') == coin:
            return h
    except (OSError, ValueError):
        pass
    return {'coin': coin, 'step': step, 't': [], 'm': [], 'L': [], 'S': []}


def add(hist, src):
    """add one hlliq.json snapshot to the per-coin histories in `hist` (coin -> dict)"""
    t, step = ms(src['updated']), src['step']
    for coin, c in src['coins'].items():
        h = hist.get(coin) or load(coin, step)
        if h['step'] != step:
            h = {'coin': coin, 'step': step, 't': [], 'm': [], 'L': [], 'S': []}
        if h['t'] and t <= h['t'][-1]:
            hist[coin] = h
            continue
        if h['t'] and t // H == h['t'][-1] // H:  # same hour: keep the later one
            for k in ('t', 'm', 'L', 'S'):
                h[k].pop()
        h['t'].append(t); h['m'].append(c['mark']); h['L'].append(bins(c.get('L'))); h['S'].append(bins(c.get('S')))
        hist[coin] = h


def trim_write(hist, now):
    os.makedirs(OUT, exist_ok=True)
    kept = set()
    for coin, h in hist.items():
        k = [i for i, t in enumerate(h['t']) if t >= now - KEEP_MS]
        if not k:
            continue
        for key in ('t', 'm', 'L', 'S'):
            h[key] = [h[key][i] for i in k]
        p = os.path.join(OUT, fname(coin) + '.json')
        with open(p, 'w') as f:
            json.dump(h, f, separators=(',', ':'))
        kept.add(os.path.basename(p))
    for f in os.listdir(OUT):  # coins that left the file: removed once their last snapshot is older than 7 days
        if f.endswith('.json') and f not in kept:
            try:
                h = json.load(open(os.path.join(OUT, f)))
                if not h.get('t') or h['t'][-1] < now - KEEP_MS:
                    os.remove(os.path.join(OUT, f))
            except (OSError, ValueError):
                os.remove(os.path.join(OUT, f))
    return kept


def main():
    hist = {}
    if '--backfill' in sys.argv:
        shas = subprocess.run(['git', 'log', '--format=%H', '--since=8.days', '--reverse', '--', 'data/hlliq.json'], capture_output=True, text=True, check=True).stdout.split()
        n = 0
        for s in shas:
            try:
                src = json.loads(subprocess.run(['git', 'show', f'{s}:data/hlliq.json'], capture_output=True, text=True, check=True).stdout)
            except (subprocess.CalledProcessError, ValueError):
                continue
            if 'step' not in src or 'coins' not in src:
                continue
            add(hist, src); n += 1
        print(f'backfill: {n} versions from git')
    add(hist, json.load(open('data/hlliq.json')))
    now = int(time.time() * 1000)
    kept = trim_write(hist, now)
    btc = hist.get('BTC')
    size = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print(f'hlh: {len(kept)} coins, {size // 1024} KB, BTC {len(btc["t"]) if btc else 0} snapshots')


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""v101 Lighter on-chain liquidation map: every open perp position of the largest known Lighter accounts, binned at the
liquidation price Lighter itself reports for that position, per coin. Keyless public API only. Same file shape as
data/hlliq.json (scripts/build_hl_liq.py aggregate), so the app can add it to the Hyperliquid map.

Finding accounts: Lighter has no public list of accounts by size (its leaderboard masks addresses). Every trade, though, names
both accounts and each one's position size before the trade. Each run pages back through the last hour of trades of the
largest markets, remembers every account seen with the biggest position it showed (data/lt/cands.json, pruned after
21 days unseen), and also what each account held at its last read. The LT_N largest candidates are then read in full
(/account: every position with its liquidation price). An account that never trades is only found once it does, so
coverage (tracked notional / 2 x open interest) is reported per coin and shown in the app.

Rate limit: ~200 requests a minute answered without a 429 in a burst test (Dec 14 2026), but GitHub's runners got 72 429s at 150 a
minute on the first run (shared IPs); this job paces at LT_RPM (110).
Exit 1 (file left unchanged) when fewer than MIN_OK of the asked accounts could be read."""
import concurrent.futures as cf, datetime as dt, json, os, sys, threading, time, urllib.request, urllib.error
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_hl_liq import aggregate, STEP, RANGE

API = 'https://mainnet.zklighter.elliot.ai/api/v1'
N = int(os.environ.get('LT_N', 1500)); RPM = int(os.environ.get('LT_RPM', 110)); THREADS = 3
SCAN_MARKETS = int(os.environ.get('LT_SCAN_MARKETS', 40)); SCAN_SECS = int(os.environ.get('LT_SCAN_SECS', 360)); MAX_PAGES = 250
MIN_OK = 0.8; KEEP_DAYS = 21; MAX_CANDS = 20000
OUT = os.environ.get('LT_OUT', 'data/ltliq.json'); CANDS = os.environ.get('LT_CANDS', 'data/lt/cands.json')
UA = {'user-agent': 'crypto-watch-data/1.0'}

class Pace:
    def __init__(s, per_min): s.gap = 60 / per_min; s.next = time.monotonic(); s.lock = threading.Lock(); s.n = 0
    def take(s):
        with s.lock:
            now = time.monotonic(); t = max(now, s.next); s.next = t + s.gap; s.n += 1
        if t > now: time.sleep(t - now)
P = Pace(RPM); N429 = [0]

def get(path, tries=5):
    for i in range(tries):
        P.take()
        try:
            with urllib.request.urlopen(urllib.request.Request(API + path, headers=UA), timeout=40) as r: return json.load(r)
        except Exception as e:
            is429 = isinstance(e, urllib.error.HTTPError) and e.code == 429
            if is429: N429[0] += 1
            if isinstance(e, urllib.error.HTTPError) and e.code in (400, 404): return None
            if i == tries - 1: raise
            time.sleep(2 * (i + 1) + (20 * (i + 1) if is429 else 0))

def f(x):
    try: v = float(x); return v if v == v else None
    except (TypeError, ValueError): return None
def iso(t): return t.strftime('%Y-%m-%dT%H:%M:%SZ')

def markets():
    """active perps -> {symbol: (market_id, mark, one-side open interest in coins)}"""
    d = get('/orderBookDetails') or {}
    out = {}
    for x in d.get('order_book_details') or []:
        if x.get('market_type') != 'perp' or x.get('status', 'active') != 'active': continue
        m = f(x.get('mark_price'))
        if m and m > 0: out[x['symbol']] = (int(x['market_id']), m, f(x.get('open_interest')) or 0.0)
    return out

def scan(mk, since_ms, C, now_s):
    """page back through recent trades of the largest markets; C[account] = [last seen (s), biggest notional seen, held at last read]"""
    t0 = time.monotonic(); pages = trades = 0
    for sym, (mid, m, oi) in sorted(mk.items(), key=lambda kv: -kv[1][2] * kv[1][1])[:SCAN_MARKETS]:
        cur, n = '', 0
        while n < MAX_PAGES and time.monotonic() - t0 < SCAN_SECS:
            d = get(f'/trades?market_id={mid}&sort_by=timestamp&limit=100' + (f'&cursor={cur}' if cur else '')); n += 1; pages += 1
            ts = (d or {}).get('trades') or []
            old = False
            for t in ts:
                tm = int(t.get('timestamp') or 0); tm = tm if tm > 1e12 else tm * 1000
                if tm < since_ms: old = True; break
                trades += 1; px = f(t.get('price')) or m; sz = f(t.get('size')) or 0
                mk_ask = bool(t.get('is_maker_ask'))
                maker, taker = (t.get('ask_account_id'), t.get('bid_account_id')) if mk_ask else (t.get('bid_account_id'), t.get('ask_account_id'))
                for acc, before in ((maker, t.get('maker_position_size_before')), (taker, t.get('taker_position_size_before'))):
                    if acc is None: continue
                    usd = max(abs(f(before) or 0), sz) * px  # size before the trade, or the trade itself for a new position
                    c = C.setdefault(str(acc), [now_s, 0, 0]); c[0] = now_s; c[1] = max(c[1], round(usd))
            cur = (d or {}).get('next_cursor')
            if old or not cur or not ts: break
        if time.monotonic() - t0 >= SCAN_SECS: print('  scan time budget reached at', sym); break
    print('scanned', trades, 'trades,', pages, 'pages,', int(time.monotonic() - t0), 's, candidates', len(C), flush=True)
    return trades

def positions(a):
    """account -> [(symbol, side, usd, liq or None)] for open perp positions"""
    out = []
    for p in (a or {}).get('positions') or []:
        sz = f(p.get('position')) or 0; usd = abs(f(p.get('position_value')) or 0)
        if not sz or not usd: continue
        sign = int(p.get('sign') or 0)
        if sign not in (1, -1): continue
        liq = f(p.get('liquidation_price'))
        out.append((p.get('symbol'), 'L' if sign > 0 else 'S', usd, liq if liq and liq > 0 else None))
    return out

def main():
    t0 = time.monotonic(); started = dt.datetime.now(dt.timezone.utc).replace(microsecond=0); now_s = int(time.time())
    try: K = json.load(open(CANDS))
    except Exception: K = {'v': 1, 'scanned': None, 'a': {}}
    C = K.get('a') or {}
    mk = markets()
    if len(mk) < 20: print('only', len(mk), 'Lighter markets answered: keeping the previous file'); sys.exit(1)
    since = (K.get('scanned') or now_s - 3600)
    since_ms = max(since, now_s - 2 * 3600) * 1000  # back to the last scan, at most 2 hours
    trades = scan(mk, since_ms, C, now_s)
    # prune: unseen for KEEP_DAYS and holding little at the last read
    for k in [k for k, c in C.items() if now_s - c[0] > KEEP_DAYS * 86400 and c[2] < 50_000]: del C[k]
    rank = sorted(C.items(), key=lambda kv: -max(kv[1][1], kv[1][2]))
    if len(rank) > MAX_CANDS:
        for k, _ in rank[MAX_CANDS:]: del C[k]
    ask = [k for k, _ in rank[:N]]
    print('reading', len(ask), 'of', len(C), 'candidates (smallest key $%s)' % (f'{max(rank[len(ask) - 1][1][1], rank[len(ask) - 1][1][2]):,.0f}' if ask else '-'), flush=True)
    def one(k):
        try: d = get(f'/account?by=index&value={k}')
        except Exception: return k, None
        a = ((d or {}).get('accounts') or [None])[0]
        return k, a
    pos, ok = [], 0
    with cf.ThreadPoolExecutor(THREADS) as ex:
        for i, (k, a) in enumerate(ex.map(one, ask)):
            if a is None: continue
            ok += 1; ps = positions(a); pos += ps; C[k][2] = round(sum(u for _, _, u, _ in ps))
            if (i + 1) % 300 == 0: print(f'  {i + 1}/{len(ask)} read, {int(time.monotonic() - t0)} s, 429s {N429[0]}', flush=True)
    mk2 = markets() or mk  # mark + OI read right after the positions, so the bins match the price
    snap = dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
    mark = {s: v[1] for s, v in mk2.items()}; oi = {s: v[2] * v[1] for s, v in mk2.items()}
    print('accounts ok', ok, 'failed', len(ask) - ok, 'positions', len(pos), '429s', N429[0], 'requests', P.n, 'secs', int(time.monotonic() - t0))
    K['a'] = C; K['scanned'] = now_s; K['updated'] = iso(snap)
    os.makedirs(os.path.dirname(CANDS) or '.', exist_ok=True)
    with open(CANDS, 'w') as fh: json.dump(K, fh, separators=(',', ':'))
    if not ask or ok < MIN_OK * len(ask): print(f'only {ok} of {len(ask)} accounts read: keeping the previous map'); sys.exit(1)
    out = {'updated': iso(snap), 'started': iso(started), 'source': 'Lighter public API (trades -> accounts seen, /account positions with liquidation_price, orderBookDetails)',
           'accounts': {'known': len(C), 'read': ok, 'asked': len(ask), 'minKey': round(max(rank[len(ask) - 1][1][1], rank[len(ask) - 1][1][2])), 'tradesScanned': trades},
           'step': STEP, 'range': RANGE, 'positions': len(pos), 'coins': aggregate(pos, mark, oi)}
    os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True)
    with open(OUT, 'w') as fh: json.dump(out, fh, separators=(',', ':'))
    print('wrote', OUT, os.path.getsize(OUT), 'bytes,', len(out['coins']), 'coins')

if __name__ == '__main__': main()

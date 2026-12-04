"""Delisted Binance USDT spot coins: daily candles from Binance's public data archive (data.binance.vision), for the Rotation and
volatility backtests (v85: survivorship). One run writes data/rotation-delisted.json.gz; the coins never trade again, so it is
committed once and refreshed by hand (python3 scripts/fetch_delisted.py) when Binance delists more.
Kept: USDT pairs no longer trading on Binance spot, not stablecoins / leveraged tokens / wrapped, at least 120 days of candles, and a
30-day average quote volume of at least LIQ USD on at least 60 days (it was a liquid coin for a while, not a pair nobody traded)."""
import io, json, gzip, math, re, sys, time, zipfile, urllib.request, concurrent.futures as cf
S3 = 'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision'
DL = 'https://data.binance.vision/'
LIQ = 1e6
FROM = 1577836800000      # 2020-01-01: the backtests start in 2021 and need about 120 days before
MIN_END = 1614556800000   # 2021-03-01: a coin gone before then never enters a backtest
SKIP = re.compile(r'(UP|DOWN|BULL|BEAR)USDT$|^(USDC|BUSD|TUSD|USDP|PAX|DAI|FDUSD|USTC|UST|EUR|GBP|AUD|TRY|BRL|RUB|UAH|NGN|IDRT|BIDR|BVND|WBTC|WBETH|BETH|USD1|AEUR|PAXG|XUSD|SUSD|USDS|USDSB)USDT$')
def get(u, tries=4):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={'user-agent': 'kms-capital-delisted'}), timeout=40) as r: return r.read()
        except Exception as e:
            if i == tries - 1: raise
            time.sleep(1.5 * (i + 1))
def prefixes(prefix):
    out, marker = [], ''
    while True:
        x = get(f'{S3}?delimiter=/&prefix={prefix}' + (f'&marker={marker}' if marker else '')).decode()
        out += re.findall(r'<Prefix>([^<]+)</Prefix>', x)[1:] if not out else re.findall(r'<Prefix>([^<]+)</Prefix>', x)
        keys = re.findall(r'<Key>([^<]+)</Key>', x); out += keys
        m = re.search(r'<NextMarker>([^<]+)</NextMarker>', x)
        if '<IsTruncated>true' not in x or not m: return [p for p in out if p != prefix]
        marker = m.group(1)
def main():
    trading = {s['symbol'] for s in json.loads(get('https://data-api.binance.vision/api/v3/exchangeInfo?permissions=SPOT'))['symbols'] if s['status'] == 'TRADING'}
    allp = [p.split('/')[-2] for p in prefixes('data/spot/monthly/klines/') if p.endswith('/')]
    cand = sorted(s for s in allp if s.endswith('USDT') and s not in trading and not SKIP.search(s))
    print(len(allp), 'symbols in the archive,', len(trading), 'trading,', len(cand), 'delisted USDT candidates', file=sys.stderr)
    def one(sym):
        try:
            files = [k for k in prefixes(f'data/spot/monthly/klines/{sym}/1d/') if k.endswith('.zip')]
            rows = {}
            for k in files:
                z = zipfile.ZipFile(io.BytesIO(get(DL + k)))
                for line in z.read(z.namelist()[0]).decode().splitlines():
                    f = line.split(',')
                    if not f[0].isdigit(): continue
                    t = int(f[0]); t = t // 1000 if t > 1e14 else t  # 2025+ archives are in microseconds
                    rows[t] = (float(f[1]), float(f[2]), float(f[3]), float(f[4]), float(f[7]))
            if len(rows) < 120: return sym, None, 'short'
            ts = sorted(rows); q = [rows[t][4] for t in ts]; liq = sum(1 for i in range(29, len(q)) if sum(q[i - 29:i + 1]) / 30 >= LIQ)
            if liq < 60: return sym, None, 'illiquid'
            return sym, {'t': ts, 'k': [rows[t] for t in ts]}, 'ok'
        except Exception as e: return sym, None, 'err ' + str(e)[:80]
    out, why = {}, {}
    with cf.ThreadPoolExecutor(8) as ex:
        for sym, d, w in ex.map(one, cand):
            why[w.split()[0]] = why.get(w.split()[0], 0) + 1
            if d: out[sym[:-4]] = d
    print('kept', len(out), why, file=sys.stderr)
    # compact (schema 2): start day + daily rows [close (5 significant digits), high above close (bp), low below close (bp),
    # round(20 x log10(quote volume))], null for a missing day; open = the previous close (a 24/7 market)
    comp = {}
    for s, d in out.items():
        keep = [i for i, t in enumerate(d['t']) if t >= FROM]
        if not keep or d['t'][-1] < MIN_END: continue
        ts = [d['t'][i] for i in keep]; m = {d['t'][i]: d['k'][i] for i in keep}; t0 = ts[0]; n = (ts[-1] - t0) // 86400000 + 1
        row = lambda r: [float(f'{r[3]:.5g}'), round((r[1] / r[3] - 1) * 1e4), round((1 - r[2] / r[3]) * 1e4), round(math.log10(max(r[4], 1)) * 20)]
        comp[s] = {'t0': t0, 'k': [row(m[t0 + i * 86400000]) if (t0 + i * 86400000) in m else None for i in range(n)]}
    data = {'schema': 2, 'built': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'source': 'https://data.binance.vision (spot, 1d, USDT pairs no longer trading)', 'liq': LIQ,
            'row': ['close (5 significant digits)', 'high above close, basis points', 'low below close, basis points', 'round(20 x log10(quote volume USD))'], 'note': 'open = the previous close (24/7 market)', 'coins': comp}
    with gzip.open('data/rotation-delisted.json.gz', 'wt') as f: json.dump(data, f, separators=(',', ':'))
    print('wrote', len(comp), 'coins', file=sys.stderr)
if __name__ == '__main__': main()

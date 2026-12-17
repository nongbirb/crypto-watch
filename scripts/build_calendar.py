#!/usr/bin/env python3
"""Build calendar_auto.json from free keyless official/primary sources.
Sources: Binance announcements (new listings, HODLer Airdrops), DefiLlama emissions datasets (token unlocks),
federalreserve.gov (FOMC), bls.gov (CPI / jobs / PPI). Manual events stay in calendar.json.
Each source is independent: if one fails, its last good events are kept from the previous file for up to KEEP_FAILED days.
Dates are never guessed: only dates printed by the source are used. Output times are JST."""
import json, re, html, ast, time, os, sys, urllib.request
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'calendar_auto.json')
JST, ET = ZoneInfo('Asia/Tokyo'), ZoneInfo('America/New_York')
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36'
NOW = datetime.now(timezone.utc)
TODAY = NOW.astimezone(JST).date()
KEEP_PAST, AHEAD = 7, 120  # days
KEEP_FAILED = 7  # days a failing source keeps its last good events

def get(url, t=30):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': '*/*', 'Accept-Language': 'en-US,en;q=0.9'})
    with urllib.request.urlopen(req, timeout=t) as r: return r.read().decode('utf-8', 'replace')

def et_to_jst(d, hh, mm):
    x = datetime(d.year, d.month, d.day, hh, mm, tzinfo=ET).astimezone(JST)
    return x.strftime('%Y-%m-%d'), x.strftime('%H:%M')

def in_window(ds):
    d = datetime.strptime(ds, '%Y-%m-%d').date()
    return -KEEP_PAST <= (d - TODAY).days <= AHEAD

# ---------- Binance announcements (new spot listings + HODLer Airdrops) ----------
# v116: airdrops.io now answers every automated request with a Cloudflare challenge and its RSS carries only blog posts,
# so it was dropped (we do not get around a site's bot block). Binance's own announcement API is public and keyless, and
# each article prints the exact trading start in UTC. Other airdrop dates (claims, snapshots) come from the daily routine,
# which adds them to calendar.json from official project or exchange posts (update_judgment.md).
BN_LIST = 'https://www.binance.com/bapi/composite/v1/public/cms/article/list/query?type=1&catalogId={c}&pageNo={p}&pageSize=20'
BN_ART = 'https://www.binance.com/bapi/composite/v1/public/cms/article/detail/query?articleCode={code}'
BN_PAGE = 'https://www.binance.com/en/support/announcement/detail/{code}'
BN_TITLE = (  # (pattern, kind): only real new-token events; "Will Add X on Earn/Margin", stock tokens and promos are skipped
    (re.compile(r'^Introducing (.+?) \(([A-Z0-9]{2,15})\) on Binance HODLer Airdrops', re.I), 'hodler'),
    (re.compile(r'^Binance Will List (.+?) \(([A-Z0-9]{2,15})\)', re.I), 'list'),
)

def bn_text(node, out):
    """The article body is a JSON tree of {node, tag, child, text}; collect its text in reading order."""
    if isinstance(node, dict):
        if node.get('node') == 'text' and node.get('text'): out.append(node['text'])
        for c in node.get('child') or []: bn_text(c, out)
    elif isinstance(node, list):
        for c in node: bn_text(c, out)
    return out

def binance(tokens):
    syms = {(t.get('symbol') or t.get('sym') or '').upper() for t in tokens}
    arts = []
    for c, pages in ((48, (1, 2)), (128, (1,))):
        for p in pages:
            d = json.loads(get(BN_LIST.format(c=c, p=p)))
            arts += d['data']['catalogs'][0]['articles']
    out, seen = [], set()
    for a in arts:
        if a['code'] in seen or (NOW.timestamp() * 1000 - a['releaseDate']) > 45 * 86400e3: continue
        seen.add(a['code'])
        hit = next(((m, k) for rx, k in BN_TITLE for m in [rx.search(a['title'])] if m), None)
        if not hit: continue
        (m, kind) = hit; name, sym = m.group(1).strip(), m.group(2).upper()
        body = json.loads(get(BN_ART.format(code=a['code'])))['data'].get('body') or ''
        txt = re.sub(r'\s+', ' ', ' '.join(bn_text(json.loads(body), [])) if body.startswith(('{', '[')) else html.unescape(re.sub(r'<[^>]+>', ' ', body)))
        # the trading start is the first "YYYY-MM-DD HH:MM (UTC)" after the words that announce trading; a HODLer
        # airdrop that prints no trading time falls back to the time the tokens reach users' accounts
        tm = re.search(r'(?:open trading|list\b[^.]{0,120}?\bat)[^.]{0,200}?(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2}) \(UTC\)', txt, re.I)
        dist = not tm and kind == 'hodler' and re.search(r'distributed[^.]{0,120}?\bby (\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2}) \(UTC\)', txt, re.I)
        tm = tm or dist
        if not tm: print('binance: no trading time in', a['title'][:70]); continue
        t = datetime.strptime(f'{tm.group(1)} {tm.group(2)}:{tm.group(3)}', '%Y-%m-%d %H:%M').replace(tzinfo=timezone.utc).astimezone(JST)
        ds, hm = t.strftime('%Y-%m-%d'), t.strftime('%H:%M')
        if not in_window(ds): continue
        utc = f'{tm.group(1)} {tm.group(2)}:{tm.group(3)} UTC'
        ours = sym in syms
        if kind == 'hodler':
            ev = {'type': 'airdrop', 'kind': 'claim' if dist else 'tge',
                  'title': f'{name} ({sym}): Binance HODLer Airdrop' + ('' if dist else ', spot trading opens'),
                  'th_title': f'{name} ({sym}): แอร์ดรอป Binance HODLer' + ('' if dist else ' และเปิดเทรด spot'),
                  'note': f'Binance airdrops {sym} to BNB holders in Simple Earn; ' + (f'tokens reach Spot accounts by {utc}.' if dist else f'spot trading opens at {utc}.'),
                  'th_note': f'Binance แจก {sym} ให้คนถือ BNB ใน Simple Earn ' + (f'เหรียญเข้าบัญชี Spot ภายใน {utc}' if dist else f'และเปิดเทรด spot เวลา {utc}')}
        else:
            ev = {'type': 'listing', 'title': f'Binance lists {name} ({sym})', 'th_title': f'Binance ลิสต์ {name} ({sym})',
                  'note': f'Spot trading opens at {utc}, per the Binance announcement.', 'th_note': f'เปิดเทรด spot เวลา {utc} ตามประกาศของ Binance'}
        out.append({'date': ds, 'time': hm, 'tokens': [sym] if ours else [], 'impact': 'high' if ours or kind == 'hodler' else 'medium',
                    **ev, 'url': BN_PAGE.format(code=a['code']), 'src': 'Binance'})
    return out

# ---------- DefiLlama unlocks ----------
def unlock_source(desc, category=None):
    """Who receives an unlock, from a DefiLlama event description template. The templates carry placeholders
    ({tokens[0]}, {tokens[1]}, {timestamp}) that DefiLlama fills on its own site; they must never reach our notes.
    'A cliff of {tokens[0]} tokens will unlock from Team on {timestamp}'            -> Team
    'Linear unlock will increase from {tokens[0]} to {tokens[1]} tokens per week from Team on {timestamp}' -> Team
    'On {timestamp} {tokens[0]} of Investors tokens will be unlocked'               -> Investors
    Unknown wording falls back to the event's category, then to 'unspecified'."""
    d = desc or ''
    m = re.search(r'.* from (.+?)(?: on \{timestamp\})?\s*$', d) or re.search(r'\bof (.+?) tokens (?:will be|were|was) unlocked', d)
    src = m.group(1).strip() if m else ''
    if not src or '{' in src or '}' in src:
        src = (category or '').strip()
    return src if src and '{' not in src else 'unspecified'

def unlocks(tokens):
    ids = [t['coingecko'] for t in tokens if t.get('coingecko')]
    px = {}
    try: px = {k: v.get('usd') for k, v in json.loads(get('https://api.coingecko.com/api/v3/simple/price?ids=' + ','.join(ids) + '&vs_currencies=usd')).items()}
    except Exception as e: print('price fetch failed:', e)
    out, ok = [], 0
    for t in tokens:
        cg = t.get('coingecko'); sym = t['symbol']
        if not cg: continue
        try: d = json.loads(get(f'https://defillama-datasets.llama.fi/emissions/{cg}'))
        except Exception as e: print('unlocks', sym, 'no dataset:', str(e)[:60]); continue
        ok += 1
        m = d.get('metadata'); m = ast.literal_eval(m) if isinstance(m, str) else (m or {})
        sm = d.get('supplyMetrics'); sm = ast.literal_eval(sm) if isinstance(sm, str) else (sm or {})
        mx = sm.get('maxSupply') or None
        days = {}
        for e in m.get('events', []):
            ds = datetime.fromtimestamp(e['timestamp'], JST).strftime('%Y-%m-%d')
            if not in_window(ds): continue
            n = e.get('noOfTokens') or [0]
            src = unlock_source(e.get('description', ''), e.get('category'))
            g = days.setdefault(ds, {'cliff': 0, 'lin': 0, 'grp': set()})
            if e.get('unlockType') == 'cliff': g['cliff'] += n[0]; g['grp'].add(src)
            elif len(n) == 2 and n[0] == 0 and n[1] > 0: g['lin'] += n[1]; g['grp'].add(src)
        for ds, g in days.items():
            if not g['cliff'] and not g['lin']: continue
            p = px.get(cg); grp = ', '.join(sorted(g['grp']))[:90]
            if g['cliff']:
                amt = g['cliff']; usd = amt * p if p else None; pctm = amt / mx * 100 if mx else None
                if (usd or 0) < 1e6 and (pctm or 0) < 0.1: continue  # skip daily drip noise
                title = f'{sym} unlock: {fmt(amt)} {sym}' + (f' (~${fmt(usd)})' if usd else '')
                th = f'ปลดล็อก {sym}: {fmt(amt)} {sym}' + (f' (~${fmt(usd)})' if usd else '')
                imp = 'high' if (pctm or 0) >= 1 or (usd or 0) >= 50e6 else 'medium'
            else:
                amt = g['lin']; usd = amt * p if p else None; pctm = None
                title = f'{sym} linear vesting starts: {fmt(amt)} {sym}/week'; th = f'{sym} เริ่มเวสติ้งเชิงเส้น: {fmt(amt)} {sym}/สัปดาห์'; imp = 'medium'
            out.append({'date': ds, 'type': 'unlock', 'tokens': [sym], 'impact': imp, 'title': title, 'th_title': th,
                        'note': f'From: {grp}.' + (f' ≈{pctm:.2f}% of max supply.' if pctm else ''), 'th_note': f'จาก: {grp}' + (f' ≈{pctm:.2f}% ของซัพพลายสูงสุด' if pctm else ''),
                        **({'value_usd': round(usd)} if usd else {}), **({'supply_pct': round(pctm, 2)} if pctm else {}),
                        'url': f'https://defillama.com/unlocks/{d.get("name", cg).lower().replace(" ", "-")}', 'src': 'DefiLlama'})
    if not ok: raise RuntimeError('no datasets')
    return out

def fmt(x):
    for u, n in (('B', 1e9), ('M', 1e6), ('K', 1e3)):
        if abs(x) >= n: return f'{x / n:.2f}'.rstrip('0').rstrip('.') + u
    return f'{x:,.0f}'

# ---------- FOMC ----------
MONTHS = {m: i for i, m in enumerate(['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'], 1)}
def fomc():
    url = 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm'
    s = get(url); out = []
    for ym in re.finditer(r'(\d{4}) FOMC Meetings', s):
        y = int(ym.group(1))
        if y < TODAY.year: continue
        nxt = re.search(r'\d{4} FOMC Meetings', s[ym.end():]); seg = s[ym.end(): ym.end() + nxt.start() if nxt else len(s)]
        for mo, dt in re.findall(r'fomc-meeting__month[^>]*><strong>([^<]+)</strong>.*?fomc-meeting__date[^>]*>([^<]+)<', seg, re.S):
            if 'notation' in dt.lower() or 'unscheduled' in dt.lower(): continue
            mnames = [x.strip().lower() for x in mo.split('/')]; dd = re.findall(r'\d+', dt)
            if not dd or mnames[-1] not in MONTHS: continue
            mon = MONTHS[mnames[-1]]; day = int(dd[-1])
            dkey = datetime(y, mon, day).date()
            ds, tm = et_to_jst(dkey, 14, 0)
            if not in_window(ds): continue
            sep = '*' in dt
            out.append({'date': ds, 'time': tm, 'type': 'macro', 'tokens': [], 'impact': 'high',
                        'title': 'FOMC rate decision' + (' + projections' if sep else ''), 'th_title': 'Fed ประกาศดอกเบี้ย (FOMC)' + (' + ประมาณการเศรษฐกิจ' if sep else ''),
                        'note': f'Statement 2:00 pm ET, press conference 2:30 pm ET (meeting {mo.strip()} {dt.strip().rstrip("*")}).', 'th_note': 'แถลงการณ์ 14:00 ET และแถลงข่าว 14:30 ET',
                        'url': url, 'src': 'Federal Reserve'})
    if not out: raise RuntimeError('no meetings parsed')
    return out

# ---------- BLS ----------
BLS = {'cpi': ('US CPI (inflation)', 'CPI สหรัฐฯ (เงินเฟ้อ)', 'high'), 'empsit': ('US jobs report (NFP)', 'รายงานการจ้างงานสหรัฐฯ (NFP)', 'high'), 'ppi': ('US PPI (producer prices)', 'PPI สหรัฐฯ (ราคาผู้ผลิต)', 'medium')}
MON3 = {m[:3]: i for m, i in MONTHS.items()}
def bls():
    fb = json.load(open(os.path.join(ROOT, 'scripts', 'bls_schedule.json')))
    out, live = [], []
    for k, (t, th, imp) in BLS.items():
        url = f'https://www.bls.gov/schedule/news_release/{k}.htm'; dates = None
        try:
            s = get(url, 20)
            rows = re.findall(r'<td>([A-Z][a-z]+ \d{4})</td>\s*<td>([A-Z][a-z]{2})\.? (\d{1,2}), (\d{4})</td>', s)
            if rows: dates = [(ref, f'{y}-{MON3[m.lower()]:02d}-{int(d):02d}') for ref, m, d, y in rows]; live.append(k)
        except Exception as e: print('bls live', k, 'failed:', str(e)[:60])
        if not dates: dates = [(None, x) for x in fb['series'][k]['dates']]
        for ref, x in dates:
            ds, tm = et_to_jst(datetime.strptime(x, '%Y-%m-%d').date(), 8, 30)
            if not in_window(ds): continue
            out.append({'date': ds, 'time': tm, 'type': 'macro', 'tokens': [], 'impact': imp, 'title': t + (f' – {ref}' if ref else ''), 'th_title': th,
                        'note': 'Release 8:30 am ET.', 'th_note': 'ประกาศ 08:30 ET', 'url': url, 'src': 'BLS'})
    print('bls live:', live or 'none (using verified fallback schedule)')
    return out

def main():
    tokens = json.load(open(os.path.join(ROOT, 'tokens.json')))
    tokens = tokens.get('tokens', tokens) if isinstance(tokens, dict) else tokens
    prev = {}
    try: prev = json.load(open(OUT))
    except Exception: pass
    pev = prev.get('events', []); status = {}; events = []
    for name, fn in (('Binance', lambda: binance(tokens)), ('DefiLlama', lambda: unlocks(tokens)), ('Federal Reserve', fomc), ('BLS', bls)):
        try:
            ev = fn(); status[name] = {'ok': True, 'n': len(ev), 'at': NOW.strftime('%Y-%m-%dT%H:%M:%SZ')}
        except Exception as e:
            old = (prev.get('sources') or {}).get(name, {})
            # keep the last good events for a while (dates rarely move), but not forever: after KEEP_FAILED days of failures
            # they drop out, so the calendar never shows a stale list as if it were current (the status page names the source)
            last = old.get('at'); age = (NOW - datetime.strptime(last, '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=timezone.utc)).days if last else 99
            ev = [x for x in pev if x.get('src') == name and in_window(x['date'])] if age < KEEP_FAILED else []
            status[name] = {'ok': False, 'n': len(ev), 'err': str(e)[:120], 'at': old.get('at')}
            print('FAILED', name, e, '-> kept', len(ev))
        events += ev
    seen, uniq = set(), []
    for e in sorted(events, key=lambda e: (e['date'], e.get('time', ''), e['title'])):
        k = (e['date'], e['type'], e['title'].lower())
        if k in seen: continue
        seen.add(k); uniq.append(e)
    pk = {(x.get('date'), x.get('type'), (x.get('title') or '').lower()): x for x in pev}
    for e in uniq:  # keep Thai text added later (e.g. by the daily routine) when the English is unchanged
        p = pk.get((e['date'], e['type'], e['title'].lower()))
        if not p: continue
        for f in ('th_title', 'th_note', 'title_th', 'note_th'):
            src = 'title' if 'title' in f else 'note'
            if p.get(f) and p.get(src, '') == e.get(src, '') and (not e.get(f) or f.startswith('th_') and p[f] != e.get(f)):
                e[f] = p[f]
    json.dump({'_help': 'AUTO-GENERATED by scripts/build_calendar.py every 6h. Do not edit; put manual events in calendar.json. Dates/times JST.',
               'updated': NOW.strftime('%Y-%m-%dT%H:%M:%SZ'), 'sources': status, 'events': uniq}, open(OUT, 'w'), ensure_ascii=False, indent=1)
    print(json.dumps(status), len(uniq), 'events')
    if not uniq: sys.exit(1)

if __name__ == '__main__': main()

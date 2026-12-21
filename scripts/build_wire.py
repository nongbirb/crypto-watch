#!/usr/bin/env python3
"""News wire (v117): every crypto headline of the last 36 h from free feeds, with reports of the same story merged.

It is the reading list of the news routine (NARRATIVE.md): scripts/ai_context.mjs copies the clusters of the edition's
window into ai_context.json, so the agent sees what every outlet reported, can merge duplicate reports into one item and
cite up to three of them. The page does not show this file.

Sources (free, no key): the RSS of The Block, Decrypt, Cointelegraph, CoinDesk, The Defiant and CryptoSlate, a few
Google News searches (general, hacks, regulation, ETFs, macro, our coins), and DefiLlama hacks via data/hacks.json.
Google News links are redirects: the agent must open the story and cite the publisher's page.

Dropped: price-prediction and forecast pieces, and publishers that mostly post SEO or promotional copy (SPAM below).
Merged: headlines whose significant words overlap enough (Jaccard >= 0.45, or 4+ shared words and >= 0.3).
Score (for ordering only, the agent decides): publishers in the cluster, desk outlets, hack/regulation/our-coin tags."""
import json, os, re, time, html, email.utils, urllib.request, urllib.parse
from xml.etree import ElementTree as ET

R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(R, 'data', 'wire.json')
UA = {'User-Agent': 'Mozilla/5.0 (KMS Capital news wire)'}
WINDOW_H, MAX_CLUSTERS, MAX_ITEMS = 36, 160, 6
FEEDS = {'The Block': 'https://www.theblock.co/rss.xml', 'Decrypt': 'https://decrypt.co/feed', 'Cointelegraph': 'https://cointelegraph.com/rss',
         'CoinDesk': 'https://www.coindesk.com/arc/outboundfeeds/rss/', 'The Defiant': 'https://thedefiant.io/api/feed', 'CryptoSlate': 'https://cryptoslate.com/feed/'}
GN = 'https://news.google.com/rss/search?q={q}+when:1d&hl=en-US&gl=US&ceid=US:en'
QUERIES = {'general': 'crypto', 'btc': 'bitcoin', 'hack': 'crypto (hack OR exploit OR drained OR stolen OR phishing)',
           'reg': 'crypto (SEC OR CFTC OR regulation OR lawsuit OR court OR bill)', 'etf': '(bitcoin OR ether OR solana) ETF',
           'macro': '(Fed OR FOMC OR CPI OR inflation OR "jobs report" OR treasury yields) markets'}
DESKS = {'The Block', 'Decrypt', 'Cointelegraph', 'CoinDesk', 'The Defiant', 'CryptoSlate', 'Blockworks', 'DL News', 'Bloomberg', 'Reuters',
         'The Wall Street Journal', 'Financial Times', 'CNBC', 'Fortune', 'Unchained', 'Protos', 'Wu Blockchain', 'Bitcoin Magazine', 'Axios', 'Forbes'}
SPAM = re.compile(r'24/7 wall st|traders union|primexbt|coincodex|changelly|coinpedia|captainaltcoin|crypto news flash|thecoinrepublic|coingape|'
                  r'zycrypto|u\.today|finbold|investing cube|cryptopolitan|bitcoinist|newsbtc|watcher\.guru|blockchain reporter|crypto basic|'
                  r'timestabloid|the crypto basic|coinfomania|99bitcoins|cryptodnes|benzinga sponsored|globenewswire|prnewswire|accesswire|business wire|'
                  r'openpr|einpresswire|digital journal|barchart|fxstreet|motley fool|yahoo finance video|economies\.com|brave new coin|'
                  r'aktualita|markets\.com|livechennai|weex|phemex|coingabbar|eurasia business|bbn times|kalkine', re.I)
# aggregators and thin rewrite sites: kept (they can carry a story we would otherwise miss) but they count half
# when scoring how many publishers ran a story, and are listed after real desks.
LOW = re.compile(r'tradingview|biggo|moomoo|stocktwits|cryptorank|cryptonews\.net|koin b|grafa|proactive|binance square|'
                 r'msn|yahoo|crypto briefing|the crypto times|pluang|blockhead|coinpaper|financefeeds', re.I)
PRED = re.compile(r'\bprice (prediction|forecast|analysis)|\bcould (reach|hit|surge|soar|explode)\b|\bwill (reach|hit|surge|soar)\b|'
                  r'\b(next|top) \d+ (coins|altcoins|cryptos)\b|\bbest (crypto|altcoin)s? to buy\b|\b\d+x\b|\bpresale\b|\bmillionaire\b|'
                  r'\bprice (on|at) \w+ \d+, \d{4}\b|\bcrypto predictions?\b|\bpredicts?\b', re.I)
CATS = {
    'hack': r'\b(hack(s|ed|er|ers|ing)?|exploit(s|ed|er|ers)?|drainer|drained from|stolen|steal(s|ing)?|breach(ed|es)?|attack(er|ers|ed)?|phish(ing)?|rug ?pull(ed)?|scam(s|mer|mers)?|vulnerabilit(y|ies)|compromised|launder(ed|ing)?|lazarus|zachxbt)\b',
    'reg': r'\b(sec|cftc|doj|regulat(or|ors|ion|ory|ed)|court|lawsuit|sue[ds]?|judge|bill|senate|congress|lawmakers?|bans?|banned|licen[cs]es?|mica|fca|sanctions?|charged|sentenced|settle(s|d|ment)?|clarity act|genius act)\b',
    'exchange': r'\b(lists|listing|listed|delist(s|ing|ed)?|binance|coinbase|okx|bybit|kraken|upbit|bithumb|robinhood|outage|withdrawals? (halted|paused|suspended))\b',
    'etf': r'\b(etfs?|blackrock|fidelity|grayscale|inflows?|outflows?|treasury compan(y|ies)|strategy inc|microstrategy|saylor)\b',
    'macro': r'\b(fed|fomc|powell|cpi|pce|inflation|payrolls|jobs report|unemployment|rate (cut|hike)s?|yields?|dollar index|dxy|tariffs?|gdp|recession)\b',
}
OURS = {'BTC': r'\b(bitcoin|btc)\b', 'ETH': r'\b(ethereum|ether|eth)\b', 'SOL': r'\b(solana|sol)\b', 'HYPE': r'\b(hyperliquid|hype|hyperevm)\b',
        'AAVE': r'\baave\b', 'MON': r'\bmonad\b', 'LIT': r'\blighter\b', 'NEAR': r'\bnear (protocol|foundation|token)\b|\bnear\b(?= (price|network))',
        'PENDLE': r'\bpendle\b'}
STOP = set('a an the and or of to in on for with at by from as is are was were be been it its this that these those after before over into new says said '
           'report reports amid than more most up down how why what who will would could may can has have had not no yes vs via per'.split())


def fetch(u):
    err = None
    for i in range(3):
        try: return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30).read()
        except Exception as e: err = e; time.sleep(2 * (i + 1))
    print('fail', u[:80], str(err)[:60]); return None


def parse(xml, src=None, gn=False):
    out = []
    try: root = ET.fromstring(xml)
    except Exception: return out
    for it in root.iter('item'):
        t = html.unescape(re.sub(r'<[^>]+>', '', it.findtext('title') or '')).strip(); link = (it.findtext('link') or '').strip()
        se = it.find('source'); s = src or (se.text.strip() if se is not None and se.text else '')
        site = se.get('url') if se is not None else None
        if gn and s and t.endswith(' - ' + s): t = t[: -len(s) - 3].strip()
        try: ts = email.utils.parsedate_to_datetime(it.findtext('pubDate')).timestamp()
        except Exception: continue
        if t and link: out.append({'t': t, 'src': s, 'u': link, 'ts': ts, **({'site': site, 'gn': True} if gn else {})})
    return out


def words(t):
    w = re.findall(r"[a-z0-9$][a-z0-9$.%']*", t.lower())
    out = set()
    for x in w:
        x = x.strip(".'")
        if len(x) <= 2 or x in STOP: continue
        if len(x) > 4 and x.endswith('s') and not x.endswith('ss'): x = x[:-1]   # thefts/theft, septillions/septillion
        out.add(x)
    return out


def main():
    now = time.time(); pool = []
    for n, u in FEEDS.items():
        x = fetch(u); got = parse(x, n) if x else []; pool += got; print(f'{n}: {len(got)}')
    for k, q in QUERIES.items():
        x = fetch(GN.format(q=urllib.parse.quote(q))); got = parse(x, gn=True) if x else []; pool += got; print(f'google {k}: {len(got)}'); time.sleep(1)
    try: hk = json.load(open(os.path.join(R, 'data', 'hacks.json')))
    except Exception: hk = {'incidents': []}
    fresh = [p for p in pool if now - WINDOW_H * 3600 <= p['ts'] <= now + 600]
    keep = [p for p in fresh if not SPAM.search(p['src'] or '') and not SPAM.search(p.get('site') or '') and not PRED.search(p['t'])]
    print(f'{len(pool)} fetched, {len(fresh)} in {WINDOW_H}h, {len(keep)} after spam/prediction filter')
    # one copy per URL / exact title, earliest first, then merge similar headlines
    seen, items = set(), []
    for p in sorted(keep, key=lambda p: p['ts']):
        k = (p['u'], re.sub(r'\W+', '', p['t'].lower())[:80])
        if k[0] in seen or k[1] in seen: continue
        seen.update(k); p['w'] = words(p['t']); items.append(p)
    # merge: rare shared words (names, numbers) count more than common ones (bitcoin, price). Two headlines are the same story
    # when the shared words carry at least 45% of the weight of the shorter headline and enough weight on their own
    # (about two distinctive words), so short generic headlines don't merge on 'bitcoin price'.
    import math
    df = {}
    for p in items:
        for x in p['w']: df[x] = df.get(x, 0) + 1
    N = max(1, len(items)); idf = lambda x: math.log(N / df.get(x, 1))
    clusters = []
    for p in items:
        best, bs = None, 0
        wp = sum(idf(x) for x in p['w'])
        for c in clusters:
            for q in c['items']:
                sh = p['w'] & q['w']
                if len(sh) < 2: continue
                ws = sum(idf(x) for x in sh)
                if ws < 7: continue
                s = ws / max(1e-9, min(wp, sum(idf(x) for x in q['w'])))
                if s >= 0.45 and s > bs: best, bs = c, s
        if best: best['items'].append(p)
        else: clusters.append({'items': [p]})
    out = []
    for c in clusters:
        its = sorted(c['items'], key=lambda p: (p['src'] not in DESKS, bool(LOW.search(p['src'] or '')), p.get('gn', False), p['ts']))
        text = ' '.join(p['t'] for p in its)
        cats = [k for k, rx in CATS.items() if re.search(rx, text, re.I)]
        syms = [s for s, rx in OURS.items() if re.search(rx, text, re.I)]
        pubs = {p['src'] for p in its if p['src']}
        score = sum(0.75 if LOW.search(p) else 1.5 for p in pubs) + sum(1 for p in pubs if p in DESKS) + (2 if 'hack' in cats else 0) + (1 if 'reg' in cats else 0) + (1 if syms else 0) \
            + (1 if re.search(r'\$\d[\d.,]*\s?(m|b|million|billion)\b', text, re.I) else 0)
        first = min(p['ts'] for p in its)
        out.append({'id': 'w' + str(abs(hash(its[0]['u'])) % 10 ** 8), 'title': its[0]['t'], 'at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(first)),
                    'last': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(max(p['ts'] for p in its))), 'n': len(pubs), 'score': round(score, 1),
                    'cats': cats, 'syms': syms[:3],
                    'items': [{'t': p['t'], 'src': p['src'], 'u': p['u'], 'at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(p['ts'])),
                               **({'site': p.get('site'), 'gn': True} if p.get('gn') else {})} for p in its[:MAX_ITEMS]]})
    out.sort(key=lambda c: (-c['score'], c['at']))
    out = out[:MAX_CLUSTERS]
    recent_hacks = [i for i in hk.get('incidents', []) if time.mktime(time.strptime(i['date'], '%Y-%m-%d')) >= now - 3 * 86400]
    doc = {'_help': 'AUTO-GENERATED by scripts/build_wire.py. Reading list for the news routine (NARRATIVE.md), not shown on the page. '
                    'Google News links (gn) are redirects: open the story and cite the publisher. Clusters = the same story from several outlets.',
           'updated': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(now)), 'window_h': WINDOW_H,
           'stats': {'fetched': len(pool), 'in_window': len(fresh), 'kept': len(items), 'clusters': len(clusters), 'merged': sum(1 for c in clusters if len(c['items']) > 1)},
           'clusters': out, 'hacks_3d': recent_hacks}
    if len(out) < 20: raise SystemExit(f"too few headlines ({len(out)}): keeping the previous file. {doc['stats']}")
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(doc, open(OUT, 'w'), ensure_ascii=False, indent=0)
    print(f"wire: {doc['stats']}")


if __name__ == '__main__': main()

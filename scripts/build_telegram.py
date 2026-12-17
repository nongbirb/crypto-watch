#!/usr/bin/env python3
"""Telegram feed (v114): read the public web preview of a few crypto news channels (https://t.me/s/<handle>, no key)
and write data/telegram.json for the morning/evening AI routines (docs/antigravity.md).

- T1 = official exchange/project announcements, T2 = news desks, T3 = fast "signal" channels that are often first but
  also often wrong or off-topic: never publish a T3 post unless a T1/T2 source or an article confirms it.
- One failed channel never fails the run: its posts from the previous file are kept and it is marked ok=false.
- The page is not an official API. If Telegram changes its HTML, parse() returns nothing and the channel shows as failed."""
import json, os, re, sys, html, time, datetime as dt, urllib.request

R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(R, 'data', 'telegram.json')
CHANNELS = [  # handle, tier, what it is
    ('binance_announcements', 'T1', 'Binance announcements'),
    ('hyperliquid_announcements', 'T1', 'Hyperliquid announcements'),
    ('the_block_crypto', 'T2', 'The Block'),
    ('cointelegraph', 'T2', 'Cointelegraph'),
    ('wublockchainenglish', 'T2', 'Wu Blockchain'),
    ('BWEnews', 'T3', 'BWEnews (listings, KR/CN exchanges)'),
    ('WatcherGuru', 'T3', 'Watcher Guru'),
]
WINDOW_H, MAX_PAGES, PER_CH, TEXT_MAX = 48, 4, 120, 700
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36'


def get(url):
    for i in range(3):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Language': 'en'})
            with urllib.request.urlopen(req, timeout=25) as r:
                return r.read().decode('utf-8', 'replace')
        except Exception as e:
            err = e
            time.sleep(2 + 3 * i)
    raise err


def text_of(frag):
    frag = re.sub(r'<br\s*/?>', '\n', frag)
    t = html.unescape(re.sub(r'<[^>]+>', '', frag))
    return re.sub(r'[ \t]+', ' ', re.sub(r'\n{3,}', '\n\n', t)).strip()


def clean_url(u):
    base, _, q = u.partition('?')
    q = '&'.join(x for x in q.split('&') if x and not x.lower().startswith(('utm_', 'ref=', 'ref_src=')))
    return base + ('?' + q if q else '')


def drop_footer_links(posts):
    """A link that a channel adds to most posts (site home, YouTube, category pages) is a footer, not a source."""
    seen = {}
    for p in posts:
        for u in p['links']: seen[u] = seen.get(u, 0) + 1
    for p in posts: p['links'] = [u for u in p['links'] if seen[u] < 3]


def views(s):
    m = re.match(r'([\d.]+)\s*([KM]?)', s or '')
    if not m: return None
    return int(float(m.group(1)) * {'': 1, 'K': 1e3, 'M': 1e6}[m.group(2)])


def parse(page, handle):
    out = []
    for blk in re.split(r'<div class="tgme_widget_message_wrap', page)[1:]:
        m = re.search(r'data-post="([^"/]+)/(\d+)"', blk)
        t = re.search(r'<time datetime="([^"]+)"', blk)
        if not m or not t: continue
        body = re.search(r'<div class="tgme_widget_message_text[^"]*"[^>]*>(.*?)</div>', blk, re.S)
        txt = text_of(body.group(1)) if body else ''
        links = []
        for u in re.findall(r'href="(https?://[^"]+)"', body.group(1) if body else ''):
            u = clean_url(html.unescape(html.unescape(u)))  # Telegram escapes & twice
            if 't.me/' not in u and u not in links: links.append(u)
        fwd = re.search(r'tgme_widget_message_forwarded_from_name[^>]*>(?:<span[^>]*>)?([^<]+)', blk)
        v = re.search(r'<span class="tgme_widget_message_views">([^<]+)</span>', blk)
        at = dt.datetime.fromisoformat(t.group(1)).astimezone(dt.timezone.utc)
        out.append({'ch': handle, 'id': int(m.group(2)), 'u': f'https://t.me/{handle}/{m.group(2)}',
                    'at': at.strftime('%Y-%m-%dT%H:%M:%SZ'), 't': txt[:TEXT_MAX] + ('…' if len(txt) > TEXT_MAX else ''),
                    'links': links[:4], 'views': views(v.group(1)) if v else None,
                    **({'fwd': html.unescape(fwd.group(1)).strip()} if fwd else {}),
                    **({'media': True} if not txt and ('tgme_widget_message_photo' in blk or 'video' in blk) else {})})
    return out


def fetch(handle, since):
    posts, before = {}, None
    for _ in range(MAX_PAGES):
        page = get(f'https://t.me/s/{handle}' + (f'?before={before}' if before else ''))
        got = parse(page, handle)
        if not got: break
        for p in got: posts[p['id']] = p
        before = min(p['id'] for p in got)
        if min(p['at'] for p in got) < since: break
    if not posts: raise RuntimeError('no posts parsed (page layout changed or channel unavailable)')
    return [p for p in posts.values() if p['at'] >= since]


def main():
    now = dt.datetime.now(dt.timezone.utc)
    since = (now - dt.timedelta(hours=WINDOW_H)).strftime('%Y-%m-%dT%H:%M:%SZ')
    try: prev = json.load(open(OUT, encoding='utf-8'))
    except Exception: prev = {'channels': [], 'posts': []}
    prev_ch = {c['h']: c for c in prev.get('channels', [])}
    chans, posts = [], []
    for h, tier, name in CHANNELS:
        c = {'h': h, 'name': name, 'tier': tier, 'u': f'https://t.me/{h}'}
        try:
            got = fetch(h, since)
            c.update(ok=True, fetched=now.strftime('%Y-%m-%dT%H:%M:%SZ'))
        except Exception as e:
            got = [p for p in prev.get('posts', []) if p['ch'] == h and p['at'] >= since]
            c.update(ok=False, err=str(e)[:160], fetched=prev_ch.get(h, {}).get('fetched'))
            print(f'WARN {h}: {e}', file=sys.stderr)
        drop_footer_links(got)
        got.sort(key=lambda p: p['at'], reverse=True)
        got = got[:PER_CH]
        for p in got: p['tier'] = tier
        c['n'] = len(got); c['last'] = got[0]['at'] if got else None
        chans.append(c); posts += got
        time.sleep(1.5)
    if not any(c['ok'] for c in chans): sys.exit('FAIL: no channel could be read')
    posts.sort(key=lambda p: (p['at'], p['ch'], p['id']), reverse=True)
    doc = {'updated': now.strftime('%Y-%m-%dT%H:%M:%SZ'), 'window_h': WINDOW_H,
           'note': 'Public Telegram channel previews (t.me/s). T1 official, T2 news desk, T3 fast signal: confirm T3 posts with a T1/T2 source before use.',
           'channels': chans, 'posts': posts}
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8') as f: json.dump(doc, f, ensure_ascii=False, separators=(',', ':'))
    print('telegram:', ', '.join(f"{c['h']} {'ok' if c['ok'] else 'FAIL'} {c['n']}" for c in chans), f'| {len(posts)} posts')


if __name__ == '__main__':
    main()

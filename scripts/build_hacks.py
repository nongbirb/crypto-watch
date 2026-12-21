#!/usr/bin/env python3
"""Hacks feed (v117): crypto hacks and exploits from DefiLlama's public hack list (https://api.llama.fi/hacks, free, no key).

Writes data/hacks.json:
- summary over the last 30 days: number of incidents, amount lost, amount returned, and 7-day buckets
- the incidents of the last 30 days, newest first, each with a plain Thai label for how the attack worked
- `ours`: the coins of tokens.json that an incident touches (same chain, or the project itself), so the page and the
  news routine can flag it

DefiLlama adds incidents within a day or two and sometimes revises amounts; the file always mirrors its current list.
Amounts are DefiLlama's (USD at the time of the hack). Nothing here is estimated by us."""
import json, os, sys, urllib.request
from datetime import datetime, timezone

R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(R, 'data', 'hacks.json')
URL = 'https://api.llama.fi/hacks'
PAGE = 'https://defillama.com/hacks'
DAYS = 30
NOW = datetime.now(timezone.utc)

# how the attack worked, in Thai: by technique first, then by class
TECH_TH = {
    'Spot Price Manipulation': 'ปั่นราคาในพูล', 'Improper Access Control': 'ระบบสิทธิ์รั่ว', 'Private Key Compromised': 'คีย์ส่วนตัวหลุด',
    'Incorrect Share Accounting': 'คำนวณส่วนแบ่งผิด', 'Missing Input Validation': 'ไม่ตรวจข้อมูลที่ส่งเข้ามา', 'Arithmetic Error': 'คำนวณเลขผิด',
    'Withdrawal Logic Flaw': 'ช่องโหว่ระบบถอนเงิน', 'Swap Logic Flaw': 'ช่องโหว่ระบบ swap', 'Key Leaked via Infrastructure': 'คีย์หลุดจากเซิร์ฟเวอร์',
    'Arbitrary External Call': 'สั่งเรียกสัญญาอื่นได้อิสระ', 'Bridge Logic Flaw': 'ช่องโหว่บริดจ์', 'Malicious Proposal': 'โหวตข้อเสนอแฝงโจมตี',
    'Signature Verification Flaw': 'ตรวจลายเซ็นผิด', 'Infinite Mint': 'มิ้นต์เหรียญได้ไม่จำกัด', 'Oracle Misconfiguration': 'ตั้งค่า oracle ผิด',
    'Forged Proof': 'ปลอม proof', 'Unbacked Cross-Chain Mint': 'มิ้นต์ข้ามเชนโดยไม่มีของค้ำ', 'Token Approval Abuse': 'ใช้สิทธิ์ approve ที่ค้างไว้',
    'Hot Wallet Key Compromised': 'คีย์ hot wallet หลุด', 'Reward Logic Flaw': 'ช่องโหว่ระบบรางวัล', 'Supply Chain Attack': 'โจมตีผ่านไลบรารีที่ใช้',
    'Deployer Key Compromised': 'คีย์ผู้ deploy หลุด', 'Caller Impersonation': 'ปลอมตัวเป็นผู้เรียก', 'Unbacked Mint': 'มิ้นต์โดยไม่มีของค้ำ',
    'Weak Key Generation': 'สร้างคีย์แบบอ่อน', 'Cross-Chain Message Spoofing': 'ปลอมข้อความข้ามเชน', 'Rounding Error': 'ปัดเศษผิด',
    'Donation Attack': 'โจมตีแบบ donation', 'DNS Hijack': 'โดนยึด DNS หน้าเว็บ', 'Impersonation Scam': 'หลอกโดยปลอมตัว',
    'Frontend Compromise': 'หน้าเว็บโดนแก้', 'Validator Key Compromised': 'คีย์ validator หลุด', 'Proof Verifier Bug': 'บั๊กตัวตรวจ proof',
    'Deposit Logic Flaw': 'ช่องโหว่ระบบฝาก', 'Liquidation Logic Flaw': 'ช่องโหว่ระบบชำระบัญชี', 'Staking Logic Flaw': 'ช่องโหว่ระบบ staking',
    'First Depositor Attack': 'โจมตีผู้ฝากรายแรก', 'Phishing': 'ฟิชชิ่ง', 'Uninitialized Proxy': 'proxy ไม่ได้ตั้งค่าเริ่มต้น', 'Reentrancy': 'reentrancy',
    'Ownership Takeover': 'ยึดสิทธิ์เจ้าของสัญญา', 'Database Breach': 'ฐานข้อมูลรั่ว', 'Missing Slippage Check': 'ไม่ตรวจ slippage',
    'Incorrect Fee Accounting': 'คำนวณค่าธรรมเนียมผิด',
}
CLASS_TH = {
    'Protocol Logic': 'ช่องโหว่ตรรกะของโปรโตคอล', 'Token & Share Accounting': 'คำนวณยอดเหรียญ/ส่วนแบ่งผิด', 'Access Control': 'ระบบสิทธิ์รั่ว',
    'Oracle Manipulation': 'ปั่นราคา oracle', 'Key Compromise': 'คีย์หลุด', 'Bridge & Cross-Chain': 'ช่องโหว่บริดจ์/ข้ามเชน',
    'Frontend & Infrastructure': 'หน้าเว็บหรือเซิร์ฟเวอร์โดนเจาะ', 'Input Validation': 'ไม่ตรวจข้อมูลที่ส่งเข้ามา', 'Governance': 'โจมตีผ่านการโหวต',
    'Social Engineering': 'หลอกคนในทีม', 'Reentrancy': 'reentrancy', 'Market Manipulation': 'ปั่นตลาด', 'Rugpull': 'ทีมเชิดเงินหนี',
}
# chains and project names that touch our coins (tokens.json symbols). Bitcoin and Ethereum are left out on purpose: most
# hacks run on Ethereum and say nothing about ETH itself; a hack of an ETH or BTC project still matches by name.
CHAIN_SYMS = {'solana': ['SOL'], 'hyperliquid l1': ['HYPE'], 'hyperliquid': ['HYPE'], 'hyperevm': ['HYPE'],
              'monad': ['MON'], 'near': ['NEAR'], 'lighter': ['LIT']}
NAME_SYMS = {'aave': 'AAVE', 'pendle': 'PENDLE', 'hyperliquid': 'HYPE', 'lighter': 'LIT', 'monad': 'MON', 'near': 'NEAR', 'solana': 'SOL'}


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'crypto-watch/1.0 (+https://nongbirb.github.io/crypto-watch/)', 'Accept': 'application/json'})
    with urllib.request.urlopen(req, timeout=60) as r: return json.loads(r.read().decode('utf-8'))


def main():
    tok = json.load(open(os.path.join(R, 'tokens.json')))
    tok = tok.get('tokens', tok) if isinstance(tok, dict) else tok
    have = {(t.get('symbol') or '').upper() for t in tok}
    rows = get(URL)
    if not isinstance(rows, list) or len(rows) < 100: raise SystemExit(f'unexpected hack list ({type(rows).__name__}, {len(rows) if isinstance(rows, list) else 0} rows)')
    cut = NOW.timestamp() - DAYS * 86400
    out = []
    for x in sorted(rows, key=lambda r: -(r.get('date') or 0)):
        t = x.get('date') or 0
        if t < cut or t > NOW.timestamp() + 86400: continue
        chains = [c for c in (x.get('chain') or []) if c]
        name = (x.get('name') or '').strip()
        ours = sorted({s for c in chains for s in CHAIN_SYMS.get(c.lower(), [])} |
                      {s for k, s in NAME_SYMS.items() if k in name.lower()})
        ours = [s for s in ours if s in have]
        tech, cls = x.get('technique'), x.get('classification')
        how = TECH_TH.get(tech) or CLASS_TH.get(cls) or ''
        amt, ret = x.get('amount'), x.get('returnedFunds')
        out.append({'date': datetime.fromtimestamp(t, timezone.utc).strftime('%Y-%m-%d'), 'name': name,
                    'usd': round(float(amt)) if isinstance(amt, (int, float)) and amt > 0 else None,
                    'returned_usd': round(float(ret)) if isinstance(ret, (int, float)) and ret > 0 else None,
                    'chains': chains, 'class': cls, 'technique': None if tech in (None, 'Unknown') else tech, 'how_th': how,
                    'bridge': bool(x.get('bridgeHack')), 'target': x.get('targetType'), 'ours': ours})
    lost = sum(r['usd'] or 0 for r in out); back = sum(r['returned_usd'] or 0 for r in out)
    weeks = []
    for w in range(4, -1, -1):  # five 7-day buckets, oldest first, the last one ends now (covers 35 days; only 30 are listed)
        a, b = NOW.timestamp() - (w + 1) * 7 * 86400, NOW.timestamp() - w * 7 * 86400
        sel = [r for r in rows if a <= (r.get('date') or 0) < b]
        weeks.append({'to': datetime.fromtimestamp(b, timezone.utc).strftime('%Y-%m-%d'), 'n': len(sel),
                      'usd': round(sum(float(r['amount']) for r in sel if isinstance(r.get('amount'), (int, float))))})
    doc = {'_help': f'AUTO-GENERATED by scripts/build_hacks.py from DefiLlama ({URL}). Last {DAYS} days, newest first. USD at the time of the hack.',
           'updated': NOW.strftime('%Y-%m-%dT%H:%M:%SZ'), 'source': {'n': 'DefiLlama', 'u': PAGE},
           'summary': {'days': DAYS, 'n': len(out), 'usd': round(lost), 'returned_usd': round(back), 'unknown_amount': sum(1 for r in out if r['usd'] is None), 'weeks': weeks},
           'incidents': out}
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(doc, open(OUT, 'w'), ensure_ascii=False, indent=1)
    print(f'hacks: {len(out)} in {DAYS}d, ${lost/1e6:.1f}M lost, ${back/1e6:.1f}M returned, {sum(1 for r in out if r["ours"])} touch our coins')


if __name__ == '__main__': main()

'use strict';
/* On-chain › Bridges: who controls each token bridged into Monad, read straight from Monad's chain every 3h (data/bridges.json, scripts/build_bridges.mjs).
   Facts only, never a rating. Full per-route reports: bridgescan.io (linked, not copied: its terms forbid redistribution). */
const BZ = { d: null, p: null, proto: 'all', flagged: false, open: null };
const BZ_EXP = 'https://monadscan.com/address/';
const bzLoad = (force) => (!force && BZ.p) || (BZ.p = getJSON('data/bridges.json?t=' + Math.floor(Date.now() / 6e5), {}, 15000).then((d) => { BZ.d = d; return d; }).catch((e) => { BZ.p = null; throw e; }));
const bzA = (a) => a ? `<a class="num" href="${BZ_EXP}${esc(a)}" target="_blank" rel="noopener">${esc(a.slice(0, 6) + '…' + a.slice(-4))}</a>` : '–';
const bzHrs = (s) => { const h = s / 3600; return h >= 48 ? XL(`${Math.round(h / 24)} days`, `${Math.round(h / 24)} วัน`) : h >= 1 ? XL(`${+h.toFixed(1)}h`, `${+h.toFixed(1)} ชม.`) : XL(`${Math.round(s / 60)} min`, `${Math.round(s / 60)} นาที`); };
/* plain-language controller: a single key, an X-of-Y multisig, a timelock, or another contract */
function bzCtl(c) {
  if (!c) return `<span class="mut">${esc(XL('not found', 'ไม่พบ'))}</span>`;
  const t = c.kind === 'eoa' ? XL('a single wallet', 'กระเป๋าเดียว') : c.kind === 'safe' ? XL(`${c.thr}-of-${c.n} multisig`, `multisig ${c.thr} จาก ${c.n}`)
    : c.kind === 'timelock' ? XL(`timelock, ${bzHrs(c.delay)} delay`, `timelock หน่วง ${bzHrs(c.delay)}`) : c.kind === 'contract' ? XL('another contract', 'สัญญาอื่น') : XL('not read this run', 'รอบนี้อ่านไม่ได้');
  return `<b class="${c.kind === 'eoa' ? 'dn' : c.kind === 'timelock' ? 'up' : ''}">${esc(t)}</b> ${bzA(c.a)}`;
}
const BZ_FLAG = {
  eoa: () => [XL('Single wallet', 'กระเป๋าเดียว'), XL('A single wallet address (not a multisig or timelock contract) controls the token or its bridge. It may still be held by custody or MPC off-chain, which the chain does not show.', 'กระเป๋าเดียว (ไม่ใช่ multisig หรือ timelock) คุมเหรียญหรือบริดจ์ อาจถูกเก็บแบบ custody หรือ MPC นอกเชน ซึ่งดูจากเชนไม่ได้')],
  notimelock: () => [XL('No upgrade delay', 'อัปเกรดได้ทันที'), XL('A single wallet or a multisig can replace the token contract\'s code, with no timelock delay.', 'กระเป๋าเดียวหรือ multisig เปลี่ยนโค้ดสัญญาเหรียญได้ทันที ไม่มี timelock หน่วงเวลา')],
  lz1: () => [XL('1 verifier', 'ผู้ตรวจ 1 ราย'), XL('At least one LayerZero route needs only one verifier to accept a message.', 'อย่างน้อยหนึ่งเส้นทาง LayerZero ใช้ผู้ตรวจรายเดียวก็ผ่าน')],
  paused: () => [XL('Paused', 'หยุดชั่วคราว'), XL('Transfers or bridging are paused right now.', 'ตอนนี้หยุดโอนหรือหยุดบริดจ์อยู่')],
  norl: () => [XL('No rate limit', 'ไม่มีเพดานถอน'), XL('No Chainlink CCIP route has an inbound rate limit.', 'ทุกเส้นทาง CCIP ไม่มีเพดานจำนวนที่รับเข้าต่อช่วงเวลา')],
};
const bzFlags = (t) => t.flags.length ? t.flags.map((f) => { const [n, h] = (BZ_FLAG[f] || (() => [f, '']))(); return `<span class="bz-f" title="${esc(h)}">${esc(n)}</span>`; }).join('') : `<span class="bz-f ok">${esc(XL('No flags', 'ไม่มีธง'))}</span>`;
function bzVerif(t) {
  const b = t.br || {}, out = [];
  if (b.lz) { const z = b.lz;
    out.push(z.lanes ? [XL('Verifiers (weakest route)', 'ผู้ตรวจ (เส้นทางที่อ่อนสุด)'), `<b>${z.min}</b> ${esc(XL(`required · ${z.weakest} · ${z.conf} block confirmations · ${z.lanes} routes checked`, `ราย · ${z.weakest} · รอ ${z.conf} บล็อก · ตรวจ ${z.lanes} เส้นทาง`))}${z.dvns.length ? `<div class="sub">${esc(z.dvns.join(', '))}</div>` : ''}`]
      : [XL('Verifiers', 'ผู้ตรวจ'), `<span class="mut">${esc(t.miss ? XL('routes could not be read this run', 'รอบนี้อ่านเส้นทางไม่ได้') : XL('no route found among the 24 chains we check', 'ไม่พบเส้นทางใน 24 เชนที่เราตรวจ'))}</span>`]);
    if (z.perLane && z.perLane.length > 1) out.push([XL('Each route', 'แต่ละเส้นทาง'), `<div class="bz-lanes">${z.perLane.map(([c, r, o, ot, cf]) => `<span>${esc(c)} <b>${r}</b>${o ? `+${ot}/${o}` : ''} <small>· ${cf}</small></span>`).join('')}</div>`]); }
  if (b.ccip) out.push([XL('Token pool owner', 'เจ้าของ token pool'), bzCtl(b.ccip.owner)], [XL('Rate limits', 'เพดานถอน'), b.ccip.lanes ? `<b class="${b.ccip.limited ? '' : 'dn'}">${b.ccip.limited}/${b.ccip.lanes}</b> ${esc(XL('routes have an inbound limit', 'เส้นทางมีเพดานรับเข้า'))}` : '–']);
  if (b.ntt) out.push([XL('Rate limit window', 'ช่วงเพดานถอน'), b.ntt.rateLimit ? esc(bzHrs(b.ntt.rateLimit)) : '–'], [XL('Pauser', 'ผู้สั่งหยุด'), bzCtl(b.ntt.pauser)]);
  return out;
}
function bzCard(t) {
  const open = BZ.open === t.addr, b = t.br || {};
  const rows = [
    [XL('Upgradeable', 'อัปเกรดได้'), t.tok.proxy ? esc(XL('yes (proxy)', 'ได้ (proxy)')) : esc(XL('no proxy found', 'ไม่พบ proxy'))],
    ...(t.tok.proxy ? [[XL('Who can upgrade', 'ใครอัปเกรดได้'), bzCtl(t.tok.upg)]] : []),
    [XL('Token owner', 'เจ้าของเหรียญ'), bzCtl(t.tok.owner)],
    ...(b.ccip ? [] : [[XL('Bridge owner', 'เจ้าของบริดจ์'), bzCtl(b.owner)]]),
    ...bzVerif(t),
    [XL('Supply on Monad', 'supply บน Monad'), t.supply == null ? '–' : `<span class="num">${t.supply.toLocaleString('en-US', { maximumFractionDigits: 2 })}</span>`],
    [XL('Contracts', 'สัญญา'), `${esc(XL('token', 'เหรียญ'))} ${bzA(t.addr)} · ${esc(XL('bridge', 'บริดจ์'))} ${bzA(b.a)}${b.ccip && b.ccip.pool ? ` · pool ${bzA(b.ccip.pool)}` : ''}`],
  ];
  return `<div class="bz-c${open ? ' on' : ''}" data-bzrow="${esc(t.addr)}"><button class="bz-h" data-bzopen="${esc(t.addr)}" aria-expanded="${open}"><span class="bz-s"><b>${esc(t.s)}</b><small>${esc(t.name)}</small></span><span class="bz-p">${esc(t.proto)}</span><span class="num bz-v">${t.usd ? big(t.usd) : '–'}${t.carried || t.miss ? ' <small class="mut" title="' + esc(XL('not every fact was read this run', 'รอบนี้อ่านข้อมูลได้ไม่ครบ')) + '">*</small>' : ''}</span><span class="bz-fs">${bzFlags(t)}</span></button>
    ${open && (t.carried || t.miss) ? `<p class="sub bz-note">${esc(t.carried ? XL(`Some calls to Monad's RPC went unanswered this run, so these are the facts read at ${jst(new Date(t.carried))}.`, `รอบนี้ RPC ของ Monad ไม่ตอบบางคำขอ จึงแสดงข้อมูลที่อ่านได้เมื่อ ${jst(new Date(t.carried))}`) : XL(`${t.miss} call(s) to Monad's RPC went unanswered this run, so some facts below may be missing.`, `รอบนี้ RPC ของ Monad ไม่ตอบ ${t.miss} คำขอ ข้อมูลด้านล่างบางส่วนอาจขาดไป`))}</p>` : ''}
    ${open ? `<dl class="bz-d">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>` : ''}</div>`;
}
const bzChFT = (c) => c.k === 'supply' ? `${(+c.from).toLocaleString('en-US', { maximumFractionDigits: 0 })} → ${(+c.to).toLocaleString('en-US', { maximumFractionDigits: 0 })}` : c.k === 'impl' ? `${c.from.slice(0, 8)} → ${c.to.slice(0, 8)}` : `${c.from} → ${c.to}`;
function bzRender() {
  const d = BZ.d, box = $('#ocBody'); if (!d || !box) return;
  const toks = d.tokens.filter((t) => (BZ.proto === 'all' || t.proto === BZ.proto) && (!BZ.flagged || t.flags.length));
  const protos = [...new Set(d.tokens.map((t) => t.proto))].sort((a, b) => d.tokens.filter((t) => t.proto === b).length - d.tokens.filter((t) => t.proto === a).length);
  const val = (f) => d.tokens.filter(f).reduce((s, t) => s + (t.usd || 0), 0), tot = val(() => true), n = (f) => d.tokens.filter((t) => t.flags.includes(f)).length;
  const stat = (k, v, s) => `<div class="bz-k"><span>${esc(k)}</span><b class="num">${v}</b>${s ? `<small>${esc(s)}</small>` : ''}</div>`;
  const ch = (d.changes || []).slice().reverse();
  box.innerHTML = `<p class="sub">${esc(XL('Who controls each token that is bridged into Monad, read directly from Monad\'s chain. These are facts, not a safety rating.', 'ใครคุมเหรียญแต่ละตัวที่บริดจ์เข้า Monad อ่านตรงจากเชน Monad เป็นข้อเท็จจริง ไม่ใช่คะแนนความปลอดภัย'))}</p>
    <div class="bz-ks">${stat(XL('Bridged tokens', 'เหรียญที่บริดจ์เข้ามา'), d.tokens.length, big(tot))}${stat(XL('Single wallet', 'กระเป๋าเดียว'), n('eoa'), big(val((t) => t.flags.includes('eoa'))))}${stat(XL('No upgrade delay', 'อัปเกรดได้ทันที'), n('notimelock'), big(val((t) => t.flags.includes('notimelock'))))}${stat(XL('No rate limit (CCIP)', 'ไม่มีเพดานถอน (CCIP)'), n('norl'), '')}${stat(XL('Paused now', 'หยุดอยู่ตอนนี้'), n('paused'), '')}</div>
    <div class="sec"><div class="sec-h"><h2>${esc(XL('Recent changes', 'การเปลี่ยนแปลงล่าสุด'))}</h2><span class="sub">${esc(XL('checked every 3 hours · last 90 days', 'ตรวจทุก 3 ชั่วโมง · 90 วันล่าสุด'))}</span></div>
      ${ch.length ? `<ul class="bz-ch">${ch.slice(0, 12).map((c) => `<li><span class="mut num">${esc(new Date(c.t).toLocaleString(loc(), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</span> <b>${esc(brChTxt(c))}</b> <span class="sub num">${esc(bzChFT(c))}</span> ${bzA(c.addr)}</li>`).join('')}</ul>`
        : `<p class="mut sm">${esc(XL('No changes to owners, upgrades, verifiers, pauses or rate limits since tracking started.', 'ยังไม่มีการเปลี่ยนเจ้าของ การอัปเกรด ผู้ตรวจ การหยุด หรือเพดานถอน ตั้งแต่เริ่มติดตาม'))}</p>`}</div>
    <div class="sec"><div class="sec-h"><h2>${esc(XL('Tokens', 'เหรียญ'))}</h2><span class="sub">${esc(XL('tap a row for details', 'แตะแถวเพื่อดูรายละเอียด'))}</span></div>
      <div class="bz-fl"><button class="chip np" data-bzp="all" aria-pressed="${BZ.proto === 'all'}">${esc(XL('All', 'ทั้งหมด'))}</button>${protos.map((p) => `<button class="chip np" data-bzp="${esc(p)}" aria-pressed="${BZ.proto === p}">${esc(p)}</button>`).join('')}<button class="chip np" data-bzflag aria-pressed="${BZ.flagged}">${esc(XL('Flagged only', 'เฉพาะที่มีธง'))}</button></div>
      <div class="bz-list">${toks.map(bzCard).join('') || `<p class="mut sm">${esc(XL('Nothing matches this filter.', 'ไม่มีรายการตามตัวกรองนี้'))}</p>`}</div></div>
    <p class="sub note">${esc(XL('Read every 3 hours from Monad\'s public RPC: proxy admin slots, owner(), Safe thresholds, timelock delays, LayerZero receive configs (required and optional verifiers, block confirmations), Chainlink CCIP pool rate limits and Wormhole NTT settings. Token list: monad-crypto/token-list (MIT). Verifier names: LayerZero metadata. Value uses CoinGecko prices. A single wallet may still be held by custody or MPC off-chain, which the chain does not show. A flag only states a fact; it does not mean a token is unsafe, and no flag does not mean it is safe. For full per-route reports see ', 'อ่านทุก 3 ชั่วโมงจาก RPC สาธารณะของ Monad: ช่อง admin ของ proxy, owner(), จำนวนลายเซ็น Safe, ระยะหน่วง timelock, การตั้งค่ารับข้อความของ LayerZero (ผู้ตรวจที่ต้องมีและผู้ตรวจเสริม, จำนวนบล็อกที่รอ), เพดานถอนของ pool Chainlink CCIP และค่าตั้ง Wormhole NTT รายชื่อเหรียญ: monad-crypto/token-list (MIT) ชื่อผู้ตรวจ: ข้อมูลของ LayerZero มูลค่าใช้ราคา CoinGecko กระเป๋าเดียวอาจถูกเก็บแบบ custody หรือ MPC นอกเชน ซึ่งดูจากเชนไม่ได้ ธงบอกแค่ข้อเท็จจริง ไม่ได้แปลว่าเหรียญไม่ปลอดภัย และไม่มีธงก็ไม่ได้แปลว่าปลอดภัย ดูรายงานเต็มรายเส้นทางได้ที่ '))}<a href="https://www.bridgescan.io" target="_blank" rel="noopener">Bridgescan</a>.</p>`;
}
async function ocBridges(soft) {
  const upd = () => { const u = $('#ocUpd'); if (u && BZ.d) u.innerHTML = esc(XL('Monad chain · updated ', 'เชน Monad · อัปเดต ') + jst(new Date(BZ.d.updated))) + ' ' + fresh(BZ.d.updated, 3); };
  try { await bzLoad(); } catch (e) { const b = $('#ocBody'); if (b) b.innerHTML = `<p class="err">bridges.json: ${esc(e.message)} <button data-bzretry>${esc(T('retry'))}</button></p>`; return; }
  if (S.route !== 'onchain' || S.sub !== 'bridges') return;
  upd(); bzRender();
}
document.addEventListener('click', (e) => {
  const q = (s) => e.target.closest(s); let el;
  if ((el = q('[data-bzopen]'))) { BZ.open = BZ.open === el.dataset.bzopen ? null : el.dataset.bzopen; return bzRender(); }
  if ((el = q('[data-bzp]'))) { BZ.proto = el.dataset.bzp; return bzRender(); }
  if (q('[data-bzflag]')) { BZ.flagged = !BZ.flagged; return bzRender(); }
  if (q('[data-bzretry]')) { BZ.p = null; return ocBridges(); }
});
if (typeof module !== 'undefined') module.exports = { bzChFT, BZ_FLAG };

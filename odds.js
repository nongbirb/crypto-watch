/* KMS Capital – v99 prediction-market odds from Polymarket (public Gamma API, read in the browser, nothing stored).
   A market's price is the crowd's probability: "Yes" at 0.78 means the market puts 78 % on it. The price shown is Polymarket's own
   (the midpoint of the best bid and ask, or the last trade when the spread is wide). Thin markets can be far from fair, so each row
   shows its 24-hour volume. Big Picture: the next Fed decisions. Coin page: where the market puts the price at the nearest daily
   close it lists ("above ___ on"), and the chance of touching each level this month ("what price will … hit in"). */
'use strict';
const PM = { c: {} };
const PMB = 'https://gamma-api.polymarket.com/events?active=true&closed=false&limit=50&order=volume24hr&ascending=false&tag_slug=';
function pmGet(tag) {
  const c = PM.c[tag]; if (c && Date.now() - c.at < 120e3) return c.p;
  const p = getJSON(PMB + encodeURIComponent(tag)).then((d) => (Array.isArray(d) ? d : []));
  PM.c[tag] = { at: Date.now(), p }; p.catch(() => { delete PM.c[tag]; }); return p;
}
const pmYes = (m) => { try { const v = +JSON.parse(m.outcomePrices)[0]; return Number.isFinite(v) ? v : null; } catch (e) { return null; } };
const pmK = (s) => { const v = +String(s || '').replace(/[^0-9.]/g, ''); return v > 0 ? v : null; };
const pmLive = (m) => m && m.active && !m.closed && pmYes(m) != null;
const pmUrl = (e) => 'https://polymarket.com/event/' + encodeURIComponent(e.slug);
const pmPct = (p) => (p == null ? '–' : p < 0.01 ? '<1%' : p > 0.99 ? '>99%' : Math.round(p * 100) + '%');
const pmVol = (v) => (v > 0 ? big(v) : '–');
const pmEnd = (e) => Date.parse(e.endDate || '') || 0;
const pmDate = (t) => new Date(t).toLocaleDateString(LANG === 'th' ? 'th-TH' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const pmBar = (p) => `<span class="pm-bar"><i style="width:${Math.max(0, Math.min(100, (p || 0) * 100)).toFixed(1)}%"></i></span>`;

/* ---- pure: "above K on date" ladder -> the level where the market is 50/50 (linear between the two levels around 50 %) ---- */
function pmMedian(rows) {
  const r = rows.filter((x) => x.k && x.p != null).sort((a, b) => a.k - b.k);
  for (let i = 1; i < r.length; i++) { const a = r[i - 1], b = r[i]; if (a.p >= 0.5 && b.p < 0.5) return a.p === b.p ? a.k : a.k + (a.p - 0.5) / (a.p - b.p) * (b.k - a.k); }
  return null;
}
/* the nearest "above ___ on" event that ends at least an hour from now, and the month's "what price will … hit in <month>" event */
function pmPick(evs, name, now = Date.now()) {
  const nm = name.toLowerCase(), has = (e) => (e.title || '').toLowerCase().includes(nm);
  const above = evs.filter((e) => has(e) && /above\s*_+\s*on/i.test(e.title) && pmEnd(e) > now + 3600e3).sort((a, b) => pmEnd(a) - pmEnd(b))[0] || null;
  const hit = evs.filter((e) => has(e) && /what price will .+ hit in (january|february|march|april|may|june|july|august|september|october|november|december)\??$/i.test(e.title) && pmEnd(e) > now).sort((a, b) => pmEnd(a) - pmEnd(b))[0] || null;
  return { above, hit };
}
if (typeof module !== 'undefined') module.exports = { pmMedian, pmPick, pmK, pmYes };

/* ---------- Big Picture: the next Fed decisions ---------- */
async function pmFed() {
  const box = document.getElementById('bp-odds'); if (!box) return;
  let evs; try { evs = await pmGet('fed-rates'); } catch (e) { box.querySelector('.pm-body').innerHTML = `<p class="mut">${esc(XL('Polymarket did not answer', 'ดึงข้อมูล Polymarket ไม่ได้'))}</p>`; return; }
  const box2 = document.getElementById('bp-odds'); if (!box2) return;
  const now = Date.now(), dec = evs.filter((e) => /^fed decision in /i.test(e.title || '') && pmEnd(e) > now).sort((a, b) => pmEnd(a) - pmEnd(b)).slice(0, 2);
  const tbl = (e) => { const ms = e.markets.filter(pmLive).sort((a, b) => (+a.groupItemThreshold || 0) - (+b.groupItemThreshold || 0)), top = Math.max(...ms.map(pmYes));
    return `<div class="pm-ev" data-pmev="${esc(e.slug)}"><h4><a href="${pmUrl(e)}" target="_blank" rel="noopener">${esc(e.title)}</a> <span class="mut">${esc(XL(`resolves ${pmDate(pmEnd(e))} · 24h volume ${pmVol(e.volume24hr)}`, `ปิด ${pmDate(pmEnd(e))} · ซื้อขาย 24 ชม. ${pmVol(e.volume24hr)}`))}</span></h4>
      <table class="pm-t"><tbody>${ms.map((m) => `<tr data-pmrow class="${pmYes(m) === top ? 'top' : ''}"><td>${esc(m.groupItemTitle || m.question)}</td><td class="pm-bc">${pmBar(pmYes(m))}</td><td class="num">${pmPct(pmYes(m))}</td></tr>`).join('')}</tbody></table></div>`; };
  const at = box2.querySelector('[data-pmat]'); if (at) at.textContent = XL(`live · read ${lTime(Date.now())}`, `สด · อ่านเมื่อ ${lTime(Date.now())}`);
  box2.querySelector('.pm-body').innerHTML = dec.length ? dec.map(tbl).join('') : `<p class="mut">${esc(XL('No open Fed decision market', 'ไม่มีตลาดการตัดสินใจของ Fed ที่เปิดอยู่'))}</p>`;
}
/* ---------- coin page (order flow tab): price odds ---------- */
const PMTAG = { BTC: 'bitcoin', ETH: 'ethereum', SOL: 'solana', XRP: 'xrp', DOGE: 'dogecoin', BNB: 'bnb', HYPE: 'hyperliquid' };
async function pmCoin(t) {
  const box = document.getElementById('pmBox'); if (!box || !t) return; const sym = t.symbol;
  const name = { BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana', XRP: 'XRP', DOGE: 'Dogecoin', BNB: 'BNB', HYPE: 'Hyperliquid' }[sym] || t.name || sym;
  const tag = PMTAG[sym] || String(t.name || sym).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  let evs = []; try { evs = await pmGet(tag); } catch (e) { evs = []; }
  const b = document.getElementById('pmBox'); if (!b || S.sel !== sym) return;
  const { above, hit } = pmPick(evs, name);
  if (!above && !hit) { b.innerHTML = ''; return; } // most coins have no price market
  const p = t.price || null;
  let h = `<h3 class="of-h">${esc(X('Prediction market odds', 'โอกาสจากตลาดคาดการณ์'))} <span class="mut">Polymarket</span></h3><div class="pm-two">`;
  if (above) { const rows = above.markets.filter(pmLive).map((m) => ({ k: pmK(m.groupItemTitle) || pmK(m.question), p: pmYes(m), v: m.volume24hr })).filter((x) => x.k).sort((a, b) => a.k - b.k);
    const med = pmMedian(rows), show = rows.filter((x, i) => x.p > 0.02 && x.p < 0.98 || (rows[i + 1] && rows[i + 1].p <= 0.98 && x.p >= 0.98) || (rows[i - 1] && rows[i - 1].p >= 0.02 && x.p <= 0.02));
    h += `<div class="pm-ev" data-pmabove><h4><a href="${pmUrl(above)}" target="_blank" rel="noopener">${esc(above.title)}</a></h4>
      <p class="pm-k">${esc(X('The market\'s 50/50 level', 'ระดับที่ตลาดให้ 50/50'))}: <b class="num" data-pmmed>${med ? px(med) : '–'}</b>${med && p ? ` <span class="mut">(${esc(X('now', 'ตอนนี้'))} ${px(p)})</span>` : ''} · <span class="mut">${esc(X(`resolves ${new Date(pmEnd(above)).toLocaleString(LANG === 'th' ? 'th-TH' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })}`, `ปิด ${new Date(pmEnd(above)).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })}`))}</span></p>
      <table class="pm-t"><tbody>${show.map((x) => `<tr data-pmrow><td class="num">${esc(X('above', 'เหนือ'))} ${px(x.k)}</td><td class="pm-bc">${pmBar(x.p)}</td><td class="num">${pmPct(x.p)}</td><td class="num mut">${pmVol(x.v)}</td></tr>`).join('')}</tbody></table></div>`; }
  if (hit) { const ms = hit.markets.filter(pmLive).map((m) => ({ k: pmK(m.groupItemTitle) || pmK(m.question), up: !/↓|dip|below/i.test((m.groupItemTitle || '') + ' ' + (m.question || '')), p: pmYes(m), v: m.volume24hr })).filter((x) => x.k);
    const up = ms.filter((x) => x.up && x.p >= 0.02 && x.p <= 0.98).sort((a, b) => a.k - b.k), dn = ms.filter((x) => !x.up && x.p >= 0.02 && x.p <= 0.98).sort((a, b) => b.k - a.k);
    const row = (x) => `<tr data-pmrow><td class="num ${x.up ? 'up' : 'dn'}">${x.up ? '↑' : '↓'} ${px(x.k)}${p ? ` <small class="mut">${(x.k / p - 1 >= 0 ? '+' : '−') + Math.abs((x.k / p - 1) * 100).toFixed(1)}%</small>` : ''}</td><td class="pm-bc">${pmBar(x.p)}</td><td class="num">${pmPct(x.p)}</td><td class="num mut">${pmVol(x.v)}</td></tr>`;
    h += `<div class="pm-ev" data-pmhit><h4><a href="${pmUrl(hit)}" target="_blank" rel="noopener">${esc(hit.title)}</a></h4>
      <p class="pm-k mut">${esc(X('Chance the price touches each level before the month ends', 'โอกาสที่ราคาจะแตะแต่ละระดับก่อนจบเดือน'))}</p>
      <table class="pm-t"><tbody>${[...up.reverse(), ...dn].map(row).join('') || `<tr><td class="mut">${esc(X('Every level is below 2% or above 98%', 'ทุกระดับต่ำกว่า 2% หรือสูงกว่า 98%'))}</td></tr>`}</tbody></table></div>`; }
  h += `</div><p class="of-note mut">${esc(X('Polymarket prices, refreshed every minute: 60% means the market puts 60% on it. Levels under 2% or over 98% are hidden. Last column: 24-hour volume; a thin market can be far from fair. A crowd\'s bet, not a forecast of ours.',
    'ราคาจาก Polymarket อัปเดตทุกนาที: 60% แปลว่าตลาดให้โอกาส 60% · ซ่อนระดับที่ต่ำกว่า 2% หรือสูงกว่า 98% · คอลัมน์สุดท้ายคือยอดซื้อขาย 24 ชม. ตลาดที่บางอาจคลาดจากความจริงได้มาก · เป็นราคาที่คนเดิมพันกัน ไม่ใช่การคาดการณ์ของเรา'))}</p>`;
  b.innerHTML = h;
}

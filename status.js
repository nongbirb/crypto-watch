/* KMS Capital – Data status page, #/status (v110). Lazy-loaded.
   1) Feeds: when each file our GitHub Actions build was last updated, against how often it should be. Only the first 1.5 KB of each file is
      read (an HTTP range request; the timestamp sits near the top), or its last 800 bytes for the two files that keep it at the end.
   2) Cross-check: data/xcheck.json (scripts/build_xcheck.mjs, every 6 h): the site's own exchange readers and stored numbers against
      CoinGecko / OKX taken at the same time. Live prices stream straight from the exchanges in the browser; their health is in Order flow. */
'use strict';
/* [label EN, label TH, file, expected minutes between updates (0 = rewritten only when something changes), workflow file] */
const ST_FEEDS = [
  ['Smart Money', 'Smart Money', 'smart_money.json', 30, 'smart_money.yml'], ['Positioning', 'Positioning', 'positioning.json', 30, 'positioning.yml'],
  ['Open interest history', 'ประวัติ OI', 'data/lev/recent.json', 60, 'positioning.yml'], ['On-chain liquidation map · Hyperliquid', 'แผนที่ liquidation on-chain · Hyperliquid', 'data/hlliq.json', 60, 'hl_liq.yml'],
  ['On-chain liquidation map · Lighter', 'แผนที่ liquidation on-chain · Lighter', 'data/ltliq.json', 60, 'lt_liq.yml'], ['Premium and liquidity history', 'ประวัติ premium และสภาพคล่อง', 'data/premium.json', 60, 'liqhist.yml'],
  ['Market health', 'สุขภาพตลาด', 'health.json', 60, 'health.yml'], ['Rotation', 'Rotation', 'data/rotation-live.json', 60, 'rotation.yml'],
  ['Stablecoin and chain flows', 'กระแสเงิน stablecoin และเชน', 'flows.json', 120, 'flows.yml'], ['Interop volume', 'ปริมาณข้ามเชน', 'interop.json', 120, 'interop.yml'],
  ['Screener', 'สแกนเหรียญ', 'screener.json', 180, 'screener.yml'], ['Funding · Hyperliquid', 'Funding · Hyperliquid', 'data/funding.json', 180, 'funding.yml'],
  ['News', 'ข่าว', 'news.json', 180, 'news.yml'], ['Hacks (DefiLlama)', 'แฮ็ก (DefiLlama)', 'data/hacks.json', 180, 'news.yml'], ['News list for the AI edition', 'รายการข่าวให้บอทคัด', 'data/wire.json', 180, 'news.yml'], ['Telegram channels', 'ช่อง Telegram', 'data/telegram.json', 30, 'telegram.yml'], ['On-chain activity', 'กิจกรรม on-chain', 'onchain.json', 180, 'onchain.yml'],
  ['Business pulse', 'ชีพจรธุรกิจ', 'data/pulse.json', 180, 'onchain.yml'], ['Monad bridge safety', 'ความปลอดภัย bridge บน Monad', 'data/bridges.json', 180, 'bridges.yml'],
  ['Track record ledger', 'บันทึกผลงาน', 'data/ledger/summary.json', 0, 'ledger.yml'], ['Big Picture (macro)', 'ภาพใหญ่ (มาโคร)', 'data/bigpicture.json', 360, 'bigpicture.yml'],
  ['DeFi map', 'แผนที่ DeFi', 'data/defimap.json', 360, 'defimap.yml'], ['Calendar', 'ปฏิทิน', 'calendar_auto.json', 360, 'calendar.yml'],
  ['Number cross-check', 'ตรวจตัวเลข', 'data/xcheck.json', 360, 'xcheck.yml'], ['Market narrative', 'เรื่องเล่าตลาด', 'narrative.json', 720, 'ai-gate.yml'],
  ['Daily analysis', 'บทวิเคราะห์รายวัน', 'judgment.json', 1440, 'ai-gate.yml'], ['Pattern backtest', 'Backtest รูปแบบกราฟ', 'patterns_backtest.json', 1440, 'patterns_backtest.yml'],
  ['Verdict backtest', 'Backtest มุมมอง', 'verdict_backtest.json', 10080, 'verdict_backtest.yml']];
const ST = { feeds: null, x: undefined, at: 0 }, ST_GH = 'https://github.com/nongbirb/crypto-watch/actions/workflows/';
const stUpd = (txt) => { const m = /"updated"\s*:\s*"([^"]+)"/.exec(txt || ''); return m && Number.isFinite(Date.parse(m[1])) ? m[1] : null; };
async function stStamp(f) {
  const get = async (range) => { const r = await fetch(f + '?t=' + Math.floor(Date.now() / 6e4), { headers: { Range: range }, cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); };
  try { const h = await get('bytes=0-1499'), u = stUpd(h); return u ? { upd: u, down: stDown(h) } : { upd: stUpd(await get('bytes=-800')), down: [] }; } catch (e) { return { upd: null, down: [] }; }
}
/* a file can be on time while one of its sources has been failing (calendar_auto.json lists them under "sources"): name those down for over a day */
const stDown = (txt) => [...String(txt).matchAll(/"([^"]{2,40})"\s*:\s*\{\s*"ok"\s*:\s*false[^}]*?(?:"at"\s*:\s*(?:"([^"]+)"|null))?\s*\}/g)]
  .map((m) => ({ name: m[1], since: m[2] || null })).filter((d) => !d.since || Date.now() - Date.parse(d.since) > 864e5);
/* on time: within 1.5x the schedule + 20 min (GitHub often starts scheduled runs late); late: within 4x; stale beyond */
const stState = (upd, min) => { if (!upd) return 'na'; if (!min) return 'chg'; const a = (Date.now() - Date.parse(upd)) / 6e4; return a <= min * 1.5 + 20 ? 'ok' : a <= min * 4 + 30 ? 'late' : 'stale'; };
const stEvery = (m) => !m ? XL('on change', 'เมื่อมีการเปลี่ยน') : m < 60 ? XL(`${m} min`, `${m} นาที`) : m < 1440 ? XL(`${m / 60} h`, `${m / 60} ชม.`) : m < 10080 ? XL('daily', 'รายวัน') : XL('weekly', 'รายสัปดาห์');
const stPill = (k) => `<span class="st-pill ${k}">${esc({ ok: XL('On time', 'ตรงเวลา'), late: XL('Late', 'ล่าช้า'), stale: XL('Stale', 'ค้าง'), na: XL('Unavailable', 'อ่านไม่ได้'),
  chg: XL('On change', 'ตามการเปลี่ยน'), pass: XL('Match', 'ตรงกัน'), fail: XL('Off', 'ไม่ตรง'), skip: XL('Skipped', 'ข้าม') }[k])}</span>`;
const stAgo = (d) => (d ? (typeof relT === 'function' ? relT(d) : new Date(d).toLocaleString()) : '–');
const ST_VN = { okx: 'OKX', hyperliquid: 'Hyperliquid', bitget: 'Bitget', gate: 'Gate', lighter: 'Lighter', binance: 'Binance', bybit: 'Bybit' };
const stNum = (c) => { const f = (v) => v == null ? '–' : /open interest/.test(c.what) ? big(v) : /price/.test(c.what) ? px(v) : /funding/.test(c.what) ? v.toFixed(4) + '%' : /accounts/.test(c.what) ? v + '%' : String(v);
  return `${f(c.ours)} <span class="mut">vs</span> ${f(c.ref)}`; };
async function stLoad() {
  if (ST.req && Date.now() - ST.at < 6e4) return ST.req; ST.at = Date.now();
  return (ST.req = Promise.all([Promise.all(ST_FEEDS.map((x) => stStamp(x[2]))), getJSON('data/xcheck.json?t=' + Math.floor(Date.now() / 6e4)).catch(() => null)])
    .then(([u, x]) => { ST.feeds = ST_FEEDS.map((f, i) => { const s = stState(u[i].upd, f[3]); return { f, upd: u[i].upd, down: u[i].down, st: s === 'ok' && u[i].down.length ? 'late' : s }; }); ST.x = x; }));
}
function pStatus() {
  const m = $('#main'), head = pageHead(T('status')), intro = `<p class="sub st-intro">${esc(XL('Every number here comes from a public source. This page shows when each data feed last updated, and whether our numbers match an independent source checked at the same time.', 'ตัวเลขทุกตัวบนเว็บนี้มาจากแหล่งสาธารณะ หน้านี้บอกว่าข้อมูลแต่ละชุดอัปเดตล่าสุดเมื่อไหร่ และตัวเลขของเราตรงกับแหล่งอิสระที่ตรวจในเวลาเดียวกันหรือไม่'))}</p>`;
  if (!ST.feeds) { m.innerHTML = `<div class="page stpg" aria-busy="true">${head}${intro}<div class="st-sum"><div class="card sk"></div><div class="card sk"></div></div></div>`; stLoad().then(() => { if (S.route === 'status') pStatus(); }); return; }
  const F = ST.feeds, nOk = F.filter((x) => x.st === 'ok' || x.st === 'chg').length, bad = F.filter((x) => x.st !== 'ok' && x.st !== 'chg'), X = ST.x, sm = X && X.summary;
  const sum = `<div class="st-sum"><div class="card st-k ${nOk === F.length ? 'g' : bad.some((x) => x.st === 'stale' || x.st === 'na') ? 'r' : 'y'}"><span class="sub">${esc(XL('Data feeds on time', 'ข้อมูลที่อัปเดตตรงเวลา'))}</span><b class="num">${nOk}<small>/${F.length}</small></b>
      <span class="sub">${esc(bad.length ? XL(`${bad.length} behind: ${bad.map((x) => x.f[0]).join(', ')}`, `${bad.length} ชุดล่าช้า: ${bad.map((x) => x.f[1]).join(', ')}`) : XL('All feeds are on schedule.', 'ทุกชุดอัปเดตตามรอบ'))}</span></div>
    <div class="card st-k ${!sm ? 'r' : sm.fail ? 'r' : 'g'}"><span class="sub">${esc(XL('Numbers matching an independent source', 'ตัวเลขที่ตรงกับแหล่งอิสระ'))}</span><b class="num">${sm ? sm.ok : '–'}<small>/${sm ? sm.ok + sm.fail : '–'}</small></b>
      <span class="sub">${esc(!X ? XL('The cross-check has not run yet.', 'ยังไม่มีผลการตรวจตัวเลข') : XL(`${sm.fail ? sm.fail + ' off · ' : ''}${sm.skip} skipped · checked ${stAgo(X.updated)}`, `${sm.fail ? 'ไม่ตรง ' + sm.fail + ' · ' : ''}ข้าม ${sm.skip} · ตรวจ${stAgo(X.updated)}`))}</span></div></div>`;
  // cross-check: failures in full, then venue x coin grid, then stored-file checks
  let xs = '';
  if (X && Array.isArray(X.checks)) {
    const C = X.checks, fails = C.filter((c) => c.ok === false), coins = [...new Set(C.filter((c) => c.group === 'venue').map((c) => c.sym))], vens = Object.keys(ST_VN).filter((v) => C.some((c) => c.venue === v));
    const cell = (v, s) => { const r = C.filter((c) => c.venue === v && c.sym === s), k = !r.length || r.every((c) => c.ok == null) ? 'skip' : r.some((c) => c.ok === false) ? 'fail' : 'pass';
      const tip = r.map((c) => `${c.what}: ${c.ok == null ? (c.skip || c.note || 'skipped') : `${c.ours} vs ${c.ref}${c.diff != null ? ` (${c.diff > 0 ? '+' : ''}${c.diff}${/funding/.test(c.what) ? ' pp' : '%'})` : ''}`}`).join('\n');
      return `<td class="st-c ${k}" title="${esc(tip)}">${stPill(k)}</td>`; };
    const row = (c) => `<tr><td>${esc(c.venue ? ST_VN[c.venue] || c.venue : c.file)}</td><td>${esc(c.sym || '')}</td><td>${esc(c.what)}</td><td class="num">${stNum(c)}</td><td class="num">${c.diff == null ? '' : (c.diff > 0 ? '+' : '') + c.diff + (/funding/.test(c.what) ? ' pp' : '%')}</td><td>${stPill(c.ok === true ? 'pass' : c.ok === false ? 'fail' : 'skip')}</td></tr>`;
    const thead = `<thead><tr><th>${esc(XL('Source', 'แหล่ง'))}</th><th>${esc(XL('Coin', 'เหรียญ'))}</th><th>${esc(XL('Number', 'ตัวเลข'))}</th><th class="num">${esc(XL('Ours vs reference', 'ของเรา เทียบ อ้างอิง'))}</th><th class="num">${esc(XL('Gap', 'ต่าง'))}</th><th></th></tr></thead>`;
    const files = C.filter((c) => c.group === 'file');
    xs = `<section class="sec"><div class="sec-h"><h2>${esc(XL('Cross-check', 'ตรวจตัวเลข'))}</h2></div>
      <p class="sub">${esc(XL('Every 6 hours the site’s own exchange code runs on a server and its open interest, price and funding are compared with CoinGecko’s figure for the same contract, fetched at the same moment. Stored numbers are checked the same way. The limits catch unit and counting errors, not normal market movement.', 'ทุก 6 ชั่วโมง โค้ดที่เว็บใช้อ่านข้อมูลจากกระดานจะถูกรันบน server แล้วเทียบ OI ราคา และ funding กับตัวเลขของ CoinGecko สำหรับสัญญาเดียวกันในเวลาเดียวกัน ตัวเลขที่เก็บไว้ก็ตรวจแบบเดียวกัน เกณฑ์จับความผิดพลาดเรื่องหน่วยและการนับ ไม่ใช่การขยับปกติของตลาด'))}</p>
      ${fails.length ? `<div class="card st-fail"><b>${esc(XL(`${fails.length} number${fails.length > 1 ? 's' : ''} off`, `ตัวเลขไม่ตรง ${fails.length} รายการ`))}</b><div class="tbl-wrap"><table class="ov st-t">${thead}<tbody>${fails.map(row).join('')}</tbody></table></div></div>` : ''}
      <div class="tbl-wrap"><table class="ov st-g"><thead><tr><th>${esc(XL('Exchange (site code)', 'กระดาน (โค้ดของเว็บ)'))}</th>${coins.map((s) => `<th>${esc(s)}</th>`).join('')}</tr></thead><tbody>${vens.map((v) => `<tr><td>${esc(ST_VN[v])}</td>${coins.map((s) => cell(v, s)).join('')}</tr>`).join('')}</tbody></table></div>
      <p class="sub mut">${esc(XL('Binance and Bybit refuse requests from GitHub’s servers, so they can only be checked in your browser. Point at a cell for the figures.', 'Binance กับ Bybit ไม่รับคำขอจาก server ของ GitHub จึงตรวจได้แค่ในเบราว์เซอร์ ชี้ที่ช่องเพื่อดูตัวเลข'))}</p>
      <details class="st-more"><summary>${esc(XL(`Stored numbers (${files.length} checks)`, `ตัวเลขที่เก็บไว้ (${files.length} รายการ)`))}</summary><div class="tbl-wrap"><table class="ov st-t">${thead}<tbody>${files.map(row).join('')}</tbody></table></div></details></section>`;
  }
  const feeds = `<section class="sec"><div class="sec-h"><h2>${esc(XL('Data feeds', 'ชุดข้อมูล'))}</h2></div>
    <div class="tbl-wrap"><table class="ov st-t"><thead><tr><th>${esc(XL('Feed', 'ข้อมูล'))}</th><th>${esc(XL('Updated', 'อัปเดต'))}</th><th>${esc(XL('Every', 'ทุก'))}</th><th></th></tr></thead><tbody>
    ${F.map((x) => `<tr><td>${x.f[4] ? `<a href="${ST_GH + x.f[4]}" target="_blank" rel="noopener">${esc(XL(x.f[0], x.f[1]))}</a>` : esc(XL(x.f[0], x.f[1]))}</td><td title="${esc(x.upd || '')}">${esc(stAgo(x.upd))}${x.down && x.down.length ? `<br><span class="sub">${esc(x.down.map((d) => XL(`${d.name} not answering${d.since ? ', last worked ' + stAgo(d.since) : ''}`, `${d.name} ดึงไม่ได้${d.since ? ' สำเร็จล่าสุด ' + stAgo(d.since) : ''}`)).join(' · '))}</span>` : ''}</td><td>${esc(stEvery(x.f[3]))}</td><td>${stPill(x.st)}</td></tr>`).join('')}</tbody></table></div>
    <p class="sub mut">${esc(XL('Prices, trades and order books stream straight from each exchange to your browser and are not listed here; their connection health is shown in each coin’s Order flow tab. GitHub often starts scheduled runs late, so "Late" is common for a short while.', 'ราคา การซื้อขาย และ order book ส่งตรงจากกระดานมาที่เบราว์เซอร์ของคุณ จึงไม่อยู่ในรายการนี้ สถานะการเชื่อมต่อดูได้ในแท็บ Order flow ของแต่ละเหรียญ GitHub มักเริ่มรอบตามตารางช้า จึงเห็น "ล่าช้า" ได้บ้างสั้นๆ'))}</p></section>`;
  const rep = typeof reportBtn === "function" ? `<p class="st-rep mut">${esc(XL("See a wrong number or a broken page?", "เจอตัวเลขผิดหรือหน้าเว็บพัง?"))} ${reportBtn("link")}</p>` : "";
  m.innerHTML = `<div class="page stpg">${head}${intro}${sum}${xs}${feeds}${rep}</div>`;
}

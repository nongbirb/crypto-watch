/* UI strings. Analysis text lives in judgment.json (each text has a "th" twin). */
window.I18N = {
en: {
  markets: 'Markets', watchlist: 'Watchlist', calendar: 'Calendar', journal: 'Journal', learn: 'Learn', settings: 'Settings',
  refresh: 'Refresh', refreshed: 'All data refreshed', refreshedErr: 'Refreshed with some errors',
  live: 'Live', online: 'Online', connecting: 'Connecting', stale: 'Stale', offline: 'Offline', updated: 'Updated',
  totalCap: 'Crypto market cap', btcDom: 'BTC dominance', fng: 'Fear & Greed', yesterday: 'Yesterday', weekAgo: 'Week ago',
  brief: 'Daily brief', analysisAt: 'Analysis', token: 'Token', price: 'Price', d24: '24h', d7: '7d', d30: '30d', rsi: 'RSI', trend: 'Trend', setup: 'Technical setup', entryZone: 'Entry zone', risk: 'Risk', mcap: 'Market cap', vol24: 'Volume 24h',
  Long: 'Uptrend setup', Wait: 'Mixed', Avoid: 'Downtrend', Uptrend: 'Uptrend', Downtrend: 'Downtrend', Mixed: 'Mixed',
  Medium: 'Medium', High: 'High', 'Very high': 'Very high', Bullish: 'Bullish', Bearish: 'Bearish', Neutral: 'Neutral',
  riskSuffix: 'risk', feedFail: 'Price feed failed', retry: 'Retry', unavail: 'Unavailable',
  tabs: { chart: 'Price & indicators', plan: 'Trade plan', mom: 'RSI · MACD', vol: 'Volume', bb: 'Bands' },
  dailyCandles: 'Daily candles', ma20: 'MA20 short-term', ma50: 'MA50 medium', ma200: 'MA200 long-term',
  tradePlan: 'Trade plan', fair: 'Fair value', vsNow: 'vs now', level: 'Level', fromNow: 'From now', rr: 'Reward : risk', now: 'Now', stop: 'Stop-loss', support: 'Support', resistance: 'Resistance',
  fairHow: (a, b, c) => `Average of the 50-day MA (${a}), 200-day MA (${b}) and 90-day VWAP (${c}). A rough "agreed price" lately, not a valuation.`,
  nfa: 'Not financial advice. Levels come from a formula on past prices; crypto can blow through any stop.',
  stats: 'Key numbers', ath: 'All-time high', fromAth: 'from ATH', volat: 'Volatility 30d', perYr: '%/yr', wild: 'Wild swings', choppy: 'Choppy', calm: 'Calm for crypto', fdv: 'FDV',
  indicators: 'Indicators, explained', liveFrom: 'Live from', asOfClose: 'as of the last daily close', proTake: 'Daily research', bull: 'Bull case', bear: 'Bear case', watchFor: 'What to watch', xMood: 'Mood on X', news: 'News', noNews: 'No news saved yet.', noAnalysis: 'No analysis yet for this token.', analysisFail: 'Daily analysis failed to load. Live data still works.',
  sources: 'Sources', srcLine: 'Prices and candles from exchange APIs, market data from CoinGecko, Fear & Greed from alternative.me.',
  // watchlist
  addToken: 'Add a token', searchPh: 'Search name or ticker, e.g. Solana', checking: 'Checking exchanges…', added: (s) => `${s} added`, removed: (s) => `${s} removed`, noPair: 'No live USDT pair found on Binance, Bybit or OKX.', already: 'Already on your list', reset: 'Restore default list', resetDone: 'Default list restored', moveUp: 'Move up', moveDown: 'Move down', remove: 'Remove', feeds: 'Price feed',
  // calendar
  cNow: 'Now', cIn: (x) => `in ${x}`, cListings: 'Listings', cOther: 'Other', cMine: 'My tokens', cAgenda: 'Agenda', cShowPast: 'Show past 7d', cHidePast: 'Hide past', cSources: 'Auto sources', cReset: 'Clear filters', cPast: 'Past 7 days', cTomorrow: 'Tomorrow', cWeek: 'This week', cNextWeek: 'Next week', month: 'Month', list: 'List', all: 'All', macro: 'Macro', today: 'Today', upcoming: 'Upcoming', noEvents: 'No events for this filter.', allDay: 'All day', jst: 'Local time', impact: { high: 'High impact', medium: 'Medium', low: 'Low' },
  etype: { unlock: 'Unlocks', airdrop: 'Airdrops', macro: 'Macro', listing: 'Listing', upgrade: 'Upgrade', exchange: 'Exchange', other: 'Event' }, inDays: (n) => n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`, ago: (n) => `${n}d ago`, source: 'Source',
  dows: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  // journal
  newTrade: 'New trade', openPos: 'Open', closed: 'Closed', winRate: 'Win rate', realized: 'Realized P&L', unreal: 'Open P&L', trades: 'Trades', side: 'Side', buy: 'Long', sell: 'Short', entry: 'Entry', size: 'Size (USD)', margin: 'Margin (USD)', lev: 'Leverage (x)', posSize: 'Position size', estLiq: 'Est. liquidation', liveHint: 'live', sl: 'Stop-loss', tp: 'Take-profit', notes: 'Notes', date: 'Date', closePx: 'Close price', closeTrade: 'Close trade', edit: 'Edit', del: 'Delete', save: 'Save', cancel: 'Cancel', exp: 'Export', imp: 'Import', jEmpty: 'No trades yet. Log your first one to track how your ideas play out.', jSaved: 'Saved on this device only.', confirmDel: 'Delete this trade?', imported: (n) => `Imported ${n} trades`, badFile: 'That file is not a journal export.', pnl: 'P&L', rMult: 'R', optional: 'optional', closeAt: 'Close at', useLive: 'Use live price', status: 'Status', avgR: 'Avg R',
  // learn
  learnIntro: 'The words you will see in this app, in plain language.', howTo: 'How to read a token', howToSteps: ['Check the trend: is price above or below its 50- and 200-day averages?', 'Read the setup (Uptrend setup, Mixed or Downtrend) and the evidence lines under it.', 'Look at the trade plan: the entry zone, where you would be wrong (stop-loss), and the targets.', 'Skim the news and the sentiment section for anything that could change the picture.', 'Size small. Never risk money you cannot afford to lose.'],
  planTerms: [['Entry zone', 'The price range where buying has the best odds: near support, so the stop can sit close.'], ['Stop-loss (SL)', 'Where you admit the idea was wrong and sell to cap the loss.'], ['Take-profit (TP1/2/3)', 'Prices to sell parts of the position into strength, usually the next resistances.'], ['ATR (14)', 'The average daily move. The stop sits 1 ATR below the zone so normal noise does not trigger it.'], ['Reward : risk', 'Potential gain divided by potential loss. Aim for 1.5–2 : 1 or better.'], ['VWAP', 'The average price paid, weighting busy days more.'], ['Setup: Uptrend setup / Mixed / Downtrend', 'Uptrend setup = trend, momentum and reward line up on the last closed daily candles. Mixed = some of it, not all. Downtrend = price is below its 50-day average and not above its 200-day: a fact about the trend, not advice. The state is read from the last closed daily candle.']],
  // settings
  language: 'Language', theme: 'Theme', auto: 'Auto', light: 'Light', dark: 'Dark', about: 'About', aboutTxt: 'Prices stream live from public exchange APIs. The written analysis is refreshed every morning around 8:30 JST.', version: 'Version',
},
th: {
  markets: 'ตลาด', watchlist: 'รายการเหรียญ', calendar: 'ปฏิทิน', journal: 'บันทึกเทรด', learn: 'ความรู้', settings: 'ตั้งค่า',
  refresh: 'รีเฟรช', refreshed: 'อัปเดตข้อมูลล่าสุดแล้ว', refreshedErr: 'อัปเดตแล้ว แต่บางแหล่งยังโหลดไม่ได้',
  live: 'สด', online: 'ออนไลน์', connecting: 'กำลังเชื่อมต่อ', stale: 'ข้อมูลยังไม่อัปเดต', offline: 'ออฟไลน์', updated: 'อัปเดต',
  totalCap: 'มูลค่าตลาดคริปโต', btcDom: 'BTC Dominance', fng: 'Fear & Greed', yesterday: 'เมื่อวาน', weekAgo: 'สัปดาห์ก่อน',
  brief: 'สรุปประจำวัน', analysisAt: 'บทวิเคราะห์', token: 'เหรียญ', price: 'ราคา', d24: '24 ชม.', d7: '7 วัน', d30: '30 วัน', rsi: 'RSI', trend: 'เทรนด์', setup: 'มุมมองเทคนิค', entryZone: 'โซนเข้า', risk: 'ความเสี่ยง', mcap: 'มาร์เก็ตแคป', vol24: 'วอลุ่ม 24 ชม.',
  Long: 'เซ็ตอัปขาขึ้น', Wait: 'ยังไม่ชัด', Avoid: 'ขาลง', Uptrend: 'ขาขึ้น', Downtrend: 'ขาลง', Mixed: 'ยังไม่ชัด',
  Medium: 'กลาง', High: 'สูง', 'Very high': 'สูงมาก', Bullish: 'มองขึ้น', Bearish: 'มองลง', Neutral: 'กลาง ๆ',
  riskSuffix: '', feedFail: 'โหลดราคาไม่ขึ้น', retry: 'ลองใหม่', unavail: 'ยังไม่มีข้อมูล',
  tabs: { chart: 'ราคาและอินดิเคเตอร์', plan: 'แผนเทรด', mom: 'RSI · MACD', vol: 'วอลุ่ม', bb: 'Bollinger' },
  dailyCandles: 'แท่งเทียนรายวัน', ma20: 'MA20 ระยะสั้น', ma50: 'MA50 ระยะกลาง', ma200: 'MA200 ระยะยาว',
  tradePlan: 'แผนเทรด', fair: 'ราคากลาง', vsNow: 'เทียบราคาตอนนี้', level: 'ระดับ', fromNow: 'ห่างจากตอนนี้', rr: 'Reward : Risk', now: 'ตอนนี้', stop: 'Stop-loss', support: 'แนวรับ', resistance: 'แนวต้าน',
  fairHow: (a, b, c) => `ค่าเฉลี่ยของ MA 50 วัน (${a}), MA 200 วัน (${b}) และ VWAP 90 วัน (${c}) เป็น "ราคาที่ตลาดยอมรับ" ช่วงหลัง ๆ แบบคร่าว ๆ ไม่ใช่การประเมินมูลค่าโปรเจกต์`,
  nfa: 'ไม่ใช่คำแนะนำการลงทุน ระดับราคาคำนวณจากสูตรบนราคาย้อนหลัง คริปโตทะลุจุดตัดขาดทุนได้เสมอ',
  stats: 'ตัวเลขสำคัญ', ath: 'ATH', fromAth: 'จาก ATH', volat: 'ความผันผวน 30 วัน', perYr: '%/ปี', wild: 'เหวี่ยงแรงมาก', choppy: 'เหวี่ยงพอสมควร', calm: 'ค่อนข้างนิ่ง', fdv: 'FDV',
  indicators: 'อินดิเคเตอร์แบบเข้าใจง่าย', liveFrom: 'คำนวณสดจาก', asOfClose: 'ณ แท่งรายวันที่ปิดล่าสุด', proTake: 'บทวิเคราะห์รายวัน', bull: 'มุมบูล', bear: 'มุมแบร์', watchFor: 'ต้องจับตาอะไร', xMood: 'บรรยากาศบน X', news: 'ข่าว', noNews: 'ยังไม่มีข่าว', noAnalysis: 'ยังไม่มีบทวิเคราะห์สำหรับเหรียญนี้', analysisFail: 'โหลดบทวิเคราะห์ไม่ขึ้น แต่ราคาสดยังใช้ได้ปกติ',
  sources: 'แหล่งข้อมูล', srcLine: 'ราคาและกราฟจาก API ของกระดานเทรด ข้อมูลตลาดจาก CoinGecko และ Fear & Greed จาก alternative.me',
  addToken: 'เพิ่มเหรียญ', searchPh: 'ค้นหาชื่อหรือตัวย่อ เช่น Solana', checking: 'กำลังเช็กกระดาน…', added: (s) => `เพิ่ม ${s} แล้ว`, removed: (s) => `ลบ ${s} แล้ว`, noPair: 'ไม่เจอคู่ USDT ที่ซื้อขายอยู่บน Binance, Bybit หรือ OKX', already: 'มีอยู่ในรายการแล้ว', reset: 'กลับไปใช้รายการเริ่มต้น', resetDone: 'กลับไปใช้รายการเริ่มต้นแล้ว', moveUp: 'เลื่อนขึ้น', moveDown: 'เลื่อนลง', remove: 'ลบ', feeds: 'แหล่งราคา',
  cNow: 'ตอนนี้', cIn: (x) => `อีก ${x}`, cListings: 'ลิสต์เหรียญ', cOther: 'อื่น ๆ', cMine: 'เหรียญของฉัน', cAgenda: 'กำหนดการ', cShowPast: 'แสดง 7 วันที่ผ่านมา', cHidePast: 'ซ่อนที่ผ่านมา', cSources: 'แหล่งข้อมูลอัตโนมัติ', cReset: 'ล้างตัวกรอง', cPast: '7 วันที่ผ่านมา', cTomorrow: 'พรุ่งนี้', cWeek: 'สัปดาห์นี้', cNextWeek: 'สัปดาห์หน้า', month: 'เดือน', list: 'รายการ', all: 'ทั้งหมด', macro: 'เศรษฐกิจ', today: 'วันนี้', upcoming: 'เร็ว ๆ นี้', noEvents: 'ไม่มีอีเวนต์ในตัวกรองนี้', allDay: 'ทั้งวัน', jst: 'เวลาท้องถิ่น', impact: { high: 'กระทบแรง', medium: 'ปานกลาง', low: 'เบา' },
  etype: { unlock: 'ปลดล็อก', airdrop: 'แอร์ดรอป', macro: 'เศรษฐกิจ', listing: 'ลิสต์เหรียญ', upgrade: 'อัปเกรด', exchange: 'กระดานเทรด', other: 'อีเวนต์' }, inDays: (n) => n === 0 ? 'วันนี้' : n === 1 ? 'พรุ่งนี้' : `อีก ${n} วัน`, ago: (n) => `${n} วันก่อน`, source: 'ที่มา',
  dows: ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'],
  newTrade: 'จดเทรดใหม่', openPos: 'เปิดอยู่', closed: 'ปิดแล้ว', winRate: 'Win rate', realized: 'P&L ที่ปิดแล้ว', unreal: 'P&L ที่ยังเปิด', trades: 'เทรด', side: 'ฝั่ง', buy: 'Long', sell: 'Short', entry: 'ราคาเข้า', size: 'ขนาด (USD)', margin: 'มาร์จิน (USD)', lev: 'เลเวอเรจ (x)', posSize: 'ขนาดโพสิชัน', estLiq: 'ราคา liquidation (ประมาณ)', liveHint: 'ราคาสด', sl: 'SL', tp: 'TP', notes: 'โน้ต', date: 'วันที่', closePx: 'ราคาปิดไม้', closeTrade: 'ปิดไม้', edit: 'แก้ไข', del: 'ลบ', save: 'บันทึก', cancel: 'ยกเลิก', exp: 'Export', imp: 'Import', jEmpty: 'ยังไม่มีเทรด ลองจดไม้แรกไว้ จะได้เห็นว่าไอเดียของเราเวิร์กแค่ไหน', jSaved: 'บันทึกไว้ในเครื่องนี้เท่านั้น', confirmDel: 'ลบเทรดนี้ใช่ไหม?', imported: (n) => `นำเข้าแล้ว ${n} เทรด`, badFile: 'ไฟล์นี้ไม่ใช่ไฟล์บันทึกเทรด', pnl: 'P&L', rMult: 'R', optional: 'ไม่ใส่ก็ได้', closeAt: 'ปิดที่', useLive: 'ใช้ราคาตอนนี้', status: 'สถานะ', avgR: 'R เฉลี่ย',
  learnIntro: 'ศัพท์ที่เจอในแอปนี้ อธิบายแบบเข้าใจง่าย', howTo: 'ดูเหรียญยังไงให้เป็น', howToSteps: ['ดูเทรนด์ก่อน: ราคาอยู่เหนือหรือใต้เส้นค่าเฉลี่ย 50 กับ 200 วัน', 'อ่านมุมมอง (เซ็ตอัปขาขึ้น ยังไม่ชัด หรือขาลง) แล้วดูหลักฐานแต่ละบรรทัดข้างใต้', 'ดูแผนเทรด: โซนเข้าซื้อ จุดที่ยอมรับว่าผิด (ตัดขาดทุน) และเป้าทำกำไร', 'ไล่ดูข่าวกับอารมณ์ตลาดว่ามีอะไรจะเปลี่ยนภาพไหม', 'ใส่ไม้เล็ก ๆ อย่าใช้เงินที่เสียไม่ได้'],
  planTerms: [['โซนเข้าซื้อ', 'ช่วงราคาที่ซื้อแล้วได้เปรียบสุด เพราะอยู่ใกล้แนวรับ วางจุดตัดขาดทุนได้ใกล้'], ['จุดตัดขาดทุน (SL)', 'จุดที่ยอมรับว่าคิดผิด แล้วขายออกเพื่อจำกัดการขาดทุน'], ['จุดทำกำไร (TP1/2/3)', 'ราคาที่ทยอยขายทำกำไรตอนราคาขึ้น ส่วนใหญ่คือแนวต้านถัดไป'], ['ATR (14)', 'ราคาขยับเฉลี่ยต่อวัน เราวาง SL ต่ำกว่าโซน 1 ATR จะได้ไม่โดนสะบัดหลุดง่าย ๆ'], ['ได้ : เสีย (Reward : risk)', 'กำไรที่น่าจะได้ หารด้วยขาดทุนที่อาจเสีย ควรได้ 1.5–2 : 1 ขึ้นไป'], ['VWAP', 'ราคาเฉลี่ยที่คนจ่ายจริง โดยให้น้ำหนักวันที่ซื้อขายเยอะมากกว่า'], ['มุมมอง: เซ็ตอัปขาขึ้น / ยังไม่ชัด / ขาลง', 'เซ็ตอัปขาขึ้น = เทรนด์ โมเมนตัม และ Reward เข้าทางบนแท่งรายวันที่ปิดแล้ว ยังไม่ชัด = เข้าทางบางส่วน ไม่ครบ ขาลง = ราคาอยู่ใต้เส้น 50 วันและไม่อยู่เหนือเส้น 200 วัน เป็นข้อเท็จจริงของเทรนด์ ไม่ใช่คำแนะนำ สถานะอ่านจากแท่งรายวันที่ปิดล่าสุด']],
  language: 'ภาษา', theme: 'ธีม', auto: 'อัตโนมัติ', light: 'สว่าง', dark: 'มืด', about: 'เกี่ยวกับแอป', aboutTxt: 'ราคาดึงสดจาก API สาธารณะของกระดานเทรด ส่วนบทวิเคราะห์อัปเดตทุกเช้าราว 8:30 เวลาญี่ปุ่น', version: 'เวอร์ชัน',
}
};
/* v4 additions */
Object.assign(I18N.en, { status: 'Data status', defimap: 'DeFi map', delta: 'Delta-neutral', bigpicture: 'Big Picture', rotation: 'Rotation', breadth: 'Market health', onchain: 'On-chain', chains: 'Chains', bridges: 'Bridges', flows: 'Flows', health: 'Health', menu: 'Menu' });
Object.assign(I18N.th, { status: 'สถานะข้อมูล', defimap: 'แผนที่ DeFi', delta: 'Delta-neutral', bigpicture: 'ภาพใหญ่', rotation: 'Rotation', breadth: 'สุขภาพตลาด', onchain: 'ออนเชน', chains: 'เชน', bridges: 'บริดจ์', flows: 'กระแสเงิน', health: 'สุขภาพเชน', menu: 'เมนู' });
I18N.en.tabs.lev = 'Leverage'; I18N.th.tabs.lev = 'เลเวอเรจ';
I18N.en.tabs.flow = 'Order flow'; I18N.th.tabs.flow = 'แรงซื้อขาย'; // v94 flow.js, loaded when the tab opens
I18N.en.tabs.opt = 'Options'; I18N.th.tabs.opt = 'ออปชัน'; // v111 options.js, loaded when the tab opens

Object.assign(I18N.en, {Insufficient:'Insufficient data'});
Object.assign(I18N.th, {Insufficient:'ข้อมูลไม่พอ'});

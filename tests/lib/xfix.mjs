// v118: sample X rounds for tests (made-up handles and post ids; never published).
export const nar = (id, k, o = {}) => ({
  id, title: { en: `Sample narrative ${id}`, th: `กระแสตัวอย่าง ${id}` },
  summary: { en: 'People on X share charts and argue about what it means.', th: 'คนบน X แชร์กราฟและถกกันว่าหมายความว่าอย่างไร' },
  trend: 'rising', posts_n: 1000 + k * 100, posts_prev: 600, coins: k % 2 ? ['HYPE'] : ['ZEC'], confirmed: k % 2 === 1,
  ...(k % 2 === 1 ? { confirm_src: { n: 'The Block', u: 'https://www.theblock.co/' } } : {}),
  posts: [1, 2, 3].map((j) => ({ h: `sample_${j}`, u: `https://x.com/sample_${j}/status/${1900000000000000000n + BigInt(k * 10 + j)}`, at: o.at || '2026-12-25T06:00:00+09:00', t: { en: 'A short paraphrase of the post.', th: 'สรุปสั้นๆ ของโพสต์' }, likes: 100 * j })),
  ...(k < 5 ? { detail: { says: { en: ['Point one.', 'Point two.'], th: ['ประเด็นแรก', 'ประเด็นที่สอง'] }, other: { en: 'Some disagree.', th: 'บางคนไม่เห็นด้วย' } } } : {}),
  ...o.extra
});
export const round = (date, slot, gen, n = 10, ids) => ({
  schema: 1, id: `${date}-${String(slot).padStart(2, '0')}`, date, slot, generated_at: gen,
  window: { from: new Date(Date.parse(gen) - 8 * 36e5).toISOString(), to: gen },
  narratives: Array.from({ length: n }, (_, k) => nar((ids && ids[k]) || `story-${k + 1}`, k, { at: new Date(Date.parse(gen) - 2 * 36e5).toISOString() }))
});

# News editions: how each one is generated

The **News** menu (`#/narrative`) reads `narrative.json`. A scheduled agent adds a new edition twice a day (docs/antigravity.md):

| Slot | JST | Label (EN / TH) | Window covered |
|---|---|---|---|
| `am` | 08:00 | Overnight / US session · ฉบับเช้า: ช่วงตลาดสหรัฐฯ | previous 20:00 → 08:00 |
| `pm` | 20:00 | Asia & Europe day · ฉบับค่ำ: ช่วงเอเชีย & ยุโรป | 08:00 → 20:00 |

Keep the newest **14 editions**, newest first, and drop the oldest when you add one. Never change an edition that is already published.

Since v114 the routine runs **without X**. The X steps it used before are archived in `docs/grok-x-mode.md`.

## 0. Start
```bash
git fetch origin main && git checkout -B ai/update origin/main     # always start from the latest main
node scripts/ai_context.mjs --slot am        # or pm. Writes ai_context.json (never commit it)
```
`ai_context.json` holds the window, Fear & Greed, price moves over the window for the most traded Hyperliquid perps (with the `chg` text
ready to paste), the Telegram posts and RSS news inside the window, the **wire** (up to 60 headline stories still running in the window, with
duplicate reports from several outlets already merged into one story), the **hack list** (DefiLlama, last 30 days), the next 8 days of the
calendar, and the previous edition's stories and story ids. **Every number you write comes from this file or from a page you opened. Never from memory.**

## 1. Gather (free, no keys)
1. **Read `ai_context.json` first.** It is the base of the edition.
2. **Telegram** (`ai_context.telegram`, from `data/telegram.json`, refreshed every 30 min):
   - **T1** official: `binance_announcements`, `hyperliquid_announcements`.
   - **T2** news desks: `the_block_crypto`, `cointelegraph`, `wublockchainenglish`.
   - **T3** fast signal: `BWEnews` (Korean/Chinese exchange listings, its own coin matching "could be wrong"), `WatcherGuru` (much is not crypto).
     A T3 post is a lead, never a source on its own: use it only when a T1/T2 post or an article confirms the same fact, and cite both.
   - Cite a post by its `u` (`https://t.me/<channel>/<id>`) and copy its `at` into the source. Never write a t.me link that is not in the file.
3. **RSS news** (`ai_context.news`, from `news.json`, refreshed every 3 h) and Google News RSS for anything else, for example
   `https://news.google.com/rss/search?q=bitcoin+when:1d&hl=en-US&gl=US&ceid=US:en`, a second query for US macro (Fed, CPI, jobs, earnings, oil, gold).
   Open each article you use and cite **the publisher's URL**, never the news.google.com link.
   **Read the page itself, never a search snippet or a headline.** A fact goes in only if you saw it on the page you cite. If that page will not open
   (403, "Just a moment…", a paywall), the fact needs a second source that opens, or it stays out.
4. **The wire** (`ai_context.wire`, from `data/wire.json`, refreshed every 3 h): the wider list to pick stories from, best first.
   - Each entry is **one story**. `reports` are the same story from different outlets, `publishers` is how many outlets ran it,
     `cats` is a rough topic tag (hack, reg, exchange, etf, macro) from keywords: check it, it can be wrong.
   - **Merge duplicates.** Two reports of the same event are one item in the edition, written from all of them together, with up to
     **3 sources** (the best ones: T1 first, then the desks that broke or added to it). Never write the same event twice in one edition,
     not even in two different sections.
   - A report with `gn` is a Google News pointer, not a source: open it (or search the publisher's site for the title) and cite the publisher's
     own article URL. A report with `u` is the publisher's URL already.
   - Many outlets is a signal, not proof. The rules of step 3 still apply: read the page you cite.
5. **Hacks** (`ai_context.hacks`, from `data/hacks.json`, DefiLlama): `summary` is the last 30 days, `recent` the incidents of the last 3 days.
   Use it with the wire's `hack` stories for the `hacks` section (schema below).
6. **Primary sources** for any market number not in `ai_context.json`: Fed, BLS, BEA, US Treasury, SEC, company IR, exchange announcement pages,
   Farside or SoSoValue for ETF flows, project blogs and docs.
   - If two sources disagree, use the primary source's figure.
   - If you cannot verify a claim, drop it, or keep it in `concerns` with `"confirmed": false`.
7. **Prices and moves:** take them from `ai_context.moves` (Hyperliquid). `winners` / `losers` come from `moves.winners` / `moves.losers`
   (coins with at least $20M of 24 h volume): paste the row's `text` as `chg`. Leave a list empty rather than use a move you did not measure.

## 2. Source rules
- **T1:** official project, founder, foundation, exchange, government or regulator channels and pages, explorers, primary press releases.
- **T2:** research firms, data providers, on-chain analysts and major news outlets.
- **T3:** fast signal or community channels. Only together with a T1 or T2 source for the same claim.
- Every item has at least one `src` entry `{n, u, tier}`, plus `at` (ISO) when you know when the source was published: always for Telegram posts.
  Link the exact post or article.
- Write neutral, factual language. No price calls, no predictions, no financial advice.
- **No price-prediction or price-forecast articles as sources** (they are opinions about the future), and **no new x.com links**: you cannot open X, so you cannot
  check what a post says. Cite the same news from the project's site, a T1/T2 Telegram post or an article. X links already in older editions stay as they are.
- **Causes:** say a move was caused by something only when a source says so, and name it ("ETF outflows of $281M, per Farside, came the same day …" or
  "… per The Block"). Otherwise put the news and the move side by side as two facts.
- Do not describe "the mood on X" or count mentions: there is no X data. Describe what the sources and the numbers show.

## 3. Schema (`schema: 1`)
```jsonc
{ "updated": "ISO+09:00", "schema": 1, "editions": [ {
  "id": "2026-11-03-am", "date": "2026-11-03", "slot": "am|pm|special",
  "label": {"en": "...", "th": "..."}, "generated_at": "ISO+09:00", "window": {"from": "...", "to": "..."},   // window from ai_context.window
  "top": {"en": [5 lines], "th": [5 lines], "src": [Src]},              // the 5 most important things of the window, one line each
  "highlights": [{"en": "...", "th": "...", "link": "#/narrative"}],   // optional: 1-3 short, factual lines for the bell panel
  "narratives": [{"title": {en,th}, "body": {en,th}, "dir": "rising|fading", "momentum": null, "src": [Src],
                  "story": "btc-capitulation", "syms": ["BTC", "ETH"]}],
  "macro":     [{"title": {en,th}, "body": {en,th}, "src": [Src], "story": "...", "syms": [...]}],   // 1-3 items
  "hacks":     [{"title": {en,th}, "body": {en,th}, "src": [Src], "story": "...", "syms": [...],      // 0-3 items, only when there was one
                 "project": "EVAA", "chain": "TON", "date": "YYYY-MM-DD", "usd": 1171793, "llama": "EVAA Protocol"}],
  "catalysts": [{"date": "YYYY-MM-DD", "at": "ISO (optional)", "title": {en,th}, "src": [Src]}],
  "winners":   [{"sym": "HYPE", "chg": "+2.3% 08:00 → 20:00 JST (Hyperliquid)", "why": {en,th}, "src": [Src]}],
  "losers":    [ ...same shape as winners ],
  "concerns":  [{"title": {en,th}, "body": {en,th}, "src": [Src], "confirmed": true|false, "story": "...", "syms": [...]}],
  "posts":     [{"h": "the_block_crypto", "n": "The Block", "tier": "T1|T2", "u": "https://t.me/...", "at": "ISO", "views": 0, "t": "short quote"}]   // optional
} ] }
// Src = {"n": "display name", "u": "url", "tier": "T1|T2|T3", "at": "ISO (optional; required for Telegram posts)"}
// Not written any more (they came from X; the page hides them when absent): "sentiment", "mentions". See docs/grok-x-mode.md.
```
- **Size:** `top` has **5 lines** (EN and TH). `macro` has **1-3** items. `hacks` has **0-3** items. Each item cites **1-3 sources**.
  An edition carries about 20-25 news items in total. Pick by importance, not to fill a quota: a quiet window can have fewer.
- **Hacks:** an exploit, theft, drain, phishing wave or security incident in the window, biggest or most relevant first.
  - `project`: the protocol or company hit. `chain`: where. `date`: the day it happened (UTC). `usd`: the loss in USD as a number, or `null` if no source gives one.
  - `llama`: the incident's `name` exactly as in `ai_context.hacks.recent`, when DefiLlama lists it. Then `usd` must be DefiLlama's figure
    (the gate checks it), and the body can add a different figure only with "per <source>".
    Not on DefiLlama yet: leave `llama` out and cite at least one T1/T2 source that gives the amount.
  - `body`: what happened, how (in plain words: "a bug in how the bridge checked deposits", not jargon), how much, whether funds were frozen or returned,
    and what users should know (paused deposits, affected chain). Facts only, no blame beyond what sources say.
  - `syms`: only coins the hack touches directly (the chain it happened on, the token that was drained).
  - An incident with no loss figure and no T1/T2 source stays out, or goes in `concerns` with `"confirmed": false`.
- **At least 2 narratives.** `momentum` is `null`: there is no measured score without X. `dir` (rising/fading) stays editorial, with evidence in `body`.
- **Posts (optional):** up to 5 notable T1/T2 Telegram posts from the window, copied from `ai_context.telegram` (`h` = channel, `n` = channel name,
  `views` and `at` as in the file, `t` = a short quote or paraphrase in English).
- **Sentiment:** the page shows the live Fear & Greed on the newest edition, so leave `sentiment` out.
- **Diff:** the page compares narrative titles (EN) with the previous edition, so keep a narrative's `title.en` while the story continues.
- **Tracking:**
  - `story`: a short, stable kebab-case id. **Reuse the id from `ai_context.previous_edition.stories` while the story continues, even if you rename the title.**
    A new id only for a new story. The News page links items with the same id into one thread.
  - `syms`: the coins the story is about, as Hyperliquid tickers, at most 3, most important first. Leave it out for a story about no coin.
  - The page shows, per coin, the move from the story's **first timed source** to now. A source is timed by its `at`, so copy `at` from Telegram posts
    and write the article's publication time when you know it.
- **Thai (every `th` field): first read `docs/thai_style.md`.** Write the EN, then write the TH natively from the same facts, as a Thai trader would post it
  (Siam Blockchain tone). Do not mirror English sentence order; no `;` or `—`; short sentences; keep long/short/funding/OI/ATH/TVL/perp/spot/tickers in English.
  Then run `python3 scripts/validate.py thai`, rewrite any WARN item, and read the 3 spot-check lines it prints.

## 4. Check → push to ai/update → the gate publishes
```bash
git fetch origin main                                   # check_ai compares with GitHub: a stale origin/main fails
node scripts/check_ai.mjs --base origin/main --links   # must end "OK check_ai". Fix every FAIL line, read every WARN line
python3 scripts/validate.py thai
git add narrative.json && git commit -m "News: <date> <slot> edition" && git push -f origin ai/update
```
- **Never push to `main`.** The `ai gate` workflow (`.github/workflows/ai-gate.yml`) takes `narrative.json` from `ai/update`, runs the same checks plus
  page tests in English and Thai on desktop and phone, and only then publishes it to main and starts the news archive.
- After about 5 minutes, check that it went live:
  `curl -s https://nongbirb.github.io/crypto-watch/narrative.json | python3 -c "import json,sys;print(json.load(sys.stdin)['editions'][0]['id'])"`.
  If it did not, open `https://api.github.com/repos/nongbirb/crypto-watch/actions/runs?branch=ai/update&per_page=1` and say in your summary
  that the gate failed. Never push the same edition to main yourself.

## Recovery and freshness
- One run per slot. Never add a duplicate schedule to cover a failed run.
- If a slot was missed, publish one `special` catch-up edition with its real `generated_at` and coverage window, not a backdated AM/PM edition. Say that it is delayed.
- The page marks an edition overdue 45 minutes after the scheduled slot if it was generated more than 15 minutes before that slot.
- `catalysts[].at` optionally carries an ISO time and is shown in the viewer's timezone; `date` is the fallback.
- Empty winners or losers are allowed when no move was measured. Dated returns are not labeled current prices.

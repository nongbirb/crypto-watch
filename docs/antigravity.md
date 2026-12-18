# Morning and evening AI updates (v114)

Three parts of the site are written by an AI agent on a schedule, not by a build script:

| What | File | Instructions | When (JST) |
|---|---|---|---|
| News page edition | `narrative.json` | `NARRATIVE.md` | 08:00 and 20:00 daily |
| Daily analysis on each coin page, calendar | `judgment.json`, `calendar.json` | `update_judgment.md` | 08:40 daily (Mondays also the weekly report) |

Until 2026-12-16 a Grok agent did this with X data. Since v114 it runs without X on any agent that can clone the repo, run `node` and `python3`, open web pages
and push a branch: Google Antigravity Remote Agents (Google AI Pro), a Claude Code scheduled task, or a person by hand. The X steps are kept in `docs/grok-x-mode.md`.

## How a run works
```
GitHub Actions, every 30 min     data/telegram.json  (7 public Telegram channels, scripts/build_telegram.py)
GitHub Actions, every 3 h        news.json           (RSS)
                                        │
agent:  node scripts/ai_context.mjs --slot am|pm|judgment   →  ai_context.json  (every number the run may use)
agent:  writes narrative.json / judgment.json / calendar.json following NARRATIVE.md / update_judgment.md
agent:  node scripts/check_ai.mjs --base origin/main --links   (must end "OK check_ai")
agent:  git push -f origin ai/update                           (never main)
                                        │
GitHub Actions "ai gate"  takes only those files from ai/update onto the latest main, runs check_ai + Thai check + page tests
                          (every coin page and the News page, English and Thai, desktop and phone), then publishes to main.
                          Anything fails → nothing is published, the run is red, GitHub emails the pusher.
```

What `scripts/check_ai.mjs` refuses:
- missing fields, wrong enums, an edition without 3 top lines in both languages, fewer than 2 narratives, a coin from `tokens.json` without an entry;
- a source without a link, a T3 source with no T1/T2 source beside it, a redirect link (news.google.com, t.co);
- a Telegram link that is not in `data/telegram.json` (a made-up post), or a post time that does not match;
- a dead link (404/410 or a host that does not resolve). Sites that block bots (401/403/429) only warn;
- prediction or advice wording ("will rise", "good entry", "avoid this"...), a time stamp that is not the time of the run;
- a change to an edition that was already published, more than 2 new editions at once, a rewritten weekly report;
- (v117) an edition thinner than Grok's: fewer than 5 narratives, 2 macro, 5 concerns or 5 catalysts, short bodies, fewer than 60 links,
  no on-chain story, no computed `sentiment`;
- (v117) a refreshed coin without support and resistance prices in `watch` and `verdict_note`, with prices in `what`, a short `take` or
  `sentiment_note`, no funding figure or no on-chain fact; a `market_note` that is not 5 lines;
- (v117) an unlock without `utc`, with a JST `time` that is not `utc` + 9 h, a note whose "HH:MM UTC" does not match, a general calendar link,
  no `vs_vol`, or an `impact` that breaks the rule in update_judgment.md.

## Set up Google Antigravity (Google AI Pro, personal account)
Remote Agents and Automations are rolling out to Google AI Pro and Ultra personal accounts (https://antigravity.google/docs/remote-agents).
1. In Antigravity, connect GitHub (OAuth) and attach the repository `nongbirb/crypto-watch`.
2. Setup script of the environment (runs in each new conversation): nothing is required beyond `git`, `node` 20 or newer and `python3`. If the image lacks Node:
   `curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y nodejs`.
3. Settings → Models → **Enable AI credit overages: Off**, so a run waits for quota instead of using paid credits.
4. Create three Automations with the prompts below. Automations start up to 15 minutes after the set time.
   The docs do not say which timezone the schedule uses: after the first run, check its start time and move the schedule if it ran 9 hours off
   (08:00 JST = 23:00 UTC the day before, 20:00 JST = 11:00 UTC, 08:40 JST = 23:40 UTC).
5. Run each Automation once by hand and check the `ai gate` run in the Actions tab turns green and the site shows the new edition.

### Automation 1: News, morning (daily 08:00 JST)
```
Repository nongbirb/crypto-watch. Write the morning (am) News edition.
Follow NARRATIVE.md exactly, from section 0 to section 4:
- start with: git fetch origin main && git checkout -B ai/update origin/main && node scripts/ai_context.mjs --slot am
- use only numbers from ai_context.json or pages you opened; cite Telegram posts by their t.me link and copy their "at"
- open every page you cite and use only what it says, never a search snippet; if a page will not open, find a second source or leave the fact out
- no price-prediction/forecast articles, no new x.com links, and never say news caused a move unless the source says so (then write "per <source>")
- depth (NARRATIVE.md "Depth"): 6-8 narratives, 6-9 concerns, 2-4 macro, 8+ catalysts, 5-10 Telegram posts, 70+ links, full bodies with figures,
  one "On-chain & positioning" narrative from ai_context.onchain, and "sentiment" copied from ai_context.sentiment
- write English first, then natural Thai following docs/thai_style.md
- run git fetch origin main, then node scripts/check_ai.mjs --base origin/main --links until it prints "OK check_ai", and python3 scripts/validate.py thai
- commit only narrative.json and push with: git push -f origin ai/update  (never push to main)
- 5 minutes later confirm the live site shows the new edition id; if not, report that the ai gate failed.
End with a 3-line summary: edition id, top 3 stories, any warning.
```

### Automation 2: News, evening (daily 20:00 JST)
Same as Automation 1 with `pm` instead of `am` ("Write the evening (pm) News edition", `--slot pm`).

### Automation 3: Daily analysis (daily 08:40 JST)
```
Repository nongbirb/crypto-watch. Do the daily judgment update.
Follow update_judgment.md exactly, steps 0 to 5:
- start with: git fetch origin main && git checkout -B ai/update origin/main && node scripts/ai_context.mjs --slot judgment
- for every coin in tokens.json update judgment.json (English and Thai), sentiment from news, funding, open interest, Fear & Greed and ai_context onchain (no X)
- never change "what" (it describes the coin; no prices). watch line 1 = supports, line 2 = resistances, copied from ai_context levels with their dates;
  verdict_note names the nearest support and resistance; take 300-700 chars; sentiment_note 220-600 chars with funding and an on-chain fact; market_note 5 lines
- funding is the 24 h average in ai_context.json: about +0.0013%/hr (11% APR) is Hyperliquid's default and means neutral
- news per coin: published in the last 48 h, opened and read by you (never a search snippet), no price-prediction/forecast articles, no x.com links
- never say news drove, boosted or triggered a move unless the cited article says so (then write "per <source>"); state the news and the move as two facts
- update calendar.json with verified dates for the next 60 days. Unlocks: utc = the source's UTC time, date/time = JST (UTC+9), link the token's own
  DefiLlama page or the project, value_usd/supply_pct/vs_vol from that page, impact by the rule in update_judgment.md
- if today is Monday, also build the weekly report (the "Weekly report v1" section)
- run git fetch origin main, then node scripts/check_ai.mjs --base origin/main --links until it prints "OK check_ai", and python3 scripts/validate.py thai
- commit only judgment.json, calendar.json (and a new reports/ file on Monday) and push with: git push -f origin ai/update  (never main)
- 5 minutes later confirm the live judgment.json shows your "updated"; if not, report that the ai gate failed.
End with a 3-line summary.
```

Run the news edition first: both routines push to `ai/update` with `-f`, so two runs at the same time would overwrite each other. 08:00 and 08:40 keep them apart.

## Check a run without publishing
Actions → **ai gate** → Run workflow → branch `ai/update` (or any branch), **dry run** ticked: all checks run, nothing is published.

## If a run fails or quota runs out
- Nothing broken reaches the site: the gate publishes only checked files. The News page marks an edition overdue 45 minutes after its slot.
- Run the Automation again by hand, or let any other agent (a Claude Code scheduled task, a person) follow the same instructions: the gate works the same for all of them.
- A missed slot gets one `special` catch-up edition with its real time (NARRATIVE.md, "Recovery and freshness").

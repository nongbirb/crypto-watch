# "On X right now" card (v118): the Grok X round

Google Antigravity still writes the News edition and the coin analysis (`docs/antigravity.md`). Grok does one job only: three times a day it
reads X and writes what people there are talking about. The News page shows it as the **On X right now / กระแสบน X ตอนนี้** card.

| What | File | Branch | When (JST) | Gate |
|---|---|---|---|---|
| X round (up to 10 narratives) | `x_now.json` | `ai/x` (force-pushed every run) | 08:00, 16:00, 23:00 | `.github/workflows/x-gate.yml` |

```
Grok:  git checkout -B ai/x origin/main → reads data/x-archive.json → searches X → writes x_now.json
       node scripts/check_x.mjs x_now.json --links   (must print "OK check_x")
       git push -f origin ai/x                        (never main)
GitHub Actions "x gate": takes only x_now.json from ai/x, runs check_x, adds the round to data/x-archive.json (7 days),
       checks the News page renders it (tests/xnow-ui.mjs), publishes data/x-archive.json to main.
Site:  xnow.js reads data/x-archive.json. Nothing on the site calls an AI.
```

Grok has its own file, branch and gate, so a failed or missing X round never touches the Google edition, and the Google runs (which
force-push `ai/update`) never overwrite Grok's work.

## What the card does with missing rounds
- **On time:** the latest round, 3 narratives first, "Show more" for the rest (up to 10). The top 5 have "Read more".
- **One round missed** (no new round 1 hour after the slot): keeps showing the last round with a note saying how old it is.
- **Older than 12 hours** (for example Grok's usage ran out): hides the old narratives and shows the latest posts from `data/telegram.json`
  (fetched every 30 minutes by `telegram.yml`, no AI). The card comes back by itself with the next round; there is nothing to backfill.
- **No round yet** (before the first run): the card is hidden.
- **History:** "Unread" lists everything since your last visit (a narrative that ran over several rounds shows once, with how long it ran);
  "By round" opens any round of the last 7 days. A round Grok did not post shows as "missed".

## Set up Grok (once)
1. Merge the pull request that adds this file.
2. Turn off Grok's old scheduled tasks (the old News and daily-analysis prompts), so it does not write `narrative.json` or `judgment.json` any more.
3. Run the prompt below **once by hand**. Then open the repository's **Actions** tab: the "x gate" run should turn green, and the News page shows the card.
   If it is red, open the run: the "Check the round" step lists what to fix. The Google edition is not affected either way.
4. When the manual run is green, schedule the same prompt at **08:00, 16:00 and 23:00 Asia/Tokyo**. If Grok schedules in UTC: 23:00, 07:00 and 14:00 UTC.

### Prompt (paste as is)
```
Repository nongbirb/crypto-watch. Write one "On X right now" round for the News page. Do only this job: never edit narrative.json,
judgment.json, calendar.json or any other file, and never push to main.

1. git fetch origin main && git checkout -B ai/x origin/main
2. Work out the round, in Asia/Tokyo time. slot = the hour of this run's slot, one of 8, 16, 23 (if run by hand or late, the latest of
   these that has passed). date = the JST date of that slot. id = "<date>-<slot as 2 digits>", e.g. "2026-12-25-08".
   window.from = the previous slot (08:00 → 23:00 the day before, 16:00 → 08:00, 23:00 → 16:00); window.to = now.
3. Read data/x-archive.json if it exists. rounds[0] is the previous round: reuse its "id" for a narrative that is still going, and take
   posts_prev from its posts_n. A narrative not in the previous round is trend "new" with posts_prev null.
4. Search X with your X tools over the whole crypto market (not only our coins), within the window, excluding retweets:
   - find the narratives people are actually talking about; count approximate posts per narrative in the window;
   - rank by size AND by how many different credible accounts talk about it (T1/T2 lists in sources_tiers.json, accounts older than
     about 6 months, real engagement). Skip giveaways, "like & RT" bait, bots, impersonators and every handle on the blocklist in
     sources_tiers.json. One account posting a lot is not a narrative.
   - keep only narratives that are really big. Up to 10; fewer when the round is quiet (0 is allowed).
5. For each narrative decide "confirmed": true only if you opened a news page (not X) that reports the same thing; put it in
   confirm_src {n: outlet name, u: the page link}. data/telegram.json, news.json and narrative.json can help you find one.
   Otherwise confirmed false: the card then says "Only on X".
6. Write x_now.json exactly in the shape in docs/grok-x-now.md ("File shape"):
   - title and summary in English and natural Thai (docs/thai_style.md); summary 1-2 sentences of what people say, neutral, no advice,
     no price predictions ("will rise", "good entry" are refused);
   - 2-3 real posts per narrative: handle, the exact https://x.com/<handle>/status/<id> link, its time, a short paraphrase, likes;
   - only the top 5 get "detail": 2-4 lines of what people are saying and one line on the other side, English and Thai.
     Ranks 6-10 have no detail (saves usage).
   - coins: tickers in capitals, up to 6; trend: new | rising | steady | fading, from posts_n against posts_prev.
7. Run: node scripts/check_x.mjs x_now.json --links
   Fix every FAIL line and run it again until it prints "OK check_x".
8. git add -f x_now.json && git commit -m "X round <id>" && git push -f origin ai/x
9. Answer in 3 lines: the round id, the number of narratives with the top 3 titles, and any warning check_x printed.
```

## File shape (`x_now.json`)
```json
{
  "schema": 1,
  "id": "2026-12-25-08",
  "date": "2026-12-25",
  "slot": 8,
  "generated_at": "2026-12-25T08:06:00+09:00",
  "window": { "from": "2026-12-24T23:00:00+09:00", "to": "2026-12-25T08:06:00+09:00" },
  "narratives": [
    {
      "id": "hype-buyback-record",
      "title": { "en": "HYPE buybacks hit a record", "th": "ยอดซื้อคืน HYPE ทำสถิติใหม่" },
      "summary": { "en": "Posts share daily buyback charts and compare them with fee income.", "th": "โพสต์ส่วนใหญ่แชร์กราฟยอดซื้อคืนรายวันและเทียบกับรายได้ค่าธรรมเนียม" },
      "trend": "rising",
      "posts_n": 3100,
      "posts_prev": 1300,
      "coins": ["HYPE"],
      "confirmed": true,
      "confirm_src": { "n": "The Block", "u": "https://www.theblock.co/post/..." },
      "posts": [
        { "h": "handle", "u": "https://x.com/handle/status/1234567890123456789", "at": "2026-12-25T06:12:00+09:00",
          "t": { "en": "Short paraphrase", "th": "สรุปสั้นๆ" }, "likes": 1240 }
      ],
      "detail": {
        "says": { "en": ["...", "..."], "th": ["...", "..."] },
        "other": { "en": "...", "th": "..." }
      }
    }
  ]
}
```

What `scripts/check_x.mjs` refuses: a wrong id/slot/date, a `generated_at` more than 3 hours from now or outside the slot, more than 10
narratives, a duplicate id, missing English or Thai, Thai text without Thai letters, an unknown trend, fewer than 2 or more than 3 posts,
a post link that is not `https://x.com/<handle>/status/<id>` or whose handle does not match, the same post twice, a blocklisted handle,
a post older than 48 hours, `detail` on ranks 6-10, a "confirmed" narrative without a news link (or with an X link), prediction or advice
wording, and (with `--links`) a news link that is gone (404/410) or whose host does not resolve.

It cannot check that a summary matches what the posts say. That is why every narrative links its posts and the card says so.

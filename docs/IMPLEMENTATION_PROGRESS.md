# Media > Trends & Intelligence: progress

Branch `feat/media-trends`. Updated 22 November 2026. Not deployed.

| Phase | Item | Status | Evidence |
|---|---|---|---|
| P0 | Audit of the existing app, branch, rollback | Done | `docs/ADR-001-media-trends-microfrontend.md` |
| P0 | Spec and schema draft in the repo | Done | `docs/trends/`, `database/drafts/SUPABASE_SCHEMA_STARTER.sql` (not run) |
| P0 | Trends Vercel project and Supabase project | Done 22 Nov 2026 | Vercel project `publicis-media-trends` (team maq5); Supabase resource `publicis-trends-db` created through the Vercel Marketplace with `--plan free`, connected to that project only. The database is empty: no schema has been run |
| P1 | Preview deployment of the Trends service | Done | Protected preview builds and serves under `/media/trends`; assets load from `/media/trends/_next`. Not mounted on the main site |
| P1 | Pages cannot leak when access is refused | Fixed | Found on the preview: a layout that hides its children still let Next.js send the page. Every page now checks access itself (`lib/gate.ts`, test "page guard") |
| P1 | Next.js app with `basePath: '/media/trends'` | Done | `apps/trends`; `next build` passes, 7 routes |
| P1 | Media shell, breadcrumb, four-tab row, local navigation, filters, search | Done | Checked in a local browser through one origin |
| P1 | Radar, Discover, Trend detail with labelled fixtures | Done | `TRENDS_FIXTURES=1`; refused in production (test) |
| P3 | Radar themes: words and phrases several publishers repeat | Built, not deployed | `themes` in `apps/trends/lib/cluster.ts`; counted, no AI. Filler-word list will need tuning as more headlines arrive |
| P1 | Client intelligence, Idea Lab | **Placeholder only** | Pages say they are not built; they wait for P2 and P4 |
| P1 | Sources page | Done | Lists four connectors, all "Not connected" |
| P1 | Arabic and right-to-left smoke check | Done | Arabic sample card renders right-to-left |
| P1 | Keyboard reachability | Partly | Tabs, navigation and filters are links in tab order; no screen-reader run |
| P1 | Mobile | Checked at 375 px | The four tabs wrap as on the existing Media page, none hidden, no sideways page scroll, cards in one column. **Gap:** no menu button to open the sidebar on a phone |
| P5 (early) | Fourth Media tab behind a flag, hash hand-off | Done, off by default | `test/access.test.js` "Media > Trends tab"; browser check with the flag on |
| P3 (early) | GDELT and RSS connectors, URL safety, canonical address, dedupe, backoff | Done as code and mock tests | `apps/trends/lib/connectors.ts`, `tests/connectors.test.ts` (13 tests). Not wired to any page, store or schedule |
| P2 | Schema as a reviewed migration | Done | `apps/trends/supabase/migrations/20261122120000_trends_core.sql`: the starter plus one tightening (all default privileges removed from the browser role). Applied to `publicis-trends-db` with `supabase db push`: 16 tables, all with row-level security, 20 policies |
| P2 | Access tests on a local database | Done | `supabase/tests/run.sh`: 22 checks (anonymous, viewer, admin, client member, other organisation, inactive user, self-promotion, writes) all pass |
| P2 | Supabase sign-in, profiles, client membership screens | Not started | Access still rests on the existing app's session check |
| P3 | Job runner, idempotent store, protected dispatch endpoint | Done | `lib/ingest.ts`, `app/api/jobs/dispatch/route.ts`; `tests/ingest.test.ts` against a real local Postgres: one run per window, failed windows retryable, repeats add nothing, errors stored as short codes |
| P3 | Sources page reads the real database | Done | Shows each source, last run, and signals stored |
| P3 | Dispatch on the Vercel preview | Works up to the source | 401 without the secret; with it the job is claimed and recorded in Supabase. One starter source is seeded: "GDELT: advertising and marketing news" |
| P3 | Live GDELT run | **Passed 22 Nov 2026** | After matching the settings of GDELT's own query builder (`mode=ArtList`, `maxrecords=75`, `timespan=1d`, no sort), the dispatch on the Vercel preview stored 71 real signals in Supabase (4 rows skipped as unusable, so the run is marked partial): 71 distinct addresses, all drafts, 18 publisher countries, no publish dates because GDELT gives none. A second dispatch ran nothing. Earlier the same day GDELT had refused every call, so it can be unreliable |
| P3 | Schedule (Vercel Cron) | Set | Once a day at 03:00 UTC on the Trends project. Daily is the limit that works on every Vercel plan; the first scheduled run has not happened yet |
| P4 | Grouping and momentum scores from real signals | Done | `lib/cluster.ts`, `lib/store.ts`; 9 new tests. On 22 Nov 2026 the 71 stored signals formed 7 draft groups. Velocity and persistence are reported as not measured until there are days of history. At least one group is a false match (two different legal notices with the same template wording), which is why review exists |
| P4 | Editorial review | Done, minimal | Admins of the existing app see drafts and can Approve, Hide or return to draft; every decision is written to the audit table. Viewers see approved trends only |
| P5 | Mounted on the main site | Done 22 Nov 2026 | Two rewrites in the main `vercel.json` to `publicis-media-trends.vercel.app`; `MEDIA_TRENDS_ENABLED=1` on the main project. Signed-in use through the rewrite has not been checked by me (I have no production login) |
| P3 | YouTube connector, manual entries, job table, source health | Not started | YouTube needs an API key; the rest need the database |
| P2, P4 to P6 | Database, auth, scoring store, AI, workflows, hardening | Not started | |

## Agency topics (22 Nov 2026, after owner feedback that the Radar showed general news)

- The placeholder source is disabled and its 71 signals and 7 groups are hidden.
- Sources are now nine trade feeds (Social Media Today, Hootsuite, Social Media Examiner, Marketing Dive, Adweek, Digiday, OOH Today, Campaign Middle East, Communicate) and six GDELT news searches (social platforms, branding and campaigns, OOH and digital OOH, paid media and lead generation, AI in marketing, Gulf marketing). Definitions: `apps/trends/supabase/seed/agency_sources.sql`.
- GDELT rows must have a topic word in the headline (`onTopic` in `lib/connectors.ts`), because GDELT matches words anywhere in an article.
- These sources are marked `autoApprove`: their headlines show without review, and an admin can still hide any item. This relaxes the package's review-everything rule at the owner's request for usable content.
- The Radar has a "Latest by topic" list of single headlines, because trade publications rarely word a story alike and so form few groups.
- First run: 110 headlines stored from the nine feeds. All six GDELT searches were rate-limited (run from a development machine); they have never returned data with the new topics. Feeds that refuse automated readers (Marketing Week, Search Engine Land, TechCrunch) are not used.
- **Not yet on the live site**: the Trends service's production deployment still runs the previous build.

## Verified

- `apps/trends`: `npx vitest run` 33 passed with the local database (27 without it); `npx tsc --noEmit` clean; `npx next build` succeeds.
- Existing app: `npm test` 94 passed (93 before, plus the flag test).
- Browser, both services on one local address: `/#/p/media` shows four tabs in order; the fourth opens `/media/trends` in the same tab with the Media shell and Trends selected; `/#/p/media/trends` lands on `/media/trends`; `/media/trends/discover?region=qatar&days=7` reloads to the same filtered view; Back from Trends returns to Geo Intelligence and Forward returns to Trends; an unknown trend returns 404; opening `/media/trends` signed out shows a sign-in message and no content.

## Not verified

- Anything on Vercel: rewrites, cookies through the rewrite, `_next` assets under the prefix on the real domain.
- The three original tabs with the flag on, beyond the planner loading and the Geo link resolving.

## Next tickets

2. Preview mount: add the two rewrites on a preview of the main site. Acceptance: the smoke table in `MEDIA_INTEGRATION.md` passes on the preview.
3. Security review of the session check in `apps/trends/lib/access.ts`.
4. P3: add the schedule, after checking the Vercel plan's cron limits, and watch a few days of runs for GDELT refusals.
5. Owner: name the publisher feeds that are approved for RSS, and the GDELT topics to follow. The seeded query is only a starter.
6. Owner: sign in on the live site, open the fourth Media tab and confirm it shows Trends and not the sign-in message (this proves the session passes through the rewrite). Then review the 7 draft groups.

## 2026-12-10: Social pulse (built, not live)

- New page `/media/trends/social`: posts about each followed topic from TikTok, Instagram and YouTube, best match first, with the counts on the day they were collected. An admin can hide a post (audit line `signal.hidden`).
- The posts are collected outside this service by the open-source last30days engine (pinned commit), run from `.github/workflows/trends-social.yml`, manual trigger only. It posts each topic's JSON to `POST /media/trends/api/ingest/social`, which needs the bearer `SOCIAL_INGEST_SECRET`. Topics: `apps/trends/social-topics.txt`.
- **This reverses the package rule "No unofficial social scraping"**, at the owner's request on 2026-12-10: TikTok and Instagram posts come through ScrapeCreators, a paid provider that reads public pages without a licence from the platforms. The Sources page and the Social pulse page say so. YouTube comes through yt-dlp search, not the official Data API.
- Kept per post: link, first 300 characters of the caption, date, counts. Social posts are a new source kind `social` (migration `20261210120000_social_source_kind.sql`) and are left out of the Radar headlines and the story groups.
- Cost measured on 2026-12-10: one topic at normal depth used 15 ScrapeCreators credits; the free allowance was 100.
- Verified locally: `npx vitest run` 54 passed with the local database (46 without it); `npx tsc --noEmit` clean; `npx next build` succeeds; in the browser, signed in as a local admin, two real trial runs showed on the page, a repeat run added nothing, Hide removed a post and wrote the audit line, the Radar stayed free of social posts; the endpoint answered 401 without the secret and 400 to a body that is not an export.
- Not verified: the workflow itself (never run on GitHub; yt-dlp is often refused from GitHub's addresses), a viewer account (no Hide button expected), narrow screens, Arabic captions.
- First run on GitHub, 2026-12-10 (run 48552175986): 34 posts across the four topics, now live. YouTube refused yt-dlp from GitHub's addresses, so the engine paid ScrapeCreators for YouTube too: about 22 credits a topic, not 15. The run used the last 76 credits and the fourth topic got no YouTube. Fixed after it: the page and the Sources page now say YouTube can come through ScrapeCreators, and a 0 like or comment count on YouTube is read as unknown (the engine writes 0 when the count is missing).
- Un-hide, 2026-12-10: an admin sees a "Hidden posts" list at the foot of Social pulse and can put a post back ("Show again"), with a `signal.shown` audit line. Verified locally: 56 tests with the local database, and in the browser as the local admin (post returned to its topic, audit line written). Not checked: a viewer account, narrow screens.
- Viewer and narrow-screen check, 2026-12-10 (local): a member account gets the posts but no Hide button, no hidden list and no hidden post text, and its hide and show-again requests change nothing (an admin's same request does). At 375px the topic cards ran off the right edge (fixed 380px minimum); they now shrink to the screen.
- Arabic captions check, 2026-12-10 (local, invented posts): found and fixed three things. A caption cut through the middle of an emoji left half a character, which failed page hydration in the browser (any language): captions are now cut by whole character, on the page and when stored. An Arabic topic name reordered its heading ("posts · collected … 6"): only the name is now direction-isolated. Arabic captions were left-aligned on their last line: they now align right. Not changed: press headline titles in `lib/connectors.ts` and `lib/store.ts` still use the old 300 cut (stored only, at worst a replacement mark at the end).
- Wording and headline cut, 2026-12-11: a time under one hour now reads "less than an hour ago" instead of "0 h ago" (Social pulse, the Radar headline list, the Sources page). Press headlines (GDELT, RSS) and trend titles are now cut by whole character like social captions, so a long headline can no longer end in half an emoji. Evidence: type check clean, 50 tests pass (2 new: the wording, a 301-character emoji headline), build ok. The 9 database tests were not run locally: the local Docker did not answer.
- Social pulse region filter, 2026-12-14: Global / Qatar / GCC / MENA chips on Social pulse, in the address bar like the Radar's. None of the three platforms gives a usable country (the engine drops TikTok's), so a region means the region a topic was searched for: a line in `social-topics.txt` may start with `qatar | `, `gcc | ` or `mena | `, the runner sends it as `?region=`, the ingest refuses an unknown region (400) and stores the region's countries in `signals.about_countries` (no migration). A Qatar search shows under Qatar, GCC and MENA; a GCC search under GCC and MENA; Global shows everything. The page says a region is not where the creator or viewers are. Evidence: type check clean, 61 tests pass six runs in a row (2 new; one older test made independent of a score tie that flipped its order), build ok; local check with two invented regional posts (removed afterwards): each chip shows the right topics, an unknown region falls back to Global, empty Qatar view explains itself, 375px fits with no spill. No regional topic is in the runner's list yet, so the live Qatar/GCC/MENA views are empty until one is added and run (credits are 0).
- Social pulse sources and credits, 2026-12-14: a "Where the posts come from" card at the top of Social pulse lists TikTok, Instagram and YouTube with how each is reached, posts in the last 30 days and when they were last collected. Admins also see the live ScrapeCreators balance (`GET https://api.scrapecreators.com/v1/account/credit-balance`, field `creditCount`; checked by hand: it answers at 0 credits), an estimate of topic searches left at about 22 credits per topic, and a Top up link to app.scrapecreators.com. The key stays on the server (`SCRAPECREATORS_API_KEY` on the Trends Vercel project); without it the card says the balance is not connected; a failed read says so and never shows a guessed number. Evidence: type check clean, 62 tests pass with the local database (1 new: key sent only to ScrapeCreators, bad answers read as unknown), build ok, local admin view at desktop and 375px (no spill).
- To go live: apply the migration to the Trends database, set `SOCIAL_INGEST_SECRET` on the Trends Vercel project, add `SOCIAL_INGEST_SECRET` and `SCRAPECREATORS_API_KEY` as GitHub Actions secrets, deploy the Trends service, then run the workflow once.

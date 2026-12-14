// Social pulse: posts about a topic from TikTok, Instagram and YouTube. An outside runner (the open-source last30days engine,
// .github/workflows/trends-social.yml) finds and ranks them and posts its JSON export here; this service never calls the platforms.
// Kept per post: the link, the first 300 characters of the caption, the date and the counts on the day it was collected.
// Captions are other people's words: stored and shown as text, never acted on.
import type { Pool } from 'pg';
import { z } from 'zod';
import { canonicalUrl, cut, safeUrl } from './connectors';
import { REGIONS, type Region } from './trends';

const HOSTS = ['tiktok.com', 'instagram.com', 'youtube.com', 'youtu.be'];
export const PLATFORMS = ['tiktok', 'instagram', 'youtube'] as const;
export type Platform = (typeof PLATFORMS)[number];
const SOURCE = 'Social posts: TikTok, Instagram, YouTube';
const n = z.number().finite().nonnegative().optional().catch(undefined);   // a count that is missing or malformed is unknown, not zero
const Item = z.object({ source: z.enum(PLATFORMS), url: z.string().max(500), title: z.string().trim().min(1), published_at: z.string().nullish(), relevance_score: n, engagement: z.object({ views: n, likes: n, comments: n, shares: n }).optional().catch(undefined) });
const Export = z.object({ query: z.string().trim().min(2).max(80), generated_at: z.string(), results: z.array(z.unknown()).max(200) });

export type SocialPost = { url: string; title: string; publishedAt: string | null; metrics: { platform: Platform; topic: string; score?: number; views?: number; likes?: number; comments?: number; shares?: number } };
export type SocialRun = { topic: string; observedAt: string; posts: SocialPost[]; skipped: number };
export { cut };
const date = (s: string | null | undefined, now: Date) => { const d = new Date(s ?? ''); return isNaN(d.getTime()) || d > now ? null : d.toISOString(); };

// Reads the engine's export. Throws when the envelope is wrong; a single unusable row (other platform, bad or unapproved link) is counted and dropped.
export function parseSocial(body: unknown, now = new Date()): SocialRun {
  const e = Export.parse(body), posts = new Map<string, SocialPost>(); let skipped = 0;
  for (const raw of e.results) {
    const r = Item.safeParse(raw); let url: string;
    try { if (!r.success) throw 0; url = canonicalUrl(safeUrl(r.data.url, HOSTS).toString()); } catch { skipped++; continue; }
    const g = r.data.engagement ?? {};
    posts.set(url, { url, title: cut(r.data.title.replace(/\s+/g, ' '), 300), publishedAt: date(r.data.published_at, now),
      metrics: JSON.parse(JSON.stringify({ platform: r.data.source, topic: e.query, score: r.data.relevance_score, views: g.views, likes: g.likes, comments: g.comments, shares: g.shares })) });   // the round trip drops unknown counts
  }
  return { topic: e.query, observedAt: date(e.generated_at, now) ?? now.toISOString(), posts: [...posts.values()], skipped };
}

// Stores one run. Repeating a run adds nothing; a post seen again gets its newer counts and keeps its editorial state, so a hidden post stays hidden.
// countries: the region the topic was searched for (empty for a global topic). It says what the search was about, not where the creator is.
// shortcut: a post found under two topics is listed under the one that ran last, split into a post-topic table if topics start to overlap.
export async function storeSocial(pool: Pool, orgId: string, run: SocialRun, countries: string[] = []): Promise<{ topic: string; seen: number; added: number; skipped: number }> {
  const src = (await pool.query(`insert into sources(organization_id, kind, name, config_public, enabled, refresh_minutes) values ($1, 'social', $2, $3, true, 1440)
    on conflict (organization_id, name) do update set config_public = excluded.config_public returning id`, [orgId, SOURCE, JSON.stringify({ via: 'last30days engine. TikTok and Instagram through ScrapeCreators, YouTube through yt-dlp, or through ScrapeCreators when YouTube refuses it.' })])).rows[0].id as string;
  let added = 0;
  for (const p of run.posts) added += (await pool.query(
    `insert into signals(organization_id, source_id, canonical_url, title, published_at, observed_at, category_hints, metrics, source_metadata, rights_status, editorial_state, about_countries)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'link_only','approved',$10)
     on conflict (source_id, canonical_url) do update set metrics = excluded.metrics, observed_at = excluded.observed_at, title = excluded.title, about_countries = excluded.about_countries returning (xmax = 0) as fresh`,
    [orgId, src, p.url, p.title, p.publishedAt, run.observedAt, [run.topic, 'Social'], JSON.stringify(p.metrics), JSON.stringify({ pointer: 'last30days' }), countries])).rows[0].fresh ? 1 : 0;
  await pool.query(`insert into source_runs(source_id, job_key, status, started_at, finished_at, seen_count, inserted_count) values ($1,$2,$3,$4,now(),$5,$6) on conflict (source_id, job_key) do nothing`,
    [src, `social:${run.topic}:${run.observedAt}`, run.skipped ? 'partial' : 'success', run.observedAt, run.posts.length, added]);
  await pool.query(`update sources set last_success_at = now() where id = $1`, [src]);
  return { topic: run.topic, seen: run.posts.length, added, skipped: run.skipped };
}

// The engine writes 0 when YouTube search gives no like or comment count, so on YouTube a 0 is unknown, not zero.
export const known = (m: SocialPost['metrics']): SocialPost['metrics'] => m.platform === 'youtube' ? { ...m, likes: m.likes || undefined, comments: m.comments || undefined } : m;
export type PulsePost = { id: string; title: string; url: string; publishedAt: string | null; observedAt: string; countries: string[] } & SocialPost['metrics'];
// Posts collected in the last 30 days, best match first. Hidden posts are returned only when asked for (the editor's list).
export async function readSocial(pool: Pool, state: 'approved' | 'hidden' = 'approved'): Promise<PulsePost[]> {
  const rows = (await pool.query(`select g.id, g.title, g.canonical_url, g.published_at, g.observed_at, g.metrics, g.about_countries from signals g join sources s on s.id = g.source_id
    where s.kind = 'social' and g.editorial_state = $1 and g.observed_at > now() - interval '30 days' order by (g.metrics->>'score')::numeric desc nulls last, g.id limit 400`, [state])).rows;
  return rows.map(r => ({ ...known(r.metrics), id: r.id, title: r.title, url: r.canonical_url, publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null, observedAt: new Date(r.observed_at).toISOString(), countries: r.about_countries }));
}
// Region filter: a post belongs to a region when its topic was searched for that region or a smaller one inside it
// (a Qatar search shows under Qatar, GCC and MENA; a GCC search under GCC and MENA). Global shows everything, including global topics.
export function inRegion(countries: string[], region: Region): boolean {
  const of = REGIONS.find(r => r.id === region)?.countries;
  return !of || (countries.length > 0 && countries.every(c => of.includes(c)));
}
export const regionOf = (countries: string[]) => REGIONS.find(r => r.countries && r.countries.length === countries.length && countries.every(c => r.countries!.includes(c)));
// ScrapeCreators credits left, so an admin can see when to top up. The key stays on the server; only the number is shown.
// undefined: no key on this server. null: the balance could not be read just now.
export async function creditsLeft(key = process.env.SCRAPECREATORS_API_KEY, get: typeof fetch = fetch): Promise<number | null | undefined> {
  if (!key) return undefined;
  try {
    const r = await get('https://api.scrapecreators.com/v1/account/credit-balance', { headers: { 'x-api-key': key }, cache: 'no-store', signal: AbortSignal.timeout(5000) });
    const n = r.ok ? ((await r.json()) as { creditCount?: unknown }).creditCount : null;
    return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
  } catch { return null; }
}
// An editor takes a post off the page, or puts a hidden one back, with an audit line. Only social posts can be changed this way.
export async function hideSocial(pool: Pool, id: string, actor: string, hide = true): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return false;
  const r = await pool.query(`update signals set editorial_state = $2 where id = $1 and editorial_state = $3 and source_id in (select id from sources where kind = 'social') returning organization_id`, hide ? [id, 'hidden', 'approved'] : [id, 'approved', 'hidden']);
  if (!r.rowCount) return false;
  await pool.query(`insert into audit_events(organization_id, action, subject_type, subject_id, metadata) values ($1, $4, 'signal', $2, $3)`, [r.rows[0].organization_id, id, JSON.stringify({ by: actor.slice(0, 120), via: 'publicis-intelligence session' }), hide ? 'signal.hidden' : 'signal.shown']);
  return true;
}

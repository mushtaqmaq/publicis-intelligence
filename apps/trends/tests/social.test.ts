// Social pulse: reading the runner's export, and storing it against a real throwaway Postgres (skipped unless TRENDS_TEST_PGURL is set).
// Every post below is invented.
import { readFileSync, readdirSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { creditsLeft, cut, hideSocial, inRegion, known, parseSocial, readSocial, regionOf, storeSocial } from '../lib/social';
import { readHeadlines } from '../lib/store';

const now = new Date('2026-12-10T12:00:00Z');
const post = (o: Record<string, unknown> = {}) => ({ source: 'tiktok', url: 'https://www.tiktok.com/@sample/video/1?utm_source=x', title: '  Sample   caption  ', published_at: '2026-12-01', relevance_score: 0.5, engagement: { views: 1000, likes: 10 }, ...o });
const body = (results: unknown[], o: Record<string, unknown> = {}) => ({ query: 'Sample topic', generated_at: '2026-12-10T10:00:00Z', results, ...o });

describe('parseSocial', () => {
  it('keeps the clean link, a tidy caption, the date and the counts that were given', () => {
    const r = parseSocial(body([post()]), now);
    expect(r).toMatchObject({ topic: 'Sample topic', observedAt: '2026-12-10T10:00:00.000Z', skipped: 0 });
    expect(r.posts).toEqual([{ url: 'https://tiktok.com/@sample/video/1', title: 'Sample caption', publishedAt: '2026-12-01T00:00:00.000Z', metrics: { platform: 'tiktok', topic: 'Sample topic', score: 0.5, views: 1000, likes: 10 } }]);
  });
  it('drops other platforms, unapproved or unsafe links and rows without a caption, and counts them', () => {
    const r = parseSocial(body([post({ source: 'hackernews' }), post({ url: 'https://evil.example/@a/video/1' }), post({ url: 'http://tiktok.com/x' }), post({ url: 'javascript:alert(1)' }), post({ title: ' ' }), post({ source: 'youtube', url: 'https://youtu.be/abc' })]), now);
    expect(r.skipped).toBe(5); expect(r.posts.map(p => p.url)).toEqual(['https://youtu.be/abc']);
  });
  it('treats a bad count or a future date as unknown, cuts long captions, and keeps one row per link', () => {
    const r = parseSocial(body([post({ title: 'x'.repeat(900), published_at: '2031-01-01', engagement: { views: -5, likes: 'many' } }), post({ title: 'second' })], { generated_at: 'nonsense' }), now);
    expect(r.posts).toHaveLength(1); expect(r.posts[0]).toMatchObject({ title: 'second', publishedAt: '2026-12-01T00:00:00.000Z' }); expect(r.observedAt).toBe(now.toISOString());
    const odd = parseSocial(body([post({ title: 'x'.repeat(900), published_at: '2031-01-01', engagement: { views: -5, likes: 'many' } })]), now).posts[0];
    expect(odd.title).toHaveLength(300); expect(odd.publishedAt).toBeNull(); expect(odd.metrics).toEqual({ platform: 'tiktok', topic: 'Sample topic', score: 0.5 });
  });
  it('reads a 0 like or comment count on YouTube as unknown, and leaves other platforms alone', () => {
    const m = { topic: 't', views: 9, likes: 0, comments: 0 };
    expect(known({ platform: 'youtube', ...m })).toEqual({ platform: 'youtube', topic: 't', views: 9 }); expect(known({ platform: 'youtube', ...m, likes: 3 }).likes).toBe(3);
    expect(known({ platform: 'tiktok', ...m })).toEqual({ platform: 'tiktok', ...m });
  });
  it('never cuts an emoji in half', () => {
    expect(cut('ab🎯cd', 3)).toBe('ab🎯'); expect(cut('ab', 5)).toBe('ab');
    const t = parseSocial(body([post({ title: 'x'.repeat(299) + '🎯🎯' })]), now).posts[0].title;
    expect(t).toBe('x'.repeat(299) + '🎯'); expect(t.isWellFormed()).toBe(true);
  });
  it('shows a post under the region its topic was searched for and the larger regions around it, never a smaller one', () => {
    const QA = ['QA'], GCC = ['QA', 'SA', 'AE', 'KW', 'BH', 'OM'];
    expect([inRegion([], 'global'), inRegion(QA, 'global')]).toEqual([true, true]);
    expect([inRegion([], 'qatar'), inRegion(QA, 'qatar'), inRegion(GCC, 'qatar')]).toEqual([false, true, false]);
    expect([inRegion(QA, 'gcc'), inRegion(GCC, 'gcc'), inRegion(GCC, 'mena'), inRegion(['FR'], 'mena')]).toEqual([true, true, true, false]);
    expect([regionOf(QA)?.id, regionOf([...GCC].reverse())?.id, regionOf([]), regionOf(['QA', 'SA'])]).toEqual(['qatar', 'gcc', undefined, undefined]);
  });
  it('reads the ScrapeCreators balance, sends the key only to ScrapeCreators, and never guesses a number', async () => {
    const seen: [string, string | null][] = [];
    const fake = (status: number, b: unknown) => (async (u: string, init?: RequestInit) => { seen.push([u, new Headers(init?.headers).get('x-api-key')]); return new Response(typeof b === 'string' ? b : JSON.stringify(b), { status }); }) as unknown as typeof fetch;
    expect(await creditsLeft('', fake(200, { creditCount: 5 }))).toBeUndefined(); expect(seen).toEqual([]);
    expect(await creditsLeft('k', fake(200, { success: true, creditCount: 1250 }))).toBe(1250);
    expect(seen).toEqual([['https://api.scrapecreators.com/v1/account/credit-balance', 'k']]);
    for (const [st, b] of [[200, { creditCount: -1 }], [200, { creditCount: '9' }], [200, 'not json'], [401, { creditCount: 9 }]] as const) expect(await creditsLeft('k', fake(st, b))).toBeNull();
    expect(await creditsLeft('k', (async () => { throw new Error('down'); }) as unknown as typeof fetch)).toBeNull();
  });
  it('refuses anything that is not an export', () => {
    for (const bad of [null, {}, body([], { query: '' }), body(Array(201).fill(post())), { query: 'x y', generated_at: 'z', results: 'no' }]) expect(() => parseSocial(bad, now)).toThrow();
  });
});

const base = process.env.TRENDS_TEST_PGURL, name = `trends_social_${process.pid}`, ORG = '10000000-0000-0000-0000-000000000001';
describe.skipIf(!base)('storeSocial', () => {
  let admin: Pool, pool: Pool;
  beforeAll(async () => {
    admin = new Pool({ connectionString: base }); await admin.query(`create database ${name}`);
    pool = new Pool({ connectionString: base!.replace(/\/[^/]*$/, '/' + name) });
    await pool.query(readFileSync('supabase/tests/shim.sql', 'utf8'));
    for (const f of readdirSync('supabase/migrations').sort()) await pool.query(readFileSync('supabase/migrations/' + f, 'utf8'));
    await pool.query(`insert into organizations(id, name, slug) values ($1, 'Test Org', 'test')`, [ORG]);
  });
  afterAll(async () => { await pool?.end(); await admin?.query(`drop database if exists ${name}`); await admin?.end(); });
  const today = () => new Date();

  it('stores a run once, updates counts on a repeat, and keeps social posts out of the press headlines', async () => {
    const run = (views: number) => parseSocial(body([post({ engagement: { views } }), post({ source: 'instagram', url: 'https://www.instagram.com/reel/abc/', relevance_score: 0.9 })], { generated_at: today().toISOString() }), new Date(Date.now() + 1000));
    expect(await storeSocial(pool, ORG, run(1000))).toMatchObject({ seen: 2, added: 2, skipped: 0 });
    expect(await storeSocial(pool, ORG, run(2500))).toMatchObject({ seen: 2, added: 0 });
    const posts = await readSocial(pool);
    expect(posts.map(p => [p.platform, p.views])).toEqual([['instagram', 1000], ['tiktok', 2500]]);   // best match first, newer count kept
    expect((await pool.query(`select count(*)::int n from sources where kind = 'social'`)).rows[0].n).toBe(1);
    expect(await readHeadlines(pool, { drafts: true, days: 90 })).toEqual([]);
  });
  it('a hidden post stays hidden when it is collected again, and only social posts can be hidden here', async () => {
    const [first] = await readSocial(pool);
    expect(await hideSocial(pool, first.id, 'Test Admin')).toBe(true); expect(await hideSocial(pool, 'not-an-id', 'x')).toBe(false);
    await storeSocial(pool, ORG, parseSocial(body([post({ source: 'instagram', url: 'https://www.instagram.com/reel/abc/' })], { generated_at: today().toISOString() }), new Date(Date.now() + 1000)));
    expect((await readSocial(pool)).map(p => p.platform)).toEqual(['tiktok']);
    expect((await pool.query(`select action from audit_events`)).rows).toEqual([{ action: 'signal.hidden' }]);
  });
  it('an editor can put a hidden post back, once, with its own audit line', async () => {
    const [gone] = await readSocial(pool, 'hidden'); expect(gone.platform).toBe('instagram');
    expect(await hideSocial(pool, gone.id, 'Test Admin', false)).toBe(true); expect(await hideSocial(pool, gone.id, 'Test Admin', false)).toBe(false);
    expect((await readSocial(pool)).map(p => p.platform).sort()).toEqual(['instagram', 'tiktok']); expect(await readSocial(pool, 'hidden')).toEqual([]);   // same score, so order is not the point here
    expect((await pool.query(`select action from audit_events order by occurred_at`)).rows.map(r => r.action)).toEqual(['signal.hidden', 'signal.shown']);
  });
  it('keeps the region a topic was searched for, and the region of the run that came last', async () => {
    const run = parseSocial(body([post({ url: 'https://www.tiktok.com/@qa/video/9' })], { query: 'TikTok ads Qatar', generated_at: today().toISOString() }), new Date(Date.now() + 1000));
    await storeSocial(pool, ORG, run, ['QA']);
    const of = async () => (await readSocial(pool)).find(p => p.url.endsWith('/9'))!.countries;
    expect(await of()).toEqual(['QA']); expect((await readSocial(pool)).find(p => p.platform === 'instagram')!.countries).toEqual([]);
    await storeSocial(pool, ORG, run); expect(await of()).toEqual([]);
  });
});

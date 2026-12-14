import { allowed } from '@/lib/gate';
import { isEditor } from '@/lib/data';
import { db, dbConfigured } from '@/lib/db';
import Link from 'next/link';
import { PLATFORMS, creditsLeft, cut, inRegion, readSocial, regionOf, type PulsePost } from '@/lib/social';
import { REGIONS, freshness, parseFilters } from '@/lib/trends';
import { hideSocialPost, showSocialPost } from '@/app/actions';

const NAME = { tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube' } as const;
const num = (v?: number) => (v == null ? null : new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(v));
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : 'date unknown');
const short = (t: string) => ([...t].length > 140 ? cut(t, 140) + '…' : t);
const handle = (u: string) => /\/@([\w.-]+)/.exec(u)?.[1];
const VIA = { tiktok: 'through ScrapeCreators (paid)', instagram: 'through ScrapeCreators (paid)', youtube: 'through public search, or ScrapeCreators (paid) when YouTube refuses it' } as const;
const PER_TOPIC = 22;   // ScrapeCreators credits one topic used in the first run (2026-12-10); an estimate, not a price

// Social pulse: what people are posting about each followed topic, best match first, with the counts on the day it was collected.
export default async function Social({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await allowed())) return null;   // nothing is rendered or sent unless access was confirmed
  const { region } = parseFilters(await searchParams), label = REGIONS.find(r => r.id === region)!.label;
  let posts: PulsePost[] = [], hidden: PulsePost[] = [], editor = false, problem = '';
  if (!dbConfigured()) problem = 'The Trends database is not connected in this environment.';
  else try { posts = await readSocial(db()); editor = await isEditor(); if (editor) hidden = await readSocial(db(), 'hidden'); } catch { problem = 'The Trends database could not be reached.'; }
  const any = posts.length > 0, all = posts, credits = editor ? await creditsLeft() : undefined;
  posts = posts.filter(p => inRegion(p.countries, region)); hidden = hidden.filter(p => inRegion(p.countries, region));
  const topics = [...new Set(posts.map(p => p.topic))].sort((a, b) => a.localeCompare(b));
  return (<>
    {problem ? <p className="tr-note" role="status">{problem}</p> : null}
    {!problem ? <section className="card pad tr-src" aria-label="Where the posts come from"><h2 className="tr-h">Where the posts come from</h2>
      <ul>{PLATFORMS.map(pl => { const of = all.filter(p => p.platform === pl), last = of.map(p => p.observedAt).sort().at(-1); return <li key={pl}><b>{NAME[pl]}</b> {VIA[pl]} <small>{of.length ? `${of.length} post${of.length === 1 ? '' : 's'} in the last 30 days · collected ${freshness(last).label}` : 'no posts in the last 30 days'}</small></li>; })}</ul>
      {editor ? <p className="tr-credits">{credits === undefined ? <>ScrapeCreators balance not connected: the ScrapeCreators key is not set on this server.</> : credits === null ? <>The ScrapeCreators balance could not be read just now.</> : <><b>{new Intl.NumberFormat('en').format(credits)}</b> ScrapeCreators credit{credits === 1 ? '' : 's'} left{credits < PER_TOPIC ? ', not enough for a run' : `, enough for about ${Math.floor(credits / PER_TOPIC)} topic search${Math.floor(credits / PER_TOPIC) === 1 ? '' : 'es'}`} (about {PER_TOPIC} credits per topic).</>} <a className="btn sm" href="https://app.scrapecreators.com" target="_blank" rel="noopener noreferrer">Top up</a> <small>Only admins see this.</small></p> : null}
    </section> : null}
    <div className="tr-filters"><div role="group" aria-label="Region">{REGIONS.map(r => <Link key={r.id} href={r.id === 'global' ? '/social' : `/social?region=${r.id}`} aria-current={r.id === region ? 'true' : undefined} className="tr-chip">{r.label}</Link>)}</div></div>
    {!posts.length && !problem ? <div className="empty"><b>{hidden.length ? 'Every collected post is hidden' : any && region !== 'global' ? `No posts collected for ${label} yet` : 'No social posts collected yet'}</b><p>{any && region !== 'global' ? `Posts show under ${label} once the social runner has searched a topic for ${label}${region === 'qatar' ? '' : ' or a place inside it'}. Nothing is made up to fill the space.` : 'Posts appear here after the social runner has been run for a topic. Nothing is made up to fill the space.'}</p></div> : null}
    <div className="tr-topics tr-pulse">{topics.map(tp => { const items = posts.filter(p => p.topic === tp), last = items.map(p => p.observedAt).sort().at(-1); return (
      <section className="card pad" key={tp} aria-label={tp}><h2 className="tr-h"><bdi>{tp}</bdi> <small className="hint">{items.length} post{items.length === 1 ? '' : 's'}{regionOf(items[0].countries) ? ` · searched for ${regionOf(items[0].countries)!.label}` : ''} · collected {freshness(last).label}</small></h2>
        <p className="tr-sum">{PLATFORMS.map(pl => { const of = items.filter(p => p.platform === pl); return of.length ? <span key={pl}><b>{num(of.reduce((s, p) => s + (p.views ?? 0), 0))}</b> views on {NAME[pl]} <small>{of.length} post{of.length === 1 ? '' : 's'}</small></span> : null; })}</p>
        <ol className="tr-list">{items.slice(0, 10).map(p => <li key={p.id}>
          {editor ? <form action={hideSocialPost}><input type="hidden" name="id" value={p.id} /><button className="btn sm" aria-label={`Hide: ${cut(p.title, 60)}`}>Hide</button></form> : null}
          <a href={p.url} target="_blank" rel="noopener noreferrer" dir="auto">{short(p.title)}</a>
          <small>{NAME[p.platform]}{handle(p.url) ? ` · @${handle(p.url)}` : ''} · {day(p.publishedAt)} · {[[p.views, 'views'], [p.likes, 'likes'], [p.comments, 'comments']].filter(([v]) => v != null).map(([v, l]) => `${num(v as number)} ${v === 1 ? (l as string).slice(0, -1) : l}`).join(' · ') || 'counts not given'}</small></li>)}</ol>
        {items.length > 10 ? <p className="hint">and {items.length - 10} more.</p> : null}</section>); })}</div>
    {posts.length ? <p className="hint">Posts from the last 30 days that match each topic, best match first. TikTok and Instagram posts are found through ScrapeCreators, a paid outside provider that reads public pages; the platforms have not licensed it. YouTube videos are found through public search, or through ScrapeCreators as well when YouTube refuses that search; like and comment counts are often not given for YouTube. Counts are as shown on the day of collection and change afterwards. Matching is by wording, so a post can be off topic: an editor can hide it. A region is the region a topic was searched for, not where the creator or the viewers are; the platforms do not say that. Views show attention, not sales or intent. Only the link, the start of the caption, the date and the counts are kept.</p> : null}
    {hidden.length ? <details className="card pad tr-pulse tr-hidden"><summary>Hidden posts ({hidden.length})</summary>
      <ul className="tr-list">{hidden.map(p => <li key={p.id}>
        <form action={showSocialPost}><input type="hidden" name="id" value={p.id} /><button className="btn sm" aria-label={`Show again: ${cut(p.title, 60)}`}>Show again</button></form>
        <a href={p.url} target="_blank" rel="noopener noreferrer" dir="auto">{short(p.title)}</a>
        <small>{NAME[p.platform]} · {p.topic} · only editors see this list</small></li>)}</ul></details> : null}
  </>);
}

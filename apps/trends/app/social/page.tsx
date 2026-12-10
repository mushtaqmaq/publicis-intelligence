import { allowed } from '@/lib/gate';
import { isEditor } from '@/lib/data';
import { db, dbConfigured } from '@/lib/db';
import { PLATFORMS, readSocial, type PulsePost } from '@/lib/social';
import { freshness } from '@/lib/trends';
import { hideSocialPost, showSocialPost } from '@/app/actions';

const NAME = { tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube' } as const;
const num = (v?: number) => (v == null ? null : new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(v));
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : 'date unknown');
const handle = (u: string) => /\/@([\w.-]+)/.exec(u)?.[1];

// Social pulse: what people are posting about each followed topic, best match first, with the counts on the day it was collected.
export default async function Social() {
  if (!(await allowed())) return null;   // nothing is rendered or sent unless access was confirmed
  let posts: PulsePost[] = [], hidden: PulsePost[] = [], editor = false, problem = '';
  if (!dbConfigured()) problem = 'The Trends database is not connected in this environment.';
  else try { posts = await readSocial(db()); editor = await isEditor(); if (editor) hidden = await readSocial(db(), 'hidden'); } catch { problem = 'The Trends database could not be reached.'; }
  const topics = [...new Set(posts.map(p => p.topic))].sort((a, b) => a.localeCompare(b));
  return (<>
    {problem ? <p className="tr-note" role="status">{problem}</p> : null}
    {!posts.length && !problem ? <div className="empty"><b>{hidden.length ? 'Every collected post is hidden' : 'No social posts collected yet'}</b><p>Posts appear here after the social runner has been run for a topic. Nothing is made up to fill the space.</p></div> : null}
    <div className="tr-topics tr-pulse">{topics.map(tp => { const items = posts.filter(p => p.topic === tp), last = items.map(p => p.observedAt).sort().at(-1); return (
      <section className="card pad" key={tp} aria-label={tp}><h2 className="tr-h" dir="auto">{tp} <small className="hint">{items.length} post{items.length === 1 ? '' : 's'} · collected {freshness(last).label}</small></h2>
        <p className="tr-sum">{PLATFORMS.map(pl => { const of = items.filter(p => p.platform === pl); return of.length ? <span key={pl}><b>{num(of.reduce((s, p) => s + (p.views ?? 0), 0))}</b> views on {NAME[pl]} <small>{of.length} post{of.length === 1 ? '' : 's'}</small></span> : null; })}</p>
        <ol className="tr-list">{items.slice(0, 10).map(p => <li key={p.id}>
          {editor ? <form action={hideSocialPost}><input type="hidden" name="id" value={p.id} /><button className="btn sm" aria-label={`Hide: ${p.title.slice(0, 60)}`}>Hide</button></form> : null}
          <a href={p.url} target="_blank" rel="noopener noreferrer" dir="auto">{p.title.length > 140 ? p.title.slice(0, 140) + '…' : p.title}</a>
          <small>{NAME[p.platform]}{handle(p.url) ? ` · @${handle(p.url)}` : ''} · {day(p.publishedAt)} · {[[p.views, 'views'], [p.likes, 'likes'], [p.comments, 'comments']].filter(([v]) => v != null).map(([v, l]) => `${num(v as number)} ${v === 1 ? (l as string).slice(0, -1) : l}`).join(' · ') || 'counts not given'}</small></li>)}</ol>
        {items.length > 10 ? <p className="hint">and {items.length - 10} more.</p> : null}</section>); })}</div>
    {posts.length ? <p className="hint">Posts from the last 30 days that match each topic, best match first. TikTok and Instagram posts are found through ScrapeCreators, a paid outside provider that reads public pages; the platforms have not licensed it. YouTube videos are found through public search, or through ScrapeCreators as well when YouTube refuses that search; like and comment counts are often not given for YouTube. Counts are as shown on the day of collection and change afterwards. Matching is by wording, so a post can be off topic: an editor can hide it. Views show attention, not sales or intent. Only the link, the start of the caption, the date and the counts are kept.</p> : null}
    {hidden.length ? <details className="card pad tr-pulse tr-hidden"><summary>Hidden posts ({hidden.length})</summary>
      <ul className="tr-list">{hidden.map(p => <li key={p.id}>
        <form action={showSocialPost}><input type="hidden" name="id" value={p.id} /><button className="btn sm" aria-label={`Show again: ${p.title.slice(0, 60)}`}>Show again</button></form>
        <a href={p.url} target="_blank" rel="noopener noreferrer" dir="auto">{p.title.length > 140 ? p.title.slice(0, 140) + '…' : p.title}</a>
        <small>{NAME[p.platform]} · {p.topic} · only editors see this list</small></li>)}</ul></details> : null}
  </>);
}

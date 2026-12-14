// Takes one run of the social runner: the last30days engine's JSON export for one topic. Only a caller with the shared secret may post.
import { timingSafeEqual } from 'node:crypto';
import { ZodError } from 'zod';
import { db, dbConfigured } from '@/lib/db';
import { organisations } from '@/lib/store';
import { parseSocial, storeSocial } from '@/lib/social';
import { REGIONS } from '@/lib/trends';

export const dynamic = 'force-dynamic';
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function POST(req: Request) {
  const secret = process.env.SOCIAL_INGEST_SECRET, given = req.headers.get('authorization') ?? '';
  if (!secret || !same(given, `Bearer ${secret}`)) return Response.json({ error: 'Unauthorized' }, { status: 401 });   // no secret configured means nobody may post
  if (!dbConfigured()) return Response.json({ error: 'The Trends database is not configured.' }, { status: 503 });
  const region = REGIONS.find(r => r.id === (new URL(req.url).searchParams.get('region') ?? 'global'));   // the region the topic was searched for
  if (!region) return Response.json({ error: 'Unknown region.' }, { status: 400 });
  const text = await req.text(); if (text.length > 2_000_000) return Response.json({ error: 'Too large.' }, { status: 413 });
  let run; try { run = parseSocial(JSON.parse(text)); } catch (e) { if (e instanceof ZodError || e instanceof SyntaxError) return Response.json({ error: 'Not a last30days export.' }, { status: 400 }); throw e; }
  try {
    const pool = db(), org = (await organisations(pool))[0];   // one agency, one organisation
    if (!org) return Response.json({ error: 'No organisation exists yet.' }, { status: 503 });
    return Response.json(await storeSocial(pool, org, run, region.countries ?? []));
  } catch (e) { console.error('social ingest failed:', e instanceof Error ? e.message : 'unknown'); return Response.json({ error: 'The run could not be stored.' }, { status: 500 }); }   // the detail goes to the server log, never to the caller
}

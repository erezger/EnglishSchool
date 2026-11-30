import { NextResponse } from 'next/server';
import { HttpError, json, requireUser, route } from '@/lib/http';
import { checkSound, cleanMime, deleteSound, getSound, MAX_SOUND_BYTES, putSound } from '@/lib/sounds';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ kind: string; key: string }> };

/** GET /api/sounds/:kind/:key — the recording itself. URLs carry ?v=<version>, so it can be cached. */
export const GET = route<Ctx>(async (_req, { params }) => {
  await requireUser();
  const p = await params;
  const { kind, key } = checkSound(p.kind, p.key);
  const sound = await getSound(kind, key);
  if (!sound) throw new HttpError(404, 'not_found');
  return new NextResponse(new Uint8Array(sound.data), {
    headers: { 'Content-Type': sound.mime, 'Cache-Control': 'private, max-age=31536000, immutable', 'Content-Length': String(sound.data.length) },
  });
});

/** PUT /api/sounds/:kind/:key — raw audio body (Content-Type audio/*). Admins only. */
export const PUT = route<Ctx>(async (req, { params }) => {
  const user = await requireUser('admin');
  const p = await params;
  const { kind, key } = checkSound(p.kind, p.key);
  const mime = cleanMime(req.headers.get('content-type'));
  if (!mime) throw new HttpError(415, 'unsupported_type', 'סוג קובץ לא נתמך (webm, ogg, mp3, m4a, wav)');
  if (Number(req.headers.get('content-length')) > MAX_SOUND_BYTES) throw new HttpError(413, 'too_large', 'הקובץ גדול מדי (עד 400KB)');
  const data = Buffer.from(await req.arrayBuffer());
  await putSound(user, kind, key, mime, data);
  return json({ ok: true });
});

/** DELETE /api/sounds/:kind/:key — back to text-to-speech for this sound. Admins only. */
export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser('admin');
  const p = await params;
  const { kind, key } = checkSound(p.kind, p.key);
  await deleteSound(user, kind, key);
  return json({ ok: true });
});

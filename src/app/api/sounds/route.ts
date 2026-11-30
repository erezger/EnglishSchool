import { json, requireUser, route } from '@/lib/http';
import { soundManifest } from '@/lib/sounds';

export const dynamic = 'force-dynamic';

/** GET /api/sounds — which recordings exist: { name: { a: <version> }, phoneme: { a: <version>, sh: ... } }. Any signed-in user. */
export const GET = route(async () => {
  await requireUser();
  return json({ sounds: await soundManifest() });
});

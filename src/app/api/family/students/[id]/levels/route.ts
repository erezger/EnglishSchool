import { getMember, guardianContext } from '@/lib/family';
import { json, readJson, route } from '@/lib/http';
import { undoLevel } from '@/lib/undo-level';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/** POST /api/family/students/:id/levels { level, coins? } — take back a stage marked done by mistake. */
export const POST = route<Ctx>(async (req, { params }) => {
  const { user, familyId } = await guardianContext(req);
  const student = await getMember(familyId, (await params).id, 'student');
  return json(await undoLevel(user.id, student.id, await readJson(req, 1024)));
});

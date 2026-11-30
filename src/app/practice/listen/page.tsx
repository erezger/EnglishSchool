import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import ListenPick from '@/components/listen/ListenPick';
import { WORD_BANK } from '@/content/wordbank';
import { query } from '@/lib/db';
import { getProgress } from '@/lib/progress';
import { requireModule } from '@/lib/kid-settings';
import { getCurrentUser } from '@/lib/session';
import { studentWordLists } from '@/lib/words';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'שומעים ובוחרים | אנגלית בקליק PRO' };

/** Listen (or read) and pick the picture: vocabulary before reading — students only. */
export default async function ListenPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role !== 'student' || !user.familyId) redirect('/parent');
  await requireModule(user.id, 'listen');

  const [progress, lists, gradeRow] = await Promise.all([
    getProgress(user.id),
    studentWordLists(user.familyId, user.id),
    query<{ grade: number | null }>('SELECT grade FROM users WHERE id = $1', [user.id]),
  ]);
  if (!progress) redirect('/');

  return (
    <ListenPick
      displayName={user.displayName}
      progress={{ data: progress.data, version: progress.version }}
      grade={gradeRow.rows[0]?.grade ?? null}
      lists={lists}
      bank={WORD_BANK}
    />
  );
}

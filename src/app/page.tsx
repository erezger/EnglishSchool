import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import GameApp from '@/components/game/GameApp';
import { todayByModule } from '@/lib/activity';
import { getKidSettings } from '@/lib/kid-settings';
import type { MissionToday } from '@/lib/mission';
import { dailyReviewOf, todayStr } from '@/lib/review';
import { defaultProgress, getProgress } from '@/lib/progress';
import { getCurrentUser } from '@/lib/session';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'אנגלית בקליק PRO' };

/** Students play here; guardians go to their dashboard; everyone else logs in. */
export default async function HomePage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role !== 'student') redirect('/parent');
  const [progress, settings, today] = await Promise.all([getProgress(user.id), getKidSettings(user.id), todayByModule(user.id)]);
  const mission: MissionToday = {
    game: { answers: today.game?.answers ?? 0, seconds: today.game?.seconds ?? 0 },
    listen: { answers: today.listen?.answers ?? 0 },
    dailyDone: !!progress && dailyReviewOf(progress.data).last === todayStr(),
  };
  return (
    <GameApp
      user={{ id: user.id, displayName: user.displayName }}
      settings={settings}
      mission={mission}
      progress={progress ? { data: progress.data, version: progress.version } : { data: defaultProgress(), version: 0 }}
    />
  );
}

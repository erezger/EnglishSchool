'use client';

import { useEffect } from 'react';
import { canEarnToday, COINS, DAILY_CAP, earnedTodayCoins, payDaily } from '@/lib/earning';
import { gameStepDone, MISSION, type MissionStepId } from '@/lib/mission';
import { moduleEnabled } from '@/lib/modules';
import { useGame } from './GameContext';

type Step = { id: MissionStepId; icon: string; title: string; desc: string; done: boolean; pct: number; go: () => void };

/** "המשימה של היום" — three short steps at the top of the kid's home screen. */
export default function MissionCard() {
  const g = useGame();
  const m = g.mission;
  const answers = m.game.answers + g.sessionPlay.answers;
  const seconds = m.game.seconds + g.sessionPlay.seconds;
  const gamePct = Math.max(answers / MISSION.gameAnswers, seconds / (MISSION.gameMinutes * 60));

  const steps: Step[] = [
    {
      id: 'game',
      icon: '🔤',
      title: 'אותיות וקריאה',
      desc: `${g.level.shortName}: ממשיכים מאיפה שעצרת`,
      done: gameStepDone(answers, seconds),
      pct: gamePct,
      go: () => document.getElementById('level-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    },
    ...(moduleEnabled(g.settings, 'listen')
      ? [
          {
            id: 'listen' as const,
            icon: '👂',
            title: 'מילים',
            desc: 'סבב אחד של שומעים ובוחרים',
            done: m.listen.answers >= MISSION.listenAnswers,
            pct: m.listen.answers / MISSION.listenAnswers,
            go: () => void g.leave('/practice/listen'),
          },
        ]
      : []),
    ...(moduleEnabled(g.settings, 'daily')
      ? [
          {
            id: 'daily' as const,
            icon: '⏰',
            title: 'חזרה',
            desc: '5 דקות ביום',
            done: m.dailyDone,
            pct: m.dailyDone ? 1 : 0,
            go: () => void g.leave('/practice/daily'),
          },
        ]
      : []),
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const allDone = doneCount === steps.length;
  const next = steps.find((s) => !s.done);

  // finishing the whole mission pays once a day
  useEffect(() => {
    if (!allDone || !canEarnToday(g.data, 'mission')) return;
    g.mutate((d) => payDaily(d, 'mission', COINS.missionDay));
    g.toast(`יום מושלם! כל המשימה הושלמה (+${COINS.missionDay} 🪙)`, '🎉');
    g.confetti();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allDone]);

  return (
    <section
      className={`mb-5 rounded-3xl border-2 p-4 sm:p-5 shadow-sm ${allDone ? 'bg-gradient-to-l from-emerald-100 to-teal-50 border-emerald-300' : 'bg-white/95 border-indigo-200'}`}
      data-testid="mission-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="text-lg sm:text-xl font-black text-slate-800">{allDone ? '🎉 יום מושלם!' : '🎯 המשימה של היום'}</h2>
        <div className="flex items-center gap-2">
          {/* how much of today's coin cap is used, so "no more coins today" never comes as a surprise */}
          <span className="text-xs font-extrabold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full" data-testid="coins-today" title="מטבעות שהרווחת היום מתרגול">
            🪙 היום: {Math.min(earnedTodayCoins(g.data), DAILY_CAP)} מתוך {DAILY_CAP}
          </span>
          <span className="text-sm font-black text-slate-600" data-testid="mission-count">
            {doneCount} מתוך {steps.length} {allDone ? '✅' : ''}
          </span>
        </div>
      </div>
      <div className={`grid gap-2.5 ${steps.length === 3 ? 'sm:grid-cols-3' : steps.length === 2 ? 'sm:grid-cols-2' : ''}`}>
        {steps.map((s, i) => {
          const isNext = s === next;
          return (
            <button
              key={s.id}
              onClick={s.go}
              data-testid={`mission-${s.id}`}
              className={`text-right rounded-2xl border-2 p-3 transition active:scale-[0.98] cursor-pointer ${
                s.done
                  ? 'bg-emerald-50 border-emerald-300'
                  : isNext
                    ? 'bg-indigo-50 border-indigo-400 shadow-md animate-pop'
                    : 'bg-slate-50 border-slate-200 opacity-80'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="text-2xl">{s.done ? '✅' : s.icon}</span>
                <div className="flex-1 min-w-0">
                  <div className="font-black text-slate-800">
                    {i + 1}. {s.title}
                  </div>
                  <div className="text-xs text-slate-500 truncate">{s.desc}</div>
                </div>
                {isNext && <span className="text-xs font-black bg-indigo-600 text-white px-2.5 py-1 rounded-full shrink-0">יאללה ←</span>}
              </div>
              {!s.done && s.pct > 0 && (
                <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden mt-2">
                  <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${Math.min(100, Math.round(s.pct * 100))}%` }} />
                </div>
              )}
            </button>
          );
        })}
      </div>
      {allDone && (
        <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
          <p className="text-sm font-bold text-emerald-800">אפשר להמשיך לשחק או לקנות משהו בחנות 🛍️</p>
          {/* the b/d/p/q challenge is a bonus for after the mission, not another thing to choose from */}
          <button
            onClick={() => {
              g.setTab('challenges');
              document.getElementById('level-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            data-testid="mission-bonus"
            className="bg-teal-600 hover:bg-teal-700 text-white font-black text-sm px-4 py-2 rounded-2xl shadow-sm transition active:scale-95 cursor-pointer"
          >
            ⚡ בונוס: אלופת <span className="en-text">b / d / p / q</span>
          </button>
        </div>
      )}
    </section>
  );
}

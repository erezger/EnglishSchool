'use client';

import { LEVELS } from '@/content/game';
import { useGame, type Tab } from './GameContext';

export function LevelSelector() {
  const g = useGame();
  const done = g.list('completedLevels').map(Number);
  const mistakes = g.list('mistakes').length;
  return (
    <section className="mb-5">
      <div className="flex items-center justify-between mb-2 px-1">
        <h2 className="text-xs sm:text-sm font-extrabold text-slate-600 bg-white/80 backdrop-blur-xs px-3 py-1 rounded-full shadow-2xs">🗺️ מסלול הקריאה המהיר (7 שלבים):</h2>
        {mistakes > 0 && (
          <button onClick={() => void g.leave('/practice/daily')} className="cursor-pointer text-xs font-extrabold bg-rose-100 hover:bg-rose-200 text-rose-700 px-3 py-1 rounded-full transition">
            🎯 {mistakes} מילים לחיזוק מחכות בחזרה היומית
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5" data-testid="level-selector">
        {LEVELS.map((lvl) => {
          const selected = g.level.id === lvl.id;
          const isDone = done.includes(lvl.id);
          return (
            <button
              key={lvl.id}
              onClick={() => g.selectLevel(lvl.id)}
              aria-pressed={selected}
              className={`relative text-right p-3 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between min-h-[76px] ${
                selected
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-md -translate-y-0.5'
                  : isDone
                    ? 'bg-emerald-50/90 hover:bg-emerald-100 text-slate-800 border-emerald-300'
                    : 'bg-white/95 hover:bg-indigo-50 text-slate-800 border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className={`text-xs font-extrabold ${selected ? 'text-indigo-100' : 'text-indigo-600'}`}>{lvl.shortName}</span>
                {isDone && <span className={`text-[11px] font-black px-1.5 py-0.5 rounded-full ${selected ? 'bg-white/25 text-white' : 'bg-emerald-500 text-white'}`}>✓</span>}
              </div>
              <div className={`${lvl.isSentenceLevel ? '' : 'en-text'} text-xs font-extrabold mt-1 truncate w-full ${selected ? 'text-white' : 'text-slate-700'}`}>
                {lvl.isSentenceLevel ? '📖 12 משפטים' : lvl.letters.map((l) => l.toUpperCase()).join(' ')}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** A stage is a path: letters, then the word machine, then build a word, then the quiz. */
export const PATH: { id: Exclude<Tab, 'challenges'>; icon: string; label: string }[] = [
  { id: 'learn', icon: '🔤', label: 'אותיות' },
  { id: 'blend', icon: '🧩', label: 'מכונת מילים' },
  { id: 'spell', icon: '✍️', label: 'בנה מילה' },
  { id: 'quiz', icon: '🎯', label: 'חידון' },
];

const toPanel = () => document.getElementById('level-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

export function LevelBanner() {
  const g = useGame();
  const lvl = g.level;
  const done = g.list('completedLevels').map(Number).includes(lvl.id);
  const bonus = g.tab === 'challenges';
  const at = PATH.findIndex((p) => p.id === g.tab);
  return (
    <div className="theme-banner text-white p-4 sm:p-6 transition-all duration-500">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="bg-white/20 backdrop-blur-xs text-xs font-extrabold px-3 py-1 rounded-full" data-testid="level-badge">
              {lvl.shortName}
            </span>
            {done && <span className="bg-emerald-400 text-emerald-950 text-xs font-black px-2.5 py-1 rounded-full">✓ הושלם!</span>}
            {!bonus && !lvl.isSentenceLevel && at >= 0 && (
              <span className="bg-black/20 text-xs font-extrabold px-3 py-1 rounded-full" data-testid="path-part">
                חלק {at + 1} מתוך {PATH.length}
              </span>
            )}
          </div>
          <h2 className="text-2xl sm:text-3xl font-black">{bonus ? '⚡ בונוס: אלופת b / d / p / q' : lvl.title}</h2>
          {!bonus && (
            <p className="text-white/85 text-sm sm:text-base mt-0.5 font-medium en-text tracking-wider">
              {lvl.isSentenceLevel ? 'לחצי על כל מילה לשמוע אותה, או קראי את כל המשפט!' : lvl.letters.map((l) => l.toUpperCase()).join(' • ')}
            </p>
          )}
        </div>
        {bonus ? (
          <button onClick={() => g.selectLevel(g.level.id)} className="self-start xl:self-auto bg-white text-indigo-700 font-black px-4 py-2.5 rounded-2xl shadow-sm cursor-pointer">
            → חזרה לשלב
          </button>
        ) : (
          !lvl.isSentenceLevel && (
            <ol className="flex flex-wrap sm:flex-nowrap items-center bg-black/20 p-1.5 rounded-2xl gap-1" role="tablist" aria-label="החלקים של השלב">
              {PATH.map((t, i) => {
                const current = g.tab === t.id;
                const passed = i < at;
                return (
                  <li key={t.id} className="flex items-center gap-1 flex-1 sm:flex-none">
                    <button
                      role="tab"
                      aria-selected={current}
                      onClick={() => g.setTab(t.id)}
                      className={`w-full px-3 py-2.5 rounded-xl text-xs sm:text-sm transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                        current ? 'font-black bg-white text-indigo-700 shadow-sm' : passed ? 'font-bold text-white bg-white/15 hover:bg-white/25' : 'font-bold text-white/75 hover:bg-white/15'
                      }`}
                    >
                      <span className={`w-5 h-5 rounded-full text-[11px] font-black flex items-center justify-center ${current ? 'bg-indigo-600 text-white' : passed ? 'bg-emerald-400 text-emerald-950' : 'bg-white/25'}`}>
                        {passed ? '✓' : i + 1}
                      </span>
                      <span>{t.label}</span>
                    </button>
                    {i < PATH.length - 1 && <span className="hidden sm:inline text-white/50 font-black">‹</span>}
                  </li>
                );
              })}
            </ol>
          )
        )}
      </div>
    </div>
  );
}

/** Under each part of the path: one clear button to the next part, so she never has to choose. */
export function PathNext() {
  const g = useGame();
  const at = PATH.findIndex((p) => p.id === g.tab);
  if (g.level.isSentenceLevel || at < 0 || at === PATH.length - 1) return null;
  const next = PATH[at + 1];
  return (
    <div className="border-t border-indigo-100 bg-indigo-50/60 px-4 sm:px-7 py-3 flex items-center justify-between gap-3">
      <span className="text-sm font-bold text-slate-600">
        חלק {at + 1} מתוך {PATH.length}. כשמרגישים מוכנים ממשיכים הלאה:
      </span>
      <button
        onClick={() => {
          g.setTab(next.id);
          toPanel();
        }}
        data-testid="path-next"
        className="bg-indigo-600 hover:bg-indigo-700 text-white font-black px-5 py-2.5 rounded-2xl shadow-md transition active:scale-95 cursor-pointer shrink-0"
      >
        הבא: {next.icon} {next.label} ←
      </button>
    </div>
  );
}

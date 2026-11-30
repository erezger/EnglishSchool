'use client';

import { useEffect, useMemo, useState } from 'react';
import { gradeLabel, type BankTopic } from '@/content/wordbank';
import { COINS, payDaily } from '@/lib/earning';
import {
  buildListenRound,
  listenStatsOf,
  nextListenStat,
  stageOf,
  topicProgress,
  type ListenItem,
  type ListenWord,
} from '@/lib/listen';
import { setPreferredVoice, speak, speechSupported, stopSpeaking, warmUpVoices } from '@/lib/speech';
import { useRoundActivity } from '@/lib/use-activity';
import { useEarnToday } from '@/lib/use-earn';
import { useProgress, type ProgressData } from '@/lib/use-progress';
import type { WordList } from '@/lib/words';
import { KidPanel, KidShell, ProgressDots } from '../kid/KidShell';

type Topic = { id: string; title: string; icon: string; words: ListenWord[] };
type Result = { word: ListenWord; correct: boolean; coins: number };

const toWord = (w: { word: string; hebrew: string; emoji: string }): ListenWord => ({
  key: w.word.toLowerCase(),
  word: w.word,
  hebrew: w.hebrew,
  emoji: w.emoji,
});

export default function ListenPick({
  displayName,
  progress,
  grade,
  lists,
  bank,
}: {
  displayName: string;
  progress: { data: ProgressData; version: number };
  grade: number | null;
  lists: WordList[];
  bank: Record<number, BankTopic[]>;
}) {
  const { data, mutate, flush, status } = useProgress(progress);
  const earnToday = useEarnToday(data);
  const stats = listenStatsOf(data);

  const [screen, setScreen] = useState<'pick' | 'play' | 'done'>('pick');
  const [topic, setTopic] = useState<Topic | null>(null);
  const [queue, setQueue] = useState<ListenItem[]>([]);
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const [bonus, setBonus] = useState(0);
  const [roundSize, setRoundSize] = useState(0); // questions before the second chances
  const [knownBefore, setKnownBefore] = useState<Set<string>>(new Set());
  const [noSpeech, setNoSpeech] = useState(false);
  const bankGrades = Object.keys(bank).map(Number).sort();
  const [bankGrade, setBankGrade] = useState<number>(grade && bank[grade] ? grade : bankGrades[0]);

  useEffect(() => {
    if (typeof data.preferredVoiceName === 'string') setPreferredVoice(data.preferredVoiceName);
    warmUpVoices();
    setNoSpeech(!speechSupported());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const listTopics: Topic[] = useMemo(
    () =>
      lists
        .map((l) => ({ id: `list:${l.id}`, title: l.title, icon: '📚', words: l.words.filter((w) => w.emoji).map(toWord) }))
        .filter((t) => t.words.length >= 2),
    [lists],
  );
  const bankTopics = (g: number): Topic[] => (bank[g] ?? []).map((t) => ({ id: `bank:${t.id}`, title: t.title, icon: t.icon, words: t.words.map(toWord) }));
  // distractor pictures can come from anywhere
  const pool = useMemo(
    () => [...listTopics.flatMap((t) => t.words), ...bankGrades.flatMap((g) => bankTopics(g).flatMap((t) => t.words))],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listTopics],
  );
  const totalKnown = Object.values(stats).filter((s) => stageOf(s) === 'known').length;

  function start(t: Topic) {
    const s = listenStatsOf(data);
    setTopic(t);
    const round = buildListenRound(t.words, pool, s);
    setQueue(round);
    setRoundSize(round.length);
    setKnownBefore(new Set(Object.keys(s).filter((k) => stageOf(s[k]) === 'known')));
    setIndex(0);
    setResults([]);
    setBonus(0);
    setScreen('play');
  }

  /** Records an answer; returns the coins it paid. `retry` = a second chance at a word missed earlier in this round. */
  function answered(item: ListenItem, correct: boolean, helped: boolean, retry: boolean): number {
    const reading = (item.stage === 'read' || item.stage === 'review') && !helped;
    const payKey = `listen:${reading ? 'read' : 'hear'}:${item.w.key}`;
    const amount = !correct || retry ? 0 : reading ? COINS.listenRead : COINS.listenHear;
    const coins = earnToday(payKey, amount);
    mutate((d) => {
      const all = { ...listenStatsOf(d) };
      all[item.w.key] = nextListenStat(all[item.w.key], helped ? 'hear' : item.stage, correct);
      return payDaily({ ...d, listenStats: all }, payKey, coins);
    });
    if (!retry) setResults((r) => [...r, { word: item.w, correct, coins }]);
    // a miss comes back once at the end of the round, as a listening question
    if (!correct && !retry) setQueue((q) => [...q, { ...item, stage: 'hear', options: [...item.options].sort(() => Math.random() - 0.5) }]);
    return coins;
  }

  function next() {
    stopSpeaking();
    if (index + 1 < queue.length) {
      setIndex(index + 1);
      return;
    }
    const right = results.filter((r) => r.correct).length;
    const roundBonus = topic && results.length >= 4 && right >= results.length - 1 ? earnToday(`listenRound:${topic.id}`, COINS.listenRound) : 0;
    if (roundBonus && topic) mutate((d) => payDaily(d, `listenRound:${topic.id}`, roundBonus));
    setBonus(roundBonus);
    setScreen('done');
  }

  useRoundActivity('listen', topic && screen !== 'pick' ? queue[0] : null, screen === 'done', results.length, results.filter((r) => r.correct).length);

  async function goHome() {
    stopSpeaking();
    await flush();
    window.location.assign('/');
  }

  return (
    <KidShell title="👂 שומעים ובוחרים" displayName={displayName} coins={Number(data.coins) || 0} status={status} onHome={goHome} wide>
      {noSpeech && (
        <div className="mb-4 text-sm font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-2xl p-3">הדפדפן הזה לא תומך בהקראה. כדאי להשתמש ב-Chrome.</div>
      )}

      {screen === 'pick' && (
        <div className="space-y-5">
          <div className="bg-gradient-to-l from-emerald-100 to-teal-50 border-2 border-emerald-300 rounded-3xl p-4 text-center" data-testid="listen-known">
            <div className="text-3xl font-black text-emerald-800">🌟 {totalKnown}</div>
            <div className="text-sm font-bold text-emerald-900">מילים באנגלית שכבר באוסף שלך</div>
            <div className="text-xs text-emerald-800/80 mt-1">שומעים מילה ← בוחרים תמונה. אחר כך קוראים אותה לבד. אין שעון, אין לחץ 🙂</div>
          </div>

          <Card title="📚 מילים מהכיתה שלי">
            {listTopics.length === 0 ? (
              <div className="text-sm text-slate-500">עוד אין רשימות. ההורים יכולים להוסיף מילים מהחוברת באזור ההורים 🙂</div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {listTopics.map((t) => (
                  <TopicButton key={t.id} topic={t} progress={topicProgress(t.words, stats)} onClick={() => start(t)} />
                ))}
              </div>
            )}
          </Card>

          <Card
            title={`🎓 מילים לכיתה ${gradeLabel(bankGrade)}`}
            action={
              <div className="flex gap-1 bg-slate-100 p-1 rounded-xl">
                {bankGrades.map((g) => (
                  <button
                    key={g}
                    onClick={() => setBankGrade(g)}
                    className={`px-3 py-1 rounded-lg text-xs font-extrabold cursor-pointer ${bankGrade === g ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500'}`}
                  >
                    כיתה {gradeLabel(g)}
                  </button>
                ))}
              </div>
            }
          >
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {bankTopics(bankGrade)
                .filter((t) => topicProgress(t.words, stats).total >= 4)
                .map((t) => (
                  <TopicButton key={t.id} topic={t} progress={topicProgress(t.words, stats)} onClick={() => start(t)} compact />
                ))}
            </div>
          </Card>
        </div>
      )}

      {screen === 'play' && queue[index] && (
        <KidPanel key={`${index}-${queue[index].w.key}`}>
          <ProgressDots index={index} total={queue.length} />
          <Question item={queue[index]} retry={index >= roundSize} onAnswered={answered} onNext={next} />
        </KidPanel>
      )}

      {screen === 'done' && (
        <Summary
          results={results}
          bonus={bonus}
          newlyKnown={Object.keys(stats).filter((k) => stageOf(stats[k]) === 'known' && !knownBefore.has(k))}
          totalKnown={totalKnown}
          onAgain={() => topic && start(topic)}
          onPick={() => setScreen('pick')}
        />
      )}
    </KidShell>
  );
}

/* --------------------------------------------------------------- question */

function Question({
  item,
  retry,
  onAnswered,
  onNext,
}: {
  item: ListenItem;
  retry: boolean;
  onAnswered: (item: ListenItem, correct: boolean, helped: boolean, retry: boolean) => number;
  onNext: () => void;
}) {
  const { w } = item;
  const [intro, setIntro] = useState(item.stage === 'new');
  const [helped, setHelped] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [coins, setCoins] = useState(0);
  const reading = (item.stage === 'read' || item.stage === 'review') && !intro;
  const say = () => void speak(w.word, { rate: 0.8 });

  useEffect(() => {
    // new word: introduce it; listening question: say it; reading question: stay quiet
    if (intro || !reading) {
      const t = setTimeout(say, 350);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intro]);

  function choose(o: ListenWord) {
    if (chosen) return;
    setChosen(o.key);
    const correct = o.key === w.key;
    // a brand-new word is asked as listening right after its introduction
    setCoins(onAnswered(item.stage === 'new' ? { ...item, stage: 'hear' } : item, correct, helped, retry));
    setTimeout(say, 150);
  }

  if (intro) {
    return (
      <div data-testid="listen-intro">
        <div className="inline-block text-xs font-extrabold px-3 py-1 rounded-full border bg-sky-50 border-sky-200 text-sky-800 mb-3">✨ מילה חדשה</div>
        <div className="text-8xl mb-2">{w.emoji}</div>
        <div className="text-5xl font-black font-english text-indigo-700 mb-1" dir="ltr">
          {w.word}
        </div>
        <div className="text-xl font-bold text-slate-600 mb-5">{w.hebrew}</div>
        <div className="flex flex-wrap justify-center gap-2">
          <button onClick={say} className="px-5 py-3 rounded-2xl bg-white border-2 border-indigo-200 text-indigo-700 font-black cursor-pointer">
            🔊 עוד פעם
          </button>
          <button onClick={() => setIntro(false)} className="px-6 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-black shadow-md cursor-pointer">
            הבנתי, בואו ננסה ←
          </button>
        </div>
      </div>
    );
  }

  const correctChosen = chosen === w.key;
  return (
    <div>
      <div className={`inline-block text-xs font-extrabold px-3 py-1 rounded-full border mb-3 ${reading ? 'bg-violet-50 border-violet-200 text-violet-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
        {retry ? '🔁 עוד הזדמנות' : reading ? '📖 קוראים ובוחרים' : '👂 שומעים ובוחרים'}
      </div>

      {reading ? (
        <div className="mb-4">
          <div className="text-6xl font-black font-english text-violet-700 mb-2" dir="ltr" data-testid="listen-word">
            {w.word}
          </div>
          {!chosen && (
            <button
              onClick={() => {
                setHelped(true);
                say();
              }}
              className="text-sm font-bold text-slate-500 underline cursor-pointer"
            >
              🔊 לשמוע (עזרה)
            </button>
          )}
        </div>
      ) : (
        <button
          onClick={say}
          aria-label="לשמוע שוב"
          className="mx-auto mb-4 w-24 h-24 rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg flex flex-col items-center justify-center transition active:scale-95 cursor-pointer"
        >
          <span className="text-4xl">🔊</span>
          <span className="text-[11px] font-bold">שוב</span>
        </button>
      )}

      <div className="grid grid-cols-2 gap-3 max-w-md mx-auto">
        {item.options.map((o) => {
          const state = !chosen ? 'idle' : o.key === w.key ? 'right' : o.key === chosen ? 'wrong' : 'dim';
          return (
            <button
              key={o.key}
              onClick={() => choose(o)}
              disabled={!!chosen}
              data-testid="listen-option"
              className={`aspect-[4/3] rounded-3xl border-4 flex flex-col items-center justify-center transition cursor-pointer ${
                {
                  idle: 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50 active:scale-95',
                  right: 'border-emerald-400 bg-emerald-50',
                  wrong: 'border-amber-300 bg-amber-50',
                  dim: 'border-slate-100 bg-white opacity-40',
                }[state]
              }`}
            >
              <span className="text-6xl sm:text-7xl">{o.emoji}</span>
              {chosen && (o.key === w.key || o.key === chosen) && (
                <span className="text-sm font-black font-english text-slate-700 mt-1" dir="ltr">
                  {o.word}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {chosen && (
        <div className="mt-5 animate-pop">
          <div className={`font-black text-lg ${correctChosen ? 'text-emerald-700' : 'text-amber-700'}`}>
            {correctChosen ? `נכון! ${coins ? `+${coins} 🪙` : ''}` : 'כמעט! נחזור אליה עוד מעט 🙂'}
          </div>
          <div className="text-slate-600 font-bold mb-3">
            <span className="font-english" dir="ltr">
              {w.emoji} {w.word}
            </span>{' '}
            = {w.hebrew}
          </div>
          <button onClick={onNext} className="px-8 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-black shadow-md cursor-pointer">
            הבא ←
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- pieces */

function Summary({
  results,
  bonus,
  newlyKnown,
  totalKnown,
  onAgain,
  onPick,
}: {
  results: Result[];
  bonus: number;
  newlyKnown: string[];
  totalKnown: number;
  onAgain: () => void;
  onPick: () => void;
}) {
  const right = results.filter((r) => r.correct).length;
  const earned = results.reduce((s, r) => s + r.coins, 0) + bonus;
  return (
    <KidPanel>
      <div className="text-6xl mb-2">{right >= results.length - 1 ? '🏆' : '🌟'}</div>
      <h2 className="text-2xl font-black text-slate-800 mb-1">
        {right} מתוך {results.length} בפעם הראשונה
      </h2>
      <div className="text-amber-700 font-black mb-3">{earned > 0 ? `+${earned} 🪙` : 'על המילים האלה כבר קיבלת מטבעות היום 🌟'}</div>
      {newlyKnown.length > 0 && (
        <div className="mb-3 text-emerald-800 font-bold" data-testid="listen-new-known">
          נכנסו לאוסף: <span className="font-english" dir="ltr">{newlyKnown.join(', ')}</span> 🎉
        </div>
      )}
      <div className="text-sm font-bold text-slate-500 mb-5">באוסף שלך עכשיו: {totalKnown} מילים</div>
      <div className="flex flex-wrap justify-center gap-2">
        <button onClick={onAgain} className="px-5 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-black cursor-pointer">
          🔄 עוד סבב
        </button>
        <button onClick={onPick} className="px-5 py-3 rounded-2xl bg-white border border-slate-300 text-slate-700 font-bold cursor-pointer">
          📚 נושא אחר
        </button>
      </div>
    </KidPanel>
  );
}

function Card({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="bg-white/95 rounded-3xl shadow-md border border-indigo-100/80 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="text-lg font-black text-slate-800">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function TopicButton({ topic, progress, onClick, compact }: { topic: Topic; progress: { total: number; known: number }; onClick: () => void; compact?: boolean }) {
  const pct = progress.total ? Math.round((progress.known / progress.total) * 100) : 0;
  return (
    <button
      onClick={onClick}
      data-testid="listen-topic"
      className={`text-right bg-slate-50 hover:bg-emerald-50 border-2 border-slate-200 hover:border-emerald-300 rounded-2xl transition active:scale-[0.98] cursor-pointer ${compact ? 'p-3' : 'p-4'}`}
    >
      <div className={`font-black text-slate-800 ${compact ? 'text-sm' : 'text-base'}`}>
        {topic.icon} {topic.title}
      </div>
      <div className="text-xs text-slate-500 mt-0.5">
        {progress.known} מתוך {progress.total} באוסף
      </div>
      <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden mt-2">
        <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
      </div>
    </button>
  );
}

'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ALL_WORDS, LEVELS, type Level } from '@/content/game';
import { initGameVoices, onVoicesChanged, preloadRecordedSounds, setSlowSpeech, stopGameSpeech } from '@/lib/game-speech';
import { canEarnOnce, canEarnToday, COINS, payDaily, payOnce, withPaidOnce } from '@/lib/earning';
import { todayStr } from '@/lib/review';
import type { KidSettings } from '@/lib/modules';
import { playSfx, type Sfx } from '@/lib/sfx';
import { logActivity } from '@/lib/use-activity';
import { useProgress, type ProgressData, type SaveStatus } from '@/lib/use-progress';
import type { MissionToday } from '@/lib/mission';

export type Tab = 'learn' | 'blend' | 'spell' | 'quiz' | 'challenges';

export type EarnRule = { daily?: string; once?: string };

type Toast = { id: number; text: string; icon: string };
type CoinPop = { id: number; amount: number };

type GameCtx = {
  user: { id: string; displayName: string };
  settings: KidSettings;
  data: ProgressData;
  status: SaveStatus;
  coins: number;
  list: (key: string) => string[];
  mutate: (op: (d: ProgressData) => ProgressData) => void;
  flush: () => Promise<void>;
  refresh: () => Promise<void>;
  /** Pays coins. With `rule` it pays only if that key hasn't paid today (daily) / ever (once). Returns whether it paid. */
  award: (amount: number, message?: string, rule?: EarnRule) => boolean;
  /** Counts an answer for the parent report. */
  answered: (correct: boolean) => void;
  recordMistake: (word: string) => void;
  markWordRead: (word: string, withReward?: boolean) => void;
  toast: (text: string, icon?: string) => void;
  sfx: (type: Sfx) => void;
  confetti: () => void;
  level: Level;
  selectLevel: (id: number) => void;
  tab: Tab;
  setTab: (t: Tab) => void;
  modal: null | 'abc' | 'voice' | 'shop';
  setModal: (m: null | 'abc' | 'voice' | 'shop') => void;
  leave: (href: string) => Promise<void>;
  /** Daily mission: what the server knew at load + game play in this visit. */
  mission: MissionToday;
  sessionPlay: { answers: number; seconds: number };
  // effects (rendered by GameApp)
  toasts: Toast[];
  coinPops: CoinPop[];
  confettiKey: number;
};

const Ctx = createContext<GameCtx | null>(null);
export const useGame = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useGame outside GameProvider');
  return c;
};

// completedLevels holds numbers; everything else strings — keep both, as strings
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string | number => typeof x === 'string' || typeof x === 'number').map(String) : [];
const utcToday = () => new Date().toISOString().slice(0, 10); // same "day" as the original game

export function GameProvider({
  user,
  settings,
  mission,
  progress,
  children,
}: {
  user: { id: string; displayName: string };
  settings: KidSettings;
  mission: MissionToday;
  progress: { data: ProgressData; version: number };
  children: ReactNode;
}) {
  const { data, status, mutate, flush, refresh, remoteChanges } = useProgress(progress, { pollMs: 5000 });
  const firstOpen = LEVELS.find((l) => !strings(progress.data.completedLevels).map(Number).includes(l.id)) ?? LEVELS[0];
  const [levelId, setLevelId] = useState(firstOpen.id);
  const [tab, setTabState] = useState<Tab>('learn');
  const [modal, setModal] = useState<null | 'abc' | 'voice' | 'shop'>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [coinPops, setCoinPops] = useState<CoinPop[]>([]);
  const [confettiKey, setConfettiKey] = useState(0);
  const seq = useRef(0);
  const activity = useRef({ answers: 0, correct: 0, seconds: 0, lastTouch: Date.now() });
  const [sessionPlay, setSessionPlay] = useState({ answers: 0, seconds: 0 }); // never reset during the visit

  const muted = !!data.sfxMuted;
  const sfx = useCallback((t: Sfx) => playSfx(t, muted), [muted]);
  const toast = useCallback((text: string, icon = '✨') => {
    const id = ++seq.current;
    setToasts([{ id, text, icon }]);
    setTimeout(() => setToasts((ts) => ts.filter((t) => t.id !== id)), 2400);
  }, []);
  const confetti = useCallback(() => setConfettiKey((k) => k + 1), []);

  // latest data for the "would it pay?" checks + keys claimed since (before the next render)
  const dataRef = useRef(data);
  dataRef.current = data;
  const claimed = useRef(new Set<string>());

  const award = useCallback(
    (amount: number, message?: string, rule?: EarnRule): boolean => {
      const tag = rule?.daily ? `d:${todayStr()}:${rule.daily}` : rule?.once ? `o:${rule.once}` : null;
      if (tag && claimed.current.has(tag)) return false;
      if (rule?.daily && !canEarnToday(dataRef.current, rule.daily)) return false;
      if (rule?.once && !canEarnOnce(dataRef.current, rule.once)) return false;
      if (tag) claimed.current.add(tag);
      // the op re-checks the rule, so a save re-applied after a conflict can't pay twice
      if (rule?.daily) mutate((d) => payDaily(d, rule.daily!, amount));
      else if (rule?.once) mutate((d) => payOnce(d, rule.once!, amount));
      else if (amount > 0) mutate((d) => ({ ...d, coins: (Number(d.coins) || 0) + amount }));
      if (!amount || amount <= 0) return true;
      sfx('coin');
      const id = ++seq.current;
      setCoinPops((p) => [...p, { id, amount }]);
      setTimeout(() => setCoinPops((p) => p.filter((x) => x.id !== id)), 1200);
      if (message) toast(`${message} (+${amount} 🪙)`, '🪙');
      return true;
    },
    [mutate, sfx, toast],
  );

  const answered = useCallback((correct: boolean) => {
    activity.current.answers++;
    if (correct) activity.current.correct++;
    setSessionPlay((s) => ({ ...s, answers: s.answers + 1 }));
  }, []);

  const recordMistake = useCallback(
    (word: string) => {
      activity.current.answers++;
      setSessionPlay((s) => ({ ...s, answers: s.answers + 1 }));
      const w = word.toLowerCase();
      if (!ALL_WORDS[w]) return;
      mutate((d) => (strings(d.mistakes).includes(w) ? d : { ...d, mistakes: [...strings(d.mistakes), w] }));
    },
    [mutate],
  );

  const markWordRead = useCallback(
    (word: string, withReward = false) => {
      const w = word.toLowerCase();
      if (strings(data.readWords).includes(w)) return;
      mutate((d) => (strings(d.readWords).includes(w) ? d : { ...d, readWords: [...strings(d.readWords), w] }));
      if (withReward) award(COINS.newWord, `קראת מילה חדשה: ${w}!`);
    },
    [data.readWords, mutate, award],
  );

  const selectLevel = useCallback((id: number) => {
    setLevelId(id);
    setTabState('learn');
  }, []);
  const setTab = useCallback(
    (t: Tab) => {
      // from the sentences level, the tabs jump back to level 1 (except challenges) — like the original
      if (LEVELS.find((l) => l.id === levelId)?.isSentenceLevel && t !== 'challenges') setLevelId(1);
      setTabState(t);
    },
    [levelId],
  );

  const flushActivity = useCallback(() => {
    const a = activity.current;
    if (!a.answers && a.seconds < 15) return;
    logActivity('game', a.answers, a.correct, a.seconds);
    activity.current = { answers: 0, correct: 0, seconds: 0, lastTouch: a.lastTouch };
  }, []);

  const leave = useCallback(
    async (href: string) => {
      flushActivity();
      stopGameSpeech();
      await flush();
      window.location.assign(href);
    },
    [flush, flushActivity],
  );

  // voices + slow speech follow the saved settings
  useEffect(() => {
    const init = () => initGameVoices(String(data.preferredVoiceName ?? ''));
    init();
    onVoicesChanged(init);
  }, [data.preferredVoiceName]);
  useEffect(() => setSlowSpeech(!!data.slowSpeech), [data.slowSpeech]);
  useEffect(() => preloadRecordedSounds(), []);

  // daily streak on first open of the day (same rule as the original)
  useEffect(() => {
    const today = utcToday();
    const last = typeof progress.data.lastActiveDate === 'string' ? progress.data.lastActiveDate : today;
    if (last === today) return;
    const diff = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${last}T00:00:00Z`)) / 86_400_000);
    mutate((d) => ({ ...d, dailyStreak: diff === 1 ? (Number(d.dailyStreak) || 1) + 1 : 1, lastActiveDate: today }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // progress from before the "tests pay once" rule: mark the tests already finished as paid
  useEffect(() => {
    if (!Array.isArray(progress.data.paidOnce)) mutate(withPaidOnce);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // a parent reset / another device changed things
  useEffect(() => {
    if (remoteChanges > 0) toast('ההתקדמות עודכנה', '🔄');
  }, [remoteChanges, toast]);

  // activity: active time while visible and touched in the last minute
  useEffect(() => {
    const touch = () => (activity.current.lastTouch = Date.now());
    ['click', 'keydown', 'pointerdown'].forEach((e) => document.addEventListener(e, touch, { passive: true }));
    const tick = setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - activity.current.lastTouch < 60_000) {
        activity.current.seconds += 15;
        setSessionPlay((s) => ({ ...s, seconds: s.seconds + 15 }));
      }
    }, 15_000);
    const flushT = setInterval(flushActivity, 120_000);
    const onHide = () => document.visibilityState === 'hidden' && flushActivity();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      ['click', 'keydown', 'pointerdown'].forEach((e) => document.removeEventListener(e, touch));
      clearInterval(tick);
      clearInterval(flushT);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [flushActivity]);

  const level = LEVELS.find((l) => l.id === levelId) ?? LEVELS[0];
  const value = useMemo<GameCtx>(
    () => ({
      user,
      settings,
      data,
      status,
      coins: Number(data.coins) || 0,
      list: (k) => strings(data[k]),
      mutate,
      flush,
      refresh,
      award,
      answered,
      recordMistake,
      markWordRead,
      toast,
      sfx,
      confetti,
      level,
      selectLevel,
      tab,
      setTab,
      modal,
      setModal,
      leave,
      mission,
      sessionPlay,
      toasts,
      coinPops,
      confettiKey,
    }),
    [user, settings, data, status, mutate, flush, refresh, award, answered, recordMistake, markWordRead, toast, sfx, confetti, level, selectLevel, tab, setTab, modal, leave, mission, sessionPlay, toasts, coinPops, confettiKey],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

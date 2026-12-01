/**
 * Coin rules (shared by the game and the practice pages):
 *  - learning pays per item at most once a day ("daily" keys, reset every Israel day) — practice tomorrow pays again;
 *  - tests / quizzes / challenges pay only the first time ever ("once" keys);
 *  - everything above shares a daily cap (DAILY_CAP). The daily-mission and daily-review bonuses
 *    come on top, so a full day is worth about COINS_PER_PRACTICE_DAY and no single day buys the big prize;
 *  - a letter or word she marked as known but got wrong in a test goes back to "not known", and its coin comes off.
 * The bookkeeping lives in progress data (`earnedToday`, `paidOnce`), and every check runs inside the
 * progress op, so a save that is re-applied after a conflict can never pay twice.
 * The bookkeeping lives in progress data (`earnedToday`, `paidOnce`), and every check runs inside the
 * progress op, so a save that is re-applied after a conflict can never pay twice.
 */
import { todayStr } from './review';

type Data = Record<string, unknown>;

/** Most coins activities can pay in one Israel day (bonuses not included). */
export const DAILY_CAP = 60;
/** Keys that pay on top of the cap: finishing the whole daily mission. */
const BONUS_KEYS = new Set(['mission']);

/** A full practice day: the cap plus the mission and daily-review bonuses. Shows parents what a price means. */
export const COINS_PER_PRACTICE_DAY = DAILY_CAP + 15;

export const practiceDaysFor = (cost: number) => Math.max(1, Math.round(cost / COINS_PER_PRACTICE_DAY));
export const practiceDaysLabel = (cost: number) => {
  const days = practiceDaysFor(cost);
  return days === 1 ? 'יום תרגול אחד' : `${days} ימי תרגול`;
};

type EarnedToday = { day?: unknown; keys?: unknown; coins?: unknown };

function todayKeys(d: Data, today = todayStr()): string[] {
  const e = d.earnedToday as EarnedToday | undefined;
  return e && e.day === today && Array.isArray(e.keys) ? e.keys.filter((k): k is string => typeof k === 'string') : [];
}

/** Coins activities paid today (counts toward DAILY_CAP). */
export function earnedTodayCoins(d: Data, today = todayStr()): number {
  const e = d.earnedToday as EarnedToday | undefined;
  return e && e.day === today ? Math.max(0, Number(e.coins) || 0) : 0;
}

/** How much more activities can pay today. */
export const capLeft = (d: Data) => Math.max(0, DAILY_CAP - earnedTodayCoins(d));

/** Adds up to `amount` coins (clipped to what's left of today's cap unless it's a bonus) and records `key`. */
function earn<T extends Data>(d: T, amount: number, key: string | null, bonus = false): T {
  const today = todayStr();
  const paid = bonus ? Math.max(0, amount) : Math.max(0, Math.min(amount, capLeft(d)));
  const keys = todayKeys(d, today);
  const earnedToday = {
    day: today,
    keys: key && !keys.includes(key) ? [...keys, key] : keys,
    coins: earnedTodayCoins(d, today) + (bonus ? 0 : paid),
  };
  return { ...addCoins(d, paid), earnedToday } as T;
}

function onceKeys(d: Data): string[] {
  return Array.isArray(d.paidOnce) ? d.paidOnce.filter((k): k is string => typeof k === 'string') : [];
}

const addCoins = <T extends Data>(d: T, amount: number): T => ({ ...d, coins: Math.max(0, (Number(d.coins) || 0) + amount) });

/** Has `key` already paid today? (ignores the cap) */
export const paidToday = (d: Data, key: string) => todayKeys(d).includes(key);

/** Would `key` still pay today? (for showing "+N" — the op below is what actually decides) */
export const canEarnToday = (d: Data, key: string) => !todayKeys(d).includes(key) && (BONUS_KEYS.has(key) || capLeft(d) > 0);

/** Pays `amount` for `key` if it hasn't paid yet today (clipped to the daily cap). */
export function payDaily<T extends Data>(d: T, key: string, amount: number): T {
  if (amount <= 0 || todayKeys(d).includes(key)) return d;
  return earn(d, amount, key, BONUS_KEYS.has(key));
}

/** Pays a learning reward that has no key of its own (a new letter or word), clipped to the daily cap. */
export function payLearning<T extends Data>(d: T, amount: number): T {
  return amount > 0 ? earn(d, amount, null) : d;
}

export const canEarnOnce = (d: Data, key: string) => !onceKeys(d).includes(key);

/**
 * Pays `amount` for `key` only the first time ever (the key is recorded even when amount is 0).
 * When today's cap is used up nothing is recorded, so the first-time reward still waits for another day.
 */
export function payOnce<T extends Data>(d: T, key: string, amount: number): T {
  const keys = onceKeys(d);
  if (keys.includes(key)) return d;
  if (amount > 0 && capLeft(d) <= 0) return d;
  return { ...(amount > 0 ? earn(d, amount, null) : d), paidOnce: [...keys, key] } as T;
}

/** The "once" keys of the coin a letter / word paid when she first marked it as known. */
export const letterKey = (l: string) => `letter:${l}`;
export const wordKey = (w: string) => `word:${w.toLowerCase()}`;

/**
 * A test showed she doesn't know these yet: letters and words she had marked as known go back to
 * "not known" (so they come back in practice). The coin each one paid comes off, and it can pay
 * again once she learns it. Items that never paid (e.g. marked while the cap was used up) cost nothing.
 */
export function unlearn<T extends Data>(
  d: T,
  items: { letters?: string[]; words?: string[] },
): { data: T; letters: string[]; words: string[]; coins: number } {
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const learned = list(d.learnedLetters);
  const read = list(d.readWords);
  const letters = [...new Set(items.letters ?? [])].filter((l) => learned.includes(l));
  const words = [...new Set((items.words ?? []).map((w) => w.toLowerCase()))].filter((w) => read.includes(w));
  if (!letters.length && !words.length) return { data: d, letters, words, coins: 0 };
  const paid = onceKeys(d);
  const refund = [...letters.map(letterKey), ...words.map(wordKey)].filter((k) => paid.includes(k));
  const owed = refund.reduce((sum, k) => sum + (k.startsWith('letter:') ? COINS.learnLetter : COINS.newWord), 0);
  const before = Math.max(0, Number(d.coins) || 0);
  const coins = Math.min(before, owed);
  const data = {
    ...d,
    learnedLetters: learned.filter((l) => !letters.includes(l)),
    readWords: read.filter((w) => !words.includes(w)),
    paidOnce: paid.filter((k) => !refund.includes(k)),
    coins: before - coins,
  } as T;
  return { data, letters, words, coins };
}

/**
 * Progress from before letter/word coins had keys: every learned letter paid its coin, so it gets
 * its key (a word may have been marked read by a quiz without paying, so words don't). Runs once.
 */
export function withLearnKeys<T extends Data>(d: T): T {
  if (d.learnKeysV1) return d;
  const letters = (Array.isArray(d.learnedLetters) ? d.learnedLetters : []).filter((x): x is string => typeof x === 'string');
  const keys = onceKeys(d);
  return { ...d, paidOnce: [...keys, ...letters.map(letterKey).filter((k) => !keys.includes(k))], learnKeysV1: true } as T;
}

/**
 * For progress from before these rules: the tests the kid already finished (and was paid for)
 * count as paid, so they don't pay a second time. Levels skipped by the placement test never had
 * their quiz played, so those still pay the first time.
 */
export function paidOnceFromHistory(d: Data): string[] {
  const done = (Array.isArray(d.completedLevels) ? d.completedLevels : []).map(Number).filter(Number.isFinite);
  const placement = d.placement as { passedThrough?: unknown } | undefined;
  const skipped = Number(placement?.passedThrough) || 0;
  const keys = done.filter((id) => id <= 6 && id > skipped).map((id) => `quiz:${id}`);
  if (done.includes(7)) keys.push('level:7');
  if ((Number(d.bdBestScore) || 0) > 0) keys.push('bd');
  return keys;
}

/** Adds `paidOnce` to progress saved before these rules (no-op once it exists). */
export function withPaidOnce<T extends Data>(d: T): T {
  return Array.isArray(d.paidOnce) ? d : ({ ...d, paidOnce: paidOnceFromHistory(d) } as T);
}

/** All the amounts in one place. */
export const COINS = {
  learnLetter: 2, // once per letter (ever)
  newWord: 3, // first time a word is read in the blender (ever)
  buildWord: 4, // per word, once a day
  buildRound: 10, // finishing a build-a-word round, once a day per level
  sentence: 5, // once per sentence (ever)
  sentencesLevel: 15, // level 7 done (ever)
  quizPerCorrect: 5, // level quiz, first time only (paid at the end)
  quizDone: 15,
  bdPerCorrect: 3, // b/d/p/q challenge, first time only
  bdChampion: 15, // ≥ 8 of 10 on that first time
  mistakeWord: 5, // a word fixed in the mistakes bank, once a day per word
  mistakeRound: 5, // finishing mistakes practice, once a day
  spelling: { learn: 2, practiceClean: 3, practiceHelped: 2, testClean: 5, testHelped: 1 }, // per word, once a day
  dictationPerfect: 5, // per sentence, once a day
  dictationAlmost: 2,
  grammarCorrect: 1, // per question, once a day
  grammarRound: 3, // ≥ 80%, once a day per topic
  readingCorrect: 2, // per story, once a day
  readingPerfect: 3,
  sightCorrect: 1, // per word, once a day
  sightRound: 3, // once a day
  speakingOk: 1, // per word, once a day
  listenHear: 1, // hear a word and pick its picture, per word, once a day
  listenRead: 2, // read a word and pick its picture (no 🔊 help), per word, once a day
  listenRound: 3, // a round with at most one miss, once a day per topic
  missionDay: 10, // all steps of the daily mission done, once a day
} as const;

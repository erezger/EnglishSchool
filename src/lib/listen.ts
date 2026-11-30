/**
 * "שומעים ובוחרים" — vocabulary without reading first.
 * Every word goes through two stages:
 *   1. hear: the kid hears the word and taps the right picture (no text at all);
 *   2. read: the kid sees the written word and taps the right picture (🔊 help allowed, pays less).
 * A word moves to "read" after HEAR_STREAK right answers in a row, and is "known" after READ_STREAK in "read".
 * Stats live in progress data: listenStats: { "<word>": ListenStat }.
 */

export type ListenWord = { key: string; word: string; hebrew: string; emoji: string };
export type ListenStat = { h: number; r: number; c: number; w: number; t: number }; // hear streak, read streak, correct, wrong, last seen
export type ListenStage = 'new' | 'hear' | 'read' | 'known';
export type ListenItem = { w: ListenWord; stage: Exclude<ListenStage, 'known'> | 'review'; options: ListenWord[] };

export const HEAR_STREAK = 2;
export const READ_STREAK = 2;
export const LISTEN_ROUND = 8;
/** At most this many words she has never met in one round, so most of a round is familiar. */
export const MAX_NEW_PER_ROUND = 3;
const MIN_ROUND = 4;

export function listenStatsOf(d: Record<string, unknown> | undefined): Record<string, ListenStat> {
  const raw = d?.listenStats;
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, ListenStat>) : {};
}

export function stageOf(s: ListenStat | undefined): ListenStage {
  if (!s) return 'new';
  if ((s.r ?? 0) >= READ_STREAK) return 'known';
  if ((s.h ?? 0) >= HEAR_STREAK) return 'read';
  return 'hear';
}

/** Next stat after an answer. A wrong answer only drops the current stage's streak, never the whole word. */
export function nextListenStat(prev: ListenStat | undefined, stage: ListenItem['stage'], correct: boolean, now = Date.now()): ListenStat {
  const s = prev ?? { h: 0, r: 0, c: 0, w: 0, t: 0 };
  const reading = stage === 'read' || stage === 'review';
  if (!correct) return { ...s, w: s.w + 1, t: now, ...(reading ? { r: 0 } : { h: 0 }) };
  return reading ? { ...s, c: s.c + 1, r: s.r + 1, t: now } : { ...s, c: s.c + 1, h: s.h + 1, t: now };
}

/** Only words that can be shown as a picture, one per spelling. */
export function usableWords(words: ListenWord[]): ListenWord[] {
  const seen = new Set<string>();
  return words.filter((w) => {
    if (!w.emoji.trim() || !w.word.trim() || seen.has(w.key)) return false;
    seen.add(w.key);
    return true;
  });
}

function shuffle<T>(arr: T[], rand = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 3 other pictures: same topic first, never the same emoji or meaning twice. */
export function distractorsFor(target: ListenWord, topic: ListenWord[], pool: ListenWord[], rand = Math.random): ListenWord[] {
  const out: ListenWord[] = [];
  const emojis = new Set([target.emoji]);
  const meanings = new Set([target.hebrew]);
  for (const w of [...shuffle(topic, rand), ...shuffle(pool, rand)]) {
    if (out.length >= 3) break;
    if (w.key === target.key || emojis.has(w.emoji) || meanings.has(w.hebrew)) continue;
    emojis.add(w.emoji);
    meanings.add(w.hebrew);
    out.push(w);
  }
  return out;
}

/**
 * One round from a topic: words in progress first (the weakest, least recently seen), then up to
 * MAX_NEW_PER_ROUND new words, then known words as easy review. Known words are asked in "read" form.
 */
export function buildListenRound(
  topic: ListenWord[],
  pool: ListenWord[],
  stats: Record<string, ListenStat>,
  rand = Math.random,
): ListenItem[] {
  const words = usableWords(topic);
  const by = (st: ListenStage) => words.filter((w) => stageOf(stats[w.key]) === st);
  const oldest = (a: ListenWord, b: ListenWord) => (stats[a.key]?.t ?? 0) - (stats[b.key]?.t ?? 0);
  const learning = [...by('read'), ...by('hear')].sort(oldest);
  const fresh = shuffle(by('new'), rand).slice(0, MAX_NEW_PER_ROUND);
  const known = [...by('known')].sort(oldest);
  const picked = [...learning.slice(0, LISTEN_ROUND - fresh.length), ...fresh];
  for (const w of known) if (picked.length < LISTEN_ROUND) picked.push(w);
  // too few to practise (e.g. the very first round): top up with new words, but only to a short round
  for (const w of shuffle(by('new'), rand)) if (picked.length < MIN_ROUND && !picked.includes(w)) picked.push(w);
  const usablePool = usableWords(pool);
  return shuffle(picked, rand).map((w) => {
    const st = stageOf(stats[w.key]);
    return { w, stage: st === 'known' ? 'review' : st, options: shuffle([w, ...distractorsFor(w, words, usablePool, rand)], rand) };
  });
}

export function topicProgress(words: ListenWord[], stats: Record<string, ListenStat>) {
  const usable = usableWords(words);
  return { total: usable.length, known: usable.filter((w) => stageOf(stats[w.key]) === 'known').length };
}

/** For the parent card: words met / words known. */
export function listenSummary(raw: unknown) {
  const stats = raw && typeof raw === 'object' ? Object.values(raw as Record<string, ListenStat>) : [];
  return { listenSeen: stats.length, listenKnown: stats.filter((s) => stageOf(s) === 'known').length };
}

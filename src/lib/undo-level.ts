import { LEVELS as GAME_LEVELS } from '@/content/game';
import { PHONICS_WORDS } from '@/content/phonics';
import { audit } from './audit';
import { withTransaction } from './db';
import { COINS, letterKey, wordKey } from './earning';
import { HttpError } from './http';

/**
 * A parent takes back a stage the kid didn't really do (e.g. her sister's progress landed in her
 * account): the stage, its letters, words and sentences go back to "not done", so she plays them
 * again and they pay again. The parent decides how many coins come off; we suggest what the stage
 * paid, as far as progress records it.
 */
type Data = Record<string, unknown>;
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const nums = (v: unknown) => (Array.isArray(v) ? v.map(Number).filter(Number.isFinite) : []);

/** The "once" key the stage's own test paid with (see QuizTab / SentencesLevel). */
export const stageKey = (levelId: number) => (levelId === 7 ? 'level:7' : `quiz:${levelId}`);
/** Most a stage test can pay: 6 questions right the first time + the finish bonus. */
const MAX_QUIZ = 6 * COINS.quizPerCorrect + COINS.quizDone;

export type LevelUndoPlan = { level: number; letters: string[]; words: string[]; sentences: string[]; coins: number };

export function planLevelUndo(d: Data, levelId: number): LevelUndoPlan | null {
  const lvl = GAME_LEVELS.find((l) => l.id === levelId);
  if (!lvl || !nums(d.completedLevels).includes(levelId)) return null;
  const paid = strs(d.paidOnce);
  const learned = strs(d.learnedLetters);
  const read = strs(d.readWords).map((w) => w.toLowerCase());
  const readSentences = strs(d.readSentences);

  const letters = (lvl.letters ?? []).filter((l) => learned.includes(l));
  const words = PHONICS_WORDS.filter((w) => w.level === levelId)
    .map((w) => w.word.toLowerCase())
    .filter((w) => read.includes(w));
  const sentences = (lvl.sentences ?? []).map((s) => s.id).filter((id) => readSentences.includes(id));

  let coins =
    letters.filter((l) => paid.includes(letterKey(l))).length * COINS.learnLetter +
    words.filter((w) => paid.includes(wordKey(w))).length * COINS.newWord +
    sentences.length * COINS.sentence;
  if (paid.includes(stageKey(levelId))) coins += levelId === 7 ? COINS.sentencesLevel : MAX_QUIZ;
  coins = Math.min(coins, Math.max(0, Number(d.coins) || 0));
  return { level: levelId, letters, words, sentences, coins };
}

/** Every completed stage with what undoing it would take back (for the parent screen). */
export const levelUndoPlans = (d: Data | undefined): LevelUndoPlan[] =>
  d ? nums(d.completedLevels).sort((a, b) => a - b).map((id) => planLevelUndo(d, id)).filter((p): p is LevelUndoPlan => !!p) : [];

/** Takes the stage back and removes `coins` (never below 0). */
export function applyLevelUndo(d: Data, plan: LevelUndoPlan, coins: number): Data {
  const keys = new Set([stageKey(plan.level), ...plan.letters.map(letterKey), ...plan.words.map(wordKey)]);
  const placement = d.placement as { passedThrough?: unknown } | undefined;
  const passed = Number(placement?.passedThrough) || 0;
  return {
    ...d,
    completedLevels: nums(d.completedLevels).filter((id) => id !== plan.level),
    learnedLetters: strs(d.learnedLetters).filter((l) => !plan.letters.includes(l)),
    readWords: strs(d.readWords).filter((w) => !plan.words.includes(w.toLowerCase())),
    readSentences: strs(d.readSentences).filter((s) => !plan.sentences.includes(s)),
    paidOnce: strs(d.paidOnce).filter((k) => !keys.has(k)),
    // a stage skipped by the placement test: the test no longer counts past the stage before it
    ...(placement && passed >= plan.level ? { placement: { ...placement, passedThrough: plan.level - 1 } } : {}),
    coins: Math.max(0, (Number(d.coins) || 0) - Math.max(0, coins)),
  };
}

/** Server side: undo one stage for a student, record the coin change (the kid sees the reason). */
export async function undoLevel(actorId: string, studentId: string, body: Record<string, unknown>) {
  const level = Number(body.level);
  const wanted = body.coins === undefined ? null : Number(body.coins);
  if (!Number.isInteger(level)) throw new HttpError(400, 'invalid_level', 'שלב לא תקין');
  if (wanted !== null && (!Number.isInteger(wanted) || wanted < 0 || wanted > 10_000)) {
    throw new HttpError(400, 'invalid_amount', 'מספר מטבעות: מספר שלם, 0 ומעלה');
  }
  return withTransaction(async (client) => {
    const { rows } = await client.query<{ data: Data }>('SELECT data FROM student_progress WHERE user_id = $1 FOR UPDATE', [studentId]);
    if (!rows[0]) throw new HttpError(404, 'not_found');
    const data = rows[0].data;
    const plan = planLevelUndo(data, level);
    if (!plan) throw new HttpError(409, 'level_not_done', 'השלב הזה כבר לא מסומן כהושלם');
    const before = Math.max(0, Number(data.coins) || 0);
    const next = applyLevelUndo(data, plan, wanted ?? plan.coins);
    const applied = (Number(next.coins) || 0) - before;
    await client.query(
      'UPDATE student_progress SET data = $2::jsonb, version = version + 1, updated_at = now() WHERE user_id = $1',
      [studentId, JSON.stringify(next)],
    );
    const reason = `שלב ${level} בוטל, צריך לעשות אותו שוב`;
    if (applied !== 0) {
      await client.query(
        'INSERT INTO coin_adjustments (student_id, amount, applied, reason, created_by) VALUES ($1, $2, $3, $4, $5)',
        [studentId, -(wanted ?? plan.coins), applied, reason, actorId],
      );
    }
    await audit(actorId, 'progress.level_undo', studentId, { level, coins: applied, letters: plan.letters, words: plan.words.length }, client);
    return { coins: Number(next.coins) || 0, applied };
  });
}

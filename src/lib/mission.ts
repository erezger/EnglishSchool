/**
 * "המשימה של היום": three short steps shown on the kid's home screen.
 *   1. letters & reading in the game   (GAME_MINUTES of active time, or GAME_ANSWERS answers)
 *   2. one round of "שומעים ובוחרים"   (LISTEN_ANSWERS answers)
 *   3. the daily review "5 דקות ביום"   (finished today)
 * A step whose module the parent switched off is skipped. Shared by server and client (no DB here).
 */
export const MISSION = { gameMinutes: 4, gameAnswers: 8, listenAnswers: 6 } as const;

export type MissionStepId = 'game' | 'listen' | 'daily';
/** What the server knows at page load: today's activity per module + whether the review was finished. */
export type MissionToday = { game: { answers: number; seconds: number }; listen: { answers: number }; dailyDone: boolean };

export const gameStepDone = (answers: number, seconds: number) => answers >= MISSION.gameAnswers || seconds >= MISSION.gameMinutes * 60;

'use client';

/**
 * Plays admin-recorded sounds (letter names, phonics sounds) in place of text-to-speech.
 * Callers fall back to text-to-speech when `playRecorded` resolves false.
 */
export type RecordedKind = 'name' | 'phoneme';
type Manifest = Record<RecordedKind, Record<string, number>>;

let manifest: Promise<Manifest> | null = null;
let current: { audio: HTMLAudioElement; done: (ok: boolean) => void } | null = null;

function load(): Promise<Manifest> {
  manifest ??= fetch('/api/sounds', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : {}))
    .then((j: { sounds?: Partial<Manifest> }) => ({ name: j.sounds?.name ?? {}, phoneme: j.sounds?.phoneme ?? {} }))
    .catch(() => ({ name: {}, phoneme: {} }));
  return manifest;
}

/** Fetch the list early so the first tap plays without a delay. */
export function preloadRecorded() {
  if (typeof window !== 'undefined') void load();
}

/** Forget the cached list (after recording a new sound). */
export function refreshRecorded() {
  manifest = null;
}

export async function hasRecorded(kind: RecordedKind, key: string): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  return !!(await load())[kind][key.toLowerCase()];
}

let generation = 0; // bumped by stopRecorded, so a sequence in progress stops too

/** Stops whatever recording is playing (and any sequence). Its promise resolves true: handled, no TTS fallback. */
export function stopRecorded() {
  generation++;
  halt();
}

function halt() {
  if (!current) return;
  const c = current;
  current = null;
  c.audio.pause();
  c.done(true);
}

/**
 * Plays the recording and resolves when it ends: true if it played (or was stopped),
 * false if there is no recording or it can't play — then the caller uses text-to-speech.
 */
export async function playRecorded(kind: RecordedKind, key: string): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const k = key.toLowerCase();
  const version = (await load())[kind][k];
  if (!version) return false;
  halt();
  return new Promise<boolean>((resolve) => {
    const audio = new Audio(`/api/sounds/${kind}/${encodeURIComponent(k)}?v=${version}`);
    const entry = {
      audio,
      done: (ok: boolean) => {
        clearTimeout(safety);
        resolve(ok);
      },
    };
    const finish = (ok: boolean) => {
      if (current !== entry) return;
      current = null;
      entry.done(ok);
    };
    // never hang a sequence on a recording that doesn't report its end
    const safety = setTimeout(() => finish(true), 6000);
    current = entry;
    audio.onended = () => finish(true);
    audio.onerror = () => finish(false);
    audio.play().catch(() => finish(false));
  });
}

/** Plays several recordings in a row (e.g. "S", "H"). False (nothing played) unless all of them exist. */
export async function playRecordedSequence(kind: RecordedKind, keys: string[]): Promise<boolean> {
  for (const k of keys) if (!(await hasRecorded(kind, k))) return false;
  const gen = generation;
  for (const k of keys) {
    if (gen !== generation) return true; // stopped by something else
    if (!(await playRecorded(kind, k))) return false;
  }
  return true;
}

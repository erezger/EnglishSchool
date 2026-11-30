'use client';

import { LETTER_BANK } from '@/content/game';

/**
 * The game's English speech (same behaviour as the original): best English voice first,
 * a saved preferred voice, normal / slow speed, letter names and phonics sounds.
 */
let voices: SpeechSynthesisVoice[] = [];
let selected: SpeechSynthesisVoice | null = null;
let slow = false;

const supported = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

export function initGameVoices(preferredName: string) {
  if (!supported()) return;
  const score = (v: SpeechSynthesisVoice) => {
    const n = (v.name || '').toLowerCase();
    let s = 0;
    if (v.lang === 'en-US') s += 4;
    else if (v.lang === 'en-GB') s += 3;
    if (/google|samantha|aria|natural|jenny/.test(n)) s += 5;
    if (v.localService) s += 1;
    return s;
  };
  voices = (window.speechSynthesis.getVoices() || []).filter((v) => v.lang?.toLowerCase().startsWith('en')).sort((a, b) => score(b) - score(a));
  selected = voices.find((v) => v.name === preferredName) ?? voices[0] ?? null;
}

export function onVoicesChanged(cb: () => void) {
  if (supported()) window.speechSynthesis.onvoiceschanged = cb;
}

export const gameVoices = () => voices.slice(0, 12);
export const selectedVoiceName = () => selected?.name ?? '';
export function selectVoice(name: string) {
  selected = voices.find((v) => v.name === name) ?? selected;
}
export function setSlowSpeech(value: boolean) {
  slow = value;
}

function utter(text: string, multiplier: number) {
  const u = new SpeechSynthesisUtterance(text);
  u.lang = selected?.lang ?? 'en-US';
  if (selected) u.voice = selected;
  u.rate = Math.max(0.5, Math.min(1.2, (slow ? 0.68 : 0.92) * multiplier));
  u.pitch = 1.04;
  u.volume = 1;
  return u;
}

function say(parts: [string, number][]) {
  stopRecording();
  if (!supported()) return;
  try {
    window.speechSynthesis.cancel();
    window.speechSynthesis.resume();
    for (const [text, m] of parts) window.speechSynthesis.speak(utter(text, m));
  } catch {
    /* ignore */
  }
}

export const speakWord = (text: string) => text && say([[String(text), 1]]);
/** ABC name of a letter or digraph: "A." / "S. H." — a lone capital is read as its name (see speech.ts). */
export function speakLetterName(key: string) {
  const letters = key.toUpperCase().replace(/[^A-Z]/g, '').split('');
  if (letters.length) say([[letters.map((l) => `${l}.`).join(' '), 0.92]]);
}
/* ---- recorded phonics sounds (admin-recorded; text-to-speech is the fallback) ---- */

let recorded: Promise<Record<string, number>> | null = null;
let playing: HTMLAudioElement | null = null;

/** Which phonics sounds have a recording (fetched once per page). */
function recordedSounds(): Promise<Record<string, number>> {
  recorded ??= fetch('/api/sounds', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : { sounds: { phoneme: {} } }))
    .then((j: { sounds?: { phoneme?: Record<string, number> } }) => j.sounds?.phoneme ?? {})
    .catch(() => ({}));
  return recorded;
}

/** Fetch the recordings list early so the first tap plays without a delay. */
export function preloadRecordedSounds() {
  if (typeof window !== 'undefined') void recordedSounds();
}

/** Call after recording a new sound, so this page picks it up. */
export function refreshRecordedSounds() {
  recorded = null;
}

function stopRecording() {
  if (playing) {
    playing.pause();
    playing = null;
  }
}

export function speakPhonics(key: string, withExample = false) {
  const k = key.toLowerCase();
  const info = LETTER_BANK[k];
  const example = withExample && info?.exampleWord ? info.exampleWord : '';
  stopRecording();
  if (supported()) window.speechSynthesis.cancel();
  void recordedSounds().then((sounds) => {
    const version = sounds[k];
    if (!version) {
      const parts: [string, number][] = [[info ? info.phoneme : key, 0.85]];
      if (example) parts.push([example, 0.95]);
      say(parts);
      return;
    }
    const audio = new Audio(`/api/sounds/phoneme/${encodeURIComponent(k)}?v=${version}`);
    playing = audio;
    if (example) audio.onended = () => playing === audio && say([[example, 0.95]]);
    audio.play().catch(() => {
      // can't play the recording (format / autoplay): say it the old way
      if (playing !== audio) return;
      playing = null;
      const parts: [string, number][] = [[info ? info.phoneme : key, 0.85]];
      if (example) parts.push([example, 0.95]);
      say(parts);
    });
  });
}
export function stopGameSpeech() {
  stopRecording();
  if (supported()) window.speechSynthesis.cancel();
}

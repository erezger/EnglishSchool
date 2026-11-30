import { LETTER_BANK } from '@/content/game';
import { audit } from './audit';
import { query } from './db';
import { HttpError } from './http';
import type { SessionUser } from './session';

/**
 * Recorded sounds that replace text-to-speech (which can't say a bare phonics sound well).
 * Shared by every family; only admins record or upload them.
 */
export const SOUND_KINDS = ['name', 'phoneme'] as const;
export type SoundKind = (typeof SOUND_KINDS)[number];
/** Phonics sounds: every letter and digraph. Letter names: single letters (a digraph's name is its letters). */
export const PHONEME_KEYS = Object.keys(LETTER_BANK);
export const NAME_KEYS = PHONEME_KEYS.filter((k) => k.length === 1);
export const SOUND_KEYS: Record<SoundKind, string[]> = { name: NAME_KEYS, phoneme: PHONEME_KEYS };
export const MAX_SOUND_BYTES = 400 * 1024;
const MIMES = ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/aac'];

/** kind -> key -> version (ms), for cache-busting URLs. */
export type SoundManifest = Record<SoundKind, Record<string, number>>;

export function checkSound(kind: string, key: string): { kind: SoundKind; key: string } {
  if (!(SOUND_KINDS as readonly string[]).includes(kind)) throw new HttpError(404, 'not_found');
  if (!SOUND_KEYS[kind as SoundKind].includes(key)) throw new HttpError(404, 'not_found');
  return { kind: kind as SoundKind, key };
}

/** "audio/webm;codecs=opus" -> "audio/webm", or null if it isn't an audio type we serve. */
export function cleanMime(raw: string | null): string | null {
  const base = (raw ?? '').split(';')[0].trim().toLowerCase();
  return MIMES.includes(base) ? base : null;
}

export async function soundManifest(): Promise<SoundManifest> {
  const { rows } = await query<{ kind: SoundKind; key: string; updated_at: Date }>('SELECT kind, key, updated_at FROM sound_recordings');
  const out: SoundManifest = { name: {}, phoneme: {} };
  for (const r of rows) if (out[r.kind]) out[r.kind][r.key] = r.updated_at.getTime();
  return out;
}

export async function getSound(kind: SoundKind, key: string): Promise<{ mime: string; data: Buffer } | null> {
  const { rows } = await query<{ mime: string; data: Buffer }>('SELECT mime, data FROM sound_recordings WHERE kind = $1 AND key = $2', [kind, key]);
  return rows[0] ?? null;
}

export async function putSound(user: SessionUser, kind: SoundKind, key: string, mime: string, data: Buffer) {
  if (!data.length) throw new HttpError(400, 'empty', 'ההקלטה ריקה');
  if (data.length > MAX_SOUND_BYTES) throw new HttpError(413, 'too_large', 'הקובץ גדול מדי (עד 400KB)');
  await query(
    `INSERT INTO sound_recordings (kind, key, mime, data, updated_by) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (kind, key) DO UPDATE SET mime = EXCLUDED.mime, data = EXCLUDED.data, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [kind, key, mime, data, user.id],
  );
  await audit(user.id, 'sound.put', null, { kind, key, bytes: data.length });
}

export async function deleteSound(user: SessionUser, kind: SoundKind, key: string) {
  await query('DELETE FROM sound_recordings WHERE kind = $1 AND key = $2', [kind, key]);
  await audit(user.id, 'sound.delete', null, { kind, key });
}

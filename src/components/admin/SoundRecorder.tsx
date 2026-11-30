'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { LETTER_BANK } from '@/content/game';
import { api } from '@/lib/api-client';
import { Btn, ErrorNote, Section } from '../parent/ui';

const MAX_SECONDS = 3;
type Manifest = Record<string, number>;

/** Pick a format this browser can record (Chrome: webm/opus, Safari: mp4/aac). */
function recorderMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported(m));
}

async function upload(key: string, blob: Blob) {
  const res = await fetch(`/api/sounds/phoneme/${encodeURIComponent(key)}`, {
    method: 'PUT',
    headers: { 'Content-Type': blob.type || 'audio/webm' },
    body: blob,
  });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(j.message ?? 'השמירה נכשלה');
  }
}

/**
 * Admin: record (or upload) the phonics sound of every letter and digraph. The game plays
 * these instead of text-to-speech, which can't say a bare sound like /æ/ or /b/ well.
 */
export default function SoundRecorder() {
  const [sounds, setSounds] = useState<Manifest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const rec = useRef<{ recorder: MediaRecorder; timer: ReturnType<typeof setTimeout> } | null>(null);
  const fileFor = useRef<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await api<{ sounds: { phoneme: Manifest } }>('/api/sounds');
      setSounds(res.sounds.phoneme);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בטעינה');
    }
  }, []);
  useEffect(() => void load(), [load]);

  async function save(key: string, blob: Blob) {
    setBusy(key);
    setError(null);
    try {
      await upload(key, blob);
      await load();
      play(key, Date.now());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'השמירה נכשלה');
    } finally {
      setBusy(null);
    }
  }

  async function start(key: string) {
    if (rec.current) return stop();
    setError(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      setError('אין גישה למיקרופון. צריך לאשר מיקרופון בדפדפן.');
      return;
    }
    const mime = recorderMime();
    const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      rec.current = null;
      setRecording(null);
      const blob = new Blob(chunks, { type: (recorder.mimeType || mime || 'audio/webm').split(';')[0] });
      if (blob.size) void save(key, blob);
    };
    recorder.start();
    rec.current = { recorder, timer: setTimeout(stop, MAX_SECONDS * 1000) };
    setRecording(key);
  }

  function stop() {
    if (!rec.current) return;
    clearTimeout(rec.current.timer);
    rec.current.recorder.stop();
  }

  function play(key: string, version = sounds?.[key]) {
    if (!version) return;
    void new Audio(`/api/sounds/phoneme/${encodeURIComponent(key)}?v=${version}`).play().catch(() => setError('לא הצלחתי לנגן את ההקלטה בדפדפן הזה'));
  }

  async function remove(key: string) {
    setBusy(key);
    try {
      await api(`/api/sounds/phoneme/${encodeURIComponent(key)}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'המחיקה נכשלה');
    } finally {
      setBusy(null);
    }
  }

  const keys = Object.keys(LETTER_BANK);
  const done = sounds ? keys.filter((k) => sounds[k]).length : 0;

  return (
    <Section title={`🎙️ צלילי האותיות (${done} מתוך ${keys.length} מוקלטים)`}>
      <p className="text-sm text-slate-600 mb-1">
        המשחק משמיע את ההקלטות האלה בלימוד האותיות וב-blender, לכל המשפחות. לצליל בלי הקלטה המשחק ממשיך עם ההקראה הממוחשבת.
      </p>
      <p className="text-xs text-slate-500 mb-3">
        אומרים רק את הצליל, קצר ונקי, בלי שם האות: a כמו ב-apple ← &quot;אַ&quot;, b ← &quot;בּ&quot; קצר בלי &quot;אֶה&quot; אחריו. ההקלטה נעצרת לבד אחרי {MAX_SECONDS} שניות. אפשר גם להעלות קובץ (mp3, m4a, wav, ogg).
      </p>
      <ErrorNote message={error} />
      <input
        ref={fileInput}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          const key = fileFor.current;
          e.target.value = '';
          if (f && key) void save(key, f);
        }}
      />
      {!sounds ? (
        <div className="text-center text-slate-500 py-6">טוען...</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3" data-testid="sound-grid">
          {keys.map((k) => {
            const info = LETTER_BANK[k];
            const has = !!sounds[k];
            return (
              <div key={k} className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${has ? 'bg-emerald-50/60 border-emerald-200' : 'bg-slate-50 border-slate-200'}`}>
                <div className="w-12 text-2xl font-black font-english text-indigo-700" dir="ltr">
                  {k}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-bold text-slate-700 truncate">{info.hebrewSound}</div>
                  <div className="text-[11px] text-slate-500 font-english" dir="ltr">
                    {info.exampleEmoji} {info.exampleWord}
                  </div>
                </div>
                <Btn variant={recording === k ? 'danger' : 'primary'} disabled={(!!recording && recording !== k) || busy === k} onClick={() => void start(k)}>
                  {recording === k ? '⏹️ עצור' : '🔴'}
                </Btn>
                <Btn disabled={!has || busy === k} onClick={() => play(k)} aria-label="השמעה">
                  ▶️
                </Btn>
                <Btn
                  variant="ghost"
                  disabled={busy === k || !!recording}
                  onClick={() => {
                    fileFor.current = k;
                    fileInput.current?.click();
                  }}
                  aria-label="העלאת קובץ"
                >
                  📁
                </Btn>
                {has && (
                  <Btn variant="ghost" disabled={busy === k} onClick={() => void remove(k)} aria-label="מחיקה">
                    🗑️
                  </Btn>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { LETTER_BANK } from '@/content/game';
import { api } from '@/lib/api-client';
import { Btn, ErrorNote, Section } from '../parent/ui';

const MAX_SECONDS = 3;
type Kind = 'name' | 'phoneme';
type Manifest = Record<Kind, Record<string, number>>;
const TABS: { kind: Kind; title: string; tip: string }[] = [
  {
    kind: 'name',
    title: '🔤 שמות האותיות',
    tip: 'אומרים את שם האות כמו ב-ABC: A ← "אֵיי", B ← "בִּי", W ← "דאבל-יו". מושמע בלוח ה-ABC, בשם האות, בחידון, באיות ובחזרה היומית.',
  },
  {
    kind: 'phoneme',
    title: '🗣️ צלילי האותיות',
    tip: 'אומרים רק את הצליל, קצר ונקי: a ← "אַ" (כמו apple), b ← "בּ" קצר בלי "אֶה" אחריו. מושמע בצליל האות, ב-blender ובבניית מילים. ההקלטה מחליפה את ההקראה לגמרי, אז אם רוצים גם מילת דוגמה, אומרים אותה בהקלטה ("אַ... apple").',
  },
];

/** Pick a format this browser can record (Chrome: webm/opus, Safari: mp4/aac). */
function recorderMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported(m));
}

async function upload(kind: Kind, key: string, blob: Blob) {
  const res = await fetch(`/api/sounds/${kind}/${encodeURIComponent(key)}`, {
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
  const [all, setAll] = useState<Manifest | null>(null);
  const [kind, setKind] = useState<Kind>('name');
  const sounds = all?.[kind] ?? null;
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const rec = useRef<{ recorder: MediaRecorder; timer: ReturnType<typeof setTimeout> } | null>(null);
  const starting = useRef(false); // a second tap while the mic is opening must not start a second recorder
  const player = useRef<HTMLAudioElement | null>(null);
  const fileFor = useRef<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await api<{ sounds: Partial<Manifest> }>('/api/sounds');
      setAll({ name: res.sounds.name ?? {}, phoneme: res.sounds.phoneme ?? {} });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בטעינה');
    }
  }, []);
  useEffect(() => void load(), [load]);

  async function save(key: string, blob: Blob) {
    setBusy(key);
    setError(null);
    try {
      await upload(kind, key, blob);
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
    if (starting.current) return;
    starting.current = true;
    setError(null);
    player.current?.pause();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      starting.current = false;
      setError('אין גישה למיקרופון. צריך לאשר מיקרופון בדפדפן.');
      return;
    }
    starting.current = false;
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
    if (rec.current.recorder.state !== 'inactive') rec.current.recorder.stop();
  }

  function play(key: string, version = sounds?.[key]) {
    if (!version) return;
    // one player: a new play stops the previous one instead of overlapping it
    player.current?.pause();
    const audio = new Audio(`/api/sounds/${kind}/${encodeURIComponent(key)}?v=${version}`);
    player.current = audio;
    void audio.play().catch(() => player.current === audio && setError('לא הצלחתי לנגן את ההקלטה בדפדפן הזה'));
  }

  async function remove(key: string) {
    setBusy(key);
    try {
      await api(`/api/sounds/${kind}/${encodeURIComponent(key)}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'המחיקה נכשלה');
    } finally {
      setBusy(null);
    }
  }

  const keys = Object.keys(LETTER_BANK).filter((k) => kind === 'phoneme' || k.length === 1);
  const tab = TABS.find((t) => t.kind === kind)!;
  const count = (k: Kind) => (all ? Object.keys(all[k]).length : 0);

  return (
    <Section title="🎙️ הקלטות אותיות">
      <div className="flex gap-1 bg-slate-100 p-1 rounded-xl mb-3" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.kind}
            role="tab"
            aria-selected={kind === t.kind}
            disabled={!!recording}
            onClick={() => setKind(t.kind)}
            className={`flex-1 px-3 py-2 rounded-lg text-sm font-extrabold cursor-pointer ${kind === t.kind ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500'}`}
          >
            {t.title} ({count(t.kind)}/{t.kind === 'name' ? 26 : Object.keys(LETTER_BANK).length})
          </button>
        ))}
      </div>
      <p className="text-sm text-slate-600 mb-1">{tab.tip}</p>
      <p className="text-xs text-slate-500 mb-3">
        ההקלטות משותפות לכל המשפחות. מה שלא הוקלט ממשיך עם ההקראה הממוחשבת. ההקלטה נעצרת לבד אחרי {MAX_SECONDS} שניות. אפשר גם להעלות קובץ (mp3, m4a, wav, ogg).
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
                  {kind === 'name' ? info.upper : k}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-bold text-slate-700 truncate">{kind === 'name' ? info.hebrewName : info.hebrewSound}</div>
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

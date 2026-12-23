import React, { useEffect, useRef, useState } from 'react';
import type { VoiceEntry } from '../../shared/types';
import { apiRequest, buildApiUrl, getApiAuthToken, getApiProfileId } from '../utils/api';
import { CalendarIcon, DownloadIcon, TrashIcon } from './Icons';

interface VoiceViewProps {
  profileId: string;
  consentGranted: boolean;
  onRequestConsent: () => void;
  onCrisisDetected: (source: string) => void;
}

export const VoiceView: React.FC<VoiceViewProps> = ({
  profileId,
  consentGranted,
  onRequestConsent,
  onCrisisDetected,
}) => {
  const [entries, setEntries] = useState<VoiceEntry[]>([]);
  const [search, setSearch] = useState('');
  const [title, setTitle] = useState('');
  const [transcript, setTranscript] = useState('');
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [recordedBase64, setRecordedBase64] = useState<string | null>(null);
  const [recordedMime, setRecordedMime] = useState('audio/webm');
  const [micNote, setMicNote] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({});

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<number | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const micSupported = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && 'MediaRecorder' in window;
  const speechSupported =
    typeof window !== 'undefined' &&
    ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);

  const loadEntries = async () => {
    const list = await apiRequest<VoiceEntry[]>('/api/voice');
    setEntries(list);
  };

  useEffect(() => {
    void loadEntries().catch(() => {});
  }, [profileId]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      Object.values(audioUrls).forEach((u) => URL.revokeObjectURL(u));
    };
  }, [audioUrls]);

  const startRecording = async () => {
    setErrorMsg(null);
    setMicNote(null);
    if (!micSupported) {
      setMicNote('Браузер не поддерживает запись аудио (MediaRecorder). Вы можете ввести или продиктовать заметку текстом.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
        setRecordedMime(blob.type || 'audio/webm');
        const reader = new FileReader();
        reader.onloadend = () => {
          setRecordedBase64(typeof reader.result === 'string' ? reader.result : null);
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecording(true);
      setRecordSec(0);
      timerRef.current = window.setInterval(() => setRecordSec((s) => s + 1), 1000);

      // Optional live browser speech transcription if supported
      if (speechSupported) {
        try {
          const SR =
            (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown }).SpeechRecognition ||
            (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
          if (SR) {
            const rec = new SR() as {
              lang: string;
              continuous: boolean;
              interimResults: boolean;
              onresult: (e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
              onerror: () => void;
              start: () => void;
              stop: () => void;
            };
            rec.lang = 'ru-RU';
            rec.continuous = true;
            rec.interimResults = false;
            rec.onresult = (e) => {
              const last = e.results[e.results.length - 1];
              if (last?.[0]?.transcript) {
                setTranscript((prev) => `${prev ? `${prev} ` : ''}${last[0].transcript}`.trim());
              }
            };
            rec.onerror = () => {};
            rec.start();
            recognitionRef.current = rec;
          }
        } catch {
          // Ignore optional SpeechRecognition error
        }
      }
    } catch {
      setMicNote('Доступ к микрофону отклонён или устройство не найдено. Вы можете сохранить текстовую заметку вручную.');
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    mediaRecorderRef.current?.stop();
    recognitionRef.current?.stop();
    setRecording(false);
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transcript.trim() && !recordedBase64) return;
    setErrorMsg(null);
    const res = await apiRequest<{ entry: VoiceEntry; crisisTriggered: boolean }>('/api/voice', {
      method: 'POST',
      body: JSON.stringify({
        title: title.trim(),
        durationSec: recordSec,
        mimeType: recordedMime,
        transcript: transcript.trim(),
        audioBase64: recordedBase64 || undefined,
      }),
    });
    setTitle('');
    setTranscript('');
    setRecordedBase64(null);
    setRecordSec(0);
    await loadEntries();
    if (res.crisisTriggered) onCrisisDetected('DEEP VOICE');
  };

  const loadAudioBlob = async (id: string) => {
    if (audioUrls[id]) return;
    const tok = getApiAuthToken();
    const res = await fetch(buildApiUrl(`/api/voice/${id}/audio`), {
      headers: {
        'x-profile-id': getApiProfileId(),
        ...(tok ? { 'x-auth-token': tok } : {}),
      },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    setAudioUrls((prev) => ({ ...prev, [id]: url }));
  };

  const filteredEntries = entries.filter(
    (e) =>
      !search.trim() ||
      e.title.toLowerCase().includes(search.toLowerCase()) ||
      e.transcript.toLowerCase().includes(search.toLowerCase())
  );

  const exportTranscripts = () => {
    const body = filteredEntries
      .map((e) => `# ${e.title} (${new Date(e.createdAt).toLocaleString('ru-RU')})\n${e.transcript}\n`)
      .join('\n---\n');
    const blob = new Blob([body], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'deep-voice-transcripts.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="page-shell stage-enter animate-enter">
      <div className="page-header-row">
        <div>
          <span className="card-kicker">DEEP VOICE · Голосовой дневник и Voice Reflection</span>
          <h1 className="page-title">Голосовое пространство</h1>
          <p className="page-subtitle">
            Аудиофайлы и транскрипции шифруются на сервере AES-256-GCM. ИИ помогает структурировать смысл дня, но никогда не ставит диагнозы по голосу, тембру или паузам.
          </p>
        </div>

        <button type="button" className="btn-secondary" disabled={filteredEntries.length === 0} onClick={exportTranscripts}>
          <DownloadIcon />
          <span>Экспорт расшифровок (.txt)</span>
        </button>
      </div>

      <section className="surface-card surface-card--elevated">
        <span className="card-kicker">Запись голоса (разрешение запрашивается только при нажатии)</span>
        <p className="question-hint">
          Микрофон включается только по вашему действию для сохранения личной аудиозаписи. Вы можете в любой момент редактировать или удалить запись.
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center', marginTop: '0.6rem' }}>
          {!recording ? (
            <button type="button" className="btn-primary" onClick={() => void startRecording()}>
              Начать запись с микрофона
            </button>
          ) : (
            <button type="button" className="btn-danger-solid" onClick={stopRecording}>
              Остановить запись ({recordSec} сек)
            </button>
          )}
          {recordedBase64 && (
            <span className="muted-text" style={{ color: 'var(--accent)' }}>
              Аудиодорожка записана ({recordSec} сек) и готова к шифрованному сохранению.
            </span>
          )}
        </div>
        {micNote && <p className="muted-text" style={{ color: 'var(--warning)', marginTop: '0.45rem' }}>{micNote}</p>}

        <form onSubmit={(e) => void handleSaveEntry(e)} style={{ display: 'grid', gap: '0.75rem', marginTop: '0.9rem' }}>
          <input
            type="text"
            className="field-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Название заметки (необязательно)..."
          />
          <label className="field-label" htmlFor="voice-transcript-input">Текстовая расшифровка (можно диктовать или дописать вручную)</label>
          <textarea
            id="voice-transcript-input"
            className="open-textarea"
            style={{ minBlockSize: '4lh' }}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="Расскажите о событиях дня, мыслях и том, что осталось важным..."
          />
          <button type="submit" className="btn-accent" disabled={!transcript.trim() && !recordedBase64}>
            Сохранить в зашифрованный голосовой дневник
          </button>
        </form>
      </section>

      <section className="surface-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
          <h2 className="card-heading">Голосовые записи ({filteredEntries.length})</h2>
          <input
            type="search"
            className="field-input"
            style={{ maxWidth: 280 }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск по расшифровкам..."
            aria-label="Поиск по голосовым записям"
          />
        </div>

        {errorMsg && <p className="error-message" style={{ color: 'var(--danger)' }}>{errorMsg}</p>}

        <div style={{ display: 'grid', gap: '0.9rem', marginTop: '0.85rem' }}>
          {filteredEntries.length === 0 ? (
            <p className="muted-text">Голосовых записей пока нет.</p>
          ) : (
            filteredEntries.map((ent) => (
              <article key={ent.id} className="answer-review-item">
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <div>
                    <div className="answer-review-q">{ent.title}</div>
                    <div className="answer-review-meta">
                      {new Date(ent.createdAt).toLocaleString('ru-RU')} · Длительность: {ent.durationSec} с
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                    {ent.hasAudio && !audioUrls[ent.id] && (
                      <button type="button" className="icon-pill-btn" onClick={() => void loadAudioBlob(ent.id)}>
                        Загрузить аудио
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-pill-btn"
                      disabled={busyId === ent.id}
                      onClick={async () => {
                        if (!consentGranted) {
                          onRequestConsent();
                          return;
                        }
                        setBusyId(ent.id);
                        setErrorMsg(null);
                        try {
                          const r = await apiRequest<{ crisisTriggered: boolean }>(`/api/voice/${ent.id}/reflect`, { method: 'POST' });
                          if (r.crisisTriggered) onCrisisDetected('DEEP VOICE Reflection');
                          await loadEntries();
                        } catch (err) {
                          setErrorMsg(err instanceof Error ? err.message : 'Ошибка Voice Reflection.');
                        } finally {
                          setBusyId(null);
                        }
                      }}
                    >
                      {busyId === ent.id ? 'Анализ...' : 'Структурировать (Voice Reflection)'}
                    </button>
                    <button
                      type="button"
                      className="icon-pill-btn"
                      onClick={async () => {
                        await apiRequest(`/api/voice/${ent.id}`, { method: 'DELETE' });
                        await loadEntries();
                      }}
                      aria-label="Удалить запись"
                    >
                      <TrashIcon />
                    </button>
                  </div>
                </div>

                {audioUrls[ent.id] && (
                  <audio controls src={audioUrls[ent.id]} style={{ width: '100%', marginTop: '0.5rem' }} />
                )}

                <textarea
                  className="open-textarea"
                  style={{ minBlockSize: '2.6lh', marginTop: '0.5rem' }}
                  value={ent.transcript}
                  aria-label={`Расшифровка записи ${ent.title}`}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setEntries((prev) => prev.map((x) => (x.id === ent.id ? { ...x, transcript: nextVal } : x)));
                  }}
                  onBlur={async (e) => {
                    await apiRequest(`/api/voice/${ent.id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({ transcript: e.target.value }),
                    });
                  }}
                />

                {ent.reflection && (
                  <div className="structured-plan-card" style={{ marginTop: '0.6rem' }}>
                    <div><strong>Что произошло:</strong> {ent.reflection.whatHappened}</div>
                    <div><strong>Что почувствовали:</strong> {ent.reflection.whatFelt}</div>
                    <div><strong>Что важно:</strong> {ent.reflection.whatMatters}</div>
                    <div><strong>Что осталось нерешённым:</strong> {ent.reflection.unresolved}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                      <span><strong>Возможный шаг:</strong> {ent.reflection.nextStep}</span>
                      <button
                        type="button"
                        className="icon-pill-btn"
                        onClick={async () => {
                          await apiRequest(`/api/voice/${ent.id}/to-task`, { method: 'POST', body: JSON.stringify({}) });
                        }}
                      >
                        <CalendarIcon />
                        <span>Создать задачу в календаре</span>
                      </button>
                    </div>
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      </section>
    </main>
  );
};

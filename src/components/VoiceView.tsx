import React, { useEffect, useState } from 'react';
import type { VoiceEntry } from '../../shared/types';
import { apiRequest, buildApiUrl, getApiAuthToken, getApiProfileId } from '../utils/api';
import { CalendarIcon, DownloadIcon, TrashIcon } from './Icons';
import { InlineFieldHint } from './guide/InlineFieldHint';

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
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({});

  const loadEntries = async () => {
    const list = await apiRequest<VoiceEntry[]>('/api/voice');
    setEntries(list);
  };

  useEffect(() => {
    void loadEntries().catch(() => {});
  }, [profileId]);

  useEffect(() => {
    return () => {
      Object.values(audioUrls).forEach((u) => URL.revokeObjectURL(u));
    };
  }, [audioUrls]);

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transcript.trim()) return;
    setErrorMsg(null);
    const res = await apiRequest<{ entry: VoiceEntry; crisisTriggered: boolean }>('/api/voice', {
      method: 'POST',
      body: JSON.stringify({
        title: title.trim(),
        durationSec: 0,
        mimeType: 'text/plain',
        transcript: transcript.trim(),
      }),
    });
    setTitle('');
    setTranscript('');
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
            Аудиофайлы и транскрипции надёжно шифруются на сервере. ИИ помогает структурировать смысл дня, но никогда не ставит диагнозы по голосу, тембру или паузам.
          </p>
        </div>

        <button type="button" className="btn-secondary" disabled={filteredEntries.length === 0} onClick={exportTranscripts}>
          <DownloadIcon />
          <span>Экспорт расшифровок (.txt)</span>
        </button>
      </div>

      <section className="surface-card surface-card--elevated">
        <span className="card-kicker">Архив голосовых записей (запись с микрофона отключена)</span>
        <InlineFieldHint
          text="Раздел работает в режиме архива: живой захват микрофона отключён из соображений приватности."
          detail="Старые записи и расшифровки можно скачать кнопкой «Экспорт расшифровок (.txt)» или удалить."
        />
        <p className="question-hint">
          Доступ к микрофону отключён на уровне политики безопасности приложения. Ранее сохранённые записи и текстовые заметки остаются доступны.
        </p>

        <form onSubmit={(e) => void handleSaveEntry(e)} style={{ display: 'grid', gap: '0.75rem', marginTop: '0.9rem' }}>
          <input
            type="text"
            className="field-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Название заметки (необязательно)..."
          />
          <label className="field-label" htmlFor="voice-transcript-input">Текстовая заметка</label>
          <textarea
            id="voice-transcript-input"
            className="open-textarea"
            style={{ minBlockSize: '4lh' }}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="Расскажите о событиях дня, мыслях и том, что осталось важным..."
          />
          <button type="submit" className="btn-accent" disabled={!transcript.trim()}>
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

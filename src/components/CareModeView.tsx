import React, { useEffect, useState } from 'react';
import type { CareHelpRequest, CareSupportPlan, CareTimelineEntry, ClinicalAlertRecord, UserProfile } from '../../shared/types';
import { apiRequest } from '../utils/api';
import { toLocalIsoDate } from '../utils/date';
import { ShieldAlertIcon } from './Icons';
import { CareV2CasesPanel } from './ecosystem/BridgeCareDuoV2Panels';
import { SmartEmptyState } from './guide/SmartEmptyState';

interface CareModeViewProps {
  profile: UserProfile;
  onProfileUpdated: () => void;
  onCrisisTriggered: (source: string) => void;
  guideHintDismissed?: boolean;
  onDismissGuideHint?: () => void;
}

const ROLE_LABELS: Record<NonNullable<UserProfile['careRole']>, string> = {
  ward: 'Подопечный (ребёнок / подросток)',
  specialist: 'Доверенный специалист / психолог',
  coordinator: 'Координатор учреждения',
};

export const CareModeView: React.FC<CareModeViewProps> = ({
  profile,
  onProfileUpdated,
  onCrisisTriggered,
  guideHintDismissed,
  onDismissGuideHint,
}) => {
  const [helpRequests, setHelpRequests] = useState<CareHelpRequest[]>([]);
  const [alerts, setAlerts] = useState<ClinicalAlertRecord[]>([]);
  const [summary, setSummary] = useState('');
  const [excludePeopleNote, setExcludePeopleNote] = useState('');
  const [urgentSafety, setUrgentSafety] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<CareTimelineEntry[]>([]);
  const [supportPlan, setSupportPlan] = useState<CareSupportPlan | null>(null);
  const [tlTitle, setTlTitle] = useState('');
  const [tlNote, setTlNote] = useState('');
  const [spPrepNotes, setSpPrepNotes] = useState('');
  const [spFormat, setSpFormat] = useState('');

  const loadCareData = async () => {
    try {
      const [reqs, alts, tml, sp] = await Promise.all([
        apiRequest<CareHelpRequest[]>('/api/care/help-requests'),
        apiRequest<ClinicalAlertRecord[]>('/api/care/alerts'),
        apiRequest<CareTimelineEntry[]>('/api/care/timeline'),
        apiRequest<CareSupportPlan>('/api/care/support-plan'),
      ]);
      setHelpRequests(reqs);
      setAlerts(alts);
      setTimeline(tml);
      setSupportPlan(sp);
      setSpPrepNotes(sp.prepareForSpecialistNotes || '');
      setSpFormat(sp.preferredSupportFormat || '');
    } catch {
      setHelpRequests([]);
      setAlerts([]);
    }
  };

  useEffect(() => {
    void loadCareData();
  }, [profile.id]);

  const handleConsentPatch = async (patch: Partial<UserProfile>) => {
    await apiRequest(`/api/profiles/${profile.id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    onProfileUpdated();
    setStatusMsg('Разрешения и роль CARE MODE обновлены.');
  };

  const handleSendHelpRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary.trim() || busy) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      await apiRequest<CareHelpRequest>('/api/care/help-requests', {
        method: 'POST',
        body: JSON.stringify({
          summary: summary.trim(),
          excludePeopleNote: excludePeopleNote.trim(),
          urgentSafety,
        }),
      });
      setSummary('');
      setExcludePeopleNote('');
      await loadCareData();
      setStatusMsg('Запрос передан только ответственному специалисту. Данные изолированы от посторонних лиц.');
      if (urgentSafety) {
        onCrisisTriggered('CARE MODE · Срочное обращение');
      }
      setUrgentSafety(false);
    } finally {
      setBusy(false);
    }
  };

  const [localCareIntroDismissed, setLocalCareIntroDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dp:intro-seen:care:v1') === '1';
    } catch {
      return false;
    }
  });
  const showCareIntro = onDismissGuideHint ? !guideHintDismissed : !localCareIntroDismissed;

  return (
    <main className="page-shell stage-enter animate-enter">
      {showCareIntro && (
        <section
          className="surface-card"
          role="region"
          aria-label="Как работает приватность в «Со специалистом»"
          style={{ borderColor: 'rgba(255,255,255,0.22)', marginBottom: '1rem' }}
        >
          <span className="card-kicker">Первый вход · Со специалистом</span>
          <p className="muted-text" style={{ color: 'var(--text-primary)', lineHeight: 1.55 }}>
            Специалист видит только те фрагменты, к которым ты дал(а) явное согласие. Доступ можно отозвать в один клик. Режим для несовершеннолетних по умолчанию выключен.
          </p>
          <p className="muted-text" style={{ lineHeight: 1.5 }}>
            Честно о приватности: технически доступ к базе и ключу шифрования есть у владельца сервера. Если включён ИИ-разбор, выбранный текст отправляется настроенному AI-провайдеру.
          </p>
          <button
            type="button"
            className="btn-secondary"
            style={{ minHeight: 44 }}
            onClick={() => {
              if (onDismissGuideHint) {
                onDismissGuideHint();
              } else {
                try { localStorage.setItem('dp:intro-seen:care:v1', '1'); } catch {}
                setLocalCareIntroDismissed(true);
              }
            }}
          >
            Понятно
          </button>
        </section>
      )}
      <div className="page-header-row">
        <div>
          <span className="card-kicker">Раздел 13 · CARE MODE (строгая изоляция от PERSONAL MODE)</span>
          <h1 className="page-title">Сопровождение и защита несовершеннолетних</h1>
          <p className="page-subtitle">
            Архитектура для благотворительных организаций и профильных учреждений. Данные подопечных никогда не смешиваются с личными профилями.
          </p>
        </div>

        <div className="profile-badge-pill" data-mode="care">
          {profile.displayName} · {ROLE_LABELS[profile.careRole || 'ward']}
        </div>
      </div>

      {profile.isFictionalTest && (
        <section className="surface-card" style={{ borderColor: 'var(--accent)' }}>
          <span className="card-kicker">Тестовый вымышленный профиль</span>
          <p className="muted-text" style={{ color: 'var(--text-primary)' }}>
            Вы просматриваете демонстрационный профиль подопечного с вымышленными данными для проверки возрастного интерфейса, согласий и маршрута обращения за помощью.
          </p>
        </section>
      )}

      <section className="grid-2">
        <article className="surface-card">
          <span className="card-kicker">Понятное объяснение конфиденциальности</span>
          <h2 className="card-heading">Кто видит записи и когда действует правило защиты</h2>
          <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.15rem', display: 'grid', gap: '0.55rem' }}>
            <li className="muted-text" style={{ color: 'var(--text-primary)' }}>
              <strong>Добровольность:</strong> ты можешь пропустить сложный вопрос, сделать паузу или попросить говорить только с проверенным специалистом.
            </li>
            <li className="muted-text" style={{ color: 'var(--text-primary)' }}>
              <strong>Честная граница приватности:</strong> мы не обещаем скрыть всё, если есть угроза жизни, здоровью или насилие — в таком случае система передаст сигнал доверенному специалисту защиты, чтобы помочь.
            </li>
            <li className="muted-text" style={{ color: 'var(--text-primary)' }}>
              <strong>Без автоматической отправки домой:</strong> если ты укажешь человека, с которым опасно делиться информацией, сигнал пойдёт в обход него напрямую специалисту и координатору учреждения.
            </li>
          </ul>
        </article>

        <article className="surface-card surface-card--elevated">
          <span className="card-kicker">Разрешения и ролевая модель</span>
          <h2 className="card-heading">Управление доступом в учреждении</h2>

          <div className="field-group" style={{ marginTop: '0.6rem' }}>
            <label className="field-label">Активная роль в CARE MODE</label>
            <select
              className="field-select"
              value={profile.careRole || 'ward'}
              onChange={(e) => void handleConsentPatch({ careRole: e.target.value as UserProfile['careRole'] })}
            >
              <option value="ward">Подопечный</option>
              <option value="specialist">Утверждённый специалист</option>
              <option value="coordinator">Координатор учреждения</option>
            </select>
          </div>

          <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.75rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.90625rem' }}>
              <input
                type="checkbox"
                checked={Boolean(profile.guardianConsent)}
                onChange={(e) => void handleConsentPatch({ guardianConsent: e.target.checked })}
              />
              <span>Подтверждено согласие законного представителя (где применимо)</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.90625rem' }}>
              <input
                type="checkbox"
                checked={Boolean(profile.institutionApproved)}
                onChange={(e) => void handleConsentPatch({ institutionApproved: e.target.checked })}
              />
              <span>Протокол сопровождения утверждён организацией</span>
            </label>
          </div>

          {statusMsg && <p className="muted-text" style={{ color: 'var(--accent)', marginTop: '0.6rem' }}>{statusMsg}</p>}
        </article>
      </section>

      <section className="grid-2">
        <article className="surface-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--accent)' }}>
            <ShieldAlertIcon />
            <span className="card-kicker" style={{ margin: 0 }}>Обратиться к доверенному специалисту</span>
          </div>
          <h2 className="card-heading">Фиксация запроса о помощи</h2>
          <form onSubmit={(e) => void handleSendHelpRequest(e)} style={{ display: 'grid', gap: '0.85rem', marginTop: '0.5rem' }}>
            <div className="field-group">
              <label className="field-label">Что сейчас беспокоит или какая помощь нужна?</label>
              <textarea
                className="open-textarea"
                style={{ minBlockSize: '3.2lh' }}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Напишите своими словами. Если вам угрожает насилие или вы не в безопасности — отметьте пункт ниже."
                required
              />
            </div>

            <div className="field-group">
              <label className="field-label">Кого НЕЛЬЗЯ уведомлять (источник угрозы или конфликта)</label>
              <input
                type="text"
                className="field-input"
                value={excludePeopleNote}
                onChange={(e) => setExcludePeopleNote(e.target.value)}
                placeholder="Например: опекун / конкретный человек..."
              />
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.90625rem', color: 'var(--danger)' }}>
              <input
                type="checkbox"
                checked={urgentSafety}
                onChange={(e) => setUrgentSafety(e.target.checked)}
              />
              <span>Срочная ситуация безопасности / требуется немедленное вмешательство специалиста</span>
            </label>

            <button type="submit" className={urgentSafety ? 'btn-danger-solid' : 'btn-primary'} disabled={busy || !summary.trim()}>
              {busy ? 'Отправка...' : 'Передать запрос специалисту'}
            </button>
          </form>
        </article>

        <article className="surface-card">
          <span className="card-kicker">Изолированный журнал учреждения</span>
          <h2 className="card-heading">Обращения ({helpRequests.length}) и критические сигналы ({alerts.length})</h2>
          <div style={{ display: 'grid', gap: '0.6rem', marginTop: '0.5rem' }}>
            {helpRequests.map((req) => (
              <div key={req.id} className="answer-review-item" style={req.urgentSafety ? { borderColor: 'var(--danger)' } : undefined}>
                <div className="answer-review-meta">
                  {new Date(req.createdAt).toLocaleString('ru-RU')} · {req.urgentSafety ? 'СРОЧНО' : req.status}
                </div>
                <div className="answer-review-a">{req.summary}</div>
                {req.excludePeopleNote && (
                  <div className="muted-text" style={{ color: 'var(--danger)' }}>
                    Исключить из уведомлений: {req.excludePeopleNote}
                  </div>
                )}
                {(profile.careRole === 'specialist' || profile.careRole === 'coordinator') && (
                  <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.45rem' }}>
                    {req.status === 'open' && (
                      <button
                        type="button"
                        className="icon-pill-btn"
                        onClick={async () => {
                          await apiRequest(`/api/care/help-requests/${req.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status: 'specialist_reviewing' }),
                          });
                          await loadCareData();
                        }}
                      >
                        Взять в работу
                      </button>
                    )}
                    {req.status !== 'resolved' && (
                      <button
                        type="button"
                        className="icon-pill-btn"
                        onClick={async () => {
                          await apiRequest(`/api/care/help-requests/${req.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status: 'resolved' }),
                          });
                          await loadCareData();
                        }}
                      >
                        Завершить обращение
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}

            {alerts.map((al) => (
              <div key={al.id} className="answer-review-item" style={{ borderColor: al.acknowledged ? 'var(--border-hairline)' : 'var(--danger)' }}>
                <div className="answer-review-meta" style={{ color: al.acknowledged ? 'var(--text-secondary)' : 'var(--danger)' }}>
                  {new Date(al.createdAt).toLocaleString('ru-RU')} · {al.source} · {al.acknowledged ? 'Прочитано специалистом' : 'Новый сигнал'}
                </div>
                <div className="answer-review-a">{al.summary}</div>
                {(profile.careRole === 'specialist' || profile.careRole === 'coordinator') && !al.acknowledged && (
                  <button
                    type="button"
                    className="icon-pill-btn"
                    style={{ marginTop: '0.4rem' }}
                    onClick={async () => {
                      await apiRequest(`/api/care/alerts/${al.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ acknowledged: true }),
                      });
                      await loadCareData();
                    }}
                  >
                    Подтвердить прочтение сигнала
                  </button>
                )}
              </div>
            ))}

            {helpRequests.length === 0 && alerts.length === 0 && (
              <SmartEmptyState
                kicker="CARE · Сигналы"
                title="Обращений и сигналов пока нет"
                body="Режим для несовершеннолетних сейчас отключён (CARE_MINORS_ENABLED=false). Взрослый CARE показывает только явно делегированные записи."
                whoSees="Ты и назначенный специалист по твоему согласию."
              />
            )}
          </div>
        </article>
      </section>

      <section className="grid-2">
        <article className="surface-card">
          <span className="card-kicker">CARE TIMELINE · Хронология сопровождения ({timeline.length})</span>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!tlTitle.trim()) return;
              await apiRequest('/api/care/timeline', {
                method: 'POST',
                body: JSON.stringify({ date: toLocalIsoDate(), category: 'session', title: tlTitle, note: tlNote }),
              });
              setTlTitle(''); setTlNote('');
              await loadCareData();
            }}
            style={{ display: 'grid', gap: '0.55rem', marginTop: '0.5rem' }}
          >
            <input className="field-input" value={tlTitle} onChange={(e) => setTlTitle(e.target.value)} placeholder="Событие сопровождения или шаг поддержки..." />
            <input className="field-input" value={tlNote} onChange={(e) => setTlNote(e.target.value)} placeholder="Короткая заметка..." />
            <button type="submit" className="btn-secondary" disabled={!tlTitle.trim()}>Добавить в хронологию</button>
          </form>
          <div style={{ display: 'grid', gap: '0.45rem', marginTop: '0.75rem' }}>
            {timeline.map((t) => (
              <div key={t.id} className="answer-review-item">
                <div className="answer-review-meta">{t.date} · {t.authorRole}</div>
                <div className="answer-review-q">{t.title}</div>
                {t.note && <div className="muted-text">{t.note}</div>}
              </div>
            ))}
          </div>
        </article>

        <article className="surface-card surface-card--elevated">
          <span className="card-kicker">PERSONAL SUPPORT PLAN & PREPARE FOR SPECIALIST</span>
          <h2 className="card-heading">План поддержки и вопросы ко встрече</h2>
          <div style={{ display: 'grid', gap: '0.65rem', marginTop: '0.5rem' }}>
            <label className="field-label" htmlFor="care-format">Предпочтительный формат поддержки</label>
            <input id="care-format" className="field-input" value={spFormat} onChange={(e) => setSpFormat(e.target.value)} />
            <label className="field-label" htmlFor="care-prep">Вопросы и тезисы, которые хочется обсудить со специалистом</label>
            <textarea
              id="care-prep"
              className="open-textarea"
              style={{ minBlockSize: '3lh' }}
              value={spPrepNotes}
              onChange={(e) => setSpPrepNotes(e.target.value)}
              placeholder="Свободный список вопросов, чтобы не забыть на встрече..."
            />
            <button
              type="button"
              className="btn-primary"
              onClick={async () => {
                const updated = await apiRequest<CareSupportPlan>('/api/care/support-plan', {
                  method: 'PUT',
                  body: JSON.stringify({
                    ...(supportPlan || {}),
                    preferredSupportFormat: spFormat,
                    prepareForSpecialistNotes: spPrepNotes,
                  }),
                });
                setSupportPlan(updated);
                setStatusMsg('План поддержки CARE MODE обновлён.');
              }}
            >
              Сохранить план поддержки
            </button>
          </div>
        </article>
      </section>
      <CareV2CasesPanel />
    </main>
  );
};

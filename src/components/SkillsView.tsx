import React, { useEffect, useState } from 'react';
import type { SkillDomainId, SkillProgressRecord } from '../../shared/types';
import { apiRequest } from '../utils/api';
import { CalendarIcon } from './Icons';

interface SkillMeta {
  id: SkillDomainId;
  title: string;
  description: string;
  exercises: string[];
}

interface SkillsViewProps {
  profileId: string;
  onAddExerciseToCalendar: (title: string, notes: string) => void;
}

export const SkillsView: React.FC<SkillsViewProps> = ({ profileId, onAddExerciseToCalendar }) => {
  const [catalog, setCatalog] = useState<SkillMeta[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, SkillProgressRecord>>({});
  const [selectedId, setSelectedId] = useState<SkillDomainId>('emotional_literacy');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const loadSkills = async () => {
    const res = await apiRequest<{ catalog: SkillMeta[]; progress: SkillProgressRecord[] }>('/api/skills');
    setCatalog(res.catalog);
    const map: Record<string, SkillProgressRecord> = {};
    for (const p of res.progress) map[p.skillId] = p;
    setProgressMap(map);
  };

  useEffect(() => {
    void loadSkills().catch(() => {});
  }, [profileId]);

  const activeMeta = catalog.find((c) => c.id === selectedId) || catalog[0];
  const activeProg = activeMeta ? progressMap[activeMeta.id] : undefined;

  const updateSkill = async (skillId: SkillDomainId, patch: Partial<SkillProgressRecord>) => {
    const cur = progressMap[skillId];
    const updated = await apiRequest<SkillProgressRecord>(`/api/skills/${skillId}`, {
      method: 'PUT',
      body: JSON.stringify({
        selfRating: patch.selfRating ?? cur?.selfRating ?? 3,
        reflectionNote: patch.reflectionNote ?? cur?.reflectionNote ?? '',
        completedExercises: patch.completedExercises ?? cur?.completedExercises ?? [],
        lastPracticedAt: cur?.lastPracticedAt ?? null,
      }),
    });
    setProgressMap((prev) => ({ ...prev, [skillId]: updated }));
    setSavedMsg(`Сохранено для навыка «${updated.title}».`);
  };

  return (
    <main className="page-shell stage-enter animate-enter">
      <div className="page-header-row">
        <div>
          <span className="card-kicker">DEEP SKILLS · 14 жизненных навыков</span>
          <h1 className="page-title">Тренировка жизненных навыков</h1>
          <p className="page-subtitle">
            Индивидуальный прогресс в своём темпе: без соревнований, сравнений с другими и навязывания перфекционизма.
          </p>
        </div>
      </div>

      <section className="grid-2">
        <aside className="surface-card" aria-label="Список 14 навыков">
          <h2 className="card-heading">Направления ({catalog.length})</h2>
          <div style={{ display: 'grid', gap: '0.45rem', marginTop: '0.6rem' }}>
            {catalog.map((cat) => {
              const p = progressMap[cat.id];
              const doneCnt = p?.completedExercises.length || 0;
              return (
                <button
                  key={cat.id}
                  type="button"
                  className="domain-rail-item"
                  aria-current={cat.id === activeMeta?.id ? 'step' : undefined}
                  onClick={() => {
                    setSelectedId(cat.id);
                    setSavedMsg(null);
                  }}
                >
                  <span>{cat.title}</span>
                  <span className="domain-count-badge">
                    {p?.selfRating || 3}/5 · {doneCnt}/{cat.exercises.length}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        {activeMeta && activeProg && (
          <article className="surface-card surface-card--elevated">
            <span className="card-kicker">Навык</span>
            <h2 className="card-heading">{activeMeta.title}</h2>
            <p className="muted-text">{activeMeta.description}</p>

            <div className="field-group" style={{ marginTop: '0.75rem' }}>
              <label className="field-label" htmlFor="skill-rating">Текущая самооценка уверенности в навыке</label>
              <select
                id="skill-rating"
                className="field-select"
                value={activeProg.selfRating}
                onChange={(e) => void updateSkill(activeMeta.id, { selfRating: Number(e.target.value) as 1 | 2 | 3 | 4 | 5 })}
              >
                <option value={1}>1 — Пока совсем трудно даётся</option>
                <option value={2}>2 — Получается редко / при большой нагрузке сбивается</option>
                <option value={3}>3 — Базово владею в спокойных условиях</option>
                <option value={4}>4 — Уверенно применяю в большинстве ситуаций</option>
                <option value={5}>5 — Устойчивый навык</option>
              </select>
            </div>

            <div style={{ display: 'grid', gap: '0.6rem', marginTop: '0.85rem' }}>
              <span className="field-label">Практические упражнения</span>
              {activeMeta.exercises.map((ex) => {
                const done = activeProg.completedExercises.includes(ex);
                return (
                  <div key={ex} className="answer-review-item" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', flex: 1 }}>
                      <input
                        type="checkbox"
                        checked={done}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...activeProg.completedExercises, ex]
                            : activeProg.completedExercises.filter((x) => x !== ex);
                          void updateSkill(activeMeta.id, { completedExercises: next });
                        }}
                      />
                      <span>{ex}</span>
                    </label>
                    <button
                      type="button"
                      className="icon-pill-btn"
                      onClick={() => onAddExerciseToCalendar(ex, `Упражнение DEEP SKILLS: ${activeMeta.title}`)}
                    >
                      <CalendarIcon />
                      <span>В календарь</span>
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="field-group" style={{ marginTop: '0.85rem' }}>
              <label className="field-label" htmlFor="skill-note">Личные заметки и наблюдения по практике</label>
              <textarea
                id="skill-note"
                className="open-textarea"
                style={{ minBlockSize: '2.8lh' }}
                value={activeProg.reflectionNote}
                onChange={(e) =>
                  setProgressMap((prev) => ({
                    ...prev,
                    [activeMeta.id]: { ...activeProg, reflectionNote: e.target.value },
                  }))
                }
                onBlur={(e) => void updateSkill(activeMeta.id, { reflectionNote: e.target.value })}
                placeholder="Что сработало в реальной жизни, а что было сложно?"
              />
            </div>

            {savedMsg && <p className="muted-text" style={{ color: 'var(--accent)', marginTop: '0.45rem' }}>{savedMsg}</p>}
          </article>
        )}
      </section>
    </main>
  );
};

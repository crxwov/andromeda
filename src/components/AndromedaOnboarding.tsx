import React, { useEffect, useMemo, useState } from 'react';
import { SpaceShowcaseCanvas, type SpaceSoloNode } from './SpaceShowcaseCanvas';
import { ArrowLeftIcon, ArrowRightIcon, BrandMark, CheckIcon } from './Icons';
import { OrbitalCoreCanvas } from './OrbitalCoreCanvas';

export type OnboardingShape = 'rings' | 'tree' | 'cosmos' | 'orb' | 'nebula' | 'terrain';

export interface AndromedaOnboardingProps {
  initialName?: string;
  initialShape?: OnboardingShape;
  onComplete: (result: { userName: string; preferredShape: OnboardingShape }) => void;
  onBackToWelcome?: () => void;
}

const TOTAL_STEPS = 3;

const SAMPLE_TREE_NODES: SpaceSoloNode[] = [
  { id: 'n1', title: 'Спокойный вечер дома', kind: 'experience', tone: 'positive', dateLabel: '12 дек', story: 'Отпустил напряжение недели и просто отдохнул.' },
  { id: 'n2', title: 'Ранний подъём без спешки', kind: 'habit', tone: 'positive', dateLabel: '15 дек', story: 'Успел спокойно выпить чай и не срываться.' },
  { id: 'n3', title: 'Честный разговор с близким', kind: 'experience', tone: 'positive', dateLabel: '16 дек', story: 'Наконец сказал вслух, что для меня важно.' },
  { id: 'n4', title: 'Перегруз на работе', kind: 'event', tone: 'hard', dateLabel: '10 дек', story: 'Взял лишние задачи и почувствовал выгорание к вечеру.' },
  { id: 'n5', title: 'Разрешил себе отдых без вины', kind: 'insight', tone: 'insight', dateLabel: '18 дек', story: 'Заметил, что пауза помогает думать яснее, а не тормозит.' },
  { id: 'n6', title: 'Прогулка перед сном', kind: 'habit', tone: 'neutral', dateLabel: '20 дек', story: 'Короткий шаг на свежем воздухе вместо ленты.' },
];

const WORKSPACE_BUTTONS: ReadonlyArray<{ label: string; desc: string }> = [
  { label: 'Вселенная', desc: 'твои сферы, темы и заметки' },
  { label: 'Диалог', desc: 'спокойный разбор с помощником' },
  { label: 'Идеи', desc: 'наблюдения по твоим записям' },
  { label: 'Привычки', desc: 'ритм дня без давления' },
  { label: 'Профиль', desc: 'сводка, настройки и приватность' },
  { label: 'Ещё', desc: 'календарь, цели, исследование' },
];

export const AndromedaOnboarding: React.FC<AndromedaOnboardingProps> = ({
  initialName = '',
  initialShape = 'tree',
  onComplete,
  onBackToWelcome,
}) => {
  const [step, setStep] = useState<number>(1);
  const [userName, setUserName] = useState<string>(initialName);
  const [preferredShape, setPreferredShape] = useState<OnboardingShape>(initialShape);

  const isTreeSelected = preferredShape === 'tree';

  const finish = () => {
    onComplete({
      userName: userName.trim(),
      preferredShape,
    });
  };

  const handleNext = () => {
    if (step >= TOTAL_STEPS) {
      finish();
      return;
    }
    setStep((prev) => Math.min(TOTAL_STEPS, prev + 1));
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'A') return;
      e.preventDefault();
      if (step >= TOTAL_STEPS) {
        onComplete({ userName: userName.trim(), preferredShape });
      } else {
        setStep((prev) => Math.min(TOTAL_STEPS, prev + 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [step, userName, preferredShape, onComplete]);

  const handlePrev = () => {
    if (step <= 1) {
      onBackToWelcome?.();
      return;
    }
    setStep((prev) => Math.max(1, prev - 1));
  };

  const greetingName = useMemo(() => {
    const clean = userName.trim();
    return clean ? `, ${clean}` : '';
  }, [userName]);

  return (
    <div className="obs-onboard-shell">
      <div className="obs-onboard-canvas">
        <OrbitalCoreCanvas mode="orb" className="obs-canvas-fill" activity={0.55} />
      </div>

      <header className="obs-onboard-top" style={{ gap: '0.6rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
          <BrandMark size={22} />
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.78rem',
              letterSpacing: '0.12em',
              color: 'var(--obs-ink)',
            }}
          >
            ANDROMEDA
          </span>
        </div>

        <div
          className="obs-onboard-progress"
          role="progressbar"
          aria-valuenow={step}
          aria-valuemin={1}
          aria-valuemax={TOTAL_STEPS}
          aria-label={`Шаг ${step} из ${TOTAL_STEPS}`}
        >
          {Array.from({ length: TOTAL_STEPS }, (_, idx) => {
            const num = idx + 1;
            const segClass =
              num < step
                ? 'obs-onboard-seg obs-onboard-seg--done'
                : num === step
                  ? 'obs-onboard-seg obs-onboard-seg--active'
                  : 'obs-onboard-seg';
            return <span key={num} className={segClass} />;
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexShrink: 0 }}>
          <span className="obs-mono-label" style={{ color: 'var(--obs-muted)', fontSize: '0.75rem', whiteSpace: 'nowrap' }}>
            {step}/{TOTAL_STEPS}
          </span>
          <button
            type="button"
            onClick={finish}
            style={{
              background: 'transparent',
              border: '1px solid rgba(255,255,255,0.16)',
              borderRadius: '999px',
              padding: '0.45rem 0.85rem',
              minHeight: 44,
              color: 'var(--obs-ink)',
              fontFamily: 'var(--font-sans)',
              fontSize: '0.78rem',
              whiteSpace: 'nowrap',
              flexShrink: 0,
              cursor: 'pointer',
            }}
          >
            Пропустить
          </button>
        </div>
      </header>

      <main className="obs-onboard-main">
        <section key={step} className="obs-onboard-card obs-anim-step" aria-live="polite">
          {step === 1 && (
            <>
              <div>
                <div className="obs-eyebrow" style={{ fontSize: '0.75rem' }}>Шаг 1 · Знакомство</div>
                <h1
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 'clamp(1.35rem, 3vw, 1.95rem)',
                    fontWeight: 500,
                    lineHeight: 1.2,
                    margin: 0,
                    color: 'var(--obs-ink)',
                  }}
                >
                  Привет! Давай коротко настроим пространство
                </h1>
                <p style={{ margin: '0.75rem 0 0', fontSize: '0.95rem', lineHeight: 1.55, color: 'var(--obs-muted)' }}>
                  Всего 3 быстрых шага: имя, вид карты и где лежат разделы. Всё можно поменять позже.
                </p>
              </div>

              <div className="field-group" style={{ marginTop: '0.5rem' }}>
                <label className="field-label" htmlFor="onboard-name" style={{ fontSize: '0.82rem' }}>
                  Как тебя называть? (по желанию)
                </label>
                <input
                  id="onboard-name"
                  type="text"
                  className="field-input"
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  placeholder="Имя или ник"
                  style={{ minHeight: 44 }}
                />
              </div>

              <p style={{ margin: 0, fontSize: '0.82rem', lineHeight: 1.5, color: 'var(--obs-muted)' }}>
                Личные записи шифруются на сервере и не видны другим участникам. Технически доступ к базе и ключу есть у владельца сервера; при включённом ИИ выбранный текст уходит настроенному AI-провайдеру.
              </p>
            </>
          )}

          {step === 2 && (
            <>
              <div>
                <div className="obs-eyebrow" style={{ fontSize: '0.75rem' }}>Шаг 2 · Вид вселенной</div>
                <h1
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 'clamp(1.35rem, 3vw, 1.9rem)',
                    fontWeight: 500,
                    lineHeight: 1.2,
                    margin: 0,
                    color: 'var(--obs-ink)',
                  }}
                >
                  Как удобнее видеть записи{greetingName}?
                </h1>
                <p style={{ margin: '0.6rem 0 0', fontSize: '0.92rem', lineHeight: 1.5, color: 'var(--obs-muted)' }}>
                  Выбери один из двух видов — переключить можно в любой момент.
                </p>
              </div>

              <div style={{ display: 'inline-flex', gap: 6, background: 'rgba(255,255,255,0.04)', padding: 4, borderRadius: 999, border: '1px solid var(--obs-border)', width: 'fit-content' }}>
                <button
                  type="button"
                  onClick={() => setPreferredShape('tree')}
                  style={{
                    minHeight: 44,
                    padding: '0 1.25rem',
                    borderRadius: 999,
                    border: 0,
                    background: isTreeSelected ? '#ffffff' : 'transparent',
                    color: isTreeSelected ? '#050505' : 'var(--obs-ink)',
                    fontWeight: 600,
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                  }}
                >
                  Дерево
                </button>
                <button
                  type="button"
                  onClick={() => setPreferredShape('cosmos')}
                  style={{
                    minHeight: 44,
                    padding: '0 1.25rem',
                    borderRadius: 999,
                    border: 0,
                    background: !isTreeSelected ? '#ffffff' : 'transparent',
                    color: !isTreeSelected ? '#050505' : 'var(--obs-ink)',
                    fontWeight: 600,
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                  }}
                >
                  Карта
                </button>
              </div>

              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  height: 240,
                  borderRadius: 16,
                  overflow: 'hidden',
                  border: '1px solid var(--obs-border)',
                  background: '#050505',
                }}
              >
                {isTreeSelected ? (
                  <SpaceShowcaseCanvas
                    mode="solo"
                    soloNodes={SAMPLE_TREE_NODES}
                    height={240}
                  />
                ) : (
                  <OrbitalCoreCanvas mode="orb" className="obs-canvas-fill" activity={0.65} />
                )}
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div>
                <div className="obs-eyebrow" style={{ fontSize: '0.75rem' }}>Шаг 3 · Навигация</div>
                <h1
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 'clamp(1.35rem, 3vw, 1.9rem)',
                    fontWeight: 500,
                    lineHeight: 1.2,
                    margin: 0,
                    color: 'var(--obs-ink)',
                  }}
                >
                  Всё важное — в одном меню
                </h1>
                <p style={{ margin: '0.6rem 0 0', fontSize: '0.92rem', lineHeight: 1.5, color: 'var(--obs-muted)' }}>
                  На телефоне разделы находятся в нижней панели (а «Помощь» и «Меню» — всегда сверху). На компьютере — в верхней строке.
                </p>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.6rem' }}>
                {WORKSPACE_BUTTONS.map((btn) => (
                  <div
                    key={btn.label}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.18rem',
                      padding: '0.78rem 0.9rem',
                      borderRadius: 12,
                      background: 'rgba(255, 255, 255, 0.03)',
                      border: '1px solid var(--obs-border)',
                    }}
                  >
                    <span style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--obs-ink)' }}>{btn.label}</span>
                    <span style={{ fontSize: '0.8rem', color: 'var(--obs-muted)' }}>{btn.desc}</span>
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem', color: 'var(--obs-ink)' }}>
                <CheckIcon />
                <span>Выбран вид: {isTreeSelected ? 'Дерево' : 'Карта'} — можно менять в любой момент.</span>
              </div>
            </>
          )}

          <div className="obs-onboard-actions" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: '0.5rem' }}>
            <button
              type="button"
              className="btn-secondary"
              style={{ minHeight: 44, whiteSpace: 'nowrap' }}
              onClick={handlePrev}
            >
              <ArrowLeftIcon />
              <span>Назад</span>
            </button>

            <button
              type="button"
              className="btn-orbital-primary"
              style={{ minHeight: 44, whiteSpace: 'nowrap' }}
              onClick={handleNext}
            >
              <span>{step >= TOTAL_STEPS ? 'Открыть пространство' : 'Продолжить'}</span>
              <ArrowRightIcon />
            </button>
          </div>
        </section>
      </main>
    </div>
  );
};

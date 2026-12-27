import React, { useEffect, useMemo, useState } from 'react';
import { SpaceShowcaseCanvas, type SpaceSoloNode } from './SpaceShowcaseCanvas';
import { ArrowLeftIcon, ArrowRightIcon, BrandMark, CheckIcon } from './Icons';
import { ObsidianHeroCanvas } from './ObsidianHeroCanvas';
import { OrbitalCoreCanvas } from './OrbitalCoreCanvas';

export type OnboardingShape = 'rings' | 'tree' | 'cosmos' | 'orb' | 'nebula' | 'terrain';

export interface AndromedaOnboardingProps {
  initialName?: string;
  initialShape?: OnboardingShape;
  onComplete: (result: { userName: string; preferredShape: OnboardingShape }) => void;
  onBackToWelcome?: () => void;
}

const TOTAL_STEPS = 7;

const SAMPLE_TREE_NODES: SpaceSoloNode[] = [
  { id: 'n1', title: 'Спокойный вечер дома', kind: 'experience', tone: 'positive', dateLabel: '12 дек', story: 'Отпустил напряжение недели и просто отдохнул.' },
  { id: 'n2', title: 'Ранний подъём без спешки', kind: 'habit', tone: 'positive', dateLabel: '15 дек', story: 'Успел спокойно выпить чай и не срываться.' },
  { id: 'n3', title: 'Честный разговор с близким', kind: 'experience', tone: 'positive', dateLabel: '16 дек', story: 'Наконец сказал вслух, что для меня важно.' },
  { id: 'n4', title: 'Перегруз на работе', kind: 'event', tone: 'hard', dateLabel: '10 дек', story: 'Взял лишние задачи и почувствовал выгорание к вечеру.' },
  { id: 'n5', title: 'Недосып три дня подряд', kind: 'event', tone: 'hard', dateLabel: '7 дек', story: 'Из-за усталости всё казалось острее, чем на самом деле.' },
  { id: 'n6', title: 'Разрешил себе отдых без вины', kind: 'insight', tone: 'insight', dateLabel: '18 дек', story: 'Заметил, что пауза помогает думать яснее, а не тормозит.' },
  { id: 'n7', title: 'Тёплая поддержка от друга', kind: 'experience', tone: 'positive', dateLabel: '19 дек', story: 'Попросил выслушать — и стало заметно легче.' },
  { id: 'n8', title: 'Заметил чужие ожидания', kind: 'insight', tone: 'insight', dateLabel: '14 дек', story: 'Часть тревоги была из-за желания понравиться всем.' },
  { id: 'n9', title: 'Прогулка перед сном', kind: 'habit', tone: 'neutral', dateLabel: '20 дек', story: 'Короткий шаг на свежем воздухе вместо ленты.' },
  { id: 'n10', title: 'Появился живой интерес', kind: 'insight', tone: 'insight', dateLabel: '21 дек', story: 'Захотелось снова пробовать новое без давления.' },
];

const WORKSPACE_BUTTONS: ReadonlyArray<{
  label: string;
  desc: string;
  dotClass: string;
}> = [
  { label: 'Вселенная', desc: 'твоё дерево или космос', dotClass: 'obs-dot--amber' },
  { label: 'Диалог', desc: 'живой разговор со мной', dotClass: 'obs-dot--cyan' },
  { label: 'Идеи', desc: 'простые наблюдения о себе', dotClass: 'obs-dot--sage' },
  { label: 'Привычки', desc: 'разбор в диалоге и ритм', dotClass: 'obs-dot--copper' },
  { label: 'Профиль', desc: 'сводка и настройки', dotClass: 'obs-dot--amber' },
  { label: 'Ещё', desc: 'календарь, цели, отчёты', dotClass: 'obs-dot--cyan' },
];

const CARE_LAYERS: ReadonlyArray<{
  badge: string;
  title: string;
  desc: string;
  accent: string;
  bg: string;
  border: string;
}> = [
  {
    badge: '01 · Замок',
    title: 'Личное (только ты)',
    desc: 'Дневник, черновики и личный чат с ИИ остаются только у тебя. Их не видит никто.',
    accent: 'var(--obs-amber)',
    bg: 'rgba(226, 180, 124, 0.06)',
    border: 'rgba(226, 180, 124, 0.24)',
  },
  {
    badge: '02 · Выбор',
    title: 'Выбранные фрагменты (по согласию)',
    desc: 'Ты сам отмечаешь, какие выводы или заметки показать психологу или врачу перед встречей.',
    accent: 'var(--obs-cyan)',
    bg: 'rgba(135, 186, 201, 0.06)',
    border: 'rgba(135, 186, 201, 0.24)',
  },
  {
    badge: '03 · Контроль',
    title: 'Доступ отзывается в 1 клик',
    desc: 'В любой момент можно закрыть просмотр одной кнопкой — без объяснений и задержек.',
    accent: 'var(--obs-sage)',
    bg: 'rgba(140, 196, 157, 0.06)',
    border: 'rgba(140, 196, 157, 0.24)',
  },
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

  // Global Enter key advances onboarding smoothly (ignoring Shift+Enter, textarea, select, or focused button)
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

      <header className="obs-onboard-top">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <BrandMark size={22} />
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.78rem',
              letterSpacing: '0.16em',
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

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          <span className="obs-mono-label" style={{ color: 'var(--obs-muted)' }}>
            {step}/{TOTAL_STEPS} · {['Знакомство', 'Приватность', 'Личный мир', 'Для двоих', 'Со специалистом', 'Итог', 'Старт'][step - 1]} · ~{Math.max(1, Math.ceil((TOTAL_STEPS - step + 1) * 0.25))} мин
          </span>
          <button
            type="button"
            onClick={finish}
            style={{
              background: 'transparent',
              border: 0,
              padding: '0.25rem 0.35rem',
              color: 'var(--obs-muted)',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.7rem',
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              cursor: 'pointer',
            }}
          >
            Пропустить
          </button>
        </div>
      </header>

      <main className="obs-onboard-main">
        <section
          key={step}
          className="obs-onboard-card obs-anim-step"
          aria-live="polite"
        >
          {step === 1 && (
            <>
              <div>
                <div className="obs-eyebrow">Шаг 1 · Знакомство</div>
                <h1
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 'clamp(1.45rem, 3vw, 2.05rem)',
                    fontWeight: 500,
                    lineHeight: 1.18,
                    margin: 0,
                    color: 'var(--obs-ink)',
                  }}
                >
                  Привет, я твой помощник Андромеда. Давай знакомиться
                </h1>
                <p
                  style={{
                    margin: '0.85rem 0 0',
                    fontSize: '0.98rem',
                    lineHeight: 1.6,
                    color: 'var(--obs-muted)',
                  }}
                >
                  Сейчас спокойно пройдём всё шаг за шагом, без спешки. Я покажу, как устроено твоё
                  пространство и где здесь что лежит.
                </p>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                  padding: '1.1rem',
                  borderRadius: '14px',
                  background: 'rgba(255, 255, 255, 0.03)',
                  border: '1px solid var(--obs-border)',
                }}
              >
                <label
                  htmlFor="onboard-user-name"
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.72rem',
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    color: 'var(--obs-amber)',
                  }}
                >
                  Как к тебе обращаться? (по желанию)
                </label>
                <input
                  id="onboard-user-name"
                  type="text"
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  placeholder="Как тебя называть?"
                  style={{
                    width: '100%',
                    padding: '0.78rem 0.95rem',
                    borderRadius: '10px',
                    border: '1px solid var(--obs-border-strong)',
                    background: 'rgba(5, 5, 7, 0.72)',
                    color: 'var(--obs-ink)',
                    fontFamily: 'var(--font-sans)',
                    fontSize: '0.96rem',
                    outline: 'none',
                  }}
                />
                <span style={{ fontSize: '0.82rem', color: 'var(--obs-faint)' }}>
                  Имя можно изменить в любой момент в настройках профиля.
                </span>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div>
                <div className="obs-eyebrow">Шаг 2 · Зачем всё это</div>
                <h1
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 'clamp(1.45rem, 3vw, 2rem)',
                    fontWeight: 500,
                    lineHeight: 1.18,
                    margin: 0,
                    color: 'var(--obs-ink)',
                  }}
                >
                  Для кого мы созданы и что исправляем
                </h1>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '0.9rem',
                }}
              >
                <div
                  style={{
                    padding: '1.1rem',
                    borderRadius: '14px',
                    background: 'rgba(255, 255, 255, 0.03)',
                    border: '1px solid var(--obs-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                  }}
                >
                  <span className="obs-mono-label" style={{ color: 'var(--obs-amber)' }}>
                    Для кого
                  </span>
                  <p style={{ margin: 0, fontSize: '0.93rem', lineHeight: 1.55, color: 'var(--obs-ink)' }}>
                    Для тебя лично, для пары или близкой дружбы, и для спокойной работы со специалистом.
                  </p>
                </div>

                <div
                  style={{
                    padding: '1.1rem',
                    borderRadius: '14px',
                    background: 'rgba(255, 255, 255, 0.03)',
                    border: '1px solid var(--obs-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                  }}
                >
                  <span className="obs-mono-label" style={{ color: 'var(--obs-cyan)' }}>
                    Что делаем
                  </span>
                  <p style={{ margin: 0, fontSize: '0.93rem', lineHeight: 1.55, color: 'var(--obs-ink)' }}>
                    Помогаем замечать связи в жизни, эмоциях и привычках без оценок.
                  </p>
                </div>

                <div
                  style={{
                    padding: '1.1rem',
                    borderRadius: '14px',
                    background: 'rgba(255, 255, 255, 0.03)',
                    border: '1px solid var(--obs-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                  }}
                >
                  <span className="obs-mono-label" style={{ color: 'var(--obs-sage)' }}>
                    Что исправляем
                  </span>
                  <p style={{ margin: 0, fontSize: '0.93rem', lineHeight: 1.55, color: 'var(--obs-ink)' }}>
                    Вместо кучи разрозненных заметок, ярлыков и чувства вины — спокойная система, где
                    всё под твоим контролем.
                  </p>
                </div>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-end',
                  justifyContent: 'space-between',
                  gap: '1rem',
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div className="obs-eyebrow">Шаг 3 · SOLO</div>
                  <h1
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: 'clamp(1.4rem, 2.8vw, 1.95rem)',
                      fontWeight: 500,
                      lineHeight: 1.18,
                      margin: 0,
                      color: 'var(--obs-ink)',
                    }}
                  >
                    Твой личный мир — SOLO
                  </h1>
                </div>

                <div className="obs-mode-pills" role="group" aria-label="Вид Вселенной">
                  <button
                    type="button"
                    className="obs-mode-pill"
                    aria-pressed={isTreeSelected}
                    onClick={() => setPreferredShape('tree')}
                  >
                    Дерево
                  </button>
                  <button
                    type="button"
                    className="obs-mode-pill"
                    aria-pressed={!isTreeSelected}
                    onClick={() => setPreferredShape('cosmos')}
                  >
                    Космос
                  </button>
                </div>
              </div>

              <p style={{ margin: 0, fontSize: '0.92rem', lineHeight: 1.55, color: 'var(--obs-muted)' }}>
                Выбери, как тебе приятнее видеть свои мысли, привычки и опоры. Этот выбор сразу
                сохранится для твоей настоящей Вселенной.
              </p>

              <div
                style={{
                  position: 'relative',
                  height: 230,
                  borderRadius: '14px',
                  overflow: 'hidden',
                  border: '1px solid var(--obs-border-strong)',
                  background: '#050507',
                }}
              >
                {isTreeSelected ? (
                  <SpaceShowcaseCanvas
                    mode="solo"
                    soloNodes={SAMPLE_TREE_NODES}
                    height={230}
                  />
                ) : (
                  <>
                    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
                      <ObsidianHeroCanvas
                        activeScene={0}
                        className="obs-canvas-fill"
                        allowWheelPassThrough={false}
                      />
                    </div>
                    <div
                      style={{
                        position: 'absolute',
                        bottom: 12,
                        left: 14,
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.68rem',
                        letterSpacing: '0.08em',
                        textTransform: 'uppercase',
                        color: 'rgba(243, 242, 239, 0.78)',
                        background: 'rgba(5, 5, 7, 0.7)',
                        padding: '0.32rem 0.65rem',
                        borderRadius: '999px',
                        border: '1px solid var(--obs-border)',
                      }}
                    >
                      Режим Космос · Живая туманность связей
                    </div>
                  </>
                )}
              </div>
            </>
          )}

          {step === 4 && (
            <>
              <div>
                <div className="obs-eyebrow">Шаг 4 · Для двоих</div>
                <h1
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 'clamp(1.4rem, 2.8vw, 1.95rem)',
                    fontWeight: 500,
                    lineHeight: 1.18,
                    margin: 0,
                    color: 'var(--obs-ink)',
                  }}
                >
                  Две вселенные — отношения и дружба
                </h1>
                <p style={{ margin: '0.6rem 0 0', fontSize: '0.94rem', lineHeight: 1.55, color: 'var(--obs-muted)' }}>
                  Это пространство для двух живых людей — не для тебя и нейросети.
                  <br />
                  Ты сам решаешь, какие истории и общие моменты перенести на мост между вашими галактиками.
                </p>
              </div>

              <div style={{ borderRadius: '14px', overflow: 'hidden', border: '1px solid var(--obs-border-strong)' }}>
                <SpaceShowcaseCanvas
                  mode="duo"
                  myLabel={userName.trim() || 'Ты'}
                  partnerLabel="Близкий человек"
                  sharedCount={6}
                  bridgesCount={4}
                  casesCount={3}
                  height={280}
                />
              </div>
            </>
          )}

          {step === 5 && (
            <>
              <div>
                <div className="obs-eyebrow">Шаг 5 · Помощь со специалистом</div>
                <h1
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 'clamp(1.4rem, 2.8vw, 1.95rem)',
                    fontWeight: 500,
                    lineHeight: 1.18,
                    margin: 0,
                    color: 'var(--obs-ink)',
                  }}
                >
                  Специалист и полная приватность — CARE
                </h1>
                <p style={{ margin: '0.6rem 0 0', fontSize: '0.94rem', lineHeight: 1.55, color: 'var(--obs-muted)' }}>
                  Если работаешь с психологом или врачом, ничего не открывается автоматически — всё
                  решаешь только ты.
                </p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {CARE_LAYERS.map((layer) => (
                  <div
                    key={layer.badge}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.32rem',
                      padding: '1rem 1.15rem',
                      borderRadius: '14px',
                      background: layer.bg,
                      border: `1px solid ${layer.border}`,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.75rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <strong style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--obs-ink)' }}>
                        {layer.title}
                      </strong>
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: '0.68rem',
                          letterSpacing: '0.08em',
                          textTransform: 'uppercase',
                          color: layer.accent,
                        }}
                      >
                        {layer.badge}
                      </span>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.5, color: 'var(--obs-muted)' }}>
                      {layer.desc}
                    </p>
                  </div>
                ))}
              </div>
            </>
          )}

          {step === 6 && (
            <>
              <div>
                <div className="obs-eyebrow">Шаг 6 · Навигация</div>
                <h1
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 'clamp(1.4rem, 2.8vw, 1.95rem)',
                    fontWeight: 500,
                    lineHeight: 1.18,
                    margin: 0,
                    color: 'var(--obs-ink)',
                  }}
                >
                  Как устроены кнопки на сайте
                </h1>
                <p style={{ margin: '0.55rem 0 0', fontSize: '0.94rem', lineHeight: 1.55, color: 'var(--obs-muted)' }}>
                  Вот короткая карта верхнего меню{greetingName} — всё самое важное всегда под рукой:
                </p>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: '0.65rem',
                }}
              >
                {WORKSPACE_BUTTONS.map((btn) => (
                  <div
                    key={btn.label}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.7rem',
                      padding: '0.78rem 0.9rem',
                      borderRadius: '12px',
                      background: 'rgba(255, 255, 255, 0.03)',
                      border: '1px solid var(--obs-border)',
                    }}
                  >
                    <span className={`obs-dot ${btn.dotClass}`} aria-hidden="true" />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.12rem' }}>
                      <span style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--obs-ink)' }}>
                        {btn.label}
                      </span>
                      <span style={{ fontSize: '0.82rem', color: 'var(--obs-muted)' }}>
                        {btn.desc}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '1rem',
                  flexWrap: 'wrap',
                  padding: '0.85rem 1.05rem',
                  borderRadius: '14px',
                  background: 'rgba(226, 180, 124, 0.06)',
                  border: '1px solid rgba(226, 180, 124, 0.22)',
                }}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    fontSize: '0.88rem',
                    color: 'var(--obs-ink)',
                  }}
                >
                  <CheckIcon />
                  Всё готово — выбран вид: {isTreeSelected ? 'Дерево' : 'Космос'}
                </span>
                <span className="obs-mono-label" style={{ color: 'var(--obs-amber)' }}>
                  Можно менять в любое время
                </span>
              </div>
            </>
          )}

          {step === 7 && (
            <>
              <div style={{ textAlign: 'center' }}>
                <div className="obs-eyebrow">Шаг 7 · Готово</div>
                <h1
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 'clamp(1.55rem, 3.2vw, 2.3rem)',
                    fontWeight: 500,
                    lineHeight: 1.16,
                    margin: 0,
                    color: 'var(--obs-ink)',
                  }}
                >
                  Мы всё подготовили
                </h1>
                <p style={{ margin: '0.65rem auto 0', maxWidth: '480px', fontSize: '0.96rem', lineHeight: 1.55, color: 'var(--obs-muted)' }}>
                  Нажми кнопку ниже — появится твоя галактика, где ты сможешь создавать свои ветви, звёзды и цветные подзвёзды.
                </p>
              </div>

              <div
                style={{
                  position: 'relative',
                  height: '240px',
                  borderRadius: '16px',
                  border: '1px solid var(--obs-border-strong)',
                  overflow: 'hidden',
                  background: '#050507',
                  cursor: 'pointer',
                }}
                onClick={finish}
              >
                <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
                  <ObsidianHeroCanvas
                    activeScene={isTreeSelected ? 3 : 0}
                    className="obs-canvas-fill"
                    allowWheelPassThrough={false}
                  />
                </div>
              </div>
            </>
          )}

          <div className="obs-onboard-nav">
            <div>
              {(step > 1 || Boolean(onBackToWelcome)) && (
                <button type="button" className="obs-btn-ghost" onClick={handlePrev}>
                  <ArrowLeftIcon />
                  <span>{step === 1 ? 'На главную' : 'Назад'}</span>
                </button>
              )}
            </div>

            {step < TOTAL_STEPS ? (
              <button type="button" className="obs-btn-white" onClick={handleNext}>
                <span>Продолжить</span>
                <ArrowRightIcon />
              </button>
            ) : (
              <button
                type="button"
                className="obs-btn-white"
                style={{ padding: '0.9rem 1.9rem', fontSize: '0.84rem' }}
                onClick={finish}
              >
                <span>Создать себя</span>
                <ArrowRightIcon />
              </button>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};

export default AndromedaOnboarding;

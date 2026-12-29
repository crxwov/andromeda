import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { GuideState, GuideTargetTab } from '../../utils/andromedaGuide';

export interface GuidedTourStepDef {
  id: string;
  kicker: string;
  title: string;
  body: string;
  targetTab: GuideTargetTab;
  targetSelector?: string;
  primaryLabel: string;
  showHierarchy?: boolean;
  showGestures?: boolean;
  examples?: string[];
  aiExamples?: string[];
  note?: string;
  autoDoneKey?: 'first_sphere' | 'first_entry';
}

export const GUIDED_TOUR_STEPS: readonly GuidedTourStepDef[] = [
  {
    id: 'universe_overview',
    kicker: 'Шаг 1 · Вселенная',
    title: 'Это твоя личная вселенная',
    body: 'Здесь постепенно собираются важные области жизни, мысли, события и воспоминания. Не нужно заполнять всё сразу.',
    targetTab: 'universe',
    targetSelector: '.lr3d-root, .universe-shell',
    primaryLabel: 'Понятно',
    showHierarchy: true,
  },
  {
    id: 'universe_gestures',
    kicker: 'Шаг 2 · Управление',
    title: 'Как двигаться по пространству',
    body: 'Попробуй немного повернуть или приблизить сцену — ничего не сломается. Когда появится первая сфера, ракурс всегда можно сбросить кнопкой ⌖.',
    targetTab: 'universe',
    targetSelector: '.lr3d-root, .universe-shell',
    primaryLabel: 'Дальше',
    showGestures: true,
  },
  {
    id: 'create_first_sphere',
    kicker: 'Шаг 3 · Первая сфера',
    title: 'Создай первую сферу',
    body: 'Сфера — это отдельная область твоей жизни. Нажми «Создать первую сферу» или «+ Добавить сферу» прямо на сцене.',
    targetTab: 'universe',
    targetSelector: '.lr3d-seed-cta button, .life-rings-add-btn, .life-rings-dock',
    primaryLabel: 'Продолжить',
    examples: ['Отношения', 'Саморазвитие', 'Эмоции', 'Работа и учёба', 'Воспоминания', 'Цели'],
    note: 'Можно выбрать пример или придумать своё название. Ничего не создаётся автоматически.',
    autoDoneKey: 'first_sphere',
  },
  {
    id: 'create_first_entry',
    kicker: 'Шаг 4 · Первая запись',
    title: 'Сохрани первую запись',
    body: 'Открой любую сферу и ответь одной короткой фразой: что сейчас занимает твои мысли или что из сегодняшнего дня хочется сохранить?',
    targetTab: 'universe',
    targetSelector: '.life-rings-folder, .life-rings-chip',
    primaryLabel: 'Продолжить',
    note: 'Личная запись остаётся только у тебя — она не уходит партнёру в DUO и не используется для обучения моделей.',
    autoDoneKey: 'first_entry',
  },
  {
    id: 'ai_intro',
    kicker: 'Шаг 5 · Диалог',
    title: 'Спокойный AI-помощник',
    body: 'Ты можешь использовать диалог, чтобы разбирать мысли, структурировать идеи и находить новые вопросы. Запускать разговор сейчас не обязательно.',
    targetTab: 'assistant',
    targetSelector: '.chat-composer, .chat-panel',
    primaryLabel: 'Понятно',
    aiExamples: [
      'Помоги мне разобраться в ситуации',
      'Хочу лучше понять свои мысли',
      'Помоги структурировать мои цели',
      'Давай вернёмся к тому, что я обсуждал ранее',
    ],
    note: 'AI может ошибаться, его предположения не являются фактами, и он не ставит медицинских диагнозов. Ты сам контролируешь согласие и данные.',
  },
  {
    id: 'finish_reveal',
    kicker: 'Готово',
    title: 'Основа открыта',
    body: 'Календарь, трекер, аналитика, DUO и настройки появятся по мере того, как ты сам откроешь эти разделы. Вернуться к справке можно через кнопку «Гид» вверху.',
    targetTab: 'universe',
    primaryLabel: 'Открыть пространство',
  },
];

interface GuidedTourProps {
  open: boolean;
  stepIndex: number;
  guideState: GuideState;
  onChangeStep: (nextIndex: number) => void;
  onNavigateTab: (tab: GuideTargetTab) => void;
  onSkip: () => void;
  onComplete: () => void;
}

interface SpotRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export const GuidedTour: React.FC<GuidedTourProps> = ({
  open,
  stepIndex,
  guideState,
  onChangeStep,
  onNavigateTab,
  onSkip,
  onComplete,
}) => {
  const safeIndex = Math.max(0, Math.min(GUIDED_TOUR_STEPS.length - 1, stepIndex));
  const step = GUIDED_TOUR_STEPS[safeIndex];
  const [spot, setSpot] = useState<SpotRect | null>(null);
  const [modalOpenInScene, setModalOpenInScene] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 760 || window.matchMedia?.('(pointer: coarse)').matches === true : false
  );

  useEffect(() => {
    if (open) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      setCollapsed(false);
      return;
    }
    const prev = previousFocusRef.current;
    previousFocusRef.current = null;
    if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
      window.setTimeout(() => prev.focus(), 0);
    }
  }, [open]);

  useEffect(() => {
    setCollapsed(false);
  }, [step.id]);

  useEffect(() => {
    const sync = () => {
      const mobile = window.innerWidth <= 760 || window.matchMedia?.('(pointer: coarse)').matches === true;
      setIsMobile(mobile);
    };
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, []);

  useEffect(() => {
    if (!open) return;
    onNavigateTab(step.targetTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, step.id]);

  useEffect(() => {
    if (!open) {
      setSpot(null);
      setModalOpenInScene(false);
      return;
    }
    const measure = () => {
      const ringDialogOpen = Boolean(document.querySelector('.life-rings-popover, .life-rings-folder'));
      setModalOpenInScene(ringDialogOpen);
      if (!step.targetSelector) {
        setSpot(null);
        return;
      }
      const el = document.querySelector(step.targetSelector) as HTMLElement | null;
      if (!el) {
        setSpot(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width < 12 || r.height < 12 || r.bottom < 0 || r.top > window.innerHeight) {
        setSpot(null);
        return;
      }
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      const coverage = (Math.min(r.width, vw) * Math.min(r.height, vh)) / (vw * vh);
      if (coverage > 0.85) {
        setSpot(null);
        return;
      }
      const pad = 6;
      const top = Math.max(4, r.top - pad);
      const left = Math.max(4, r.left - pad);
      const width = Math.min(window.innerWidth - 8, r.width + pad * 2);
      const height = Math.min(window.innerHeight - top - 4, r.height + pad * 2);
      setSpot({ top, left, width, height });
    };
    const timer = window.setTimeout(measure, 240);
    const interval = window.setInterval(measure, 450);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, step.targetSelector, step.id]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSkip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onSkip]);

  const alreadyMastered = useMemo(() => {
    if (!step.autoDoneKey) return false;
    return Boolean(guideState.milestonesCompleted[step.autoDoneKey]);
  }, [step.autoDoneKey, guideState.milestonesCompleted]);

  if (!open || typeof document === 'undefined') return null;

  const isLast = safeIndex >= GUIDED_TOUR_STEPS.length - 1;

  const handlePrimary = () => {
    if (isLast) {
      onComplete();
      return;
    }
    onChangeStep(safeIndex + 1);
  };

  const dockTop = modalOpenInScene && !collapsed;

  return createPortal(
    <div className="guide-tour-layer" role="region" aria-label="Интерактивное знакомство ANDROMEDA GUIDE">
      {spot && !isMobile && !dockTop && !collapsed && (
        <div
          className="guide-spotlight"
          aria-hidden="true"
          style={{
            top: `${spot.top}px`,
            left: `${spot.left}px`,
            width: `${spot.width}px`,
            height: `${spot.height}px`,
          }}
        />
      )}

      {collapsed ? (
        <aside className="guide-tour-card guide-tour-card--collapsed guide-tour-card--docked-top" aria-live="polite">
          <div className="guide-tour-collapsed-row">
            <span className="guide-kicker">{step.kicker}</span>
            <button type="button" className="guide-btn-secondary" style={{ minHeight: 36, padding: '0.25rem 0.75rem', fontSize: '0.8rem' }} onClick={() => setCollapsed(false)}>
              Развернуть
            </button>
            <button type="button" className="guide-icon-close" onClick={onSkip} aria-label="Закрыть обучение">
              ×
            </button>
          </div>
        </aside>
      ) : (
        <aside className={`guide-tour-card${dockTop ? ' guide-tour-card--docked-top' : ''}`} aria-live="polite">
          <div className="guide-tour-card__head">
            <span className="guide-kicker">{step.kicker}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              {(modalOpenInScene || isMobile) && (
                <button
                  type="button"
                  className="guide-link-btn"
                  style={{ fontSize: '0.78rem', padding: '0.2rem 0.4rem' }}
                  onClick={() => setCollapsed(true)}
                >
                  Свернуть
                </button>
              )}
              <button type="button" className="guide-icon-close" onClick={onSkip} aria-label="Закрыть обучение">
                ×
              </button>
            </div>
          </div>

          <h2 className="guide-tour-card__title">{step.title}</h2>
          <p className="guide-tour-card__body">{step.body}</p>

          {!dockTop && alreadyMastered && (
            <div className="guide-hierarchy" style={{ borderColor: 'rgba(245,247,251,0.28)' }}>
              <div className="guide-hierarchy__row">
                <span className="guide-hierarchy__dot" style={{ background: '#f5f7fb' }} />
                <span>Этот шаг уже освоен — можешь сразу перейти дальше.</span>
              </div>
            </div>
          )}

          {!dockTop && step.showHierarchy && (
            <div className="guide-hierarchy">
              <div className="guide-hierarchy__row"><span className="guide-hierarchy__dot" /><span>Центр — основа твоего пространства</span></div>
              <div className="guide-hierarchy__row"><span className="guide-hierarchy__dot" /><span>Ветвь / сфера — отдельная область жизни</span></div>
              <div className="guide-hierarchy__row"><span className="guide-hierarchy__dot" /><span>Звезда — важное событие или мысль</span></div>
              <div className="guide-hierarchy__row"><span className="guide-hierarchy__dot" /><span>Запись — то, что ты решил сохранить</span></div>
            </div>
          )}

          {!dockTop && step.showGestures && (
            <div className="guide-gesture-demo">
              <div className="guide-gesture-label">
                {isMobile ? 'Свайп одним пальцем' : 'Тяни мышью для вращения'}
              </div>
              <div className="guide-gesture-track" aria-hidden="true">
                <span className="guide-gesture-puck" />
              </div>
              {isMobile ? (
                <div className="guide-hierarchy" style={{ padding: '0.45rem 0.6rem' }}>
                  <div className="guide-hierarchy__row"><span className="guide-hierarchy__dot" /><span>Движение одним пальцем — обзор</span></div>
                  <div className="guide-hierarchy__row"><span className="guide-hierarchy__dot" /><span>Два пальца или кнопки + / − — масштаб</span></div>
                  <div className="guide-hierarchy__row"><span className="guide-hierarchy__dot" /><span>Короткое касание — открыть объект</span></div>
                </div>
              ) : (
                <div className="guide-hierarchy" style={{ padding: '0.45rem 0.6rem' }}>
                  <div className="guide-hierarchy__row"><span className="guide-hierarchy__dot" /><span>Тяни — перемещение и вращение сцены</span></div>
                  <div className="guide-hierarchy__row"><span className="guide-hierarchy__dot" /><span>Ctrl + колесо или + / − — приближение и отдаление</span></div>
                  <div className="guide-hierarchy__row"><span className="guide-hierarchy__dot" /><span>Клик — выбрать сферу или звезду</span></div>
                </div>
              )}
            </div>
          )}

          {!dockTop && step.examples && (
            <div className="guide-examples" aria-label="Примеры сфер">
              {step.examples.map((ex) => (
                <span key={ex} className="guide-example-chip">{ex}</span>
              ))}
            </div>
          )}

          {!dockTop && step.aiExamples && (
            <div className="guide-hierarchy">
              {step.aiExamples.map((q) => (
                <div key={q} className="guide-hierarchy__row">
                  <span className="guide-hierarchy__dot" />
                  <span>«{q}»</span>
                </div>
              ))}
            </div>
          )}

          {!dockTop && step.note && (
            <p className="guide-empty__example" style={{ margin: 0 }}>{step.note}</p>
          )}

          <div className="guide-tour-steps" aria-hidden="true">
            {GUIDED_TOUR_STEPS.map((s, idx) => (
              <span
                key={s.id}
                className={`guide-tour-dot ${idx === safeIndex ? 'guide-tour-dot--active' : idx < safeIndex ? 'guide-tour-dot--done' : ''}`}
              />
            ))}
          </div>

          <div className="guide-tour-card__foot">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              {safeIndex > 0 && (
                <button type="button" className="guide-link-btn" onClick={() => onChangeStep(safeIndex - 1)}>
                  Назад
                </button>
              )}
              <button type="button" className="guide-link-btn" onClick={onSkip}>
                Пропустить
              </button>
            </div>
            <button type="button" className="guide-btn-primary" onClick={handlePrimary}>
              {step.primaryLabel}
            </button>
          </div>
        </aside>
      )}
    </div>,
    document.body
  );
};

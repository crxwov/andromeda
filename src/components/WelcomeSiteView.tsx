import React, { useCallback, useEffect, useRef, useState } from 'react';
import { OrbitalCoreCanvas } from './OrbitalCoreCanvas';
import {
  ObsidianHeroCanvas,
  type ObsidianHeroSceneIndex,
} from './ObsidianHeroCanvas';
import { StudioHudInspector } from './StudioHudInspector';
import { triggerHudResetView } from '../webgl/hudStore';
import type { HubNodeMeta } from '../webgl/types';
import {
  SpaceShowcaseCanvas,
  type SpaceSoloNode,
} from './SpaceShowcaseCanvas';
import { EditionSwitcher } from './EditionSwitcher';
import { BrandMark, ArrowRightIcon } from './Icons';
import { HumanModelCanvas, type HumanLayerId } from './HumanModelCanvas';
import { useVisualEdition } from '../utils/visualEdition';

export interface WelcomeSiteViewProps {
  hasAccount: boolean;
  onStartOnboarding: () => void;
  onSignIn: () => void;
}

type SpaceTabId = 'solo' | 'duo' | 'care';

interface HeroSlide {
  id: string;
  scene: ObsidianHeroSceneIndex;
  code: string;
  label: string;
  wordmark: string;
  subtitle: string;
}

const HERO_SLIDES: HeroSlide[] = [
  {
    id: 'andromeda',
    scene: 0,
    code: '01',
    label: 'Сфера и кольца',
    wordmark: 'ANDROMEDA',
    subtitle: 'ЛИЧНАЯ И ОБЩАЯ ВСЕЛЕННАЯ',
  },
  {
    id: 'web',
    scene: 1,
    code: '02',
    label: 'Паутина',
    wordmark: 'ПАУТИНА',
    subtitle: 'СВЯЗИ МЫСЛЕЙ И СОБЫТИЙ',
  },
  {
    id: 'vortex',
    scene: 2,
    code: '03',
    label: 'Вихрь',
    wordmark: 'ВИХРЬ',
    subtitle: 'ВСЁ В ОДНОМ ПОТОКЕ',
  },
  {
    id: 'tree',
    scene: 3,
    code: '04',
    label: 'Дерево',
    wordmark: 'ДЕРЕВО',
    subtitle: 'ЖИВЫЕ ИСТОРИИ И РИТМ',
  },
];

const SAMPLE_SOLO_NODES: SpaceSoloNode[] = [
  {
    id: 'n-calm',
    title: 'Тихий вечер после тяжёлой недели',
    kind: 'experience',
    tone: 'positive',
    dateLabel: '12 декабря',
    story: 'Впервые за месяц выключил телефон на два часа и почувствовал, что плечи сами опустились.',
  },
  {
    id: 'n-sleep',
    title: 'Неделя недосыпа перед сдачей',
    kind: 'event',
    tone: 'hard',
    dateLabel: '4 декабря',
    story: 'Спал по пять часов, стал резко срываться на мелочи и подумал, что просто стал раздражительным.',
  },
  {
    id: 'n-work',
    title: 'Честный разговор на работе',
    kind: 'event',
    tone: 'positive',
    dateLabel: '18 декабря',
    story: 'Спокойно сказал, что не тяну три задачи разом — и вместо конфликта сроки подвинули.',
  },
  {
    id: 'n-boundaries',
    title: 'Заметил, как трудно отказывать',
    kind: 'insight',
    tone: 'insight',
    dateLabel: '9 декабря',
    story: 'Оказывается, я говорю «да» из страха обидеть, а потом злюсь и выгораю уже наедине.',
  },
  {
    id: 'n-closeness',
    title: 'Спор из-за усталости',
    kind: 'experience',
    tone: 'hard',
    dateLabel: '15 декабря',
    story: 'Оба были вымотаны вечером, и обычная просьба превратилась в спор. Утром всё проговорили спокойно.',
  },
  {
    id: 'n-habits',
    title: 'Утренняя прогулка без наушников',
    kind: 'rhythm',
    tone: 'positive',
    dateLabel: '20 декабря',
    story: 'Всего пятнадцать минут пешком, но голова стала сильно яснее, чем после второго кофе.',
  },
  {
    id: 'n-goals',
    title: 'Передумал гнаться за чужой целью',
    kind: 'insight',
    tone: 'insight',
    dateLabel: '11 декабря',
    story: 'Поймал себя на том, что эта задача нужна не мне, а просто чтобы доказать что-то окружающим.',
  },
  {
    id: 'n-experience',
    title: 'Старая обида снова всплыла',
    kind: 'memory',
    tone: 'hard',
    dateLabel: '2 декабря',
    story: 'В похожей ситуации сразу сжался, хотя рядом уже совсем другой человек и другие условия.',
  },
  {
    id: 'n-joy',
    title: 'Долгая встреча со старым другом',
    kind: 'experience',
    tone: 'positive',
    dateLabel: '21 декабря',
    story: 'Три часа пролетели незаметно. После разговора впервые за долгое время появилось тепло и энергия.',
  },
  {
    id: 'n-anxiety',
    title: 'Тревога перед важным звонком',
    kind: 'state',
    tone: 'hard',
    dateLabel: '17 декабря',
    story: 'Сердце колотилось ещё за час, но сам разговор прошёл спокойно за десять минут.',
  },
  {
    id: 'n-support',
    title: 'Попросил о помощи сам',
    kind: 'insight',
    tone: 'insight',
    dateLabel: '19 декабря',
    story: 'Думал, что буду выглядеть слабым, а в итоге почувствовал облегчение и поддержку.',
  },
  {
    id: 'n-rest',
    title: 'День без дел и без вины',
    kind: 'event',
    tone: 'neutral',
    dateLabel: '22 декабря',
    story: 'Решил проверить, что будет, если просто отдохнуть весь день — ничего не рухнуло.',
  },
];

const HUMAN_LAYERS: Array<{ id: HumanLayerId; label: string; desc: string; color: string }> = [
  {
    id: 'person',
    label: 'Человек',
    desc: 'Твои устойчивые черты, ценности, внутренние опоры и опыт — то, что не исчезает за один плохой день.',
    color: '#ffffff',
  },
  {
    id: 'situation',
    label: 'Ситуация',
    desc: 'Что именно произошло, с кем и в каких обстоятельствах. Без контекста одно и то же слово значит разное.',
    color: 'rgba(255, 255, 255, 0.72)',
  },
  {
    id: 'state',
    label: 'Состояние',
    desc: 'Сон, усталость, тревога или ресурс прямо сейчас. Вымотанность не равна твоему характеру.',
    color: 'rgba(255, 255, 255, 0.5)',
  },
  {
    id: 'time',
    label: 'Время',
    desc: 'Как всё меняется на дистанции недель и месяцев: что повторяется, а что ты уже перерос.',
    color: '#737373',
  },
];

const WHO_CARDS = [
  {
    num: '01',
    title: 'Тем, кто хочет лучше понимать себя',
    body: 'Помогает увидеть живую связь между сном, делами, эмоциями и словами — без бесконечных анкет и сухой теории.',
  },
  {
    num: '02',
    title: 'Парам, друзьям и близким',
    body: 'Показывает две точки зрения на одну ситуацию, чтобы слышать друг друга спокойнее и не застревать в догадках.',
  },
  {
    num: '03',
    title: 'Уставшим от гонки и чувства вины',
    body: 'Никаких серий без пропусков, баллов, сравнений и тревожных напоминаний. Возвращайся в своём темпе.',
  },
  {
    num: '04',
    title: 'Людям в терапии и специалистам',
    body: 'Сохраняет важные мысли между встречами. Ты сам решаешь, какие выводы открыть психологу или коучу.',
  },
];

const USUAL_PROBLEMS = [
  'Заметки, дневники и мысли разбросаны по разным чатам и приложениям — общую картину не видно.',
  'Трекеры давят баллами и напоминаниями: пропустил день — сразу чувствуешь вину.',
  'Личные переживания уходят в чужую аналитику, рекламу или публичные ленты.',
  'В разговоре с близким трудно спокойно объяснить, что именно задело и чего хочется.',
];

const OUR_APPROACH = [
  'Единая живая карта: видно, как события, привычки и состояние влияют друг на друга со временем.',
  'Честные гипотезы вместо ярлыков: никаких оценок «правильно/неправильно» и давления.',
  'Личные записи шифруются на сервере и скрыты от партнёра и других участников. Технически доступ к базе и ключу есть у владельца сервера; при включённом ИИ выбранный текст отправляется AI-провайдеру.',
  'Бережный формат для двоих и работы со специалистом — без шума и лишних ролей.',
];

const SOLO_DOMAINS_18: Array<{ num: string; label: string; desc: string }> = [
  { num: '01', label: 'Идентичность', desc: 'Представление о себе, роли и как самоощущение меняется со временем.' },
  { num: '02', label: 'Мышление', desc: 'Привычки рассуждения, интерпретации, внимание и принятие решений.' },
  { num: '03', label: 'Эмоции', desc: 'Смешанные чувства, триггеры, потребности и мягкая регуляция.' },
  { num: '04', label: 'Поведение', desc: 'Повторяющиеся действия, стратегии, избегание и живые шаги.' },
  { num: '05', label: 'Ценности', desc: 'Личные принципы, приоритеты и расхождения между словом и делом.' },
  { num: '06', label: 'Отношение к себе', desc: 'Самоуважение, самокритика, принятие и личные границы.' },
  { num: '07', label: 'История', desc: 'Значимые периоды, важные люди и поворотные моменты жизни.' },
  { num: '08', label: 'Пережитый опыт', desc: 'Трудные и светлые воспоминания, уроки и их смысл для тебя.' },
  { num: '09', label: 'Переходы', desc: 'Переезды, потери, новые этапы и адаптация к переменам.' },
  { num: '10', label: 'Будущее', desc: 'Ожидания, страхи, желания и возможные сценарии впереди.' },
  { num: '11', label: 'Мотивация', desc: 'Внутренние и внешние мотивы, интерес, причины и барьеры.' },
  { num: '12', label: 'Цели', desc: 'Ближние и дальние ориентиры, которые можно спокойно пересмотреть.' },
  { num: '13', label: 'Связь с миром', desc: 'Среда, культура, общество и твоё место среди других людей.' },
  { num: '14', label: 'Стресс и опоры', desc: 'Источники нагрузки, восстановление, устойчивость и поддержка.' },
  { num: '15', label: 'Благополучие', desc: 'Сон, баланс, отдых и простое субъективное самочувствие.' },
  { num: '16', label: 'Интересы', desc: 'Любопытство, увлечения, творческие направления и их смена.' },
  { num: '17', label: 'Навыки и потенциал', desc: 'Сильные стороны, опыт, обучение и зоны роста без гонки.' },
  { num: '18', label: 'Динамика личности', desc: 'Как меняются твои черты, реакции и противоречия на дистанции.' },
];

const INSIGHT_FLOW_STEPS = [
  { num: '01', title: 'Замечаем', text: 'Фиксируем события, слова и фон дня — без ярлыков.' },
  { num: '02', title: 'Предполагаем', text: 'Ищем возможную связь и альтернативные объяснения.' },
  { num: '03', title: 'Проверяем с тобой', text: 'Спрашиваем, откликается ли мысль — решаешь только ты.' },
  { num: '04', title: 'Маленький шаг', text: 'Предлагаем бережное действие, но всегда можно пропустить.' },
];

const CARE_PRIVATE_ITEMS = [
  'Личные дневники, черновики мыслей и быстрые заметки о дне',
  'Сны, тревожные триггеры и внутренние переживания без пометки «поделиться»',
  'Приватные ветки твоего дерева и личные переписки в DUO',
];

const CARE_SHARED_ITEMS = [
  'Только те темы и наблюдения, которые ты отметил для обсуждения на сессии',
  'Короткая сводка динамики за период без лишних бытовых подробностей',
  'Вопросы к следующей встрече и согласованные шаги, которые легко отозвать в один клик',
];

const SPACE_TABS: { id: SpaceTabId; label: string; caption: string }[] = [
  {
    id: 'solo',
    label: 'Для себя',
    caption: 'Каждая звезда и веточка на дереве — это живая ситуация, воспоминание или чувство (хорошее или трудное), а не просто красивый фон.',
  },
  {
    id: 'duo',
    label: 'Для двоих',
    caption: 'Две точки зрения на общие события: личное остаётся закрытым, а на общую спираль попадает только то, что ты сам решил показать.',
  },
  {
    id: 'care',
    label: 'Помощь со специалистом',
    caption: 'Если работаешь с психологом или врачом — спокойно открываешь нужные заметки между встречами и в один клик закрываешь доступ обратно.',
  },
];

function scrollToSection(sectionId: string): void {
  const el = document.getElementById(sectionId);
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

export const WelcomeSiteView: React.FC<WelcomeSiteViewProps> = ({
  hasAccount,
  onStartOnboarding,
  onSignIn,
}) => {
  const [heroSlide, setHeroSlide] = useState<ObsidianHeroSceneIndex>(0);
  const [heroPaused, setHeroPaused] = useState(false);
  const [activeSpace, setActiveSpace] = useState<SpaceTabId>('solo');
  const [selectedSoloNode, setSelectedSoloNode] = useState<string | null>(null);
  const [activeHumanLayer, setActiveHumanLayer] = useState<HumanLayerId>('state');
  const [activeDomainIdx, setActiveDomainIdx] = useState<number>(2);
  const [edition] = useVisualEdition();
  const [cursorHud, setCursorHud] = useState<{ x: string; y: string }>({ x: '0720', y: '0450' });
  const [liveFps, setLiveFps] = useState<number>(60);
  const [focusedNode, setFocusedNode] = useState<HubNodeMeta | null>(null);
  const [hudOpen, setHudOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1220 : false
  );
  const [scrollParallax, setScrollParallax] = useState<number>(0);
  const touchStartXRef = useRef<number | null>(null);
  const hudFrameRef = useRef<number>(0);
  const heroRef = useRef<HTMLElement | null>(null);
  const heroSlideRef = useRef<ObsidianHeroSceneIndex>(heroSlide);

  useEffect(() => {
    heroSlideRef.current = heroSlide;
  }, [heroSlide]);

  // Passive scroll listener for smooth 3D camera parallax & depth dim
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        const h = heroRef.current?.offsetHeight || window.innerHeight || 800;
        const p = Math.max(0, Math.min(1, window.scrollY / Math.max(1, h * 0.95)));
        setScrollParallax(p);
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    const onResize = () => {
      if (window.innerWidth < 960) setHudOpen(false);
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);

  const handleHeroPointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (hudFrameRef.current) return;
    const px = Math.round(e.clientX);
    const py = Math.round(e.clientY);
    hudFrameRef.current = window.requestAnimationFrame(() => {
      hudFrameRef.current = 0;
      setCursorHud({
        x: String(px).padStart(4, '0'),
        y: String(py).padStart(4, '0'),
      });
    });
  }, []);

  const currentSlide = HERO_SLIDES[heroSlide] ?? HERO_SLIDES[0];
  const stepHeroSlide = useCallback((delta: number) => {
    setHeroSlide((prev) => (((prev + delta + HERO_SLIDES.length) % HERO_SLIDES.length) as ObsidianHeroSceneIndex));
  }, []);

  const handleHeroTouchStart = useCallback((e: React.TouchEvent<HTMLElement>) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  }, []);

  const handleHeroTouchEnd = useCallback((e: React.TouchEvent<HTMLElement>) => {
    const startX = touchStartXRef.current;
    touchStartXRef.current = null;
    if (startX === null) return;
    const endX = e.changedTouches[0]?.clientX ?? startX;
    const dx = endX - startX;
    if (Math.abs(dx) > 42) {
      stepHeroSlide(dx < 0 ? 1 : -1);
    }
  }, [stepHeroSlide]);

  // Single authoritative keyboard listener (fixes double-step +2 bug)
  useEffect(() => {
    const onWinKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (window.scrollY > 120) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        if (e.key === 'ArrowDown' && heroSlideRef.current === 3) return;
        e.preventDefault();
        stepHeroSlide(1);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        stepHeroSlide(-1);
      }
    };
    window.addEventListener('keydown', onWinKey);
    return () => window.removeEventListener('keydown', onWinKey);
  }, [stepHeroSlide]);

  useEffect(() => {
    const targets = document.querySelectorAll('.obs-reveal');
    if (targets.length === 0) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('obs-reveal--in');
          }
        }
      },
      { threshold: 0.12 }
    );
    targets.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  const handleSignInClick = () => {
    if (hasAccount) {
      onSignIn();
    } else {
      onStartOnboarding();
    }
  };

  const activeSpaceMeta = SPACE_TABS.find((tab) => tab.id === activeSpace) ?? SPACE_TABS[0];
  const selectedNodeObj = selectedSoloNode
    ? SAMPLE_SOLO_NODES.find((node) => node.id === selectedSoloNode) ?? null
    : null;

  return (
    <div className="obs-landing">
      {/* 1. Minimalist Floating Top Bar */}
      <header className="obs-welcome-header obs-welcome-header--float">
        <div className="obs-welcome-header-inner">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.65rem',
              background: 'transparent',
              border: 0,
              padding: 0,
              color: 'var(--obs-ink)',
              cursor: 'pointer',
            }}
            aria-label="Andromeda — наверх"
          >
            <BrandMark size={24} />
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.8rem',
                fontWeight: 600,
                letterSpacing: '0.16em',
              }}
            >
              ANDROMEDA
            </span>
          </button>

          <nav className="obs-welcome-links" aria-label="Разделы страницы">
            <button
              type="button"
              className="obs-welcome-link"
              onClick={() => scrollToSection('who')}
            >
              Для кого
            </button>
            <button
              type="button"
              className="obs-welcome-link"
              onClick={() => scrollToSection('fix')}
            >
              Что меняем
            </button>
            <button
              type="button"
              className="obs-welcome-link"
              onClick={() => scrollToSection('spaces')}
            >
              Как устроено
            </button>
          </nav>

          <div className="obs-welcome-header-actions" style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            <button type="button" className="obs-btn-ghost" onClick={handleSignInClick}>
              Войти
            </button>
            <button type="button" className="obs-btn-white" onClick={onStartOnboarding}>
              Начать<span className="obs-cta-extra"> знакомство</span>
            </button>
          </div>
        </div>
      </header>

      {/* 2. Fullscreen Pure Obsidian Monochrome Entry Slider (100vh) */}
      <section
        ref={heroRef}
        className={`obs-entry-slider${hudOpen ? ' obs-entry-slider--inspector-open' : ''}`}
        aria-label="Главный экран Andromeda"
        tabIndex={0}
        onTouchStart={handleHeroTouchStart}
        onTouchEnd={handleHeroTouchEnd}
        onPointerMove={handleHeroPointerMove}
      >
        <div className="obs-entry-canvas-layer">
          <ObsidianHeroCanvas
            activeScene={heroSlide}
            paused={heroPaused}
            scrollParallax={scrollParallax}
            onFpsSample={setLiveFps}
            onFocusNode={setFocusedNode}
          />
        </div>

        <div className="obs-entry-vignette" aria-hidden="true" />

        {/* Architectural 1px frame guides (rgba 255,255,255,0.06) */}
        <div className="obs-entry-guides" aria-hidden="true">
          <span className="obs-entry-guide-h obs-entry-guide-h--top" />
          <span className="obs-entry-guide-h obs-entry-guide-h--bottom" />
          <span className="obs-entry-guide-v obs-entry-guide-v--left" />
          <span className="obs-entry-guide-v obs-entry-guide-v--right" />
        </div>

        {/* Optical corner micro-markers & live telemetry */}
        <span className="obs-entry-cross obs-entry-cross--tl" aria-hidden="true">+</span>
        <span className="obs-entry-meta obs-entry-meta--tl" aria-hidden="true">DP / 2.0 · {currentSlide.code} · ЧАСТИЦЫ: 6,400</span>
        <span className="obs-entry-cross obs-entry-cross--tr" aria-hidden="true">+</span>
        <span className="obs-entry-meta obs-entry-meta--tr" aria-hidden="true">SOLO · DUO · CARE</span>
        <span className="obs-entry-cross obs-entry-cross--bl" aria-hidden="true">+</span>
        <span className="obs-entry-coords" aria-hidden="true">X: {cursorHud.x} / Y: {cursorHud.y}</span>
        <span className="obs-entry-status" aria-hidden="true">FPS: {liveFps} · ЧАСТИЦЫ: 6,400 · WEBGL</span>
        <span className="obs-entry-cross obs-entry-cross--br" aria-hidden="true">+</span>

        <EditionSwitcher />

        <StudioHudInspector
          activeScene={heroSlide}
          focusedNode={focusedNode}
          open={hudOpen}
          onOpenChange={setHudOpen}
          onSelectScene={setHeroSlide}
          onResetComplete={() => setFocusedNode(null)}
        />

        {focusedNode && (
          <button
            type="button"
            className="obs-entry-reset-pill"
            onClick={() => {
              triggerHudResetView();
              setFocusedNode(null);
            }}
          >
            Сбросить вид · {focusedNode.code}
          </button>
        )}

        <button
          type="button"
          className="obs-entry-arrow obs-entry-arrow--left"
          aria-label="Предыдущий режим"
          onClick={() => stepHeroSlide(-1)}
        >
          ‹
        </button>

        <div key={currentSlide.id} className="obs-entry-content obs-entry-content--docked">
          <span className="obs-entry-mask obs-entry-mask--d1">
            <span className="obs-entry-kicker">{currentSlide.code} — {currentSlide.label}</span>
          </span>
          <span className="obs-entry-mask obs-entry-mask--d2">
            <h1 className="obs-entry-title">{currentSlide.wordmark}</h1>
          </span>
          <span className="obs-entry-rule" aria-hidden="true" />
          <span className="obs-entry-mask obs-entry-mask--d3">
            <p className="obs-entry-sub">{currentSlide.subtitle}</p>
          </span>
          <div className="obs-entry-actions">
            <button
              type="button"
              className="obs-entry-cta"
              onClick={onStartOnboarding}
            >
              Начать
            </button>
            <button
              type="button"
              className="obs-entry-text-link"
              onClick={() => scrollToSection('who')}
            >
              Как это устроено
            </button>
          </div>
        </div>

        <button
          type="button"
          className="obs-entry-arrow obs-entry-arrow--right"
          aria-label="Следующий режим"
          onClick={() => stepHeroSlide(1)}
        >
          ›
        </button>

        {/* Minimalist Bottom HUD */}
        <div className="obs-entry-hud">
          <div className="obs-entry-counter" aria-live="polite">
            {currentSlide.code} <span>/ 04</span>
          </div>

          <div className="obs-entry-hud-center">
            <div className="obs-entry-tabs" role="tablist" aria-label="Сцены главного экрана">
              {HERO_SLIDES.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === heroSlide}
                  className="obs-entry-tab"
                  onClick={() => setHeroSlide(slide.scene)}
                >
                  {slide.label}
                </button>
              ))}
            </div>
            <div className="obs-entry-track" aria-hidden="true">
              <div
                className="obs-entry-progress"
                style={{ transform: `translateX(${heroSlide * 100}%)` }}
              />
            </div>
            <div className="obs-entry-controls-hint" aria-hidden="true">
              Тяни — вращать · Колёсико — масштаб · Клик по узлу — фокус
            </div>
          </div>

          <div className="obs-entry-hud-right">
            <button
              type="button"
              className="obs-entry-hud-btn"
              onClick={() => setHeroPaused((prev) => !prev)}
              aria-pressed={heroPaused}
            >
              {heroPaused ? 'Старт' : 'Пауза'}
            </button>
            <button
              type="button"
              className="obs-entry-hud-btn"
              onClick={() => scrollToSection('who')}
            >
              <span className="obs-entry-scroll-full">SCROLL TO EXPLORE </span>↓
            </button>
          </div>
        </div>
      </section>

      {/* 3. Shimmer Hairline Divider */}
      <div className="obs-shimmer-line" aria-hidden="true" />

      {/* 4. Section #who — Для кого мы созданы и кому помогаем */}
      <section id="who" className="obs-cards-section obs-reveal">
        <div className="obs-eyebrow">ДЛЯ КОГО</div>
        <h2 className="obs-section-title">Для кого мы созданы и кому помогаем</h2>
        <div
          className="obs-cards-grid"
          style={{
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          }}
        >
          {WHO_CARDS.map((card) => (
            <article key={card.num} className="obs-card">
              <span className="obs-card-icon">{card.num}</span>
              <h3 className="obs-card-title">{card.title}</h3>
              <p className="obs-card-body">{card.body}</p>
            </article>
          ))}
        </div>
      </section>

      {/* 5. Section #fix — Что мы исправляем */}
      <section id="fix" className="obs-cards-section obs-reveal" style={{ paddingTop: '1rem' }}>
        <div className="obs-eyebrow">ЧТО МЫ ИСПРАВЛЯЕМ</div>
        <h2 className="obs-section-title">Что мы исправляем</h2>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
            gap: '1.25rem',
          }}
        >
          <article
            className="obs-card"
            style={{
              background: 'rgba(12, 12, 16, 0.72)',
              borderColor: 'rgba(255, 255, 255, 0.08)',
            }}
          >
            <div className="obs-mono-label">Как обычно бывает</div>
            <h3 className="obs-card-title" style={{ color: 'var(--obs-muted)' }}>
              Шум, вина и разрозненные записи
            </h3>
            <ul
              style={{
                margin: '0.5rem 0 0',
                paddingLeft: '1.15rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.7rem',
                color: 'var(--obs-muted)',
                fontSize: '0.92rem',
                lineHeight: 1.55,
              }}
            >
              {USUAL_PROBLEMS.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </article>

          <article
            className="obs-card"
            style={{
              borderColor: 'rgba(255, 255, 255, 0.22)',
              background: 'rgba(255, 255, 255, 0.03)',
            }}
          >
            <div className="obs-mono-label" style={{ color: '#ffffff' }}>
              Как сделано у нас
            </div>
            <h3 className="obs-card-title">Ясность, бережность и контроль</h3>
            <ul
              style={{
                margin: '0.5rem 0 0',
                paddingLeft: '1.15rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.7rem',
                color: 'rgba(243, 242, 239, 0.86)',
                fontSize: '0.92rem',
                lineHeight: 1.55,
              }}
            >
              {OUR_APPROACH.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </article>
        </div>
      </section>

      {/* 6. Living 3D Human Model Band (Человек × Ситуация × Состояние × Время) */}
      <section
        className="obs-reveal"
        aria-label="Модель человека"
        style={{
          borderTop: '1px solid var(--obs-border)',
          borderBottom: '1px solid var(--obs-border)',
          background: '#050507',
          padding: '5rem 1.75rem',
        }}
      >
        <div
          style={{
            maxWidth: '1280px',
            margin: '0 auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
            gap: '2.5rem',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div className="obs-eyebrow" style={{ marginBottom: 0 }}>МОДЕЛЬ ЧЕЛОВЕКА</div>
            <h2
              className="obs-section-title"
              style={{ marginBottom: 0, lineHeight: 1.12 }}
            >
              Мы смотрим на человека целиком, а не по одной фразе
            </h2>
            <p
              style={{
                margin: 0,
                fontSize: '0.96rem',
                lineHeight: 1.65,
                color: 'var(--obs-muted)',
              }}
            >
              Нажми на любой слой ниже — фигура справа подсветит, как он работает. Так система отличает твой характер от обычной усталости или тяжёлого дня.
            </p>

            <div style={{ display: 'grid', gap: '0.65rem', marginTop: '0.5rem' }}>
              {HUMAN_LAYERS.map((layer) => {
                const isActive = activeHumanLayer === layer.id;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => setActiveHumanLayer(layer.id)}
                    style={{
                      textAlign: 'left',
                      padding: '0.95rem 1.1rem',
                      borderRadius: '14px',
                      background: isActive ? 'rgba(255, 255, 255, 0.06)' : 'rgba(255, 255, 255, 0.02)',
                      border: `1px solid ${isActive ? 'rgba(255, 255, 255, 0.42)' : 'rgba(255, 255, 255, 0.08)'}`,
                      color: 'var(--obs-ink)',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.55rem',
                        fontWeight: 600,
                        fontSize: '0.96rem',
                        marginBottom: '0.28rem',
                      }}
                    >
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          background: layer.color,
                          display: 'inline-block',
                        }}
                      />
                      <span>{layer.label}</span>
                    </div>
                    <div style={{ fontSize: '0.86rem', lineHeight: 1.5, color: 'var(--obs-muted)' }}>
                      {layer.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div
            style={{
              borderRadius: '20px',
              border: '1px solid var(--obs-border)',
              background: '#030303',
              overflow: 'hidden',
              minHeight: '500px',
            }}
          >
            <HumanModelCanvas
              activeLayer={activeHumanLayer}
              onSelectLayer={setActiveHumanLayer}
              height={520}
            />
          </div>
        </div>
      </section>

      {/* 6.5. 18 Living SOLO Domains + Cautious Insight Pipeline (TZ) */}
      <section
        id="domains"
        className="obs-cards-section obs-reveal"
        style={{
          paddingTop: '5.5rem',
          paddingBottom: '4rem',
          borderBottom: '1px solid var(--obs-border)',
        }}
      >
        <div className="obs-eyebrow">СИСТЕМА ИЗНУТРИ · 18 ГРАНЕЙ</div>
        <h2 className="obs-section-title" style={{ maxWidth: '720px' }}>
          Не 18 скучных анкет, а живая карта всей жизни
        </h2>
        <p style={{ margin: '0 0 2rem', color: 'var(--obs-muted)', fontSize: '0.96rem', lineHeight: 1.6, maxWidth: '640px' }}>
          Один спокойный разговор может затронуть сразу несколько тем. Нажми на любую грань, чтобы посмотреть, что именно система помогает увидеть.
        </p>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))',
            gap: '0.55rem',
          }}
        >
          {SOLO_DOMAINS_18.map((d, idx) => {
            const active = activeDomainIdx === idx;
            return (
              <button
                key={d.num}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveDomainIdx(idx)}
                style={{
                  textAlign: 'left',
                  padding: '0.78rem 0.9rem',
                  borderRadius: '12px',
                  border: `1px solid ${active ? 'rgba(255,255,255,0.48)' : 'rgba(255,255,255,0.08)'}`,
                  background: active ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.015)',
                  color: active ? '#ffffff' : 'rgba(255,255,255,0.72)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: '0.55rem',
                  transition: 'all 180ms ease',
                }}
              >
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', opacity: active ? 0.9 : 0.42 }}>
                  {d.num}
                </span>
                <span style={{ fontSize: '0.86rem', fontWeight: active ? 600 : 400 }}>{d.label}</span>
              </button>
            );
          })}
        </div>

        <div
          style={{
            marginTop: '1rem',
            padding: '1rem 1.25rem',
            borderRadius: '14px',
            border: '1px solid rgba(255,255,255,0.12)',
            background: 'rgba(255,255,255,0.02)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div>
            <span className="obs-mono-label" style={{ color: '#ffffff' }}>
              {SOLO_DOMAINS_18[activeDomainIdx].num} · {SOLO_DOMAINS_18[activeDomainIdx].label}
            </span>
            <p style={{ margin: '0.28rem 0 0', fontSize: '0.92rem', color: 'rgba(243,242,239,0.82)', lineHeight: 1.5 }}>
              {SOLO_DOMAINS_18[activeDomainIdx].desc}
            </p>
          </div>
          <span className="obs-mono-label" style={{ opacity: 0.58 }}>
            Замечать многое · Формулировать осторожно
          </span>
        </div>

        <div
          style={{
            marginTop: '2.25rem',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '1px',
            background: 'rgba(255,255,255,0.08)',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: '16px',
            overflow: 'hidden',
          }}
        >
          {INSIGHT_FLOW_STEPS.map((st) => (
            <div key={st.num} style={{ background: '#050507', padding: '1.25rem 1.35rem' }}>
              <div className="obs-mono-label" style={{ opacity: 0.5 }}>{st.num}</div>
              <div style={{ marginTop: '0.35rem', fontSize: '0.98rem', fontWeight: 600, color: '#ffffff' }}>
                {st.title}
              </div>
              <p style={{ margin: '0.35rem 0 0', fontSize: '0.84rem', lineHeight: 1.5, color: 'var(--obs-muted)' }}>
                {st.text}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 7. Section #spaces — Как всё устроено */}
      <section id="spaces" className="obs-cards-section obs-reveal" style={{ paddingTop: '6rem', paddingBottom: '6rem' }}>
        <div className="obs-eyebrow">КАК ВСЁ УСТРОЕНО</div>
        <h2 className="obs-section-title">Выбери, как это выглядит для тебя</h2>

        <div
          style={{
            display: 'flex',
            gap: '0.55rem',
            flexWrap: 'wrap',
            marginBottom: '1.25rem',
          }}
          role="tablist"
          aria-label="Выбор пространства для предпросмотра"
        >
          {SPACE_TABS.map((tab) => {
            const isSelected = tab.id === activeSpace;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={isSelected ? 'obs-btn-white' : 'obs-btn-ghost'}
                onClick={() => setActiveSpace(tab.id)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <p
          style={{
            margin: '0 0 1.5rem',
            color: 'var(--obs-muted)',
            fontSize: '0.95rem',
            lineHeight: 1.55,
            maxWidth: '680px',
          }}
        >
          {activeSpaceMeta.caption}
        </p>

        <div
          key={activeSpace}
          className="obs-anim-step"
          role="tabpanel"
          style={{
            borderRadius: '20px',
            border: '1px solid var(--obs-border)',
            background: '#030303',
            overflow: 'hidden',
            padding: 0,
          }}
        >
          {activeSpace === 'solo' && (
            <div>
              <SpaceShowcaseCanvas
                mode="solo"
                soloNodes={SAMPLE_SOLO_NODES}
                selectedSoloNodeId={selectedSoloNode}
                onSelectSoloNode={(nodeId) => setSelectedSoloNode(nodeId)}
                height={460}
              />
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '1rem',
                  flexWrap: 'wrap',
                  padding: '0.85rem 1.15rem',
                  borderTop: '1px solid var(--obs-border)',
                }}
              >
                <span className="obs-mono-label">
                  {selectedNodeObj
                    ? `${selectedNodeObj.dateLabel ? selectedNodeObj.dateLabel + ' · ' : ''}${selectedNodeObj.title}: ${selectedNodeObj.story || ''}`
                    : 'Крути дерево мышкой и нажми на любую звезду — каждая хранит ситуацию или чувство'}
                </span>
                <span className="obs-mono-label" style={{ color: 'rgba(255, 255, 255, 0.72)' }}>
                  Живое 3D-дерево историй (12 событий)
                </span>
              </div>
            </div>
          )}

          {activeSpace === 'duo' && (
            <SpaceShowcaseCanvas
              mode="duo"
              myLabel="Ты"
              partnerLabel="Близкий человек"
              sharedLabel="Общие моменты"
              sharedCount={16}
              bridgesCount={14}
              casesCount={9}
              height={460}
            />
          )}

          {activeSpace === 'care' && (
            <div>
              <SpaceShowcaseCanvas
                mode="care"
                height={420}
              />
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                  gap: '1px',
                  background: 'rgba(255, 255, 255, 0.08)',
                  borderTop: '1px solid var(--obs-border)',
                }}
              >
                <div
                  style={{
                    background: '#060607',
                    padding: '1.5rem 1.75rem',
                  }}
                >
                  <div className="obs-mono-label">Граница приватности</div>
                  <h3 className="obs-card-title" style={{ marginTop: '0.35rem' }}>Что скрыто от других участников</h3>
                  <p style={{ margin: '0.45rem 0 0', fontSize: '0.8rem', lineHeight: 1.45, color: 'var(--obs-muted)' }}>
                    Технически доступ к базе данных и ключу шифрования есть у владельца сервера. При включённом ИИ-разборе выбранный текст передаётся настроенному AI-провайдеру.
                  </p>
                  <ul
                    style={{
                      margin: '0.5rem 0 0',
                      paddingLeft: '1.1rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem',
                      color: 'var(--obs-muted)',
                      fontSize: '0.88rem',
                      lineHeight: 1.5,
                    }}
                  >
                    {CARE_PRIVATE_ITEMS.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div
                  style={{
                    background: '#09090b',
                    padding: '1.5rem 1.75rem',
                  }}
                >
                  <div className="obs-mono-label" style={{ color: '#ffffff' }}>
                    Твой осознанный выбор
                  </div>
                  <h3 className="obs-card-title" style={{ marginTop: '0.35rem' }}>Открываешь специалисту сам</h3>
                  <ul
                    style={{
                      margin: '0.5rem 0 0',
                      paddingLeft: '1.1rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem',
                      color: 'rgba(243, 242, 239, 0.86)',
                      fontSize: '0.88rem',
                      lineHeight: 1.5,
                    }}
                  >
                    {CARE_SHARED_ITEMS.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 8. Calm Dual-Orb Bridge Footer */}
      <footer className="obs-horizon-footer obs-reveal">
        <OrbitalCoreCanvas
          mode="horizon"
          className={edition === 'luxe' ? 'obs-canvas-fill' : 'obs-canvas-fill obs-mono-canvas'}
        />
        <div className="obs-horizon-inner">
          <div className="obs-horizon-cta-row">
            <h2 className="obs-horizon-headline">
              Начни знакомство <strong>с Андромедой</strong> — шаг за шагом
            </h2>
            <button type="button" className="obs-btn-white" onClick={onStartOnboarding}>
              <span>Начать знакомство</span>
              <ArrowRightIcon />
            </button>
          </div>
          <div className="obs-footer-meta">
            <span>ANDROMEDA · Спокойное пространство для мыслей и диалога</span>
            <span>Приватность по умолчанию · Без оценок и давления</span>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default WelcomeSiteView;

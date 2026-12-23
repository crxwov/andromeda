import type { HabitCategory, HabitQuestion } from '../../shared/types';

export const HABIT_CATEGORIES: Array<{
  id: HabitCategory;
  code: string;
  title: string;
  description: string;
}> = [
  {
    id: 'nicotine',
    code: '4.1',
    title: 'Курение и никотин',
    description: 'Сигареты, вейпы, паучи, стаж, триггеры, попытки отказа и влияние на повседневность.',
  },
  {
    id: 'alcohol',
    code: '4.2',
    title: 'Алкоголь',
    description: 'Частота, причины, употребление в одиночестве, контроль и оценка возможной физической зависимости.',
  },
  {
    id: 'substances',
    code: '4.3',
    title: 'Наркотические вещества',
    description: 'Психоактивные вещества, тяга, контроль, последствия и проверка безопасности.',
  },
  {
    id: 'medications',
    code: '4.4',
    title: 'Лекарственные препараты',
    description: 'Приём не по назначению, самостоятельное изменение дозировок и трудности прекращения.',
  },
  {
    id: 'behavioral',
    code: '4.5',
    title: 'Поведенческие зависимости',
    description: 'Ставки, игры, интернет, соцсети, импульсивные покупки и повторяющиеся действия.',
  },
  {
    id: 'reasons',
    code: '4.6',
    title: 'Причины и триггеры привычек',
    description: 'Связь со стрессом, эмоциями, одиночеством, скукой и окружением для сопоставления с профилем.',
  },
];

const YES_NO_FREQ = [
  { id: 'no', label: 'Нет / не употребляю', weight: 1 },
  { id: 'past', label: 'Было в прошлом, сейчас нет', weight: 2 },
  { id: 'sometimes', label: 'Иногда / периодически', weight: 3 },
  { id: 'often', label: 'Регулярно / почти ежедневно', weight: 4 },
  { id: 'daily', label: 'Ежедневно и многократно', weight: 5 },
];

export const HABIT_QUESTIONS: HabitQuestion[] = [
  // 4.1 Курение и никотин
  {
    id: 'hab_nic_cigs',
    category: 'nicotine',
    kind: 'choice',
    prompt: 'Куришь ли ты в настоящее время обычные сигареты?',
    options: YES_NO_FREQ,
  },
  {
    id: 'hab_nic_vape',
    category: 'nicotine',
    kind: 'choice',
    prompt: 'Используешь ли ты электронные сигареты или вейпы?',
    options: YES_NO_FREQ,
  },
  {
    id: 'hab_nic_pouches',
    category: 'nicotine',
    kind: 'choice',
    prompt: 'Используешь ли никотиновые пакетики (снюс/паучи) или иные никотиновые продукты?',
    options: YES_NO_FREQ,
  },
  {
    id: 'hab_nic_onset',
    category: 'nicotine',
    kind: 'open',
    prompt: 'Когда и в каком возрасте ты впервые попробовал(а) никотин?',
    placeholder: 'Например: в 16 лет за компанию или около года назад на фоне стресса...',
  },
  {
    id: 'hab_nic_triggers',
    category: 'nicotine',
    kind: 'open',
    prompt: 'В каких ситуациях чаще всего возникает желание курить или использовать никотин?',
    placeholder: 'Например: после напряжённого разговора, утром, от скуки, в перерывах между делами...',
  },
  {
    id: 'hab_nic_interval',
    category: 'nicotine',
    kind: 'choice',
    prompt: 'Бывает ли сложно провести несколько часов без никотина?',
    options: [
      { id: 'na', label: 'Не использую никотин / легко обхожусь без него', weight: 1 },
      { id: 'mild', label: 'Лёгкое желание, но спокойно терплю', weight: 2 },
      { id: 'moderate', label: 'Появляется ощутимая раздражительность и беспокойство', weight: 4 },
      { id: 'hard', label: 'Очень трудно выдержать даже 2–3 часа', weight: 5 },
    ],
  },
  {
    id: 'hab_nic_attempts',
    category: 'nicotine',
    kind: 'open',
    prompt: 'Пытался(ась) ли ты отказаться от никотина и что именно мешало отказаться окончательно?',
    placeholder: 'Опишите прошлые попытки и обстоятельства возвращения без самоосуждения...',
  },
  {
    id: 'hab_nic_consequences_desire',
    category: 'nicotine',
    kind: 'choice',
    prompt: 'Хочешь ли ты прекратить или сократить употребление никотина — и замечаешь ли физические/финансовые последствия?',
    options: [
      { id: 'none', label: 'Не употребляю', weight: 1 },
      { id: 'no_desire', label: 'Пока не вижу необходимости менять это', weight: 2 },
      { id: 'thinking', label: 'Задумываюсь о сокращении, замечаю траты и усталость', weight: 3 },
      { id: 'want_quit', label: 'Хочу отказаться, ощущаю влияние на самочувствие и бюджет', weight: 4 },
    ],
  },

  // 4.2 Алкоголь
  {
    id: 'hab_alc_freq',
    category: 'alcohol',
    kind: 'choice',
    prompt: 'Как часто ты употребляешь алкоголь в последние месяцы?',
    options: [
      { id: 'never', label: 'Не употребляю совсем', weight: 1 },
      { id: 'monthly', label: '1–2 раза в месяц или реже', weight: 2 },
      { id: 'weekly', label: 'Каждую неделю', weight: 3 },
      { id: 'several_week', label: 'Несколько раз в неделю', weight: 4 },
      { id: 'daily', label: 'Почти каждый день', weight: 5 },
    ],
  },
  {
    id: 'hab_alc_onset_reasons',
    category: 'alcohol',
    kind: 'open',
    prompt: 'В каком возрасте впервые попробовал(а) алкоголь и по каким причинам обычно употребляешь сейчас?',
    placeholder: 'Например: чтобы снять напряжение после работы, уснуть или в компании...',
  },
  {
    id: 'hab_alc_alone',
    category: 'alcohol',
    kind: 'choice',
    prompt: 'Бывает ли употребление алкоголя в одиночестве?',
    options: [
      { id: 'no', label: 'Нет', weight: 1 },
      { id: 'rare', label: 'Иногда', weight: 3 },
      { id: 'often', label: 'Часто — преимущественно один/одна', weight: 5 },
    ],
  },
  {
    id: 'hab_alc_control',
    category: 'alcohol',
    kind: 'choice',
    prompt: 'Случалась ли потеря контроля (выпить больше запланированного) или провалы в памяти после употребления?',
    options: [
      { id: 'no', label: 'Нет, контроль сохраняется / не употребляю', weight: 1 },
      { id: 'sometimes', label: 'Иногда выпиваю больше, чем планировал(а)', weight: 3 },
      { id: 'blackouts', label: 'Бывали провалы в памяти или заметная потеря контроля', weight: 5 },
    ],
  },
  {
    id: 'hab_alc_consequences',
    category: 'alcohol',
    kind: 'choice',
    prompt: 'Были ли негативные последствия для отношений, учёбы, работы или неудачные попытки сократить употребление?',
    options: [
      { id: 'no', label: 'Нет', weight: 1 },
      { id: 'mild', label: 'Единичные ситуации или трудности с сокращением', weight: 3 },
      { id: 'yes', label: 'Да, заметно страдают отношения, самочувствие или дела', weight: 5 },
    ],
  },
  {
    id: 'hab_alc_withdrawal',
    category: 'alcohol',
    kind: 'choice',
    medicalWarningTrigger: 'physical_alcohol_dependence',
    prompt: 'Появляются ли при перерывах физические симптомы (тремор рук, потливость, сердцебиение, тяжёлое облегчение новой дозой)?',
    guidance: 'Важно: при наличии симптомов физической зависимости не рекомендуется резко прекращать употребление самостоятельно без очной медицинской оценки.',
    options: [
      { id: 'no', label: 'Нет, физических симптомов отмены не возникает', weight: 1 },
      { id: 'mild', label: 'Лёгкое ухудшение сна и тревога после употребления', weight: 2 },
      { id: 'possible', label: 'Иногда бывает выраженный тремор, потливость или потребность опохмелиться', weight: 4 },
      { id: 'yes', label: 'Да, регулярные выраженные физические симптомы при снижении дозы', weight: 5 },
    ],
  },

  // 4.3 Наркотические вещества
  {
    id: 'hab_sub_cannabis',
    category: 'substances',
    kind: 'choice',
    prompt: 'Есть ли опыт или текущее употребление каннабиса?',
    options: YES_NO_FREQ,
  },
  {
    id: 'hab_sub_stimulants',
    category: 'substances',
    kind: 'choice',
    prompt: 'Есть ли опыт или текущее употребление стимуляторов?',
    options: YES_NO_FREQ,
  },
  {
    id: 'hab_sub_opioids',
    category: 'substances',
    kind: 'choice',
    prompt: 'Есть ли опыт или текущее употребление опиоидных веществ?',
    options: YES_NO_FREQ,
  },
  {
    id: 'hab_sub_other_poly',
    category: 'substances',
    kind: 'choice',
    prompt: 'Используются ли седативные/другие психоактивные вещества не по назначению или смешанное употребление нескольких веществ?',
    options: YES_NO_FREQ,
  },
  {
    id: 'hab_sub_control_craving',
    category: 'substances',
    kind: 'choice',
    prompt: 'Если употребление есть: возникают ли сильная тяга, потеря контроля, навязчивый поиск доступности или неудачные попытки прекратить?',
    options: [
      { id: 'na', label: 'Не употребляю', weight: 1 },
      { id: 'low', label: 'Тяги и потери контроля нет', weight: 2 },
      { id: 'moderate', label: 'Периодически трудно отказаться, когда вещество доступно', weight: 4 },
      { id: 'high', label: 'Выраженная тяга и трудность остановиться несмотря на последствия', weight: 5 },
    ],
  },
  {
    id: 'hab_sub_withdrawal',
    category: 'substances',
    kind: 'choice',
    medicalWarningTrigger: 'substance_emergency',
    prompt: 'Возникают ли абстинентные симптомы (ломка, резкая тревога, физическое недомогание) при прекращении употребления?',
    options: [
      { id: 'na', label: 'Не применимо / не возникают', weight: 1 },
      { id: 'mild', label: 'Умеренный спад настроения и сна', weight: 2 },
      { id: 'strong', label: 'Выраженная физическая и психологическая отмена', weight: 5 },
    ],
  },
  {
    id: 'hab_sub_overdose',
    category: 'substances',
    kind: 'choice',
    medicalWarningTrigger: 'substance_emergency',
    prompt: 'Бывали ли передозировки или состояния острой интоксикации, когда требовалась (или нужна сейчас) срочная медицинская помощь?',
    guidance: 'При признаках передозировки, угнетения дыхания или тяжёлой интоксикации немедленно звоните 112 / 103.',
    options: [
      { id: 'no', label: 'Нет, не было', weight: 1 },
      { id: 'past', label: 'Было в прошлом, сейчас вне опасности', weight: 3 },
      { id: 'recent', label: 'Было недавно или есть актуальный риск', weight: 5 },
    ],
  },

  // 4.4 Лекарственные препараты
  {
    id: 'hab_med_misuse',
    category: 'medications',
    kind: 'choice',
    medicalWarningTrigger: 'medication_stop_warning',
    prompt: 'Принимаешь ли ты лекарства не по назначению, чужие препараты, превышаешь дозу или меняешь схему самостоятельно?',
    guidance: 'Важно: не изменяйте и не отменяйте назначенные врачом препараты самостоятельно — любые корректировки требуют очной консультации врача.',
    options: [
      { id: 'no', label: 'Нет, принимаю только по назначению или не принимаю', weight: 1 },
      { id: 'sometimes', label: 'Иногда меняю дозу или принимаю успокоительные/снотворные без врача', weight: 3 },
      { id: 'often', label: 'Регулярно использую препараты для изменения настроения или превышаю режим', weight: 5 },
    ],
  },
  {
    id: 'hab_med_stopping',
    category: 'medications',
    kind: 'open',
    prompt: 'Есть ли сложности с прекращением приёма какого-либо препарата (не по схеме врача)? Опишите ситуацию без самокритики.',
    placeholder: 'Если не актуально — укажите «не принимаю»...',
  },

  // 4.5 Поведенческие зависимости
  {
    id: 'hab_beh_gambling',
    category: 'behavioral',
    kind: 'choice',
    prompt: 'Есть ли увлечение азартными играми или ставками, которое трудно остановить или которое приводит к финансовым потерям?',
    options: YES_NO_FREQ,
  },
  {
    id: 'hab_beh_gaming_net',
    category: 'behavioral',
    kind: 'choice',
    prompt: 'Происходит ли чрезмерное, неконтролируемое погружение в компьютерные игры, интернет или социальные сети в ущерб сну и делам?',
    options: YES_NO_FREQ,
  },
  {
    id: 'hab_beh_shopping_other',
    category: 'behavioral',
    kind: 'choice',
    prompt: 'Бывают ли компульсивные покупки или другие повторяющиеся действия, которые временно разряжают напряжение, но вредят жизни?',
    options: YES_NO_FREQ,
  },
  {
    id: 'hab_beh_open',
    category: 'behavioral',
    kind: 'open',
    prompt: 'Какое повторяющееся действие или экранная привычка отнимает у тебя больше всего времени и сил?',
    placeholder: 'Например: бесконечный скроллинг ленты ночью, импульсивные покупки после конфликта...',
  },

  // 4.6 Причины вредных привычек
  {
    id: 'hab_rsn_stress',
    category: 'reasons',
    kind: 'choice',
    prompt: 'Насколько часто привычка (никотин, алкоголь, экраны, переедание и др.) включается именно в ответ на стресс?',
    options: YES_NO_FREQ,
  },
  {
    id: 'hab_rsn_suppression',
    category: 'reasons',
    kind: 'choice',
    prompt: 'Используется ли привычка как способ заглушить тяжёлые эмоции или временно забыть неприятные события?',
    options: YES_NO_FREQ,
  },
  {
    id: 'hab_rsn_loneliness_boredom',
    category: 'reasons',
    kind: 'choice',
    prompt: 'Возникает ли тяга чаще всего при одиночестве, скуке или в определённом окружении?',
    options: YES_NO_FREQ,
  },
  {
    id: 'hab_rsn_relapse_open',
    category: 'reasons',
    kind: 'open',
    prompt: 'Какие события или внутренние состояния чаще всего провоцируют возвращение к привычке после паузы?',
    placeholder: 'Например: ссора, усталость под конец недели, ощущение бессмысленности...',
  },
];

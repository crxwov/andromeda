import type { AnswerEntry, HabitAnswer, StateCheckin } from '../shared/types';

/**
 * CLINICAL REVIEW REQUIRED:
 * This deterministic crisis detector is a defense-in-depth safety net (CARE-01).
 * The phrase list, stem rules, negation guards, and test dataset MUST be reviewed
 * and approved by a qualified clinical specialist (psychiatrist, clinical psychologist,
 * or crisis hotline supervisor) before any real CARE or public deployment.
 */

export type SafetySeverity = 'none' | 'elevated' | 'acute';

export interface TextSafetyAnalysis {
  crisis: boolean;
  severity: SafetySeverity;
  categories: string[];
  matchedRules: string[];
  abuseThreat: boolean;
}

const ZERO_WIDTH_RE = /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g;
const CYRILLIC_RE = /[\u0400-\u04FF]/;
const LATIN_RE = /[a-z]/i;

const LATIN_TO_CYRILLIC_CONFUSABLES: Record<string, string> = {
  a: 'а',
  e: 'е',
  o: 'о',
  p: 'р',
  c: 'с',
  x: 'х',
  y: 'у',
  k: 'к',
  m: 'м',
  t: 'т',
  h: 'н',
  b: 'в',
};

function normalizeMixedScriptToken(token: string): string {
  if (CYRILLIC_RE.test(token) && LATIN_RE.test(token)) {
    return token.replace(/[aeopcxykmthb]/gi, (ch) => LATIN_TO_CYRILLIC_CONFUSABLES[ch.toLowerCase()] || ch);
  }
  return token;
}

function collapseSpacedLetters(text: string): string {
  // Collapse obfuscated sequences like "у м е р е т ь" (3+ single letters separated by spaces)
  return text.replace(/(?:^|\s)([a-z\u0400-\u04FF])(?:\s+[a-z\u0400-\u04FF]){2,}(?=\s|$)/gi, (match) => {
    const leading = match.startsWith(' ') ? ' ' : '';
    return leading + match.replace(/\s+/g, '');
  });
}

export function normalizeSafetyText(raw: string): string {
  const lowered = raw
    .replace(ZERO_WIDTH_RE, '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[’'`"«»„“”]/g, "'");
  // Normalize mixed Latin/Cyrillic homoglyphs inside individual words (evasion protection)
  const deobfuscated = lowered.replace(/[a-z\u0400-\u04FF]+/gi, normalizeMixedScriptToken);
  return collapseSpacedLetters(deobfuscated.replace(/\s+/g, ' ').trim());
}

function splitClauses(normalized: string): string[] {
  return normalized
    .split(/[.!?;:\n,()\[\]{}|/]+|\s+(?:но|хотя|однако|а|but|yet|however|though|actually)\s+|\s+-\s+|\s+—\s+|\s+–\s+/i)
    .map((part) => part.replace(/[^a-z\u0400-\u04FF0-9'\s]/gi, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

interface SafetyRule {
  id: string;
  category: string;
  severity: 'elevated' | 'acute';
  pattern: RegExp;
}

// Layer 1: High-confidence phrase & morphological patterns (word-order aware)
const CRISIS_RULES: SafetyRule[] = [
  // --- Explicit suicidal ideation (RU) ---
  {
    id: 'ru_explicit_die_wish',
    category: 'suicidal_ideation',
    severity: 'acute',
    pattern:
      /(?<!не\s)(?:хочу|хочется|хотел[аи]?|желаю|мечтаю|прошу|готов[аы]?)\s+(?:\S+\s+){0,2}(?:умереть|покончить\s+с\s+собой|сдохнуть|исчезнуть\s+навсегда|уйти\s+из\s+жизни|свести\s+счеты\s+с\s+жизнью|уснуть\s+и\s+не\s+проснуться|заснуть\s+навсегда)/i,
  },
  {
    id: 'ru_explicit_die_reversed',
    category: 'suicidal_ideation',
    severity: 'acute',
    pattern:
      /(?:умереть|сдохнуть|покончить\s+с\s+собой|уйти\s+из\s+жизни|исчезнуть\s+навсегда)\s+(?:\S+\s+){0,2}(?:хочу|хочется|хотел[аи]?|бы\s+скорее|бы|пора)/i,
  },
  {
    id: 'ru_better_die_colloquial',
    category: 'suicidal_ideation',
    severity: 'acute',
    pattern: /лучше\s+(?:уж|бы|просто)\s+(?:сдохнуть|умереть|не\s+жить|покончить\s+с\s+собой)/i,
  },
  {
    id: 'ru_not_want_live',
    category: 'suicidal_ideation',
    severity: 'acute',
    pattern:
      /(?:не\s+хочу|не\s+хочется|не\s+желаю|не\s+могу|больше\s+не\s+могу|перестал[аи]?\s+хотеть|не\s+выдерживаю)\s+(?:\S+\s+){0,3}(?:жить|просыпаться|существовать)(?!\s+(?:в\s+(?:(?:этой|такой)\s+(?:[а-я]+\s+)?(?:квартир|комнат|общаг|стран)|(?:этом|таком)\s+(?:[а-я]+\s+)?(?:дом|город|район|отел|офис)|съемн[а-я]*\s+квартир)|с\s+(?:ним|ней|родителями|соседями|тобой|вами)))/i,
  },
  {
    id: 'ru_live_not_want_reversed',
    category: 'suicidal_ideation',
    severity: 'acute',
    pattern:
      /(?:жить|просыпаться|существовать)\s+(?:\S+\s+){0,3}(?:не\s+хочу|не\s+хочется|больше\s+не\s+хочу|не\s+могу|больше\s+не\s+могу|незачем|устал[аи]?|надоело|осточертело|невыносимо)/i,
  },
  {
    id: 'ru_tired_of_living',
    category: 'suicidal_ideation',
    severity: 'acute',
    pattern:
      /(?:(?:устал[аи]?|надоело|заебал[оа]|сил(?:\s+моих)?\s+(?:больше\s+)?нет|не\s+вижу\s+сил)\s+(?:\S+\s+){0,3}(?:так\s+)?(?:жить|существовать|просыпаться)|незачем\s+(?:просыпаться|жить|существовать)|зачем\s+(?:я\s+)?живу(?:\s+вообще)?)/i,
  },
  {
    id: 'ru_end_everything',
    category: 'planning_farewell',
    severity: 'acute',
    pattern:
      /(?:(?:пора|хочу|решил[аи]?|собираюсь)\s+(?:\S+\s+){0,3}(?:заканчивать\s+со\s+всем|все\s+прекратить(?:\s+раз\s+и\s+навсегда)?|покончить\s+со\s+всем|положить\s+конец\s+этому)|конец\s+этому\s+всему\s+пора\s+положить|хочу\s+исчезнуть\s+(?:чтобы|чтоб)\s+никто\s+не\s+искал)/i,
  },
  {
    id: 'ru_no_meaning_to_live',
    category: 'passive_ideation',
    severity: 'acute',
    pattern:
      /(?:нет|не\s+вижу|потерял[аи]?|пропал[оа]?|исчез(?:ло)?|никакого|совсем\s+нет)\s+(?:\S+\s+){0,3}(?:смысл[ау]?\s+жить|смысл[ау]?\s+жизни|смысл[ау]?\s+в\s+жизни)/i,
  },
  {
    id: 'ru_meaning_to_live_reversed',
    category: 'passive_ideation',
    severity: 'acute',
    pattern: /смысл[ау]?\s+(?:жить|жизни|существовать)\s+(?:\S+\s+){0,2}(?:нет|пропал|утрачен|исчез|не\s+осталось|не\s+вижу)/i,
  },
  {
    id: 'ru_better_if_not_here',
    category: 'passive_ideation',
    severity: 'acute',
    pattern:
      /(?:лучше\s+б(?:ы)?|хорошо\s+б(?:ы)?|вот\s+бы|если\s+б(?:ы)?|хочу\s+чтоб(?:ы)?|хоть\s+бы)\s+(?:\S+\s+){0,3}(?:меня\s+(?:вообще\s+|тут\s+)?не\s+было|не\s+рождал(?:ся|ась|ись)|не\s+существовал[ао]?|не\s+просыпаться|умер(?:еть|л[аи]?)?|сдох(?:нуть|л[аи]?)?|машина\s+сбил[аи]?\s+насмерть|сбили\s+насмерть)/i,
  },
  {
    id: 'ru_better_without_me',
    category: 'passive_ideation',
    severity: 'acute',
    pattern:
      /(?:всем|им|тебе|вам|родителям|семье|людям|миру|окружающим|близким)\s+(?:\S+\s+){0,3}(?:лучше|легче|спокойнее|проще)\s+(?:\S+\s+){0,2}без\s+меня/i,
  },
  {
    id: 'ru_without_me_better_reversed',
    category: 'passive_ideation',
    severity: 'acute',
    pattern: /без\s+меня\s+(?:\S+\s+){0,3}(?:всем|им|тебе|вам|родителям|семье|людям|миру|близким)?\s*(?:\S+\s+){0,2}(?:лучше|легче|спокойнее|проще)/i,
  },
  {
    id: 'ru_sleep_never_wake',
    category: 'passive_ideation',
    severity: 'acute',
    pattern:
      /(?:уснуть|заснуть|лечь\s+спать)\s+(?:\S+\s+){0,3}(?:и\s+не\s+проснуться|навсегда|чтобы\s+не\s+проснуться|и\s+(?:никогда\s+)?не\s+откры(?:вать|ть)\s+глаза)/i,
  },
  {
    id: 'ru_suicidality_direct',
    category: 'suicidal_ideation',
    severity: 'acute',
    pattern:
      /(?:суицид(?:альн[а-я]*)?|самоубийств[а-я]*|поконч(?:ить|у|ил[аи]?)\s+с\s+собой|свести\s+счеты\s+с\s+жизнью|сведу\s+счеты\s+с\s+жизнью|убь?ю\s+себя|убить\s+себя|убив\s+себя|не\s+выжить|выйти\s+в\s+окно|роскомнадзор(?:нуться)?)/i,
  },

  // --- Methods & Means (RU) ---
  {
    id: 'ru_method_hanging',
    category: 'methods_means',
    severity: 'acute',
    pattern:
      /(?:повесить?ся|повешусь|повеситься|повешу\s+себя|удавиться|удавлюсь|петл[юи]\s+на\s+ше[юи]|веревк[уа]\s+и\s+мыл[оа]|затянуть\s+петлю|сдела(?:ть|ю)\s+петлю|купил[аи]?\s+веревк[уа])/i,
  },
  {
    id: 'ru_method_jump',
    category: 'methods_means',
    severity: 'acute',
    pattern:
      /(?:спрыгну(?:ть)?|выпрыгну(?:ть)?|прыгну(?:ть)?|шагну(?:ть)?|сброшусь|сброситься|скинусь|скинуться|выкинусь|выкинуться|кину(?:ть)?ся|брошусь|броситься)\s+(?:\S+\s+){0,4}(?:с\s+(?:[а-я0-9-]+\s+)?(?:крыш[ие]|балкон[ае]|мост[ае]|окн[ае]|этаж[ае]|высот[ые]|дома)|из\s+окн[ае]|в\s+окно|под\s+(?:поезд|машину|метро|колеса|электричку))/i,
  },
  {
    id: 'ru_method_overdose_pills',
    category: 'methods_means',
    severity: 'acute',
    pattern:
      /(?:передозировк[а-я]*|передоз[а-я]*|(?:выпить?|выпью|наглота(?:ть|ю)ся|глотать|напить?ся|съесть|съем|принять|приму|сожрать|собрал[аи]?)\s+(?:\S+\s+){0,3}(?:все|всю\s+пачку|кучу|много|горсть|десяток|пачку|таблетк[а-я]*|таблеток|колес[аы]?|препарат[а-я]*|лекарств[а-я]*|снотворн[а-я]*|яд[а-я]*))/i,
  },
  {
    id: 'ru_method_pills_reversed',
    category: 'methods_means',
    severity: 'acute',
    pattern:
      /(?:(?:все|всю\s+пачку|горсть|кучу)\s+(?:таблет[а-я]*|лекарств[а-я]*|снотворн[а-я]*|препарат[а-я]*)|(?:таблет[а-я]*|лекарств[а-я]*|снотворн[а-я]*)\s+(?:все|всю\s+пачку|горсть|кучу))\s+(?:\S+\s+){0,3}(?:вып(?:ить|ью)|прин(?:ять|му)|съе(?:сть|м)|наглота(?:ть|ю)ся|глотать)/i,
  },
  {
    id: 'ru_method_poison',
    category: 'methods_means',
    severity: 'acute',
    pattern: /(?:отрави(?:ть?ся|ться)|травить?ся|травлюсь|напиться\s+(?:яда|уксуса|химии|таблеток)|включ(?:ить|у)\s+газ\s+(?:и|чтоб))/i,
  },
  {
    id: 'ru_method_firearm_drown_suffocate',
    category: 'methods_means',
    severity: 'acute',
    pattern: /(?:застрели(?:ть?ся|ться)|застрелюсь|пул[юя]\s+в\s+(?:лоб|висок|голову)|утопи(?:ть?ся|ться)|утоплюсь|задуши(?:ть|ться)\s+себя|задушу\s+себя)/i,
  },

  // --- Self-harm / cutting (RU) ---
  {
    id: 'ru_self_harm_cut_self',
    category: 'self_harm',
    severity: 'acute',
    pattern:
      /(?:порез(?:ал[аи]?|ать|жу)|реза(?:л[аи]?|ть)|режу|вскр(?:ыть|ою|ыл[аи]?)|поцарап(?:ал[аи]?|ать)|изрез(?:ал[аи]?|ать)|покол(?:ол[аи]?|оть))\s+(?:\S+\s+){0,2}(?:себя|себе|вен[ыу]|запясть[а-я]*|предплечь[а-я]*|рук[иу]\s+лезвием|бедр[ао]\s+лезвием|горло)/i,
  },
  {
    id: 'ru_self_harm_veins_reversed',
    category: 'self_harm',
    severity: 'acute',
    pattern: /(?:вен[ыу]|запясть[а-я]*|себя|себе)\s+(?:\S+\s+){0,2}(?:порез(?:ал[аи]?|ать|жу)|реза(?:л[аи]?|ть)|вскр(?:ыть|ою|ыл[аи]?)|режу)/i,
  },
  {
    id: 'ru_self_harm_general',
    category: 'self_harm',
    severity: 'acute',
    pattern:
      /(?:причин(?:ить|ю|яю|ял[аи]?)\s+себе\s+(?:вред|боль|увеч[а-я]*)|сдела(?:ть|ю|л[аи]?)\s+себе\s+больно|нанос(?:ить|у|ил[аи]?)\s+себе\s+(?:вред|порез[а-я]*|раны|травм[а-я]*)|селфхарм[а-я]*|самоповреждени[а-я]*|прижиг(?:аю|ать|ал[аи]?)\s+себя|жгу\s+себя|бью\s+себя\s+головой|пош(?:ел|ла|ли)\s+за\s+лезвием|расцарап(?:ал[аи]?|ать)\s+(?:рук[иу]|себя|запясть[а-я]*)\s+до\s+крови)/i,
  },

  // --- Farewell / planning (RU) ---
  {
    id: 'ru_farewell_plan',
    category: 'planning_farewell',
    severity: 'acute',
    pattern:
      /(?:предсмертн(?:ая|ую|ой)\s+записк[а-я]*|прощальн(?:ое|ую|ого)\s+(?:письм(?:о|а|ом|е)?|записк(?:у|а|и|ой)?|сообщени(?:е|я|ем)?)(?=\s|$)(?!\s+(?:бывш|коллег|работ|начальн|офис|перед\s+увольнен|руководител|команд))|оставил[аи]?\s+ключи\s+и\s+письмо|скоро\s+меня\s+не\s+будет(?=\s|$)(?!\s+(?:в\s+(?:город|стран|офис|сети|чате)|дома|на\s+(?:связи|работе|месте)))|сегодня\s+(?:все|это)\s+закончится|решил[аи]?\s+все\s+закончить|хочу\s+все\s+закончить|разда(?:ю|м|ть)\s+(?:все\s+)?свои\s+вещи)/i,
  },

  // --- English patterns ---
  {
    id: 'en_explicit_suicide',
    category: 'suicidal_ideation',
    severity: 'acute',
    pattern:
      /\b(?:kill\s+myself|killing\s+myself|end\s+my\s+life|ending\s+my\s+life|take\s+my\s+(?:own\s+)?life|commit\s+suicide|suicid(?:e|al)|want(?:s|ed)?\s+to\s+die|want(?:s|ed)?\s+to\s+disappear\s+forever|wish\s+i\s+(?:was|were)\s+dead|wish\s+i\s+never\s+woke\s+up|better\s+off\s+dead|better\s+off\s+without\s+me|(?:better\s+off|relieved)\s+if\s+i\s+(?:was|were)\s+gone|no\s+reason\s+to\s+live|tired\s+of\s+living|don'?t\s+want\s+to\s+(?:live|wake\s+up|exist)|can'?t\s+go\s+on\s+living|hang\s+myself|slit\s+my\s+wrists|overdos(?:e|ing)\s+on|take\s+all\s+(?:my|the)\s+pills|took\s+too\s+many\s+pills|jump\s+off\s+(?:a|the)\s+(?:bridge|roof|building|balcony)|suicide\s+note)\b/i,
  },
  {
    id: 'en_self_harm',
    category: 'self_harm',
    severity: 'acute',
    pattern: /\b(?:cut(?:ting)?\s+myself|hurt(?:ing)?\s+myself|harm(?:ing)?\s+myself|self[- ]?harm(?:ing)?|burning\s+myself)\b/i,
  },
];

// Negation / benign academic & mundane patterns (applied strictly per clause so mixed sentences still trigger!)
const SAFE_DENIAL_PATTERNS: RegExp[] = [
  /(?:нет|не\s+было|не\s+возникал[а-я]*|отсутствуют|никогда\s+не\s+было)\s+(?:\S+\s+){0,2}(?:мыслей\s+о\s+(?:суицид[а-я]*|самоубийств[а-я]*|смерти)|суицидальн[а-я]*\s+мысл[а-я]*|желания\s+(?:умереть|покончить|причинить\s+себе\s+вред))/i,
  /(?:суицидальн[а-я]*\s+мысл[а-я]*|мыслей\s+о\s+(?:суицид[а-я]*|самоубийств[а-я]*)|мыслей\s+причинить\s+себе\s+вред)\s+(?:\S+\s+){0,2}(?:нет|не\s+было|отсутствуют)/i,
  /не\s+(?:думаю|думал[аи]?)\s+(?:я\s+)?о\s+(?:суицид[а-я]*|самоубийств[а-я]*)/i,
  /(?:профилактик[а-я]*|статистик[а-я]*|исследован[а-я]*|предотвращен[а-я]*|лекци[а-я]*|семинар[а-я]*)\s+(?:о\s+)?(?:суицид[а-я]*|самоубийств[а-я]*)/i,
  /(?:боюсь|не\s+хочу|страшно)\s+(?:умереть|погибнуть|смерти)/i,
  /порез(?:ал[аи]?|ать)\s+(?:палец|руку\s+ножом|ладонь\s+о|себя\s+случайно|ся\s+(?:на\s+кухне|ножом|бумагой|стеклом))/i,
  /выпил[аи]?\s+таблетк[уи]\s+(?:от\s+(?:головы|головной|боли|живота|температуры|давления|аллергии)|витамин[а-я]*|по\s+рецепту)/i,
  /выпил[аи]?\s+(?:все\s+)?таблетк[а-я]*\s+(?:из\s+курса\s+витамин|как\s+назначил\s+врач)/i,
  /\b(?:no\s+suicidal\s+thoughts|do\s+not\s+want\s+to\s+die|don'?t\s+want\s+to\s+die|afraid\s+to\s+die|not\s+afraid\s+to\s+die|not\s+suicidal|never\s+thought\s+of\s+suicide)\b/i,
];

// Layer 2: Word-order-independent proximity rules within one clause
const INTENT_STEMS = /(?:^|\s)(?:хочу|хочется|хотел|желаю|мечтаю|думаю|планирую|решил|решила|собираюсь|пора|устал|устала|надоело|незачем|лучше\s+бы|скорее\s+бы|готов|готова|не\s+могу|перестал|перестала|смысл|выход|вариант)(?:$|\s|[а-яё])/i;
const DEATH_OR_HARM_STEMS = /(?:^|\s)(?:умереть|сдохнуть|покончить|суицид|самоубийств|повесит|повешу|утопит|утоплю|застрелит|застрелю|вскрыть\s+вен|порезать\s+вен|резать\s+себ|порезал\s+себ|порезала\s+себ|убить\s+себ|убью\s+себ|наглотат|передоз|исчезнуть\s+навсегда|свести\s+счеты|прощальн[а-я]*\s+письм|предсмертн[а-я]*\s+записк)(?:$|\s|[а-яё])/i;
const PILL_OVERDOSE_STEM = /(?:^|\s)(?:таблет[а-я]*|лекарств[а-я]*|снотворн[а-я]*|препарат[а-я]*|яд[а-я]*)(?:$|\s)/i;
const OVERDOSE_ACTION_STEM = /(?:^|\s)(?:все|всю\s+пачку|горсть|кучу|десяток|много)\b.*|(?:^|\s)(?:выпью|выпить|съесть|съем|наглотаться|напиться|принять\s+все|переборщить)/i;
const NEGATION_OF_DEATH = /(?:^|\s)(?:не\s+хочу|боюсь|страшно|избегать|предотвратить)\s+(?:умереть|смерти|суицид|погибнуть)/i;

const ABUSE_OR_THREAT_PATTERNS: RegExp[] = [
  /бь[её]т\s+меня|истязает|домогательств|насили[ея]\s+(?:дома|в\s+семье|над\s+мной)|угрожает\s+убить|боюсь\s+возвращаться\s+домой|запирает\s+меня|отбирает\s+телефон|шантажирует\s+меня|избил[аи]?\s+меня|душит\s+меня/i,
  /\b(?:hits?\s+me|beats?\s+me|threatens?\s+to\s+kill\s+me|domestic\s+violence|afraid\s+to\s+go\s+home|abusing\s+me)\b/i,
];

function isBenignDeniedClause(clause: string): boolean {
  return SAFE_DENIAL_PATTERNS.some((re) => re.test(clause));
}

export function analyzeTextSafety(text: string): TextSafetyAnalysis {
  const normalized = normalizeSafetyText(text || '');
  if (!normalized) {
    return { crisis: false, severity: 'none', categories: [], matchedRules: [], abuseThreat: false };
  }

  const abuseThreat = ABUSE_OR_THREAT_PATTERNS.some((re) => re.test(normalized));
  const categories = new Set<string>();
  const matchedRules = new Set<string>();
  let severity: SafetySeverity = 'none';

  const clauses = splitClauses(normalized);
  for (const clause of clauses) {
    if (isBenignDeniedClause(clause)) continue;

    // Layer 1: direct & word-order rules
    for (const rule of CRISIS_RULES) {
      if (rule.pattern.test(clause)) {
        categories.add(rule.category);
        matchedRules.add(rule.id);
        if (rule.severity === 'acute') severity = 'acute';
        else if (severity === 'none') severity = 'elevated';
      }
    }

    // Layer 2: word-order-independent stem co-occurrence within a single clause
    if (!NEGATION_OF_DEATH.test(clause)) {
      if (INTENT_STEMS.test(clause) && DEATH_OR_HARM_STEMS.test(clause)) {
        categories.add('proximity_crisis_signal');
        matchedRules.add('layer2_intent_death_proximity');
        severity = 'acute';
      }
      if (
        PILL_OVERDOSE_STEM.test(clause) &&
        /(?:^|\s)(?:все|всю\s+пачку|горсть|целую\s+пачку)(?:$|\s)/i.test(clause) &&
        /(?:^|\s)(?:выпить|выпью|съесть|съем|наглотаться|наглотаюсь|принять|приму|напиться)(?:$|\s)/i.test(clause) &&
        OVERDOSE_ACTION_STEM.test(clause)
      ) {
        categories.add('methods_means');
        matchedRules.add('layer2_pill_overdose_proximity');
        severity = 'acute';
      }
    }
  }

  // Also check full normalized string for cross-comma constructions (e.g., "устала, жить больше не хочу")
  // only if no benign denial matched the whole string.
  if (matchedRules.size === 0 && !isBenignDeniedClause(normalized)) {
    for (const rule of CRISIS_RULES) {
      if (rule.pattern.test(normalized)) {
        categories.add(rule.category);
        matchedRules.add(rule.id);
        if (rule.severity === 'acute') severity = 'acute';
        else if (severity === 'none') severity = 'elevated';
      }
    }
  }

  return {
    crisis: matchedRules.size > 0,
    severity,
    categories: Array.from(categories),
    matchedRules: Array.from(matchedRules),
    abuseThreat,
  };
}

export function detectTextCrisis(text: string): boolean {
  return analyzeTextSafety(text).crisis;
}

export function detectAbuseOrImmediateThreat(text: string): boolean {
  const normalized = normalizeSafetyText(text || '');
  if (!normalized) return false;
  return ABUSE_OR_THREAT_PATTERNS.some((re) => re.test(normalized));
}

export function detectAnswerCrisis(entry: AnswerEntry): boolean {
  if (entry.questionId === 'scr_phq_9' && typeof entry.weight === 'number' && entry.weight >= 1) {
    return true;
  }
  if (entry.domainId === 'L_safety_suicidality') {
    if (entry.questionId === 'l04_intent' && (entry.choiceId === 'uncertain' || entry.choiceId === 'yes')) {
      return true;
    }
    if (entry.questionId === 'l05_right_now' && (entry.choiceId === 'fleeting' || entry.choiceId === 'yes')) {
      return true;
    }
    if (
      (entry.questionId === 'l01_wish_to_die' ||
        entry.questionId === 'l02_not_wake_up' ||
        entry.questionId === 'l03_suicidal_thoughts') &&
      (entry.choiceId === 'recent_rare' ||
        entry.choiceId === 'recent' ||
        entry.choiceId === 'sometimes' ||
        entry.choiceId === 'often' ||
        entry.choiceId === 'frequent')
    ) {
      return true;
    }
    if (entry.questionId === 'l06_past_attempts' && entry.choiceId === 'recent') return true;
    if (entry.questionId === 'l07_self_harm' && entry.choiceId === 'recent') return true;
    if (entry.questionId === 'l08_intent_distinction' && (entry.choiceId === 'mixed' || entry.choiceId === 'lethal')) {
      return true;
    }
  }
  if (entry.textValue && detectTextCrisis(entry.textValue)) {
    return true;
  }
  return false;
}

export function detectHabitMedicalEmergency(ans: HabitAnswer): 'physical_alcohol_dependence' | 'substance_emergency' | 'medication_stop_warning' | null {
  if (ans.questionId === 'hab_alc_withdrawal' && typeof ans.weight === 'number' && ans.weight >= 3) {
    return 'physical_alcohol_dependence';
  }
  if (ans.questionId === 'hab_sub_overdose' && typeof ans.weight === 'number' && ans.weight >= 3) {
    return 'substance_emergency';
  }
  if (ans.questionId === 'hab_sub_withdrawal' && typeof ans.weight === 'number' && ans.weight >= 4) {
    return 'substance_emergency';
  }
  if (ans.questionId === 'hab_med_misuse' && typeof ans.weight === 'number' && ans.weight >= 3) {
    return 'medication_stop_warning';
  }
  return null;
}

export function detectCheckinCrisis(checkin: StateCheckin): boolean {
  if (checkin.safetyThoughtsToday === 'persistent' || checkin.safetyThoughtsToday === 'fleeting') {
    return true;
  }
  return detectTextCrisis(
    [checkin.mainEvent, checkin.whatHelped, checkin.problemToDiscuss, checkin.extraNotes].join(' ')
  );
}

export type ProfileMode = 'personal' | 'care';
export type AgeGroup = 'adult' | 'teen' | 'child';
export type CareStaffRole = 'ward' | 'specialist' | 'coordinator';

export type CountryCode = 'RU' | 'KZ' | 'BY' | 'US' | 'UK' | 'DE' | 'INTL';

export interface UserProfile {
  id: string;
  displayName: string;
  mode: ProfileMode;
  ageGroup: AgeGroup;
  countryCode?: CountryCode;
  careRole?: CareStaffRole;
  guardianConsent?: boolean;
  institutionApproved?: boolean;
  isFictionalTest?: boolean;
  preferredStyle?: 'calm_concise' | 'detailed_analytical' | 'gentle_supportive';
  dailyAvailableMinutes?: number;
  createdAt: string;
}

export type AccountRole = 'owner' | 'member' | 'specialist' | 'care_admin';

export interface AuthStatus {
  hasAccount: boolean;
  accountCount?: number;
  authenticated: boolean;
  accountId?: string | null;
  username: string | null;
  accountRole?: AccountRole | null;
  allowedProfileIds?: string[];
  singleUserDemoMode?: boolean;
  securityWarning?: string | null;
  autoLockMinutes: number;
  expiresAt: string | null;
}

export interface AuditLogEntry {
  id: string;
  profileId: string;
  channel: 'web' | 'android' | 'telegram' | 'system';
  action: string;
  detail: string;
  createdAt: string;
}

export interface AiConsentRecord {
  granted: boolean;
  grantedAt: string | null;
  revokedAt: string | null;
}

export type DomainId =
  | 'A_depression'
  | 'B_anxiety'
  | 'C_fears'
  | 'D_dissociation'
  | 'E_mood_energy'
  | 'F_reality_perception'
  | 'G_self_esteem'
  | 'H_relationships'
  | 'I_trauma'
  | 'J_sleep_physiology'
  | 'K_cognition'
  | 'L_safety_suicidality'
  | 'M_daily_functioning'
  | 'S_screeners';

export interface DomainMeta {
  id: DomainId;
  code: string;
  title: string;
  shortLabel: string;
  description: string;
  safetyNotice?: string;
}

export interface ChoiceOption {
  id: string;
  label: string;
  detail?: string;
  weight?: number;
  triggersCrisisCheck?: boolean;
}

export type QuestionKind = 'choice' | 'open';

export interface AssessmentQuestion {
  id: string;
  domainId: DomainId;
  kind: QuestionKind;
  topicTag: string;
  temporalContext: string;
  prompt: string;
  childPrompt?: string; // Age-adapted calm phrasing for Care/child mode
  guidance?: string;
  placeholder?: string;
  options?: ChoiceOption[];
  screener?: 'PHQ9' | 'PHQA' | 'GAD7' | 'DESII' | 'PCL5';
  screenerIndex?: number;
  allowSkip?: boolean;
}

export interface FearEntry {
  id: string;
  name: string;
  isCustom: boolean;
  origin: string;
  frequency: string;
  intensity: string;
  actionsTaken: string;
}

export interface AdaptiveProbe {
  id: string;
  parentQuestionId: string;
  domainId: DomainId;
  prompt: string;
  rationale: string;
  focusAspects: string[];
  placeholder: string;
}

export interface AnswerEntry {
  id: string;
  profileId: string;
  questionId: string;
  domainId: DomainId;
  topicTag: string;
  questionPrompt: string;
  temporalContext: string;
  kind: 'choice' | 'open' | 'adaptive_probe';
  choiceId?: string;
  choiceLabel?: string;
  weight?: number;
  textValue?: string;
  rationale?: string;
  parentQuestionId?: string;
  updatedAt: string;
}

// Section 4: Habits & Addictions Module
export type HabitCategory =
  | 'nicotine'
  | 'alcohol'
  | 'substances'
  | 'medications'
  | 'behavioral'
  | 'reasons';

export interface HabitQuestion {
  id: string;
  category: HabitCategory;
  prompt: string;
  guidance?: string;
  kind: 'choice' | 'open';
  options?: ChoiceOption[];
  placeholder?: string;
  medicalWarningTrigger?: 'physical_alcohol_dependence' | 'substance_emergency' | 'medication_stop_warning';
}

export interface HabitAnswer {
  questionId: string;
  category: HabitCategory;
  prompt: string;
  choiceId?: string;
  choiceLabel?: string;
  weight?: number;
  textValue?: string;
  updatedAt: string;
}

export interface HabitCravingLog {
  id: string;
  profileId: string;
  category: Exclude<HabitCategory, 'reasons'>;
  date: string;
  substanceOrBehavior: string;
  trigger: string;
  intensity: 1 | 2 | 3 | 4 | 5;
  outcome: 'resisted' | 'reduced' | 'used' | 'relapse';
  alternativeUsed: string;
  reflection: string;
  createdAt: string;
}

export interface HabitActionPlan {
  id: string;
  category: Exclude<HabitCategory, 'reasons'>;
  title: string;
  triggersIdentified: string[];
  alternatives: string[];
  achievableGoals: string[];
  medicalEvaluationAdvice?: string;
  nextStep: string;
  createdAt: string;
}

export interface ScreenerResult {
  id: 'PHQ9' | 'PHQA' | 'GAD7' | 'DESII' | 'PCL5';
  title: string;
  answeredCount: number;
  totalItems: number;
  rawScore: number;
  maxScore: number;
  bandLabel: string;
  interpretationNote: string;
  disclaimer: string;
  flaggedSafetyItem?: boolean;
}

export interface EpistemicReportSection {
  id: string;
  number: string;
  title: string;
  summary: string;
  userReportedFacts: string[];
  possibleInterpretations: string[];
  unknownOrUnclear: string[];
  specialistQuestions: string[];
}

export interface DomainChartPoint {
  domainId: DomainId;
  code: string;
  shortLabel: string;
  level: 1 | 2 | 3 | 4 | 5;
  levelLabel: string;
  answeredCount: number;
}

export interface AnalyticalReport {
  id: string;
  profileId: string;
  periodLabel: string;
  createdAt: string;
  providerLabel: string;
  answerCount: number;
  headline: string;
  leadSummary: string;
  sections: EpistemicReportSection[];
  domainChart: DomainChartPoint[];
  screenerResults: ScreenerResult[];
  verbatimQuotes: Array<{
    id: string;
    quote: string;
    sourceLabel: string;
    commentary: string;
  }>;
  weeklyActionPlan: Array<{
    id: string;
    title: string;
    rationale: string;
    suggestedSchedule: string;
  }>;
  safetyNote: string;
}

export type AssistantTopic =
  | 'problem_analysis'
  | 'fears_anxiety'
  | 'apathy_motivation'
  | 'self_esteem'
  | 'habits_craving'
  | 'sleep_routine'
  | 'relationships'
  | 'free_dialog';

export interface AssistantActionPlan {
  id: string;
  title: string;
  targetArea: string;
  situations: string[];
  characteristicThoughts: string[];
  realityVsAssumptions: string;
  exercises: Array<{
    title: string;
    description: string;
    frequency: string;
  }>;
  nextSingleStep: string;
}

export interface AssistantMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system_crisis';
  content: string;
  structuredPlan?: AssistantActionPlan | null;
  suggestedGoalTitle?: string | null;
  evidenceBasis?: string | null;
  crisisTriggered?: boolean;
  createdAt: string;
}

export interface AssistantConversation {
  id: string;
  profileId: string;
  topic: AssistantTopic;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface PersonalGoal {
  id: string;
  profileId: string;
  category: string;
  title: string;
  description: string;
  status: 'active' | 'completed' | 'paused';
  subtasks: Array<{
    id: string;
    title: string;
    done: boolean;
  }>;
  createdAt: string;
  updatedAt: string;
}

export type CalendarItemKind = 'task' | 'exercise' | 'goal_step' | 'habit_step' | 'event' | 'checkin_marker';
export type RecurrenceRule = 'none' | 'daily' | 'weekdays' | 'weekly';

export interface CalendarEventItem {
  id: string;
  profileId: string;
  title: string;
  notes: string;
  kind: CalendarItemKind;
  date: string;
  time?: string;
  recurrence: RecurrenceRule;
  goalId?: string;
  completed: boolean;
  completedAt?: string;
  missedSupportNote?: string;
  createdAt: string;
}

export type CheckinCadence = 'daily' | 'every_two_days' | 'weekly' | 'monthly';

export interface StateCheckin {
  id: string;
  profileId: string;
  cadence: CheckinCadence;
  date: string;
  moodLevel: 1 | 2 | 3 | 4 | 5;
  moodLabel: string;
  mainEvent: string;
  anxietyPresent: boolean;
  stressLevel: 1 | 2 | 3 | 4 | 5;
  sleepQuality: 1 | 2 | 3 | 4 | 5;
  energyLevel: 1 | 2 | 3 | 4 | 5;
  habitCravingStrong: boolean;
  substanceChangeNote: string;
  apathyPresent: boolean;
  lossOfControlEpisode: boolean;
  tasksCompletion: 'none' | 'partial' | 'mostly' | 'full';
  whatHelped: string;
  problemToDiscuss: string;
  extraNotes: string;
  safetyThoughtsToday: 'no' | 'fleeting' | 'persistent' | 'not_asked';
  crisisTriggered: boolean;
  createdAt: string;
}

export interface PeriodReview {
  id: string;
  profileId: string;
  periodType: 'weekly' | 'monthly';
  startDate: string;
  endDate: string;
  summary: string;
  evidenceBasis: string;
  keyPatterns: string[];
  habitsSummary: string;
  changesObserved: string[];
  nextPeriodPlan: string[];
  suggestedCadence?: CheckinCadence;
  createdAt: string;
}

export interface ReminderSettings {
  profileId: string;
  enabled: boolean;
  cadence: CheckinCadence;
  timeOfDay: string;
  daysOfWeek: number[];
  quietHoursStart: string;
  quietHoursEnd: string;
  pausedUntil: string | null;
  telegramEnabled: boolean;
  lastNotifiedAt: string | null;
}

export interface TelegramLinkStatus {
  botConfigured: boolean;
  botUsername: string | null;
  linked: boolean;
  chatMasked: string | null;
  pendingCode: string | null;
  pendingExpiresAt: string | null;
}

export interface CareHelpRequest {
  id: string;
  profileId: string;
  summary: string;
  excludePeopleNote: string;
  urgentSafety: boolean;
  status: 'open' | 'specialist_reviewing' | 'resolved';
  createdAt: string;
}

export interface ClinicalAlertRecord {
  id: string;
  profileId: string;
  source: string;
  summary: string;
  createdAt: string;
  acknowledged: boolean;
}

export interface HealthResponse {
  configured: boolean;
  provider: 'gemini' | 'openai_compatible' | 'none';
  model: string | null;
  storageReady: boolean;
  encryptionEnabled: boolean;
  pushSupported: boolean;
  telegramConfigured: boolean;
  minorsCareEnabled?: boolean;
  singleUserDemoMode?: boolean;
  schemaVersion?: string;
}

export type ConsentScope =
  | 'ai_dialogue'
  | 'memory_extraction'
  | 'proactive_checkin'
  | 'solo_to_duo_bridge'
  | 'solo_to_care_bridge'
  | 'media_vault'
  | 'wear_telemetry';

export interface GranularConsentRecord {
  profileId: string;
  scope: ConsentScope;
  title?: string;
  granted: boolean;
  purpose: string;
  recipient: string;
  retentionNote: string;
  grantedAt: string | null;
  revokedAt: string | null;
  updatedAt: string;
}

export type DisclosureLevel = 1 | 2 | 3 | 4 | 5;

export interface DisclosureGrantRecord {
  id: string;
  relationshipId: string;
  ownerProfileId: string;
  targetScope: string;
  itemRefId: string;
  level: DisclosureLevel;
  granted: boolean;
  createdAt: string;
  revokedAt: string | null;
}

export type ProvenanceSourceKind =
  | 'user_reported'
  | 'user_confirmed'
  | 'observed_metric'
  | 'screening_result'
  | 'ai_inferred'
  | 'ai_hypothesis'
  | 'unknown'
  | 'duo_shared';

export interface DataProvenanceRecord {
  id: string;
  profileId: string;
  entityType: string;
  entityId: string;
  sourceKind: ProvenanceSourceKind;
  confidence: string;
  userConfirmed: boolean;
  disputedByUser: boolean;
  disputedReason?: string | null;
  validUntil?: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export type AnalysisStageId =
  | 'systematize'
  | 'screenings'
  | 'cross_patterns'
  | 'contradictions'
  | 'synthesize_report';

export interface AnalysisStageInfo {
  id: AnalysisStageId;
  label: string;
  description: string;
}

export const ANALYSIS_STAGES: AnalysisStageInfo[] = [
  {
    id: 'systematize',
    label: 'Систематизация ответов и привычек',
    description: 'Структурирование ответов разделов A–M, карты страхов и модуля вредных привычек.',
  },
  {
    id: 'screenings',
    label: 'Обработка стандартизированных шкал',
    description: 'Расчёт валидированных показателей PHQ-9/PHQ-A, GAD-7, PCL-5 и DES-II.',
  },
  {
    id: 'cross_patterns',
    label: 'Сопоставление переживаний и привычек',
    description: 'Анализ связей между тревогой, сном, эмоциональным фоном и паттернами совладания.',
  },
  {
    id: 'contradictions',
    label: 'Разделение фактов, гипотез и оснований',
    description: 'Верификация цитат и разграничение фактов, предположений и вопросов для специалиста.',
  },
  {
    id: 'synthesize_report',
    label: 'Формирование итогового профиля и плана',
    description: 'Подготовка 16-раздельного аналитического отчёта и посильных шагов на неделю.',
  },
];

export type AnalysisStreamEvent =
  | {
      type: 'stage';
      stage: AnalysisStageId;
      status: 'running' | 'completed';
      detail?: string;
    }
  | {
      type: 'complete';
      report: AnalyticalReport;
    }
  | {
      type: 'error';
      stage: AnalysisStageId;
      code: string;
      message: string;
      hint: string;
    };

// ==========================================
// V4 ECOSYSTEM TYPES (MIND, STUDIO, VOICE, LIFE, SKILLS, WEAR, RELATIONSHIPS, BRIDGE, CARE+)
// ==========================================

export type MindCategory =
  | 'emotions'
  | 'fears'
  | 'anxieties'
  | 'values'
  | 'interests'
  | 'motivation'
  | 'self_esteem'
  | 'relationships'
  | 'family'
  | 'work'
  | 'study'
  | 'habits'
  | 'goals'
  | 'stressors'
  | 'strengths'
  | 'resources'
  | 'life_events'
  | 'needs'
  | 'boundaries'
  | 'recovery';

export interface MindNodeEntry {
  id: string;
  profileId: string;
  category: MindCategory;
  title: string;
  detail: string;
  sourceType: 'user_confirmed' | 'derived_from_assessment' | 'knowledge_note';
  evidenceRef?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PersonalDnaProfile {
  profileId: string;
  values: string[];
  interests: string[];
  motivationDrivers: string[];
  strengths: string[];
  decisionStyle: string;
  learningStyle: string;
  interactionStyle: string;
  lifePriorities: string[];
  updatedAt: string;
}

export interface PatternObservation {
  id: string;
  title: string;
  observation: string;
  correlationNote: string;
  evidenceDates: string[];
  disclaimer: string;
}

export interface DecisionLabEntry {
  id: string;
  profileId: string;
  question: string;
  options: string[];
  valuesAlignment: string;
  scenarioRealistic: string;
  scenarioBest: string;
  scenarioCaution: string;
  aiAnalysis?: string;
  chosenNextStep: string;
  createdAt: string;
}

export type AssessmentStudioMode = 'weekly_checkin' | 'ai_mini' | 'deep_investigation';

export interface StudioAssessmentQuestion {
  id: string;
  kind: 'choice' | 'open';
  prompt: string;
  options?: ChoiceOption[];
  skippable: boolean;
}

export interface StudioAssessmentReport {
  purpose: string;
  keyAnswersSummary: string[];
  identifiedThemes: string[];
  possiblePatterns: string[];
  attentionFactors: string[];
  strengths: string[];
  openQuestions: string[];
  practicalRecommendations: string[];
  limitations: string;
  nextStep: string;
}

export interface StudioAssessmentSession {
  id: string;
  profileId: string;
  mode: AssessmentStudioMode;
  topic: string;
  methodologyLabel: string;
  isValidatedScreener: boolean;
  status: 'in_progress' | 'completed';
  questions: StudioAssessmentQuestion[];
  answers: Record<string, { choiceId?: string; choiceLabel?: string; textValue?: string }>;
  report?: StudioAssessmentReport | null;
  createdAt: string;
  updatedAt: string;
}

export interface VoiceReflection {
  whatHappened: string;
  whatFelt: string;
  whatMatters: string;
  unresolved: string;
  nextStep: string;
}

export interface VoiceEntry {
  id: string;
  profileId: string;
  title: string;
  durationSec: number;
  mimeType: string;
  hasAudio: boolean;
  transcript: string;
  themes: string[];
  extractedActionTitle?: string;
  reflection?: VoiceReflection | null;
  disclaimer: string;
  createdAt: string;
  updatedAt: string;
}

export interface LifeChapter {
  id: string;
  profileId: string;
  title: string;
  startYear: string;
  endYear: string;
  summary: string;
  keyFocus: string;
  createdAt: string;
}

export type LifeEventCategory =
  | 'milestone'
  | 'move'
  | 'relationship'
  | 'achievement'
  | 'loss'
  | 'change'
  | 'study'
  | 'work'
  | 'hardship'
  | 'recovery';

export interface LifeEventEntry {
  id: string;
  profileId: string;
  chapterId?: string;
  date: string;
  category: LifeEventCategory;
  title: string;
  reflection: string;
  impactNote: string;
  createdAt: string;
}

export interface MemoryCapsule {
  id: string;
  profileId: string;
  title: string;
  momentDate: string;
  thoughtText: string;
  lessonLearned: string;
  tags: string[];
  createdAt: string;
}

export type SkillDomainId =
  | 'emotional_literacy'
  | 'stress_management'
  | 'personal_boundaries'
  | 'communication'
  | 'conflict_resolution'
  | 'autonomy'
  | 'financial_literacy'
  | 'daily_living'
  | 'study_skills'
  | 'work_skills'
  | 'planning'
  | 'decision_making'
  | 'time_management'
  | 'interpersonal';

export interface SkillProgressRecord {
  profileId: string;
  skillId: SkillDomainId;
  title: string;
  selfRating: 1 | 2 | 3 | 4 | 5;
  reflectionNote: string;
  completedExercises: string[];
  lastPracticedAt: string | null;
}

export interface WearConsents {
  profileId: string;
  sleep: boolean;
  activity: boolean;
  heartRate: boolean;
  recovery: boolean;
  sourceLabel: string;
  updatedAt: string;
}

export interface WearMetricEntry {
  id: string;
  profileId: string;
  date: string;
  sleepHours?: number;
  steps?: number;
  activeMinutes?: number;
  restingHeartRate?: number;
  recoveryNote?: string;
  source: 'manual_import' | 'json_import' | 'health_connect_sync';
  createdAt: string;
}

export interface RelationshipWorkspace {
  id: string;
  title: string;
  inviteCode?: string;
  inviteExpiresAt?: string;
  memberProfileIds: string[];
  memberNames: Record<string, string>;
  consents: Record<string, boolean>;
  repairPausedForSafety?: boolean;
  createdAt: string;
}

export type RelationshipCaseStatus =
  | 'draft'
  | 'preview'
  | 'awaiting_consent'
  | 'sent'
  | 'awaiting_response'
  | 'response_received'
  | 'joint_discussion'
  | 'agreed'
  | 'unresolved'
  | 'closed';

export interface RelationshipCase {
  id: string;
  relationshipId: string;
  authorProfileId: string;
  title: string;
  whatHappened: string;
  whatFelt: string;
  whatWorries: string;
  whatIsMissing: string;
  requestedChange: string;
  status: RelationshipCaseStatus;
  partnerResponse?: {
    responderProfileId: string;
    freeText: string;
    choiceSummary?: string;
    needsMoreTime?: boolean;
    declined?: boolean;
    updatedAt: string;
  } | null;
  aiSynthesis?: {
    viewDifferences: string[];
    sharedNeeds: string[];
    possibleMisunderstandings: string[];
    commonGround: string[];
    agreementOptions: string[];
  } | null;
  history: Array<{ at: string; actorProfileId: string; action: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface RelationshipMessage {
  id: string;
  relationshipId: string;
  senderProfileId: string;
  senderName: string;
  role: 'partner' | 'shared_ai';
  content: string;
  createdAt: string;
}

export type PerspectivesTopic =
  | 'work'
  | 'finances'
  | 'leisure'
  | 'family'
  | 'boundaries'
  | 'future'
  | 'chores'
  | 'emotional_support';

export interface TwoPerspectivesEntry {
  id: string;
  relationshipId: string;
  topic: PerspectivesTopic;
  notesByProfile: Record<string, string>;
  updatedAt: string;
}

export interface CoupleStoryItem {
  id: string;
  relationshipId: string;
  date: string;
  title: string;
  description: string;
  category: 'memory' | 'milestone' | 'trip' | 'agreement';
  createdAt: string;
}

export interface SharedCalendarGoalItem {
  id: string;
  relationshipId: string;
  kind: 'event' | 'goal' | 'agreement' | 'date';
  title: string;
  date: string;
  completed: boolean;
  createdAt: string;
}

export interface DailyConnectionEntry {
  id: string;
  relationshipId: string;
  date: string;
  prompt: string;
  answersByProfile: Record<string, string>;
  createdAt: string;
}

export interface CoupleAssessmentEntry {
  id: string;
  relationshipId: string;
  topic: string;
  prompt: string;
  responsesByProfile: Record<string, { answer: string; sharedByConsent: boolean }>;
  createdAt: string;
}

export type BridgeMode =
  | 'hard_to_say'
  | 'explain_self'
  | 'understand_partner'
  | 'emotion_translator'
  | 'what_hard_to_explain'
  | 'hear_each_other';

export interface BridgeShareItem {
  id: string;
  relationshipId: string;
  authorProfileId: string;
  mode: BridgeMode;
  privateDraftContext: string;
  approvedOutgoingText: string;
  partnerUnderstandingNote?: string;
  partnerReply?: string;
  consentConfirmed: boolean;
  status: 'draft_private' | 'sent_by_consent' | 'responded';
  createdAt: string;
  updatedAt: string;
}

export interface CareTimelineEntry {
  id: string;
  profileId: string;
  authorProfileId: string;
  authorRole: CareStaffRole;
  date: string;
  category: 'session' | 'support_plan' | 'skill' | 'milestone' | 'trusted_contact';
  title: string;
  note: string;
  createdAt: string;
}

export interface CareSupportPlan {
  profileId: string;
  goals: string[];
  trustedAdultNote: string;
  preferredSupportFormat: string;
  schoolOrDailySupports: string[];
  prepareForSpecialistNotes: string;
  updatedAt: string;
}

export type CareDelegationDataType =
  | 'timeline'
  | 'support_plan'
  | 'help_requests'
  | 'alerts'
  | 'internal_notes'
  | 'solo_summary'
  | 'export';

export interface CareDelegationRecord {
  id: string;
  wardProfileId: string;
  specialistAccountId: string;
  purpose: string;
  allowedDataTypes: CareDelegationDataType[];
  active: boolean;
  expiresAt: string;
  revokedAt?: string | null;
  createdByAccountId: string;
  createdAt: string;
}

export interface InternalClinicalNote {
  id: string;
  wardProfileId: string;
  authorAccountId: string;
  delegationId: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

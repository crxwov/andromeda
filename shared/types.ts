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
  setupTokenRequired?: boolean;
  setupTokenConfigured?: boolean;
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
  operationalState?:
    | 'NOT_CONFIGURED'
    | 'CONFIGURED'
    | 'CONNECTION_VERIFIED'
    | 'FUNCTIONAL'
    | 'DEGRADED'
    | 'RATE_LIMITED'
    | 'DISABLED';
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

// ===========================
// DEEP UNIVERSE, PERSONALITY CONSTELLATIONS, ANTINOMIES & INSIGHT CENTER
// ===========================
export type SoloDomain18Id =
  | 'deep_identity'
  | 'deep_mind'
  | 'deep_emotions'
  | 'deep_behavior'
  | 'deep_values'
  | 'deep_self'
  | 'deep_history'
  | 'deep_experiences'
  | 'deep_transitions'
  | 'deep_future'
  | 'deep_motivation'
  | 'deep_goals'
  | 'deep_relation_to_world'
  | 'deep_stress_coping'
  | 'deep_wellbeing'
  | 'deep_interests'
  | 'deep_skills_potential'
  | 'deep_personality_dynamics';

export interface SoloDomainMeta {
  id: SoloDomain18Id;
  label: string;
  galaxyKey: string;
  description: string;
  color: string;
}

export const SOLO_DOMAINS_18: SoloDomainMeta[] = [
  { id: 'deep_identity', label: 'DEEP IDENTITY', galaxyKey: 'gal_identity', description: 'Кто я, роли, идентичность и самоопределение', color: '#8ab4f8' },
  { id: 'deep_self', label: 'DEEP SELF', galaxyKey: 'gal_identity', description: 'Отношение к себе, самоощущение, внутренние границы', color: '#a0c4ff' },
  { id: 'deep_values', label: 'DEEP VALUES', galaxyKey: 'gal_identity', description: 'Ценности, убеждения и внутренние ориентиры', color: '#cbd5e1' },
  { id: 'deep_mind', label: 'DEEP MIND', galaxyKey: 'gal_psyche', description: 'Мышление, восприятие, интерпретации и модели внимания', color: '#7dd3fc' },
  { id: 'deep_emotions', label: 'DEEP EMOTIONS', galaxyKey: 'gal_psyche', description: 'Эмоциональные состояния, тонкие переживания и регуляция', color: '#93c5fd' },
  { id: 'deep_behavior', label: 'DEEP BEHAVIOR', galaxyKey: 'gal_psyche', description: 'Поведенческие стратегии, привычки и реакции', color: '#60a5fa' },
  { id: 'deep_history', label: 'DEEP HISTORY', galaxyKey: 'gal_time', description: 'Жизненная история, этапы и корни опыта', color: '#c4b5fd' },
  { id: 'deep_experiences', label: 'DEEP EXPERIENCES', galaxyKey: 'gal_time', description: 'Значимые переживания, события и воспоминания', color: '#a5b4fc' },
  { id: 'deep_transitions', label: 'DEEP TRANSITIONS', galaxyKey: 'gal_time', description: 'Переходы, перемены и переосмысление периодов', color: '#818cf8' },
  { id: 'deep_future', label: 'DEEP FUTURE', galaxyKey: 'gal_direction', description: 'Образы будущего, ожидания и альтернативные сценарии', color: '#67e8f9' },
  { id: 'deep_motivation', label: 'DEEP MOTIVATION', galaxyKey: 'gal_direction', description: 'Источники побуждения, интереса и смысла', color: '#38bdf8' },
  { id: 'deep_goals', label: 'DEEP GOALS', galaxyKey: 'gal_direction', description: 'Намерения, приоритеты и шаги изменений', color: '#5eead4' },
  { id: 'deep_relation_to_world', label: 'DEEP RELATION TO WORLD', galaxyKey: 'gal_world', description: 'Взаимодействие с людьми, средой и обществом', color: '#94a3b8' },
  { id: 'deep_stress_coping', label: 'DEEP STRESS & COPING', galaxyKey: 'gal_world', description: 'Нагрузка, триггеры и способы совладания', color: '#fbbf24' },
  { id: 'deep_wellbeing', label: 'DEEP WELLBEING', galaxyKey: 'gal_world', description: 'Сон, энергия, телесный ресурс и восстановление', color: '#6ee7b7' },
  { id: 'deep_interests', label: 'DEEP INTERESTS', galaxyKey: 'gal_dynamics', description: 'Увлечения, любопытство и живые занятия', color: '#bae6fd' },
  { id: 'deep_skills_potential', label: 'DEEP SKILLS & POTENTIAL', galaxyKey: 'gal_dynamics', description: 'Навыки, сильные стороны и зоны роста', color: '#99f6e4' },
  { id: 'deep_personality_dynamics', label: 'DEEP PERSONALITY DYNAMICS', galaxyKey: 'gal_dynamics', description: 'Продольная динамика личности во времени и контекстах', color: '#e2e8f0' },
];

export type PersonalityLayerId =
  | 'core_identity'
  | 'contextual_self'
  | 'emotional_states'
  | 'hidden_public_self'
  | 'inner_conflicts'
  | 'compensation_patterns'
  | 'growth_potential'
  | 'stuckness_repetition'
  | 'personal_trajectory';

export interface PersonalityLayerMeta {
  id: PersonalityLayerId;
  order: number;
  label: string;
  ruLabel: string;
  description: string;
  color: string;
}

export const PERSONALITY_LAYERS_9: PersonalityLayerMeta[] = [
  { id: 'core_identity', order: 1, label: 'CORE IDENTITY', ruLabel: 'Ядро идентичности', description: 'Устойчивые опоры самоопределения, которые сохраняются в разных периодах.', color: '#b8d4ff' },
  { id: 'contextual_self', order: 2, label: 'CONTEXTUAL SELF', ruLabel: 'Контекстное Я', description: 'Как человек по-разному проявляется дома, в работе, в близости и в одиночестве.', color: '#7dd3fc' },
  { id: 'emotional_states', order: 3, label: 'EMOTIONAL STATES', ruLabel: 'Эмоциональные состояния', description: 'Подвижные фоновые состояния, триггеры и способы восстановления.', color: '#60a5fa' },
  { id: 'hidden_public_self', order: 4, label: 'HIDDEN & PUBLIC SELF', ruLabel: 'Скрытое и проявленное Я', description: 'Разница между внутренними переживаниями и тем, что видно окружающим.', color: '#a5b4fc' },
  { id: 'inner_conflicts', order: 5, label: 'INNER CONFLICTS', ruLabel: 'Внутренние конфликты', description: 'Зоны естественного напряжения между разными потребностями и ценностями.', color: '#c4b5fd' },
  { id: 'compensation_patterns', order: 6, label: 'COMPENSATION PATTERNS', ruLabel: 'Стратегии компенсации', description: 'Способы справляться с тревогой, усталостью, неопределённостью и давлением.', color: '#fbbf24' },
  { id: 'growth_potential', order: 7, label: 'GROWTH & POTENTIAL', ruLabel: 'Рост и потенциал', description: 'Развивающиеся стороны, новые интересы и зоны эксперимента.', color: '#6ee7b7' },
  { id: 'stuckness_repetition', order: 8, label: 'STUCKNESS & REPETITION', ruLabel: 'Повторения и застревания', description: 'Повторяющиеся циклы, в которых человек снова оказывается в похожих обстоятельствах.', color: '#fca5a5' },
  { id: 'personal_trajectory', order: 9, label: 'PERSONAL TRAJECTORY', ruLabel: 'Личная траектория', description: 'Направление изменений, переходов и переосмысления во времени.', color: '#e2e8f0' },
];

export type UniverseNodeKind =
  | 'galaxy'
  | 'system'
  | 'constellation'
  | 'star'
  | 'branch'
  | 'folder'
  | 'subfolder'
  | 'object'
  | 'event'
  | 'experience';

export type UniverseStarType =
  | 'identity'
  | 'emotion'
  | 'experience'
  | 'memory'
  | 'event'
  | 'value'
  | 'behavior'
  | 'goal'
  | 'hypothesis'
  | 'observation'
  | 'antinomy'
  | 'relationship'
  | 'development'
  | 'resource'
  | 'personal_note';

export const UNIVERSE_STAR_TYPES_15: Array<{ id: UniverseStarType; label: string; color: string; glow: number }> = [
  { id: 'identity', label: 'Identity Star', color: '#cfe0ff', glow: 0.9 },
  { id: 'emotion', label: 'Emotion Star', color: '#60a5fa', glow: 0.85 },
  { id: 'experience', label: 'Experience Star', color: '#a5b4fc', glow: 0.78 },
  { id: 'memory', label: 'Memory Star', color: '#c4b5fd', glow: 0.72 },
  { id: 'event', label: 'Event Star', color: '#7dd3fc', glow: 0.75 },
  { id: 'value', label: 'Value Star', color: '#f1f5f9', glow: 0.92 },
  { id: 'behavior', label: 'Behavior Star', color: '#38bdf8', glow: 0.68 },
  { id: 'goal', label: 'Goal Star', color: '#5eead4', glow: 0.88 },
  { id: 'hypothesis', label: 'Hypothesis Star', color: '#cbd5e1', glow: 0.62 },
  { id: 'observation', label: 'Observation Star', color: '#94a3b8', glow: 0.6 },
  { id: 'antinomy', label: 'Antinomy Star', color: '#d8b4fe', glow: 0.95 },
  { id: 'relationship', label: 'Relationship Star', color: '#fda4af', glow: 0.8 },
  { id: 'development', label: 'Development Star', color: '#6ee7b7', glow: 0.84 },
  { id: 'resource', label: 'Resource Star', color: '#fcd34d', glow: 0.86 },
  { id: 'personal_note', label: 'Personal Note Star', color: '#e2e8f0', glow: 0.58 },
];

export type UniverseRelationKind =
  | 'belongs_to'
  | 'resonates'
  | 'influences'
  | 'supports'
  | 'contrasts'
  | 'antinomy_pair'
  | 'temporal_next'
  | 'evidence_for'
  | 'branch_of'
  | 'cross_context';

export type UniverseVerificationStatus =
  | 'reported'
  | 'confirmed'
  | 'inferred'
  | 'hypothesized'
  | 'unknown'
  | 'disputed';

export type UniversePrivacyScope = 'private' | 'bridge_candidate' | 'duo_shared_ref';

export type UniverseSourceKind =
  | 'manual'
  | 'dialogue'
  | 'life_event'
  | 'goal'
  | 'fear'
  | 'habit'
  | 'checkin'
  | 'report'
  | 'ai_proposed'
  | 'mind_node'
  | 'memory_capsule';

export interface UniverseNodeHistoryEntry {
  at: string;
  action: string;
  note?: string;
}

export interface UniverseNode {
  id: string;
  profileId: string;
  nodeKind: UniverseNodeKind;
  starType?: UniverseStarType | null;
  domainId?: SoloDomain18Id | null;
  personalityLayer?: PersonalityLayerId | null;
  parentId?: string | null;
  posX: number;
  posY: number;
  posZ: number;
  visualSize: number;
  visualBrightness: number;
  visualColor: string;
  visualGlow: number;
  orbitSpeed: number;
  privacyScope: UniversePrivacyScope;
  sourceKind: UniverseSourceKind;
  sourceRefId?: string | null;
  verificationStatus: UniverseVerificationStatus;
  archived: boolean;
  version: number;
  title: string;
  description: string;
  notes: string;
  tags: string[];
  evidenceBasis: string;
  confidence: 'low' | 'moderate' | 'user_confirmed' | 'unspecified';
  validUntil?: string | null;
  isPrivateFolder?: boolean;
  history: UniverseNodeHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface UniverseEdge {
  id: string;
  profileId: string;
  sourceId: string;
  targetId: string;
  relationKind: UniverseRelationKind;
  weight: number;
  label: string;
  verificationStatus: UniverseVerificationStatus;
  sourceKind: UniverseSourceKind;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type AntinomyType = 'internal' | 'contextual' | 'temporal' | 'value' | 'behavioral';
export type AntinomyStatus = 'exploring' | 'accepted_tension' | 'shifting' | 'archived';

export interface AntinomyTimelinePoint {
  at: string;
  state: string;
  note: string;
}

export interface UniverseAntinomy {
  id: string;
  profileId: string;
  antinomyType: AntinomyType;
  poleANodeId?: string | null;
  poleBNodeId?: string | null;
  status: AntinomyStatus;
  archived: boolean;
  title: string;
  poleALabel: string;
  poleBLabel: string;
  summary: string;
  contexts: string[];
  evidence: string[];
  counterevidence: string[];
  alternativeExplanations: string[];
  timeline: AntinomyTimelinePoint[];
  verificationStatus: UniverseVerificationStatus;
  confidence: 'low' | 'moderate' | 'user_confirmed' | 'unspecified';
  validUntil?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type UniverseProposalKind = 'star' | 'edge' | 'antinomy' | 'hypothesis' | 'personality_observation';

export interface UniverseProposal {
  id: string;
  profileId: string;
  proposalKind: UniverseProposalKind;
  status: 'pending' | 'accepted' | 'rejected' | 'disputed';
  consentEpoch: number;
  title: string;
  description: string;
  supportingEvidence: string[];
  counterevidence: string[];
  alternativeExplanations: string[];
  confidence: 'low' | 'moderate' | 'unspecified';
  provenance: string;
  validUntil?: string | null;
  starType?: UniverseStarType;
  domainId?: SoloDomain18Id;
  personalityLayer?: PersonalityLayerId;
  antinomyType?: AntinomyType;
  poleALabel?: string;
  poleBLabel?: string;
  sourceNodeId?: string;
  targetNodeId?: string;
  relationKind?: UniverseRelationKind;
  createdAt: string;
  updatedAt: string;
}

export type VisualQualityMode = 'cinematic' | 'balanced' | 'low_power';

export interface UniversePreferences {
  profileId: string;
  visualQuality: VisualQualityMode;
  immersiveMode: boolean;
  motionPaused: boolean;
  starDensity: number;
  nebulaIntensity: number;
  accessibleListMode: boolean;
  updatedAt: string;
}

export interface InsightMetricMeta {
  key: string;
  label: string;
  value: string | number;
  definition: string;
  source: string;
  period: string;
  limitations: string;
  verificationMethod: string;
  disputable: true;
}

export interface SoloInsightCenterData {
  periodDays: number;
  generatedAt: string;
  consentEpoch: number;
  overview: {
    metrics: InsightMetricMeta[];
    summary: string;
  };
  emotionalDynamics: {
    series: Array<{ date: string; moodLevel: number; stressLevel: number; sleepQuality: number; energyLevel: number; anxietyPresent: boolean }>;
    metrics: InsightMetricMeta[];
  };
  personalityEvolution: {
    layers: Array<{ layerId: PersonalityLayerId; label: string; ruLabel: string; nodeCount: number; confirmedCount: number; hypothesizedCount: number }>;
    recentChanges: Array<{ id: string; title: string; layer?: string | null; updatedAt: string; status: UniverseVerificationStatus }>;
  };
  patterns: Array<{ id: string; title: string; evidence: string; note: string; confidence: string }>;
  antinomies: {
    total: number;
    byType: Record<AntinomyType, number>;
    items: UniverseAntinomy[];
  };
  lifeTimeline: Array<{ id: string; date: string; title: string; category: string; source: string }>;
  goalsAndChanges: {
    activeCount: number;
    completedCount: number;
    items: Array<{ id: string; title: string; status: string; completedSteps: number; totalSteps: number }>;
  };
  resourcesAndRecovery: {
    resourceStars: Array<{ id: string; title: string; domainId?: string | null }>;
    helpfulActions: string[];
  };
  evidenceAndHypotheses: {
    confirmedCount: number;
    reportedCount: number;
    hypothesizedCount: number;
    disputedCount: number;
    pendingProposals: number;
    recentHypotheses: Array<{ id: string; title: string; status: string; evidenceBasis: string; validUntil?: string | null }>;
  };
  universeActivity: {
    totalNodes: number;
    totalEdges: number;
    byKind: Record<string, number>;
    archivedCount: number;
  };
  historyOfChanges: Array<{ at: string; action: string; detail: string }>;
}

export interface DuoInsightCenterData {
  relationshipId: string;
  periodDays: number;
  generatedAt: string;
  restrictedForSafety: boolean;
  overview: { metrics: InsightMetricMeta[]; notice: string };
  emotionalCloseness: { sharedEntriesCount: number; notes: string[] };
  communication: { messageCount: number; bridgeSentCount: number; activeTopicHints: string[] };
  trust: { sharedNotice: string; consentedPerspectiveCount: number };
  boundaries: { sharedAssessmentsCount: number; note: string };
  reciprocity: { note: string };
  care: { sharedSpaceItemsCount: number; upcomingSharedTitles: string[] };
  conflictDynamics: { visibleCasesCount: number; closedCount: number; discussionCount: number; note: string };
  agreements: { items: Array<{ id: string; title: string; completed: boolean }> };
  sharedFuture: { unlockedByMutualConsent: boolean; note: string };
  timeline: Array<{ id: string; date: string; title: string; kind: string }>;
  development: { storiesCount: number; note: string };
}

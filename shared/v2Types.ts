// Shared typed contracts for DEEP PROFILE 2.0 modules

export const DIGITAL_TWIN_MODELS_17 = [
  'identity',
  'cognitive',
  'emotional',
  'behavioral',
  'values',
  'motivation',
  'needs',
  'goals',
  'relationship',
  'experience',
  'personal_history',
  'development',
  'strengths_resources',
  'stress_coping',
  'interests',
  'future_orientation',
  'contextual_state',
] as const;
export type DigitalTwinModelKey = (typeof DIGITAL_TWIN_MODELS_17)[number];

export const DT_STATE_CLASSES = [
  'stable',
  'temporary_state',
  'contextual_reaction',
  'long_term_pattern',
  'emerging_tendency',
  'outdated_assumption',
  'hypothesis',
] as const;
export type DtStateClass = (typeof DT_STATE_CLASSES)[number];

export const DT_VERIFICATION_STATUSES = [
  'USER_REPORTED',
  'DIRECT_OBSERVATION',
  'AI_INTERPRETATION',
  'HYPOTHESIS',
  'USER_CONFIRMED',
  'PROFESSIONALLY_VERIFIED',
] as const;
export type DtVerificationStatus = (typeof DT_VERIFICATION_STATUSES)[number];

export const DREAM_STAGES_11 = [
  'DREAM',
  'CLARIFICATION',
  'MEANING',
  'VISION',
  'REQUIREMENTS',
  'RESOURCES',
  'OBSTACLES',
  'MILESTONES',
  'ACTIONS',
  'REFLECTION',
  'EVOLUTION',
] as const;
export type DreamStage = (typeof DREAM_STAGES_11)[number];

export const MEMORY_CATEGORIES_12 = [
  'identity',
  'preference',
  'episodic',
  'semantic',
  'emotional_context',
  'behavioral_pattern',
  'goal',
  'relationship',
  'development',
  'project',
  'temporal',
  'procedural',
] as const;
export type MemoryCategory12 = (typeof MEMORY_CATEGORIES_12)[number];

export const LIFE_SIM_DOMAINS_10 = [
  'personal_development',
  'work_education',
  'relationships',
  'social_environment',
  'creative_life',
  'health_wellbeing',
  'resources',
  'living_environment',
  'personal_projects',
  'future_plans',
] as const;
export type LifeSimDomain10 = (typeof LIFE_SIM_DOMAINS_10)[number];

export const AGENT_PERMISSION_LEVELS = [
  { level: 0, code: 'OBSERVE', label: 'Только чтение разрешённых данных' },
  { level: 1, code: 'SUGGEST', label: 'Подготовка рекомендаций' },
  { level: 2, code: 'DRAFT', label: 'Создание черновиков без выполнения' },
  { level: 3, code: 'REQUEST_APPROVAL', label: 'Запрос явного подтверждения' },
  { level: 4, code: 'EXECUTE_APPROVED', label: 'Выполнение только одобренного действия' },
  { level: 5, code: 'RECURRING_AUTHORIZED', label: 'Узко ограниченное регулярное действие' },
] as const;

export const ADAPTIVE_UI_PRESETS = [
  'calm_minimal',
  'analytical',
  'creative',
  'focused',
  'relationship',
  'memory',
] as const;
export type AdaptiveUiPreset = (typeof ADAPTIVE_UI_PRESETS)[number];

export interface V2EvidenceBlock {
  supportingEvidence: string[];
  contradictingEvidence: string[];
  alternativeExplanations: string[];
  confidenceLevel: 'low' | 'moderate' | 'high' | 'unspecified';
  provenance: string;
  timeRange: string;
  reviewCondition: string;
}

export interface DigitalTwinDimensionRecord extends V2EvidenceBlock {
  id: string;
  profileId: string;
  modelKey: DigitalTwinModelKey;
  title: string;
  summary: string;
  stateClass: DtStateClass;
  verificationStatus: DtVerificationStatus;
  isHidden: boolean;
  version: number;
  reviewAfter: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface V2ScenarioRecord {
  id: string;
  profileId: string;
  kind: 'what_if' | 'multiverse_branch';
  parentScenarioId: string | null;
  title: string;
  status: 'active' | 'revisited' | 'archived';
  linkedGoalId: string | null;
  version: number;
  initialConditions: string;
  assumptions: string[];
  variables: string[];
  developments: string[];
  benefits: string[];
  risks: string[];
  uncertainties: string[];
  requiredResources: string[];
  obstacles: string[];
  reversibleSteps: string[];
  irreversibleSteps: string[];
  earlyIndicators: string[];
  alternativePaths: string[];
  milestones: string[];
  values: string[];
  constraints: string[];
  actualOutcomeReview: {
    revisitedAt: string;
    whatMatched: string;
    whatDiffered: string;
    incompleteAssumptions: string;
  } | null;
  createdAt: string;
  updatedAt: string;
}

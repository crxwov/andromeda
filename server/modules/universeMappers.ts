import type express from 'express';
import type {
  AntinomyStatus,
  AntinomyType,
  PersonalityLayerId,
  SoloDomain18Id,
  UniverseAntinomy,
  UniverseEdge,
  UniverseNode,
  UniverseNodeKind,
  UniversePreferences,
  UniversePrivacyScope,
  UniverseProposal,
  UniverseProposalKind,
  UniverseRelationKind,
  UniverseSourceKind,
  UniverseStarType,
  UniverseVerificationStatus,
  VisualQualityMode,
} from '../../shared/types';
import { decryptSensitive } from '../crypto';
import { db } from '../db';

export const DEFAULT_GALAXIES: Array<{
  idSuffix: string;
  title: string;
  description: string;
  color: string;
  x: number;
  y: number;
  domains: SoloDomain18Id[];
}> = [
  { idSuffix: 'gal_identity', title: 'Идентичность и Ценности', description: 'DEEP IDENTITY · DEEP SELF · DEEP VALUES', color: '#8ab4f8', x: 0, y: -320, domains: ['deep_identity', 'deep_self', 'deep_values'] },
  { idSuffix: 'gal_psyche', title: 'Мышление, Эмоции и Поведение', description: 'DEEP MIND · DEEP EMOTIONS · DEEP BEHAVIOR', color: '#60a5fa', x: 380, y: -110, domains: ['deep_mind', 'deep_emotions', 'deep_behavior'] },
  { idSuffix: 'gal_time', title: 'Время, История и Переходы', description: 'DEEP HISTORY · DEEP EXPERIENCES · DEEP TRANSITIONS', color: '#a5b4fc', x: 260, y: 310, domains: ['deep_history', 'deep_experiences', 'deep_transitions'] },
  { idSuffix: 'gal_direction', title: 'Будущее, Мотивация и Цели', description: 'DEEP FUTURE · DEEP MOTIVATION · DEEP GOALS', color: '#5eead4', x: -260, y: 310, domains: ['deep_future', 'deep_motivation', 'deep_goals'] },
  { idSuffix: 'gal_world', title: 'Мир, Стресс и Благополучие', description: 'DEEP RELATION TO WORLD · STRESS & COPING · WELLBEING', color: '#fbbf24', x: -380, y: -110, domains: ['deep_relation_to_world', 'deep_stress_coping', 'deep_wellbeing'] },
  { idSuffix: 'gal_dynamics', title: 'Интересы, Потенциал и Динамика', description: 'DEEP INTERESTS · SKILLS & POTENTIAL · PERSONALITY DYNAMICS', color: '#cbd5e1', x: 0, y: 0, domains: ['deep_interests', 'deep_skills_potential', 'deep_personality_dynamics'] },
];

export function requirePersonalUniverse(mode: string, res: express.Response): boolean {
  if (mode !== 'personal') {
    res.status(403).json({
      code: 'CARE_MODE_ISOLATED',
      message: 'DEEP UNIVERSE принадлежит личному пространству DEEP SOLO и изолирован от CARE MODE.',
    });
    return false;
  }
  return true;
}

export function makeNodeId(profileId: string, suffix: string): string {
  return `un_${profileId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 18)}_${suffix}`;
}

export interface StoredNodePayload {
  title: string;
  description: string;
  notes: string;
  tags: string[];
  evidenceBasis: string;
  confidence: 'low' | 'moderate' | 'user_confirmed' | 'unspecified';
  validUntil?: string | null;
  isPrivateFolder?: boolean;
  history: Array<{ at: string; action: string; note?: string }>;
}

export function mapNodeRow(r: Record<string, unknown>): UniverseNode {
  let payload: StoredNodePayload = {
    title: 'Без названия',
    description: '',
    notes: '',
    tags: [],
    evidenceBasis: '',
    confidence: 'unspecified',
    history: [],
  };
  const dec = decryptSensitive(String(r.payload_enc || ''));
  if (dec) {
    try {
      payload = { ...payload, ...(JSON.parse(dec) as Partial<StoredNodePayload>) };
    } catch {
      // Leave defaults
    }
  }
  return {
    id: String(r.id),
    profileId: String(r.profile_id),
    nodeKind: String(r.node_kind) as UniverseNodeKind,
    starType: r.star_type ? (String(r.star_type) as UniverseStarType) : null,
    domainId: r.domain_id ? (String(r.domain_id) as SoloDomain18Id) : null,
    personalityLayer: r.personality_layer ? (String(r.personality_layer) as PersonalityLayerId) : null,
    parentId: r.parent_id ? String(r.parent_id) : null,
    posX: Number(r.pos_x || 0),
    posY: Number(r.pos_y || 0),
    posZ: Number(r.pos_z || 0),
    visualSize: Number(r.visual_size || 1),
    visualBrightness: Number(r.visual_brightness || 0.85),
    visualColor: String(r.visual_color || '#7db1ff'),
    visualGlow: Number(r.visual_glow || 0.7),
    orbitSpeed: Number(r.orbit_speed || 0.15),
    privacyScope: String(r.privacy_scope || 'private') as UniversePrivacyScope,
    sourceKind: String(r.source_kind || 'manual') as UniverseSourceKind,
    sourceRefId: r.source_ref_id ? String(r.source_ref_id) : null,
    verificationStatus: String(r.verification_status || 'reported') as UniverseVerificationStatus,
    archived: Boolean(r.archived),
    version: Number(r.version || 1),
    title: payload.title,
    description: payload.description,
    notes: payload.notes,
    tags: Array.isArray(payload.tags) ? payload.tags : [],
    evidenceBasis: payload.evidenceBasis || '',
    confidence: payload.confidence || 'unspecified',
    validUntil: payload.validUntil ?? null,
    isPrivateFolder: Boolean(payload.isPrivateFolder),
    history: Array.isArray(payload.history) ? payload.history : [],
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapEdgeRow(r: Record<string, unknown>): UniverseEdge {
  const labelDec = r.label_enc ? decryptSensitive(String(r.label_enc)) : '';
  return {
    id: String(r.id),
    profileId: String(r.profile_id),
    sourceId: String(r.source_id),
    targetId: String(r.target_id),
    relationKind: String(r.relation_kind) as UniverseRelationKind,
    weight: Number(r.weight || 1),
    label: labelDec || '',
    verificationStatus: String(r.verification_status || 'reported') as UniverseVerificationStatus,
    sourceKind: String(r.source_kind || 'manual') as UniverseSourceKind,
    archived: Boolean(r.archived),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapAntinomyRow(r: Record<string, unknown>): UniverseAntinomy {
  const dec = decryptSensitive(String(r.payload_enc || '')) || '{}';
  const payload = JSON.parse(dec) as Partial<UniverseAntinomy>;
  return {
    id: String(r.id),
    profileId: String(r.profile_id),
    antinomyType: String(r.antinomy_type) as AntinomyType,
    poleANodeId: r.pole_a_node_id ? String(r.pole_a_node_id) : null,
    poleBNodeId: r.pole_b_node_id ? String(r.pole_b_node_id) : null,
    status: String(r.status || 'exploring') as AntinomyStatus,
    archived: Boolean(r.archived),
    title: payload.title || 'Внутренняя антиномия',
    poleALabel: payload.poleALabel || 'Полюс A',
    poleBLabel: payload.poleBLabel || 'Полюс B',
    summary: payload.summary || '',
    contexts: Array.isArray(payload.contexts) ? payload.contexts : [],
    evidence: Array.isArray(payload.evidence) ? payload.evidence : [],
    counterevidence: Array.isArray(payload.counterevidence) ? payload.counterevidence : [],
    alternativeExplanations: Array.isArray(payload.alternativeExplanations) ? payload.alternativeExplanations : [],
    timeline: Array.isArray(payload.timeline) ? payload.timeline : [],
    verificationStatus: (payload.verificationStatus || 'reported') as UniverseVerificationStatus,
    confidence: payload.confidence || 'unspecified',
    validUntil: payload.validUntil ?? null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapProposalRow(r: Record<string, unknown>): UniverseProposal {
  const dec = decryptSensitive(String(r.payload_enc || '')) || '{}';
  const payload = JSON.parse(dec) as Partial<UniverseProposal>;
  return {
    id: String(r.id),
    profileId: String(r.profile_id),
    proposalKind: String(r.proposal_kind) as UniverseProposalKind,
    status: String(r.status || 'pending') as UniverseProposal['status'],
    consentEpoch: Number(r.consent_epoch || 1),
    title: payload.title || 'Предложение AI Core',
    description: payload.description || '',
    supportingEvidence: Array.isArray(payload.supportingEvidence) ? payload.supportingEvidence : [],
    counterevidence: Array.isArray(payload.counterevidence) ? payload.counterevidence : [],
    alternativeExplanations: Array.isArray(payload.alternativeExplanations) ? payload.alternativeExplanations : [],
    confidence: payload.confidence || 'low',
    provenance: payload.provenance || 'AI Core',
    validUntil: payload.validUntil ?? null,
    starType: payload.starType,
    domainId: payload.domainId,
    personalityLayer: payload.personalityLayer,
    antinomyType: payload.antinomyType,
    poleALabel: payload.poleALabel,
    poleBLabel: payload.poleBLabel,
    sourceNodeId: payload.sourceNodeId,
    targetNodeId: payload.targetNodeId,
    relationKind: payload.relationKind,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function loadPreferences(profileId: string): UniversePreferences {
  const row = db.prepare('SELECT * FROM universe_preferences WHERE profile_id = ?').get(profileId) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    return {
      profileId,
      visualQuality: 'cinematic',
      immersiveMode: false,
      motionPaused: false,
      starDensity: 1,
      nebulaIntensity: 0.85,
      accessibleListMode: false,
      updatedAt: '',
    };
  }
  return {
    profileId,
    visualQuality: String(row.visual_quality || 'cinematic') as VisualQualityMode,
    immersiveMode: Boolean(row.immersive_mode),
    motionPaused: Boolean(row.motion_paused),
    starDensity: Number(row.star_density ?? 1),
    nebulaIntensity: Number(row.nebula_intensity ?? 0.85),
    accessibleListMode: Boolean(row.accessible_list_mode),
    updatedAt: String(row.updated_at),
  };
}

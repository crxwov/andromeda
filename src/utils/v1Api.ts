import { apiRequest, buildApiUrl, getApiAuthToken, getApiProfileId } from './api';

export function makeIdempotencyKey(prefix = 'dp'): string {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}

export async function v1Request<T>(
  path: string,
  options: RequestInit & { idempotencyKey?: string } = {}
): Promise<T> {
  const { idempotencyKey, headers: rawHeaders, ...rest } = options;
  const headers = new Headers(rawHeaders || {});
  if (idempotencyKey) {
    headers.set('Idempotency-Key', idempotencyKey);
  }
  const normalized = path.startsWith('/v1') ? path : `/v1${path.startsWith('/') ? path : `/${path}`}`;
  return apiRequest<T>(normalized, { ...rest, headers });
}

export async function v1FetchAuthBlobUrl(path: string): Promise<string | null> {
  const normalized = path.startsWith('/v1') ? path : `/v1${path.startsWith('/') ? path : `/${path}`}`;
  const headers = new Headers();
  headers.set('x-profile-id', getApiProfileId());
  const tok = getApiAuthToken();
  if (tok) headers.set('x-auth-token', tok);
  try {
    const res = await fetch(buildApiUrl(normalized), { headers });
    if (!res.ok) return null;
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export type CanonicalAiTask =
  | 'suggest_star'
  | 'reflect'
  | 'clarify'
  | 'compose'
  | 'soften'
  | 'questions'
  | 'reply';

export interface V1Pair {
  id: string;
  participant_a_id: string;
  participant_b_id: string;
  relationship_type: 'romance' | 'friendship';
  status: string;
  version: number;
  created_at: string;
}

export interface V1Thread {
  id: string;
  pair_id: string;
  title: string;
  status: string;
  version: number;
  confirm_a_profile_id: string | null;
  confirm_b_profile_id: string | null;
  archived_for_me?: boolean;
  happened_at: string | null;
  happened_at_precision: string;
  created_at: string;
  updated_at: string;
}

export interface V1ThreadMessage {
  id: string;
  thread_id: string;
  sender_profile_id: string;
  text: string;
  questions: Array<{ id: string; text: string; order: number }>;
  answers: Array<{ question_id: string; text: string }>;
  created_at: string;
}

export interface V1Meetup {
  id: string;
  pair_id: string;
  proposed_utc: string | null;
  source_timezone: string;
  location: string;
  comment: string;
  status: string;
  version: number;
}

export interface V1Moment {
  id: string;
  pair_id: string;
  author_profile_id: string;
  has_media: boolean;
  media_mime: string | null;
  media_sha256: string | null;
  exif_stripped_segments?: number;
  created_at: string;
}

export interface V1AiAssistResponse {
  request_id: string;
  status: 'draft' | 'needs_details' | 'refusal';
  reflection: string;
  questions: string[];
  draft_text: string;
  suggestion: {
    domain_hint?: string;
    star_type?: string;
    needs_user_confirmation: true;
  } | null;
  uncertainties: string[];
  safety_flags: string[];
  auto_executed: false;
}

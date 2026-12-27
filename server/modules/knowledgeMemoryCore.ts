import crypto from 'node:crypto';
import express from 'express';
import { MEMORY_CATEGORIES_12, type MemoryCategory12 } from '../../shared/v2Types';
import { getAiProviderRegistry } from '../aiClient';
import { runCanonicalAiAssist } from '../aiOrchestrator';
import { decryptSensitive, encryptSensitive } from '../crypto';
import { db, listGoals, logAudit } from '../db';
import { sendError } from '../middleware';
import { resolveConsentGranted, sanitizeUntrustedData, validateMediaBinarySignature } from '../security/core';
import { stripImageMetadata } from '../security/mediaMetadata';
import { decJson, encJson, requireSoloProfile, sha256Hex, strArr, strVal, v2Id } from './v2Helpers';

const MAX_MEM_IMAGE_BYTES = 10 * 1024 * 1024;
const SUPPORTED_MEM_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const SUPPORTED_MEM_DOC_AUDIO_MIMES = new Set([
  'application/pdf',
  'text/plain',
  'audio/mpeg',
  'audio/wav',
  'audio/webm',
]);

function verifyDocOrAudioSignature(buf: Buffer, mime: string): boolean {
  if (mime === 'application/pdf') return buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
  if (mime === 'text/plain') return !buf.includes(0); // disallow raw binary NUL bytes
  if (mime === 'audio/mpeg') {
    return buf.length >= 3 && (buf.subarray(0, 3).toString('ascii') === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0));
  }
  if (mime === 'audio/wav') {
    return buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WAVE';
  }
  if (mime === 'audio/webm') {
    return buf.length >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  }
  return false;
}

export const knowledgeRouter = express.Router();
export const memoryV2Router = express.Router();
export const intelligenceCoreRouter = express.Router();

const CONTENT_TYPES = ['text', 'image', 'audio', 'video', 'document', 'voice_note', 'creative'] as const;
const CONTEXT_SCOPES = [
  'current',
  'task',
  'personal',
  'longitudinal',
  'relationship',
  'professional',
  'historical',
  'hypothetical',
] as const;

interface MemPayload {
  title: string;
  body: string;
  tags: string[];
  context: string;
  provenanceDetail: string;
  storageLocation: string;
  relatedNodeIds: string[];
  mediaFilename?: string;
}

function mapMemory(row: Record<string, unknown>) {
  const p = decJson<MemPayload>(row.payload_enc, {
    title: '',
    body: '',
    tags: [],
    context: '',
    provenanceDetail: '',
    storageLocation: 'local_sqlite_encrypted',
    relatedNodeIds: [],
  });
  return {
    id: String(row.id),
    profileId: String(row.profile_id),
    memoryCategory: String(row.memory_category) as MemoryCategory12,
    contentType: String(row.content_type),
    privacyLevel: String(row.privacy_level),
    provenanceKind: String(row.provenance_kind),
    confidenceLevel: String(row.confidence_level),
    retentionState: String(row.retention_state),
    aiProcessingConsent: Boolean(row.ai_processing_consent),
    version: Number(row.version || 1),
    validUntil: row.valid_until ? String(row.valid_until) : null,
    deletedAt: row.deleted_at ? String(row.deleted_at) : null,
    ...p,
    revisions: decJson<Array<{ at: string; version: number; note: string }>>(row.revision_history_enc, []),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

// ---------- DEEP MEMORY 2.0 & MULTIMODAL MEMORY ----------
memoryV2Router.get('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const category = strVal(req.query.category, 60);
    const q = strVal(req.query.q, 120).toLowerCase();
    const includeDeleted = req.query.includeDeleted === 'true';
    const rows = db
      .prepare('SELECT * FROM v2_memory_items WHERE profile_id = ? ORDER BY updated_at DESC')
      .all(profile.id) as Array<Record<string, unknown>>;
    const items = rows
      .map(mapMemory)
      .filter((m) => includeDeleted || !m.deletedAt)
      .filter((m) => !category || m.memoryCategory === category)
      .filter((m) => !q || `${m.title} ${m.body} ${m.tags.join(' ')} ${m.context}`.toLowerCase().includes(q));
    res.json({ categories: MEMORY_CATEGORIES_12, contentTypes: CONTENT_TYPES, items });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки памяти DEEP MEMORY 2.0.');
  }
});

memoryV2Router.post('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const b = req.body || {};
    const category = MEMORY_CATEGORIES_12.includes(b.memoryCategory) ? b.memoryCategory : 'episodic';
    const contentType = CONTENT_TYPES.includes(b.contentType) ? b.contentType : 'text';
    const title = strVal(b.title, 200);
    if (!title) {
      res.status(400).json({ code: 'TITLE_REQUIRED', message: 'Укажите название элемента памяти.' });
      return;
    }
    const id = v2Id('mem');
    const now = new Date().toISOString();
    const payload: MemPayload = {
      title,
      body: strVal(b.body, 8000),
      tags: strArr(b.tags, 20, 60),
      context: strVal(b.context, 400),
      provenanceDetail: strVal(b.provenanceDetail, 300) || 'user_entered',
      storageLocation: 'local_sqlite_encrypted',
      relatedNodeIds: strArr(b.relatedNodeIds, 20, 120),
      mediaFilename: contentType !== 'text' ? strVal(b.mediaFilename, 180) || undefined : undefined,
    };
    const rev = [{ at: now, version: 1, note: 'created' }];
    // Multimodal OCR/transcription/AI processing defaults strictly to FALSE unless explicitly consented per item
    const aiConsent = b.aiProcessingConsent === true ? 1 : 0;
    db.prepare(`
      INSERT INTO v2_memory_items (id, profile_id, memory_category, content_type, privacy_level, provenance_kind, confidence_level, retention_state, ai_processing_consent, version, payload_enc, revision_history_enc, valid_until, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, 1, ?, ?, ?, ?, ?)
    `).run(
      id,
      profile.id,
      category,
      contentType,
      ['private', 'bridgeable', 'archived'].includes(b.privacyLevel) ? b.privacyLevel : 'private',
      strVal(b.provenanceKind, 60) || 'USER_REPORTED',
      ['low', 'moderate', 'high', 'unspecified'].includes(b.confidenceLevel) ? b.confidenceLevel : 'moderate',
      aiConsent,
      encJson(payload),
      encJson(rev),
      strVal(b.validUntil, 40) || null,
      now,
      now
    );
    const row = db.prepare('SELECT * FROM v2_memory_items WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json(mapMemory(row));
  } catch (err) {
    sendError(res, err, 'Ошибка сохранения памяти.');
  }
});

memoryV2Router.patch('/:id', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const row = db.prepare('SELECT * FROM v2_memory_items WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Элемент памяти не найден.' });
      return;
    }
    const cur = mapMemory(row);
    const b = req.body || {};
    const nextVersion = cur.version + 1;
    const now = new Date().toISOString();
    const payload: MemPayload = {
      title: strVal(b.title, 200) || cur.title,
      body: typeof b.body === 'string' ? strVal(b.body, 8000) : cur.body,
      tags: b.tags !== undefined ? strArr(b.tags, 20, 60) : cur.tags,
      context: typeof b.context === 'string' ? strVal(b.context, 400) : cur.context,
      provenanceDetail: typeof b.provenanceDetail === 'string' ? strVal(b.provenanceDetail, 300) : cur.provenanceDetail,
      storageLocation: cur.storageLocation,
      relatedNodeIds: b.relatedNodeIds !== undefined ? strArr(b.relatedNodeIds, 20, 120) : cur.relatedNodeIds,
      mediaFilename: cur.mediaFilename,
    };
    const rev = [...cur.revisions.slice(-29), { at: now, version: nextVersion, note: strVal(b.revisionNote, 120) || 'updated' }];
    const retentionState = ['active', 'archived', 'expiring'].includes(b.retentionState) ? b.retentionState : cur.retentionState;
    const aiConsent = typeof b.aiProcessingConsent === 'boolean' ? (b.aiProcessingConsent ? 1 : 0) : cur.aiProcessingConsent ? 1 : 0;
    db.prepare(`
      UPDATE v2_memory_items
      SET retention_state = ?, ai_processing_consent = ?, version = ?, payload_enc = ?, revision_history_enc = ?, updated_at = ?
      WHERE id = ? AND profile_id = ?
    `).run(retentionState, aiConsent, nextVersion, encJson(payload), encJson(rev), now, cur.id, profile.id);
    const updated = db.prepare('SELECT * FROM v2_memory_items WHERE id = ?').get(cur.id) as Record<string, unknown>;
    res.json(mapMemory(updated));
  } catch (err) {
    sendError(res, err, 'Ошибка обновления памяти.');
  }
});

memoryV2Router.post('/upload', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const b = req.body || {};
    const title = strVal(b.title, 200);
    const mime = strVal(b.mimeType, 60).toLowerCase();
    const rawB64 = typeof b.dataBase64 === 'string' ? b.dataBase64.replace(/^data:[^;]+;base64,/, '') : '';
    const isImage = SUPPORTED_MEM_IMAGE_MIMES.has(mime);
    const isDocOrAudio = SUPPORTED_MEM_DOC_AUDIO_MIMES.has(mime);
    if (!title || (!isImage && !isDocOrAudio) || !rawB64) {
      res.status(400).json({ code: 'INVALID_MEDIA_UPLOAD', message: 'Поддерживаются JPEG, PNG, WebP, PDF, TXT, MP3, WAV, WebM (<= 10 МБ).' });
      return;
    }
    const rawBuf = Buffer.from(rawB64, 'base64');
    if (rawBuf.length === 0 || rawBuf.length > MAX_MEM_IMAGE_BYTES) {
      res.status(413).json({ code: 'MEDIA_TOO_LARGE', message: 'Файл превышает лимит 10 МБ или пуст.' });
      return;
    }
    let outBuf: Buffer = rawBuf;
    let strippedSegments = 0;
    let contentType: 'image' | 'audio' | 'document' = 'image';
    if (isImage) {
      const sigCheck = validateMediaBinarySignature(rawB64, mime);
      if (!sigCheck.ok) {
        res.status(422).json({ code: sigCheck.code, message: sigCheck.message });
        return;
      }
      const stripped = stripImageMetadata(rawBuf, mime);
      outBuf = stripped.buffer;
      strippedSegments = stripped.strippedSegments;
    } else {
      if (!verifyDocOrAudioSignature(rawBuf, mime)) {
        res.status(422).json({ code: 'MIME_SIGNATURE_MISMATCH', message: 'Сигнатура файла не соответствует заявленному типу.' });
        return;
      }
      contentType = mime.startsWith('audio/') ? 'audio' : 'document';
    }
    const origSha = crypto.createHash('sha256').update(rawBuf).digest('hex');
    const stripSha = crypto.createHash('sha256').update(outBuf).digest('hex');
    const id = v2Id('mem');
    const now = new Date().toISOString();
    const payload: MemPayload = {
      title,
      body: strVal(b.body, 2000),
      tags: strArr(b.tags, 20, 60),
      context: strVal(b.context, 400),
      provenanceDetail: 'explicit_user_upload',
      storageLocation: isImage ? 'local_sqlite_encrypted_exif_stripped' : 'local_sqlite_encrypted',
      relatedNodeIds: strArr(b.relatedNodeIds, 20, 120),
      mediaFilename: strVal(b.filename, 140) || contentType,
    };
    const encBytes = encryptSensitive(outBuf.toString('base64')) || '';
    db.prepare(`
      INSERT INTO v2_memory_items (id, profile_id, memory_category, content_type, privacy_level, provenance_kind, confidence_level, retention_state, ai_processing_consent, version, payload_enc, revision_history_enc, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'private', 'USER_REPORTED', 'high', 'active', 0, 1, ?, ?, ?, ?)
    `).run(id, profile.id, MEMORY_CATEGORIES_12.includes(b.memoryCategory) ? b.memoryCategory : 'episodic', contentType, encJson(payload), encJson([{ at: now, version: 1, note: isImage ? 'uploaded_exif_stripped' : 'uploaded_encrypted' }]), now, now);
    db.prepare(`
      INSERT INTO v2_memory_media (memory_id, profile_id, mime_type, byte_size, original_sha256, stripped_sha256, exif_stripped, media_bytes_enc, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, profile.id, mime, outBuf.length, origSha, stripSha, strippedSegments > 0 ? 1 : 0, encBytes, now);
    logAudit(profile.id, 'web', 'MEMORY_MEDIA_UPLOADED', `id=${id};kind=${contentType};bytes=${outBuf.length};stripped=${strippedSegments}`);
    res.status(201).json({
      id,
      contentType,
      mimeType: mime,
      byteSize: outBuf.length,
      exifStripped: strippedSegments > 0,
      originalSha256: origSha,
      strippedSha256: stripSha,
      aiProcessingConsent: false,
      ocrOrAiExecuted: false,
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки медиа в Multimodal Memory.');
  }
});

memoryV2Router.get('/:id/media', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const item = db.prepare('SELECT deleted_at FROM v2_memory_items WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id) as { deleted_at: string | null } | undefined;
    if (!item || item.deleted_at) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Медиа-объект недоступен.' });
      return;
    }
    const row = db.prepare('SELECT mime_type, media_bytes_enc FROM v2_memory_media WHERE memory_id = ? AND profile_id = ?').get(req.params.id, profile.id) as { mime_type: string; media_bytes_enc: string } | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Медиа-файл не найден.' });
      return;
    }
    const decB64 = decryptSensitive(row.media_bytes_enc);
    if (!decB64) {
      res.status(500).json({ code: 'DECRYPT_FAILED', message: 'Ошибка расшифровки медиа.' });
      return;
    }
    const buf = Buffer.from(decB64, 'base64');
    res.setHeader('Content-Type', row.mime_type);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!row.mime_type.startsWith('image/')) {
      res.setHeader('Content-Disposition', 'attachment; filename="deep-profile-memory-file"');
    }
    res.send(buf);
  } catch (err) {
    sendError(res, err, 'Ошибка чтения медиа.');
  }
});

memoryV2Router.delete('/:id', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const hard = req.query.hard === 'true';
    if (hard) {
      const info = db.prepare('DELETE FROM v2_memory_items WHERE id = ? AND profile_id = ?').run(req.params.id, profile.id);
      db.prepare('DELETE FROM v2_memory_media WHERE memory_id = ? AND profile_id = ?').run(req.params.id, profile.id);
      if (!info.changes) {
        res.status(404).json({ code: 'NOT_FOUND', message: 'Элемент памяти не найден.' });
        return;
      }
    } else {
      const info = db
        .prepare("UPDATE v2_memory_items SET deleted_at = ?, retention_state = 'deleted', ai_processing_consent = 0, updated_at = ? WHERE id = ? AND profile_id = ?")
        .run(new Date().toISOString(), new Date().toISOString(), req.params.id, profile.id);
      if (!info.changes) {
        res.status(404).json({ code: 'NOT_FOUND', message: 'Элемент памяти не найден.' });
        return;
      }
    }
    res.json({ deleted: true, hard, id: req.params.id });
  } catch (err) {
    sendError(res, err, 'Ошибка удаления элемента памяти.');
  }
});

// ---------- DEEP KNOWLEDGE ENGINE (aggregates existing Astrocortex + v2.0 entities) ----------
export function aggregateKnowledge(profileId: string, q?: string, kindFilter?: string, limit = 200, offset = 0) {
  const query = (q || '').trim().toLowerCase();
  const entries: Array<{
    id: string;
    type: string;
    title: string;
    snippet: string;
    provenance: string;
    timestamp: string;
    sourceTable: string;
    tags: string[];
  }> = [];

  // Existing Astrocortex universe nodes
  const nodes = db.prepare('SELECT id, node_kind, payload_enc, updated_at FROM universe_nodes WHERE profile_id = ? AND archived = 0 LIMIT 400').all(profileId) as Array<Record<string, unknown>>;
  for (const r of nodes) {
    const p = decJson<{ title?: string; description?: string; tags?: string[] }>(r.payload_enc, {});
    entries.push({
      id: String(r.id),
      type: `universe_${String(r.node_kind)}`,
      title: p.title || 'Узел',
      snippet: (p.description || '').slice(0, 220),
      provenance: 'astrocortex',
      timestamp: String(r.updated_at || ''),
      sourceTable: 'universe_nodes',
      tags: p.tags || [],
    });
  }
  // Digital Twin
  for (const r of db.prepare('SELECT id, model_key, verification_status, payload_enc, updated_at FROM dt_dimensions WHERE profile_id = ? AND is_hidden = 0').all(profileId) as Array<Record<string, unknown>>) {
    const p = decJson<{ title?: string; summary?: string }>(r.payload_enc, {});
    entries.push({ id: String(r.id), type: 'digital_twin', title: p.title || String(r.model_key), snippet: (p.summary || '').slice(0, 220), provenance: String(r.verification_status), timestamp: String(r.updated_at), sourceTable: 'dt_dimensions', tags: [String(r.model_key)] });
  }
  // Active Memory 2.0 (NEVER include deleted_at items!)
  for (const r of db.prepare('SELECT id, memory_category, provenance_kind, payload_enc, updated_at FROM v2_memory_items WHERE profile_id = ? AND deleted_at IS NULL').all(profileId) as Array<Record<string, unknown>>) {
    const p = decJson<{ title?: string; body?: string; tags?: string[] }>(r.payload_enc, {});
    entries.push({ id: String(r.id), type: 'memory', title: p.title || 'Память', snippet: (p.body || '').slice(0, 220), provenance: String(r.provenance_kind), timestamp: String(r.updated_at), sourceTable: 'v2_memory_items', tags: [String(r.memory_category), ...(p.tags || [])] });
  }
  // Scenarios, Dreams, Creative, Research
  for (const r of db.prepare('SELECT id, kind, title, updated_at FROM v2_scenarios WHERE profile_id = ?').all(profileId) as Array<Record<string, unknown>>) {
    entries.push({ id: String(r.id), type: String(r.kind), title: String(r.title), snippet: 'Гипотетический сценарий (не факт прошлого)', provenance: 'HYPOTHETICAL', timestamp: String(r.updated_at), sourceTable: 'v2_scenarios', tags: [String(r.kind)] });
  }
  for (const r of db.prepare('SELECT id, stage, title, updated_at FROM v2_dreams WHERE profile_id = ?').all(profileId) as Array<Record<string, unknown>>) {
    entries.push({ id: String(r.id), type: 'dream', title: String(r.title), snippet: `Стадия: ${String(r.stage)}`, provenance: 'USER_REPORTED', timestamp: String(r.updated_at), sourceTable: 'v2_dreams', tags: [String(r.stage)] });
  }
  for (const r of db.prepare('SELECT id, kind, title, updated_at FROM v2_creative_projects WHERE profile_id = ?').all(profileId) as Array<Record<string, unknown>>) {
    entries.push({ id: String(r.id), type: 'creative', title: String(r.title), snippet: `Тип: ${String(r.kind)}`, provenance: 'USER_REPORTED', timestamp: String(r.updated_at), sourceTable: 'v2_creative_projects', tags: [String(r.kind)] });
  }
  for (const r of db.prepare('SELECT id, status, title, updated_at FROM v2_research_projects WHERE profile_id = ?').all(profileId) as Array<Record<string, unknown>>) {
    entries.push({ id: String(r.id), type: 'research', title: String(r.title), snippet: `Статус: ${String(r.status)}`, provenance: 'RESEARCH', timestamp: String(r.updated_at), sourceTable: 'v2_research_projects', tags: ['research'] });
  }
  for (const g of listGoals(profileId).slice(0, 100)) {
    entries.push({ id: g.id, type: 'goal', title: g.title, snippet: g.description.slice(0, 220), provenance: 'USER_REPORTED', timestamp: g.updatedAt, sourceTable: 'goals', tags: [g.category] });
  }
  for (const r of db.prepare('SELECT id, status, confidence, payload_enc, updated_at FROM v1_hypotheses WHERE profile_id = ?').all(profileId) as Array<Record<string, unknown>>) {
    const p = decJson<{ statement?: string; basis?: string }>(r.payload_enc, {});
    entries.push({
      id: String(r.id),
      type: 'hypothesis',
      title: p.statement || 'Гипотеза',
      snippet: (p.basis || `Статус: ${String(r.status)} (не факт)`).slice(0, 220),
      provenance: `HYPOTHESIS:${String(r.status)}`,
      timestamp: String(r.updated_at),
      sourceTable: 'v1_hypotheses',
      tags: ['hypothesis', String(r.status), String(r.confidence || 'low')],
    });
  }

  // Deduplication check by normalized (type + title)
  const seen = new Set<string>();
  const duplicates: string[] = [];
  const filtered = entries.filter((e) => {
    const k = `${e.type}:${e.title.toLowerCase().trim()}`;
    if (seen.has(k)) duplicates.push(e.id);
    else seen.add(k);
    if (kindFilter && e.type !== kindFilter) return false;
    if (query && !`${e.title} ${e.snippet} ${e.tags.join(' ')} ${e.type}`.toLowerCase().includes(query)) return false;
    return true;
  });

  const sorted = filtered.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  const safeLimit = Math.max(1, Math.min(500, Math.floor(limit || 200)));
  const safeOffset = Math.max(0, Math.floor(offset || 0));
  return {
    totalIndexed: entries.length,
    totalMatched: sorted.length,
    limit: safeLimit,
    offset: safeOffset,
    hasMore: safeOffset + safeLimit < sorted.length,
    duplicateCandidates: duplicates,
    nonCausalNotice: 'Связи в графе знаний не подразумевают автоматическую причинно-следственную зависимость.',
    items: sorted.slice(safeOffset, safeOffset + safeLimit),
  };
}

knowledgeRouter.get('/search', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    res.json(
      aggregateKnowledge(
        profile.id,
        strVal(req.query.q, 120),
        strVal(req.query.type, 60),
        Number(req.query.limit || 200),
        Number(req.query.offset || 0)
      )
    );
  } catch (err) {
    sendError(res, err, 'Ошибка поиска в Knowledge Engine.');
  }
});

knowledgeRouter.get('/export', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const data = aggregateKnowledge(profile.id);
    res.json({ schema: 'deep-profile-knowledge/2.0', exportedAt: new Date().toISOString(), ...data, sha256: sha256Hex(JSON.stringify(data.items)) });
  } catch (err) {
    sendError(res, err, 'Ошибка экспорта знаний.');
  }
});

// ---------- DEEP PERSONAL INTELLIGENCE CORE (provider-independent orchestrator) ----------
intelligenceCoreRouter.get('/capabilities', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    res.json({
      contextScopes: CONTEXT_SCOPES,
      providerAdapter: 'replaceable_provider_interface',
      providerRegistry: getAiProviderRegistry(),
      memoryExtractionConsent: resolveConsentGranted(profile.id, 'memory_extraction'),
      aiDialogueConsent: resolveConsentGranted(profile.id, 'ai_dialogue'),
      neverAutoMergesPrivacyScopes: true,
      note: 'Оркестратор вызывает канонический POST /v1/ai/assist и честно возвращает AI_NOT_CONFIGURED без внешнего ключа.',
    });
  } catch (err) {
    sendError(res, err, 'Ошибка получения параметров Intelligence Core.');
  }
});

intelligenceCoreRouter.post('/orchestrate', async (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const b = req.body || {};
    const contextScope = CONTEXT_SCOPES.includes(b.contextScope) ? b.contextScope : 'personal';
    const query = strVal(b.userGoal, 600);
    // Strict context isolation: NEVER merge relationship/professional/hypothetical contexts automatically
    const assembledIds: string[] = [];
    const memorySnippets: string[] = [];
    if (contextScope === 'personal' || contextScope === 'longitudinal' || contextScope === 'historical') {
      if (resolveConsentGranted(profile.id, 'memory_extraction')) {
        const rows = db
          .prepare('SELECT id, payload_enc FROM v2_memory_items WHERE profile_id = ? AND deleted_at IS NULL AND ai_processing_consent = 1 ORDER BY updated_at DESC LIMIT 5')
          .all(profile.id) as Array<{ id: string; payload_enc: string }>;
        for (const r of rows) {
          const p = decJson<MemPayload>(r.payload_enc, { title: '', body: '', tags: [], context: '', provenanceDetail: '', storageLocation: '', relatedNodeIds: [] });
          assembledIds.push(r.id);
          memorySnippets.push(sanitizeUntrustedData('memory_item', `${p.title}: ${p.body.slice(0, 280)}`));
        }
      }
    }
    if (!b.executeAi) {
      res.json({
        mode: 'context_preview',
        contextScope,
        assembledContentIds: assembledIds,
        assembledFragmentsCount: memorySnippets.length,
        contextIsolationEnforced: true,
        autoExecuted: false,
        note: 'Только предпросмотр контекста: вызов модели не выполнялся (укажите executeAi: true и явное согласие).',
      });
      return;
    }
    const aiResp = await runCanonicalAiAssist(profile.id, {
      request_id: strVal(b.requestId, 80) || v2Id('core'),
      mode: 'solo',
      task: b.task || 'reflect',
      locale: 'ru',
      user_goal: query,
      selected_content: memorySnippets.length
        ? memorySnippets.map((text, idx) => ({ id: assembledIds[idx], owner: 'self' as const, kind: 'note', text }))
        : [{ id: 'goal_input', owner: 'self' as const, kind: 'note', text: sanitizeUntrustedData('user_goal', query) }],
      consent: b.consent,
      schema_version: '1.0',
    });
    logAudit(profile.id, 'web', 'CORE_ORCHESTRATED', `scope=${contextScope};fragments=${assembledIds.length}`);
    res.json({ contextScope, assembledContentIds: assembledIds, result: aiResp });
  } catch (err) {
    sendError(res, err, 'Ошибка оркестрации Intelligence Core.');
  }
});

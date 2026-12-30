import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type PersonalityLayerId,
  type SoloDomain18Id,
  type UniverseAntinomy,
  type UniverseEdge,
  type UniverseNode,
  type UniverseNodeKind,
  type UniversePreferences,
  type UniversePrivacyScope,
  type UniverseProposal,
  type UniverseRelationKind,
  type UniverseStarType,
  type UniverseVerificationStatus,
} from '../../shared/types';
import { apiRequest } from '../utils/api';
import type { ResolvedTheme } from '../utils/theme';
import { PersonalityConstellationsView } from './PersonalityConstellationsView';
import { LifeRingsOverlay } from './LifeRingsOverlay';
import { UniverseCanvas, type CameraState } from './UniverseCanvas';
import { UniverseMinimapHud } from './UniverseMinimapHud';
import { type UniverseVisualPalette } from './SoloLivingTree';
import { OrbitalCoreCanvas } from './OrbitalCoreCanvas';
import { OrbitalRingsGalaxyCanvas } from './OrbitalRingsGalaxyCanvas';
import { ObsidianHeroCanvas } from './ObsidianHeroCanvas';
import { triggerHudResetView, updateHudConfig } from '../webgl/hudStore';
import type { HudThemeId } from '../webgl/types';
import type { ProgressiveLoadStatus } from './Universe3DCanvas';
import { buildAstrocortexIndex, extractLocalNeighborhood } from '../utils/astrocortexEngine';
import type { GuideHintId } from '../utils/andromedaGuide';

const Universe3DCanvas = React.lazy(() =>
  import('./Universe3DCanvas').then((m) => ({ default: m.Universe3DCanvas }))
);

type UniverseSubMode = 'space' | 'constellations' | 'proposals';

interface UndoAction {
  label: string;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
}

interface UniverseViewProps {
  profileId: string;
  ringsStorageKey?: string;
  theme: ResolvedTheme;
  aiConfigured: boolean;
  consentGranted: boolean;
  onRequestConsent: () => void;
  onOpenAiSettings: () => void;
  onOpenInsightCenter: () => void;
  initialFocusNodeId?: string | null;
  guideHintsEnabled?: boolean;
  guideHintsDismissed?: Partial<Record<GuideHintId, boolean>>;
  onDismissGuideHint?: (id: GuideHintId) => void;
}

const DEFAULT_PREFS: UniversePreferences = {
  profileId: 'personal-default',
  visualQuality: 'cinematic',
  immersiveMode: false,
  motionPaused: false,
  starDensity: 1,
  nebulaIntensity: 0.85,
  accessibleListMode: false,
  updatedAt: '',
};

const NODE_KIND_LABELS: Record<UniverseNodeKind, string> = {
  galaxy: 'Галактика',
  system: 'Звёздная система',
  constellation: 'Созвездие',
  star: 'Звезда',
  branch: 'Ветвь',
  folder: 'Папка',
  subfolder: 'Подпапка',
  object: 'Объект',
  event: 'Событие',
  experience: 'Переживание',
};

export const UniverseView: React.FC<UniverseViewProps> = ({
  profileId,
  ringsStorageKey,
  theme,
  aiConfigured,
  consentGranted,
  onRequestConsent,
  onOpenAiSettings,
  onOpenInsightCenter: _onOpenInsightCenter,
  initialFocusNodeId,
  guideHintsEnabled,
  guideHintsDismissed,
  onDismissGuideHint,
}) => {
  const [subMode, setSubMode] = useState<UniverseSubMode>('space');
  const [nodes, setNodes] = useState<UniverseNode[]>([]);
  const [edges, setEdges] = useState<UniverseEdge[]>([]);
  const [antinomies, setAntinomies] = useState<UniverseAntinomy[]>([]);
  const [multiverseBranches, setMultiverseBranches] = useState<Array<{ id: string; title: string; kind: string }>>([]);
  const [proposals, setProposals] = useState<UniverseProposal[]>([]);
  const [prefs, setPrefs] = useState<UniversePreferences>({ ...DEFAULT_PREFS, profileId });
  const [searchQuery, setSearchQuery] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(initialFocusNodeId || null);
  const [focusModeOnly, setFocusModeOnly] = useState(false);
  const [render3D, setRender3D] = useState(false);
  const [visualShape, setVisualShape] = useState<'rings' | 'web' | 'vortex' | 'tree' | 'timeline' | 'cosmos' | 'nebula' | 'terrain' | 'orb'>(() => {
    try {
      const saved = localStorage.getItem('dp:universe-shape');
      if (
        saved === 'rings' ||
        saved === 'web' ||
        saved === 'vortex' ||
        saved === 'tree' ||
        saved === 'timeline' ||
        saved === 'cosmos' ||
        saved === 'nebula' ||
        saved === 'terrain' ||
        saved === 'orb'
      ) return saved;
    } catch {}
    return 'rings';
  });
  const [createColor, setCreateColor] = useState('#ffffff');
  const [accentHex, setAccentHex] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('dp:universe-accent');
      if (saved && /^#[0-9a-fA-F]{6}$/.test(saved)) return saved;
    } catch {}
    return '#ffffff';
  });
  const [nodeColors, setNodeColors] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem('dp:node-colors');
      if (raw) return JSON.parse(raw) as Record<string, string>;
    } catch {}
    return {};
  });
  const [visualPalette, setVisualPalette] = useState<UniverseVisualPalette>(() => {
    try {
      const saved = localStorage.getItem('dp:universe-palette');
      if (saved === 'frost' || saved === 'aurora' || saved === 'obsidian_amber' || saved === 'aurora_soft' || saved === 'monochrome') return saved;
    } catch {}
    return 'monochrome';
  });
  const [showCustomize, setShowCustomize] = useState(false);
  const [glowLevel, setGlowLevel] = useState(0.65);
  const [aiDraftPrompt, setAiDraftPrompt] = useState('');
  const [heroFocusedCode, setHeroFocusedCode] = useState<string | null>(null);
  const seedStageKey = profileId && profileId !== 'personal-default' ? `dp:universe-seed-stage:${profileId}` : 'dp:universe-seed-stage';
  const loadSeedStage = useCallback((key: string) => {
    try {
      const saved = Number(localStorage.getItem(key));
      if (Number.isFinite(saved) && saved >= 0 && saved <= 6) return saved;
    } catch {}
    return 0;
  }, []);
  const [seedStageSlice, setSeedStageSlice] = useState<{ key: string; value: number }>(() => ({
    key: seedStageKey,
    value: loadSeedStage(seedStageKey),
  }));
  const seedStage = seedStageSlice.key === seedStageKey ? seedStageSlice.value : loadSeedStage(seedStageKey);
  useEffect(() => {
    setSeedStageSlice((curr) => (curr.key === seedStageKey ? curr : { key: seedStageKey, value: loadSeedStage(seedStageKey) }));
  }, [seedStageKey, loadSeedStage]);
  const bumpSeedStage = useCallback((nextVal?: number) => {
    setSeedStageSlice((curr) => {
      const prev = curr.key === seedStageKey ? curr.value : loadSeedStage(seedStageKey);
      const next = nextVal !== undefined ? Math.max(0, Math.min(6, nextVal)) : Math.min(6, prev + 1);
      try { localStorage.setItem(seedStageKey, String(next)); } catch {}
      return { key: seedStageKey, value: next };
    });
  }, [seedStageKey, loadSeedStage]);
  const growthCapValue = useMemo(() => {
    // 0 -> single core star/sprout, 1..3 -> first 3 rings/branches, 4..5 -> mid bloom, 6 -> full universe
    const table = [0.1, 0.28, 0.44, 0.58, 0.74, 0.92, 1.5];
    return table[Math.min(table.length - 1, Math.max(0, seedStage))];
  }, [seedStage]);

  // Sync Universe customize panel palette, accent hex, density & glow directly into shared WebGL hudStore
  useEffect(() => {
    const map: Record<UniverseVisualPalette, HudThemeId> = {
      monochrome: 'obsidian',
      frost: 'frost',
      aurora: 'aurora',
      aurora_soft: 'aurora',
      obsidian_amber: 'ember',
    };
    const normalizedAccent = accentHex && accentHex.toLowerCase() !== '#ffffff' && accentHex.toLowerCase() !== '#eef2f9'
      ? accentHex
      : null;
    updateHudConfig({
      theme: map[visualPalette] || 'obsidian',
      customAccent: normalizedAccent,
      density: prefs.starDensity,
      glow: Math.max(0.25, Math.min(2.2, glowLevel * 1.15)),
    });
  }, [visualPalette, accentHex, prefs.starDensity, glowLevel]);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());
  const [localGraphOnly] = useState(false);
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [camera, setCamera] = useState<CameraState>({ x: 0, y: 0, zoom: 0.88 });
  const [contextMenu, setContextMenu] = useState<{ node: UniverseNode; x: number; y: number } | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createTitle, setCreateTitle] = useState('');
  const [createDesc, setCreateDesc] = useState('');
  const [createKind, setCreateKind] = useState<UniverseNodeKind>('star');
  const [createStarType] = useState<UniverseStarType>('personal_note');
  const [createDomain] = useState<SoloDomain18Id>('deep_identity');
  const [createLayer] = useState<PersonalityLayerId>('core_identity');
  const [createParentId, setCreateParentId] = useState<string>('');
  const [createPrivacy] = useState<UniversePrivacyScope>('private');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [linkTargetId, setLinkTargetId] = useState('');
  const [linkKind, setLinkKind] = useState<UniverseRelationKind>('resonates');
  const [undoStack, setUndoStack] = useState<UndoAction[]>([]);
  const [redoStack, setRedoStack] = useState<UndoAction[]>([]);
  const [busyAi, setBusyAi] = useState(false);
  const [totalNodesCount, setTotalNodesCount] = useState(0);
  const [graphTruncated, setGraphTruncated] = useState(false);
  const [graphOffset, setGraphOffset] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [progressiveStatus, setProgressiveStatus] = useState<ProgressiveLoadStatus | null>(null);
  const [listWindowLimit, setListWindowLimit] = useState(200);
  const loadSeqRef = useRef(0);
  const [editDraft, setEditDraft] = useState<Partial<UniverseNode>>({});
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void apiRequest<{ items: Array<{ id: string; title: string; kind: string }> }>('/v2/scenarios')
      .then((res) => setMultiverseBranches(res.items || []))
      .catch(() => setMultiverseBranches([]));
  }, [profileId]);

  const loadGraph = useCallback(async (q = searchQuery, showArch = includeArchived, appendOffset = 0) => {
    const seq = ++loadSeqRef.current;
    const qs = new URLSearchParams({ limit: '1500' });
    if (appendOffset > 0) qs.set('offset', String(appendOffset));
    if (q.trim()) qs.set('search', q.trim());
    if (showArch) qs.set('includeArchived', 'true');
    const data = await apiRequest<{
      nodes: UniverseNode[];
      edges: UniverseEdge[];
      antinomies: UniverseAntinomy[];
      totalCount?: number;
      truncated?: boolean;
    }>(`/api/universe/graph?${qs.toString()}`);
    if (seq !== loadSeqRef.current) return;
    const nextNodes = data.nodes || [];
    const nextEdges = data.edges || [];
    if (appendOffset > 0) {
      setNodes((prev) => {
        const seen = new Set(prev.map((n) => n.id));
        return [...prev, ...nextNodes.filter((n) => !seen.has(n.id))];
      });
      setEdges((prev) => {
        const seen = new Set(prev.map((e) => e.id));
        return [...prev, ...nextEdges.filter((e) => !seen.has(e.id))];
      });
      setGraphOffset(appendOffset + nextNodes.length);
    } else {
      setNodes(nextNodes);
      setEdges(nextEdges);
      setGraphOffset(nextNodes.length);
      setListWindowLimit(200);
    }
    setAntinomies(data.antinomies || []);
    setTotalNodesCount(typeof data.totalCount === 'number' ? data.totalCount : appendOffset + nextNodes.length);
    setGraphTruncated(Boolean(data.truncated));
  }, [searchQuery, includeArchived]);

  const handleLoadMore = async () => {
    if (!graphTruncated || loadingMore) return;
    setLoadingMore(true);
    try {
      await loadGraph(searchQuery, includeArchived, graphOffset);
    } finally {
      setLoadingMore(false);
    }
  };

  const loadProposals = useCallback(async () => {
    const list = await apiRequest<UniverseProposal[]>('/api/universe/proposals');
    setProposals(list);
  }, []);

  useEffect(() => {
    let active = true;
    setErrorMsg(null);
    void apiRequest<{ preferences: UniversePreferences }>('/api/universe/bootstrap')
      .then((res) => {
        if (active && res.preferences) setPrefs(res.preferences);
        return loadProposals();
      })
      .catch((err) => {
        if (active) setErrorMsg(err instanceof Error ? err.message : 'Ошибка загрузки личной вселенной.');
      });
    return () => { active = false; };
  }, [profileId, loadProposals]);

  useEffect(() => {
    const delay = searchQuery.trim() ? 220 : 0;
    const timer = window.setTimeout(() => {
      void loadGraph(searchQuery, includeArchived, 0).catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : 'Ошибка загрузки графа вселенной.');
      });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [profileId, searchQuery, includeArchived, loadGraph]);

  useEffect(() => {
    if (!contextMenu) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setContextMenu(null);
    };
    window.addEventListener('click', onOutside);
return () => window.removeEventListener('click', onOutside);
  }, [contextMenu]);

  const selectedNode = useMemo(() => nodes.find((n) => n.id === selectedId) || null, [nodes, selectedId]);

  useEffect(() => {
    if (selectedNode) {
      setEditDraft({
        title: selectedNode.title,
        description: selectedNode.description,
        notes: selectedNode.notes,
        domainId: selectedNode.domainId,
        personalityLayer: selectedNode.personalityLayer,
        starType: selectedNode.starType,
        privacyScope: selectedNode.privacyScope,
        verificationStatus: selectedNode.verificationStatus,
        visualSize: selectedNode.visualSize,
        visualColor: selectedNode.visualColor,
        visualGlow: selectedNode.visualGlow,
        orbitSpeed: selectedNode.orbitSpeed,
      });
    }
  }, [selectedNode]);

  const pushUndo = (action: UndoAction) => {
    setUndoStack((prev) => [...prev.slice(-19), action]);
    setRedoStack([]);
  };

  const updatePref = async (patch: Partial<UniversePreferences>) => {
    const next = await apiRequest<UniversePreferences>('/api/universe/preferences', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    setPrefs(next);
  };

  const selectAndTrack = (node: UniverseNode | null) => {
    setSelectedId(node?.id || null);
    if (node) {
      setRecentIds((prev) => [node.id, ...prev.filter((id) => id !== node.id)].slice(0, 6));
    }
  };

  const focusNode = (nodeId: string) => {
    setSubMode('space');
    setFocusId(nodeId);
    setSelectedId(nodeId);
    setRecentIds((prev) => [nodeId, ...prev.filter((id) => id !== nodeId)].slice(0, 6));
  };

  const breadcrumbs = useMemo(() => {
    const chain: UniverseNode[] = [];
    let cur = selectedNode;
    const guard = new Set<string>();
    while (cur && !guard.has(cur.id)) {
      guard.add(cur.id);
      chain.unshift(cur);
      cur = cur.parentId ? nodes.find((n) => n.id === cur!.parentId) || null : null;
    }
    return chain;
  }, [selectedNode, nodes]);

  const displayedNodes = useMemo(() => {
    if (!focusModeOnly || !selectedId) return nodes;
    const keep = new Set<string>([selectedId]);
    for (const e of edges) {
      if (e.sourceId === selectedId) keep.add(e.targetId);
      if (e.targetId === selectedId) keep.add(e.sourceId);
    }
    return nodes.filter((n) => keep.has(n.id));
  }, [nodes, edges, focusModeOnly, selectedId]);

  const displayedEdges = useMemo(() => {
    if (!focusModeOnly || !selectedId) return edges;
    const keep = new Set(displayedNodes.map((n) => n.id));
    return edges.filter((e) => keep.has(e.sourceId) && keep.has(e.targetId));
  }, [edges, displayedNodes, focusModeOnly, selectedId]);

  const handleCreateNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createTitle.trim()) return;
    setErrorMsg(null);
    try {
      const created = await apiRequest<UniverseNode>('/api/universe/nodes', {
        method: 'POST',
        body: JSON.stringify({
          title: createTitle.trim(),
          description: createDesc.trim(),
          nodeKind: createKind,
          starType: createKind === 'folder' || createKind === 'subfolder' ? null : createStarType,
          domainId: createDomain,
          personalityLayer: createLayer,
          parentId: createParentId || selectedId || undefined,
          privacyScope: createPrivacy,
          isPrivateFolder: createKind === 'folder' && createPrivacy === 'private',
          verificationStatus: 'reported',
        }),
      });
      pushUndo({
        label: `Создать «${created.title}»`,
        undo: async () => { await apiRequest(`/api/universe/nodes/${created.id}`, { method: 'DELETE' }); },
        redo: async () => { await apiRequest(`/api/universe/nodes/${created.id}/restore`, { method: 'POST' }); },
      });
      setCreateTitle('');
      setCreateDesc('');
      try {
        const nextColors = { ...nodeColors, [created.id]: createColor };
        setNodeColors(nextColors);
        localStorage.setItem('dp:node-colors', JSON.stringify(nextColors));
      } catch {}
      setShowCreateForm(false);
      await loadGraph();
      focusNode(created.id);
      setStatusBanner(`Создан объект «${created.title}».`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка создания объекта.');
    }
  };

  const handleSaveInspector = async () => {
    if (!selectedNode) return;
    const prevSnapshot = { ...selectedNode };
    const updated = await apiRequest<UniverseNode>(`/api/universe/nodes/${selectedNode.id}`, {
      method: 'PATCH',
      body: JSON.stringify(editDraft),
    });
    pushUndo({
      label: `Изменить «${updated.title}»`,
      undo: async () => {
        await apiRequest(`/api/universe/nodes/${prevSnapshot.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: prevSnapshot.title,
            description: prevSnapshot.description,
            notes: prevSnapshot.notes,
            visualSize: prevSnapshot.visualSize,
            visualColor: prevSnapshot.visualColor,
            verificationStatus: prevSnapshot.verificationStatus,
          }),
        });
      },
      redo: async () => {
        await apiRequest(`/api/universe/nodes/${updated.id}`, { method: 'PATCH', body: JSON.stringify(editDraft) });
      },
    });
    await loadGraph();
    setStatusBanner(`Сохранены изменения «${updated.title}».`);
  };

  const handleMoveNodeEnd = async (nodeId: string, x: number, y: number) => {
    const prev = nodes.find((n) => n.id === nodeId);
    if (!prev) return;
    await apiRequest(`/api/universe/nodes/${nodeId}`, { method: 'PATCH', body: JSON.stringify({ posX: x, posY: y }) });
    pushUndo({
      label: 'Переместить объект',
      undo: async () => { await apiRequest(`/api/universe/nodes/${nodeId}`, { method: 'PATCH', body: JSON.stringify({ posX: prev.posX, posY: prev.posY }) }); },
      redo: async () => { await apiRequest(`/api/universe/nodes/${nodeId}`, { method: 'PATCH', body: JSON.stringify({ posX: x, posY: y }) }); },
    });
    await loadGraph();
  };

  const handleArchiveNode = async (node: UniverseNode) => {
    await apiRequest(`/api/universe/nodes/${node.id}`, { method: 'DELETE' });
    pushUndo({
      label: `Архив «${node.title}»`,
      undo: async () => { await apiRequest(`/api/universe/nodes/${node.id}/restore`, { method: 'POST' }); },
      redo: async () => { await apiRequest(`/api/universe/nodes/${node.id}`, { method: 'DELETE' }); },
    });
    setSelectedId(null);
    await loadGraph();
    setStatusBanner(`Объект «${node.title}» перемещён в архив (можно восстановить).`);
  };

  const handleRestoreNode = async (nodeId: string) => {
    await apiRequest(`/api/universe/nodes/${nodeId}/restore`, { method: 'POST' });
    await loadGraph();
    setStatusBanner('Объект восстановлен из архива.');
  };

  const handleConnectComplete = async (sourceId: string, targetId: string) => {
    await apiRequest('/api/universe/edges', {
      method: 'POST',
      body: JSON.stringify({ sourceId, targetId, relationKind: linkKind }),
    });
    setConnectSourceId(null);
    await loadGraph();
    setStatusBanner('Создана связь между объектами вселенной.');
  };

  const handleMerge = async () => {
    if (!selectedNode || !mergeTargetId) return;
    await apiRequest(`/api/universe/nodes/${selectedNode.id}/merge`, {
      method: 'POST',
      body: JSON.stringify({ targetNodeId: mergeTargetId }),
    });
    setMergeTargetId('');
    setSelectedId(mergeTargetId);
    await loadGraph();
    setStatusBanner('Объекты объединены без потери связей и истории.');
  };

  const handleUndo = async () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setUndoStack((prev) => prev.slice(0, -1));
    try {
      await last.undo();
      setRedoStack((prev) => [...prev.slice(-19), last]);
      await loadGraph();
      setStatusBanner(`Отменено: ${last.label}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось отменить действие.');
    }
  };

  const handleRedo = async () => {
    const last = redoStack[redoStack.length - 1];
    if (!last) return;
    setRedoStack((prev) => prev.slice(0, -1));
    try {
      await last.redo();
      setUndoStack((prev) => [...prev.slice(-19), last]);
      await loadGraph();
      setStatusBanner(`Повторено: ${last.label}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось повторить действие.');
    }
  };

  const handleGenerateProposals = async () => {
    if (!consentGranted) { onRequestConsent(); return; }
    if (!aiConfigured) { onOpenAiSettings(); return; }
    setBusyAi(true);
    setErrorMsg(null);
    try {
      await apiRequest('/api/universe/proposals/generate', {
        method: 'POST',
        body: JSON.stringify({ prompt: aiDraftPrompt.trim() || undefined }),
      });
      setAiDraftPrompt('');
      await loadProposals();
      setSubMode('proposals');
      setStatusBanner('AI Core подготовил проверяемые предложения (подтверждение остаётся за вами).');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка запроса к AI Core.');
    } finally {
      setBusyAi(false);
    }
  };

  const handleDecideProposal = async (id: string, decision: 'accept' | 'reject' | 'dispute') => {
    await apiRequest(`/api/universe/proposals/${id}/decide`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
    await Promise.all([loadProposals(), loadGraph()]);
    setStatusBanner(decision === 'accept' ? 'Гипотеза добавлена в вашу вселенную со статусом hypothesized.' : 'Решение зафиксировано; отклонено из автоинтерпретаций.');
  };

  const selectedEdges = useMemo(
    () => (selectedId ? edges.filter((e) => e.sourceId === selectedId || e.targetId === selectedId) : []),
    [edges, selectedId]
  );

  const pendingProposalsCount = proposals.filter((p) => p.status === 'pending').length;

  // Only build O(V+E) Astrocortex spatial/BFS index on demand when local neighborhood mode is active
  const astrocortexIndex = useMemo(
    () => (localGraphOnly && selectedId ? buildAstrocortexIndex(displayedNodes, displayedEdges) : null),
    [localGraphOnly, selectedId, displayedNodes, displayedEdges]
  );
  const localNeighborhoodIds = useMemo(() => {
    if (!localGraphOnly || !selectedId || !astrocortexIndex) return null;
    return extractLocalNeighborhood(astrocortexIndex, selectedId, 2).nodeIds;
  }, [localGraphOnly, selectedId, astrocortexIndex]);

  useEffect(() => {
    void apiRequest<{ favorites: string[] }>('/v1/graph/meta')
      .then((m) => setFavoriteIds(new Set(m.favorites || [])))
      .catch(() => {});
  }, [profileId]);

  const toggleFavorite = async (nodeId: string) => {
    const next = !favoriteIds.has(nodeId);
    try {
      await apiRequest(`/v1/graph/nodes/${nodeId}/favorite`, {
        method: 'POST',
        body: JSON.stringify({ favorite: next }),
      });
      setFavoriteIds((prev) => {
        const s = new Set(prev);
        if (next) s.add(nodeId);
        else s.delete(nodeId);
        return s;
      });
    } catch {
      // Ignore if offline
    }
  };

  return (
    <main className={`universe-shell ${subMode !== 'space' ? 'universe-shell--scrollable' : ''} ${prefs.immersiveMode ? 'universe-shell--immersive' : ''}`} aria-label="Личная вселенная ANDROMEDA">
      <h1 style={{ position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap', border: 0 }}>
        Личная вселенная ANDROMEDA
      </h1>
      {/* Minimal Observatory Toolbar */}
      <div className="universe-toolbar">
        <div className="universe-toolbar-group" role="tablist" aria-label="Режимы личной вселенной">
          <button type="button" role="tab" aria-selected={subMode === 'space'} className={`universe-pill ${subMode === 'space' ? 'universe-pill--active' : ''}`} onClick={() => setSubMode('space')}>
            Космос ({nodes.length})
          </button>
          <button type="button" role="tab" aria-selected={subMode === 'constellations'} className={`universe-pill ${subMode === 'constellations' ? 'universe-pill--active' : ''}`} onClick={() => setSubMode('constellations')}>
            Созвездия (9)
          </button>
          <button type="button" role="tab" aria-selected={subMode === 'proposals'} className={`universe-pill ${subMode === 'proposals' ? 'universe-pill--active' : ''}`} onClick={() => setSubMode('proposals')}>
            Разобрать с ИИ{pendingProposalsCount > 0 ? ` (${pendingProposalsCount})` : ''}
          </button>
        </div>

        <div className="universe-toolbar-group" style={{ flexWrap: 'wrap' }}>
          <input
            type="search"
            className="field-input"
            aria-label="Поиск по объектам вселенной"
            placeholder="Поиск звёзд..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ minHeight: 34, padding: '0.28rem 0.65rem', width: 'clamp(120px, 18vw, 200px)', fontSize: '0.8rem' }}
          />
          {searchQuery && (
            <button type="button" className="universe-pill" aria-label="Очистить поиск" onClick={() => setSearchQuery('')}>
              Сброс
            </button>
          )}
          <button
            type="button"
            className={`universe-pill ${includeArchived ? 'universe-pill--active' : ''}`}
            aria-pressed={includeArchived}
            onClick={() => setIncludeArchived((v) => !v)}
          >
            Архив
          </button>
          <button
            type="button"
            className={`universe-pill ${prefs.accessibleListMode ? 'universe-pill--active' : ''}`}
            aria-pressed={prefs.accessibleListMode}
            onClick={() => void updatePref({ accessibleListMode: !prefs.accessibleListMode })}
          >
            Список
          </button>
          {undoStack.length > 0 && (
            <button type="button" className="universe-pill" aria-label="Отменить последнее действие" onClick={() => void handleUndo()}>
              Отменить
            </button>
          )}
          {redoStack.length > 0 && (
            <button type="button" className="universe-pill" aria-label="Повторить отменённое действие" onClick={() => void handleRedo()}>
              Повторить
            </button>
          )}
          <button type="button" className="universe-pill universe-pill--accent" onClick={() => setShowCreateForm((v) => !v)}>
            + Создать
          </button>
        </div>
      </div>

      {/* Breadcrumbs + Status */}
      <div className="universe-breadcrumbs">
        <button type="button" className="universe-crumb-btn" onClick={() => { setFocusId(null); setSelectedId(null); setFocusModeOnly(false); }}>
          Вселенная
        </button>
        {breadcrumbs.map((bc) => (
          <React.Fragment key={bc.id}>
            <span aria-hidden="true">/</span>
            <button type="button" className="universe-crumb-btn" onClick={() => focusNode(bc.id)}>
              {bc.title}
            </button>
          </React.Fragment>
        ))}
        <span style={{ marginInlineStart: 'auto', display: 'inline-flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {recentIds.slice(0, 3).map((rid) => {
            const rn = nodes.find((n) => n.id === rid);
            if (!rn) return null;
            return (
              <button key={rid} type="button" className="universe-crumb-btn" onClick={() => focusNode(rid)} style={{ opacity: 0.72 }}>
                ↩ {rn.title.slice(0, 16)}
              </button>
            );
          })}
        </span>
      </div>

      {statusBanner && (
        <div style={{ padding: '0.42rem 1.1rem', fontSize: '0.8rem', background: 'rgba(106,169,255,0.16)', borderBottom: '1px solid rgba(106,169,255,0.28)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{statusBanner}</span>
          <button type="button" className="universe-crumb-btn" aria-label="Закрыть уведомление" onClick={() => setStatusBanner(null)}>×</button>
        </div>
      )}
      {((progressiveStatus && progressiveStatus.phase !== 'ready') || (graphTruncated && totalNodesCount > nodes.length)) && (
        <div
          role="status"
          aria-live="polite"
          style={{ padding: '0.35rem 1.1rem', fontSize: '0.78rem', background: 'rgba(94,158,255,0.12)', borderBottom: '1px solid rgba(94,158,255,0.24)', display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}
        >
          {progressiveStatus && progressiveStatus.phase !== 'ready' && (
            <span>
              {progressiveStatus.phase === 'packing'
                ? `Подготовка буферов${progressiveStatus.workerUsed ? ' (Web Worker)' : ''}: ${progressiveStatus.total} об.`
                : `Потоковая отрисовка: ${progressiveStatus.loaded} / ${progressiveStatus.total} об.`}
            </span>
          )}
          {graphTruncated && totalNodesCount > nodes.length && (
            <>
              <span>Показана часть графа: {nodes.length} из {totalNodesCount} объектов</span>
              <button type="button" className="universe-crumb-btn" disabled={loadingMore} onClick={() => void handleLoadMore()}>
                {loadingMore ? 'Загрузка...' : 'Загрузить ещё'}
              </button>
            </>
          )}
        </div>
      )}
      {errorMsg && (
        <div style={{ padding: '0.45rem 1.1rem', fontSize: '0.8rem', background: 'rgba(255,105,97,0.16)', borderBottom: '1px solid rgba(255,105,97,0.35)', display: 'flex', justifyContent: 'space-between' }}>
          <span>{errorMsg}</span>
          <button type="button" className="universe-crumb-btn" aria-label="Закрыть ошибку" onClick={() => setErrorMsg(null)}>×</button>
        </div>
      )}

      {/* Simplified Create Bar: Ветвь -> Звезда -> Подзвезда + FULL RGB Color Picker */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateNode}
          style={{
            padding: '1rem 1.2rem',
            background: 'rgba(11, 11, 15, 0.96)',
            borderBottom: '1px solid rgba(255,255,255,0.1)',
            display: 'grid',
            gap: '0.7rem',
            zIndex: 14,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <strong style={{ fontSize: '0.96rem' }}>Создай свою звезду</strong>
            <span className="question-hint">Нейросеть сама разберётся с темой и контекстом</span>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {(
              [
                { id: 'branch' as UniverseNodeKind, label: 'Ветвь' },
                { id: 'star' as UniverseNodeKind, label: 'Звезда' },
                { id: 'subfolder' as UniverseNodeKind, label: 'Подзвезда (внутри звезды)' },
              ]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`universe-pill ${createKind === opt.id ? 'universe-pill--active' : ''}`}
                onClick={() => setCreateKind(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid-2">
            <input
              className="field-input"
              value={createTitle}
              onChange={(e) => setCreateTitle(e.target.value)}
              placeholder={
                createKind === 'branch'
                  ? 'Название ветви (например: Работа, Отношения, Сон)...'
                  : createKind === 'star'
                    ? 'Короткое название ситуации или истории...'
                    : 'Название настроения или детали внутри звезды...'
              }
              required
            />
            <input
              className="field-input"
              value={createDesc}
              onChange={(e) => setCreateDesc(e.target.value)}
              placeholder="Расскажи в паре слов, что произошло или что чувствуешь..."
            />
          </div>

          <div style={{ display: 'flex', gap: '0.85rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.55rem',
                fontSize: '0.84rem',
                padding: '0.35rem 0.7rem',
                borderRadius: '999px',
                border: '1px solid rgba(255,255,255,0.14)',
                background: 'rgba(255,255,255,0.04)',
                cursor: 'pointer',
              }}
            >
              <input
                type="color"
                value={createColor}
                onChange={(e) => setCreateColor(e.target.value)}
                aria-label="Выбрать любой RGB цвет"
                style={{ width: 26, height: 26, border: 0, background: 'transparent', cursor: 'pointer', padding: 0 }}
              />
              <span>Цвет звезды</span>
              <code style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem', opacity: 0.75 }}>{createColor}</code>
            </label>

            <select className="field-select" style={{ width: 'auto' }} value={createParentId} onChange={(e) => setCreateParentId(e.target.value)}>
              <option value="">Куда добавить: корень / выбранная звезда</option>
              {nodes.filter((n) => ['branch', 'star', 'galaxy', 'system', 'constellation', 'folder'].includes(n.nodeKind)).slice(0, 60).map((n) => (
                <option key={n.id} value={n.id}>
                  {(n.nodeKind === 'branch' ? 'Ветвь' : 'Звезда')}: {n.title}
                </option>
              ))}
            </select>

            <div style={{ display: 'flex', gap: '0.45rem', marginInlineStart: 'auto' }}>
              <button type="submit" className="universe-pill universe-pill--accent">Сохранить</button>
              <button type="button" className="universe-pill" onClick={() => setShowCreateForm(false)}>Отмена</button>
            </div>
          </div>
        </form>
      )}

      {/* Main Content by SubMode */}
      {subMode === 'space' && (
        <div className="universe-stage">
          {prefs.accessibleListMode ? (
            <div className="universe-panel-pad" style={{ overflowY: 'auto', flex: '1 1 auto', maxBlockSize: 'calc(100dvh - 180px)' }}>
              <div className="surface-card">
                <span className="card-kicker">
                  Доступный режим навигации (Keyboard / Screen Reader · {Math.min(listWindowLimit, displayedNodes.length)} / {displayedNodes.length})
                </span>
                <div style={{ display: 'grid', gap: '0.45rem', marginTop: '0.6rem' }}>
                  {displayedNodes.slice(0, listWindowLimit).map((n) => (
                    <div key={n.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', padding: '0.55rem 0.7rem', borderRadius: 10, border: '1px solid var(--border-hairline)', background: n.id === selectedId ? 'var(--accent-soft)' : 'transparent' }}>
                      <div>
                        <strong>{n.title}</strong>
                        <div className="question-hint">
                          {NODE_KIND_LABELS[n.nodeKind]} · {n.verificationStatus} · {n.privacyScope}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        <button type="button" className="universe-pill" onClick={() => selectAndTrack(n)}>Открыть</button>
                        {n.archived && <button type="button" className="universe-pill" onClick={() => void handleRestoreNode(n.id)}>Восстановить</button>}
                      </div>
                    </div>
                  ))}
                  {displayedNodes.length > listWindowLimit && (
                    <button type="button" className="btn-secondary" onClick={() => setListWindowLimit((v) => v + 200)}>
                      Показать ещё ({displayedNodes.length - listWindowLimit} осталось)
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div style={{ position: 'relative', width: '100%', display: 'flex', height: 'clamp(420px, 60dvh, 520px)', background: '#030303', borderRadius: '14px', overflow: 'hidden' }}>
              {(() => {
                const cycleShapes: Array<'rings' | 'web' | 'tree'> = ['rings', 'web', 'tree'];
                const shapeNames: Record<'rings' | 'web' | 'tree', string> = {
                  rings: '01 · Сфера',
                  web: '02 · Паутина',
                  tree: '03 · Дерево',
                };
                const curIdx = Math.max(0, cycleShapes.indexOf(visualShape as 'rings' | 'web' | 'tree'));
                const stepShape = (delta: number) => {
                  const next = cycleShapes[(curIdx + delta + cycleShapes.length) % cycleShapes.length];
                  setVisualShape(next);
                  try { localStorage.setItem('dp:universe-shape', next); } catch {}
                };
                return (
                  <>
                    <button
                      type="button"
                      className="obs-entry-arrow obs-entry-arrow--left"
                      style={{ zIndex: 20 }}
                      aria-label="Предыдущая форма космоса"
                      onClick={() => stepShape(-1)}
                    >
                      ‹
                    </button>
                    <button
                      type="button"
                      className="obs-entry-arrow obs-entry-arrow--right"
                      style={{ zIndex: 20 }}
                      aria-label="Следующая форма космоса"
                      onClick={() => stepShape(1)}
                    >
                      ›
                    </button>
                    <div
                      style={{
                        position: 'absolute',
                        top: '0.85rem',
                        left: '50%',
                        transform: 'translateX(-50%)',
                        zIndex: 12,
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.62rem',
                        letterSpacing: '0.18em',
                        textTransform: 'uppercase',
                        color: 'rgba(255,255,255,0.52)',
                        pointerEvents: 'none',
                      }}
                    >
                      {shapeNames[cycleShapes[curIdx]]}
                    </div>
                  </>
                );
              })()}
              {visualShape === 'rings' ? (
                <div style={{ position: 'relative', width: '100%', height: '100%' }}>
                  {!showCreateForm && (
                    <LifeRingsOverlay
                      initialized={seedStage > 0}
                      storageKey={ringsStorageKey}
                      onInitialize={() => bumpSeedStage(1)}
                      onRingAdded={() => {
                        if (seedStage < 6) bumpSeedStage();
                      }}
                      guideHintsEnabled={guideHintsEnabled}
                      guideHintsDismissed={guideHintsDismissed}
                      onDismissGuideHint={onDismissGuideHint}
                    />
                  )}
                </div>
              ) : visualShape === 'web' || visualShape === 'tree' || visualShape === 'vortex' ? (
                <div style={{ position: 'relative', width: '100%', height: '100%' }}>
                  <ObsidianHeroCanvas
                    activeScene={visualShape === 'web' ? 1 : visualShape === 'tree' ? 3 : 0}
                    paused={prefs.motionPaused}
                    growthCap={growthCapValue}
                    showLabels={false}
                    calmMode={true}
                    allowWheelPassThrough={true}
                    externalNodes={displayedNodes.slice(0, 18).map((n, idx) => ({
                      id: n.id,
                      code: `N${String(idx + 1).padStart(2, '0')}`,
                      label: n.title,
                    }))}
                    onFocusNode={(hub) => {
                      if (!hub) {
                        setHeroFocusedCode(null);
                        return;
                      }
                      setHeroFocusedCode(hub.code);
                      if (hub.externalId) {
                        const hit = nodes.find((n) => n.id === hub.externalId);
                        if (hit) selectAndTrack(hit);
                      }
                    }}
                  />
                  {heroFocusedCode && (
                    <button
                      type="button"
                      className="obs-entry-reset-pill"
                      style={{ top: '1rem', left: '1rem', transform: 'none' }}
                      onClick={() => {
                        triggerHudResetView();
                        setHeroFocusedCode(null);
                      }}
                    >
                      Reset View · {heroFocusedCode}
                    </button>
                  )}
                  {!showCreateForm && seedStage === 0 && (
                    <div
                      style={{
                        position: 'absolute',
                        inset: 'auto 0 2rem 0',
                        zIndex: 8,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '0.5rem',
                        pointerEvents: 'none',
                      }}
                    >
                      <button
                        type="button"
                        className="abs-cta-pill"
                        style={{ marginTop: 0, padding: '0.68rem 2.1rem', pointerEvents: 'auto' }}
                        onClick={() => bumpSeedStage(1)}
                      >
                        Создать первую сферу
                      </button>
                      <span className="obs-mono-label" style={{ opacity: 0.78, fontSize: '0.75rem', textAlign: 'center', maxWidth: 300 }}>
                        {visualShape === 'tree'
                          ? 'Вселенная собирается из сфер, тем и заметок. Начни с первой.'
                          : 'Вселенная собирается из сфер, тем и заметок. Начни с первой.'}
                      </span>
                    </div>
                  )}
                </div>
              ) : visualShape === 'timeline' ? (
                <div style={{ position: 'relative', flex: '1 1 auto', width: '100%', height: '100%', minHeight: '580px' }}>
                  <OrbitalRingsGalaxyCanvas
                    mode="timeline"
                    nodes={displayedNodes.map((n) => ({
                      id: n.id,
                      title: n.title,
                      group: NODE_KIND_LABELS[n.nodeKind] || 'Звезда',
                      color: nodeColors[n.id],
                      story: n.description || undefined,
                    }))}
                    paused={prefs.motionPaused}
                    density={prefs.starDensity}
                    glow={glowLevel}
                    accentHex={accentHex}
                    onSelectNode={(nodeId) => {
                      const hit = nodes.find((n) => n.id === nodeId);
                      if (hit) selectAndTrack(hit);
                    }}
                    height="100%"
                  />
                </div>
              ) : visualShape === 'nebula' ? (
                <div style={{ position: 'relative', flex: '1 1 auto', width: '100%', height: '100%', minHeight: '580px' }}>
                  <ObsidianHeroCanvas
                    activeScene={0}
                    paused={prefs.motionPaused}
                    showLabels={false}
                    calmMode={true}
                    allowWheelPassThrough={false}
                    externalNodes={displayedNodes.slice(0, 18).map((n, idx) => ({
                      id: n.id,
                      code: `N${String(idx + 1).padStart(2, '0')}`,
                      label: n.title,
                    }))}
                    onFocusNode={(hub) => {
                      if (!hub) {
                        setHeroFocusedCode(null);
                        return;
                      }
                      setHeroFocusedCode(hub.code);
                      if (hub.externalId) {
                        const hit = nodes.find((n) => n.id === hub.externalId);
                        if (hit) selectAndTrack(hit);
                      }
                    }}
                  />
                  {!showCreateForm && (
                    <div
                      style={{
                        position: 'absolute',
                        inset: 'auto 0 2.4rem 0',
                        zIndex: 8,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '0.6rem',
                        pointerEvents: 'none',
                      }}
                    >
                      <button
                        type="button"
                        className="obs-btn-white"
                        style={{ pointerEvents: 'auto' }}
                        onClick={() => {
                          setCreateKind('star');
                          setShowCreateForm(true);
                        }}
                      >
                        Создать первую сферу
                      </button>
                      <span className="obs-mono-label" style={{ opacity: 0.78, fontSize: '0.75rem', textAlign: 'center', maxWidth: 300 }}>
                        Вселенная собирается из сфер, тем и заметок. Нажми, чтобы добавить первую.
                      </span>
                    </div>
                  )}
                </div>
              ) : visualShape === 'terrain' || visualShape === 'orb' ? (
                <div
                  style={{ position: 'relative', flex: '1 1 auto', width: '100%', height: '100%', minHeight: '580px' }}
                >
                  <OrbitalCoreCanvas
                    mode={visualShape === 'terrain' ? 'mountain' : visualShape}
                    paused={prefs.motionPaused}
                    respectSystemReduced
                    activity={Math.min(1, 0.35 + displayedNodes.length * 0.03)}
                    className="obs-canvas-fill obs-mono-canvas"
                  />
                </div>
              ) : render3D ? (
                <React.Suspense fallback={<div style={{ padding: '2rem', color: '#cfd9e8' }}>Загрузка 3D WebGL движка...</div>}>
                  <Universe3DCanvas
                    nodes={localNeighborhoodIds ? displayedNodes.filter((n) => localNeighborhoodIds.has(n.id)) : displayedNodes}
                    edges={localNeighborhoodIds ? displayedEdges.filter((e) => localNeighborhoodIds.has(e.sourceId) && localNeighborhoodIds.has(e.targetId)) : displayedEdges}
                    antinomies={antinomies}
                    scenarios={multiverseBranches}
                    selectedNodeId={selectedId}
                    focusNodeId={focusId}
                    highlightedNodeIds={localNeighborhoodIds}
                    motionPaused={prefs.motionPaused}
                    visualQuality={prefs.visualQuality}
                    onSelectNode={selectAndTrack}
                    onDrillDownNode={(node) => {
                      void apiRequest(`/v1/graph/nodes/${node.id}/visit`, { method: 'POST' }).catch(() => {});
                      focusNode(node.id);
                    }}
                    onFallbackTo2D={(reason) => {
                      setRender3D(false);
                      setStatusBanner(reason);
                    }}
                    onProgressiveStatus={setProgressiveStatus}
                  />
                </React.Suspense>
              ) : (
                <UniverseCanvas
                  nodes={localNeighborhoodIds ? displayedNodes.filter((n) => localNeighborhoodIds.has(n.id)) : displayedNodes}
                  edges={localNeighborhoodIds ? displayedEdges.filter((e) => localNeighborhoodIds.has(e.sourceId) && localNeighborhoodIds.has(e.targetId)) : displayedEdges}
                  antinomies={antinomies}
                  selectedNodeId={selectedId}
                  connectSourceId={connectSourceId}
                  focusNodeId={focusId}
                  visualQuality={prefs.visualQuality}
                  motionPaused={prefs.motionPaused}
                  starDensity={prefs.starDensity}
                  nebulaIntensity={prefs.nebulaIntensity}
                  theme={theme}
                  onSelectNode={(n) => {
                    if (n) void apiRequest(`/v1/graph/nodes/${n.id}/visit`, { method: 'POST' }).catch(() => {});
                    selectAndTrack(n);
                  }}
                  onDrillDownNode={(node) => focusNode(node.id)}
                  onContextMenuNode={(node, x, y) => setContextMenu({ node, x, y })}
                  onConnectComplete={(s, t) => void handleConnectComplete(s, t)}
                  onCameraChange={setCamera}
                  onMoveNodeEnd={(id, x, y) => void handleMoveNodeEnd(id, x, y)}
                />
              )}

              {visualShape === 'cosmos' && (
                <UniverseMinimapHud
                  nodes={nodes}
                  selectedId={selectedId}
                  camera={camera}
                  connectSourceId={connectSourceId}
                  displayedNodesCount={displayedNodes.length}
                  displayedEdgesCount={displayedEdges.length}
                  totalNodesCount={totalNodesCount}
                  truncated={graphTruncated}
                  onCancelConnect={() => setConnectSourceId(null)}
                />
              )}

              {showCustomize && (
                <aside
                  className="obs-customize-panel"
                  aria-label="Настройка стиля вселенной"
                  style={{ position: 'absolute', top: 14, right: 14, zIndex: 25 }}
                >
                  <div className="obs-widget-head">
                    <span>Настройка вида</span>
                    <button
                      type="button"
                      aria-label="Закрыть панель настройки вида"
                      onClick={() => setShowCustomize(false)}
                      style={{ background: 'transparent', border: 0, color: 'var(--obs-muted)', cursor: 'pointer', fontSize: '0.85rem' }}
                    >
                      ✕
                    </button>
                  </div>

                  <div className="obs-mono-label">Форма</div>
                  <div className="obs-shape-grid">
                    {(
                      [
                        { id: 'rings', label: 'Кольца', hint: 'Сфера и орбиты' },
                        { id: 'web', label: 'Паутина', hint: 'Нити и кометы' },
                        { id: 'vortex', label: 'Вихрь', hint: 'Поток точек' },
                        { id: 'tree', label: 'Дерево', hint: 'Живые ветви' },
                        { id: 'timeline', label: 'Таймлайн', hint: 'Линии времени' },
                        { id: 'cosmos', label: 'Космос', hint: 'Граф 2D / 3D' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="obs-shape-tile"
                        aria-pressed={visualShape === item.id}
                        onClick={() => {
                          setVisualShape(item.id);
                          try { localStorage.setItem('dp:universe-shape', item.id); } catch {}
                        }}
                      >
                        <strong style={{ fontSize: '0.78rem' }}>{item.label}</strong>
                        <span style={{ opacity: 0.6, fontSize: '0.64rem' }}>{item.hint}</span>
                      </button>
                    ))}
                  </div>

                  <div className="obs-mono-label">Палитра</div>
                  <div className="obs-palette-grid">
                    {(
                      [
                        { id: 'frost', label: 'Иней', swatch: 'radial-gradient(circle at 35% 45%, #eaf7ff 0%, #3bb3ff 34%, #081e36 74%, #03060c 100%)', accent: '#7ce0ff' },
                        { id: 'aurora', label: 'Аврора', swatch: 'radial-gradient(circle at 30% 40%, #f6d5ff 0%, #a855f7 32%, #14b8a6 66%, #0b0718 100%)', accent: '#c084fc' },
                        { id: 'monochrome', label: 'Моно', swatch: 'radial-gradient(circle at 45% 45%, #ffffff 0%, #a1a9b8 38%, #20242c 74%, #060709 100%)', accent: '#f1f5f9' },
                        { id: 'obsidian_amber', label: 'Янтарь', swatch: 'radial-gradient(circle at 40% 45%, #fff3d6 0%, #f59e0b 36%, #5c2d12 72%, #0c0705 100%)', accent: '#fbbf24' },
                      ] as const
                    ).map((pal) => (
                      <button
                        key={pal.id}
                        type="button"
                        className="obs-palette-tile"
                        aria-pressed={visualPalette === pal.id}
                        onClick={() => {
                          setVisualPalette(pal.id);
                          setAccentHex(pal.accent);
                          try {
                            localStorage.setItem('dp:universe-palette', pal.id);
                            localStorage.setItem('dp:universe-accent', pal.accent);
                          } catch {}
                        }}
                      >
                        <span className="obs-palette-thumb" style={{ background: pal.swatch }} aria-hidden="true" />
                        <span className="obs-palette-name">{pal.label}</span>
                      </button>
                    ))}
                  </div>

                  <div className="obs-mono-label">Цвет света</div>
                  <div className="obs-swatch-row">
                    {['#eef2f9', '#7ce0ff', '#60a5fa', '#c084fc', '#f472b6', '#34d399', '#fbbf24', '#fb7185'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        className="obs-swatch-dot"
                        aria-label={`Выбрать цвет ${hex}`}
                        aria-pressed={accentHex.toLowerCase() === hex.toLowerCase()}
                        style={{ background: hex, boxShadow: accentHex.toLowerCase() === hex.toLowerCase() ? `0 0 12px ${hex}` : undefined }}
                        onClick={() => {
                          setAccentHex(hex);
                          try { localStorage.setItem('dp:universe-accent', hex); } catch {}
                        }}
                      />
                    ))}
                    <label className="obs-swatch-rainbow" title="Свой RGB цвет">
                      <input
                        type="color"
                        aria-label="Свой RGB цвет света"
                        value={accentHex}
                        onChange={(e) => {
                          const next = e.target.value;
                          setAccentHex(next);
                          try { localStorage.setItem('dp:universe-accent', next); } catch {}
                        }}
                        style={{ opacity: 0, width: '100%', height: '100%', cursor: 'pointer', position: 'absolute', inset: 0 }}
                      />
                    </label>
                  </div>

                  <label className="obs-slider-row">
                    <span>Плотность: {prefs.starDensity.toFixed(1)}</span>
                    <input
                      type="range"
                      min={0.4}
                      max={1.5}
                      step={0.1}
                      value={prefs.starDensity}
                      onChange={(e) => void updatePref({ starDensity: Number(e.target.value) })}
                    />
                  </label>

                  <label className="obs-slider-row">
                    <span>Свечение: {glowLevel.toFixed(1)}</span>
                    <input
                      type="range"
                      min={0.3}
                      max={1.5}
                      step={0.1}
                      value={glowLevel}
                      onChange={(e) => setGlowLevel(Number(e.target.value))}
                    />
                  </label>
                </aside>
              )}
            </div>
          )}

          {/* Object Inspector Drawer */}
          {selectedNode && (
            <aside className="universe-inspector" aria-label="Инспектор объекта вселенной">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                <div>
                  <span className="card-kicker">{NODE_KIND_LABELS[selectedNode.nodeKind]} · v{selectedNode.version}</span>
                  <h2 style={{ fontSize: '1.15rem', fontWeight: 600, marginTop: '0.15rem' }}>{selectedNode.title}</h2>
                </div>
                <button type="button" className="universe-pill" onClick={() => setSelectedId(null)} aria-label="Закрыть инспектор">×</button>
              </div>

              <div style={{ display: 'grid', gap: '0.5rem' }}>
                <input className="field-input" value={editDraft.title || ''} onChange={(e) => setEditDraft((p) => ({ ...p, title: e.target.value }))} placeholder="Название" />
                <textarea className="open-textarea" rows={2} value={editDraft.description || ''} onChange={(e) => setEditDraft((p) => ({ ...p, description: e.target.value }))} placeholder="Описание" />
                <textarea className="open-textarea" rows={2} value={editDraft.notes || ''} onChange={(e) => setEditDraft((p) => ({ ...p, notes: e.target.value }))} placeholder="Личные заметки (надёжно зашифровано)" />
                <div className="grid-2">
                  <select className="field-select" value={editDraft.verificationStatus || 'reported'} onChange={(e) => setEditDraft((p) => ({ ...p, verificationStatus: e.target.value as UniverseVerificationStatus }))}>
                    <option value="reported">Сообщено (reported)</option>
                    <option value="confirmed">Подтверждено (confirmed)</option>
                    <option value="inferred">Выведено (inferred)</option>
                    <option value="hypothesized">Гипотеза (hypothesized)</option>
                    <option value="unknown">Неизвестно (unknown)</option>
                    <option value="disputed">Оспорено (disputed)</option>
                  </select>
                  <select className="field-select" value={editDraft.privacyScope || 'private'} onChange={(e) => setEditDraft((p) => ({ ...p, privacyScope: e.target.value as UniversePrivacyScope }))}>
                    <option value="private">Приватно (SOLO)</option>
                    <option value="bridge_candidate">Кандидат BRIDGE</option>
                  </select>
                </div>
                <div className="grid-2">
                  <label style={{ fontSize: '0.75rem', display: 'grid', gap: '0.2rem' }}>
                    Размер ({Number(editDraft.visualSize || 1).toFixed(1)})
                    <input type="range" min="0.5" max="2.6" step="0.1" value={Number(editDraft.visualSize || 1)} onChange={(e) => setEditDraft((p) => ({ ...p, visualSize: Number(e.target.value) }))} />
                  </label>
                  <label style={{ fontSize: '0.75rem', display: 'grid', gap: '0.2rem' }}>
                    Цвет свечения
                    <input type="color" value={editDraft.visualColor || '#7db1ff'} onChange={(e) => setEditDraft((p) => ({ ...p, visualColor: e.target.value }))} style={{ width: '100%', height: 32, border: 'none', background: 'transparent' }} />
                  </label>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                  <button type="button" className="universe-pill universe-pill--accent" onClick={() => void handleSaveInspector()}>Сохранить</button>
                  <button type="button" className="universe-pill" onClick={() => { setConnectSourceId(selectedNode.id); setStatusBanner('Режим связи: нажмите на целевую звезду.'); }}>
                    Связать
                  </button>
                  <button type="button" className="universe-pill" onClick={() => { setCreateParentId(selectedNode.id); setCreateKind('branch'); setShowCreateForm(true); }}>
                    + Ветвь
                  </button>
                  {selectedNode.archived ? (
                    <button type="button" className="universe-pill" onClick={() => void handleRestoreNode(selectedNode.id)}>Восстановить</button>
                  ) : (
                    <button type="button" className="btn-danger-ghost" onClick={() => void handleArchiveNode(selectedNode)}>В архив</button>
                  )}
                </div>
              </div>

              <div className="insight-meta-details">
                <strong>Добавить связь к другому контексту:</strong>
                <div style={{ display: 'grid', gap: '0.35rem', marginTop: '0.35rem' }}>
                  <select className="field-select" value={linkTargetId} onChange={(e) => setLinkTargetId(e.target.value)}>
                    <option value="">Выберите объект...</option>
                    {nodes.filter((n) => n.id !== selectedNode.id && !n.archived).slice(0, 80).map((n) => (
                      <option key={n.id} value={n.id}>{n.title}</option>
                    ))}
                  </select>
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <select className="field-select" value={linkKind} onChange={(e) => setLinkKind(e.target.value as UniverseRelationKind)}>
                      <option value="cross_context">cross_context</option>
                      <option value="resonates">resonates</option>
                      <option value="supports">supports</option>
                      <option value="influences">influences</option>
                      <option value="contrasts">contrasts</option>
                      <option value="evidence_for">evidence_for</option>
                    </select>
                    <button type="button" className="universe-pill" disabled={!linkTargetId} onClick={() => void handleConnectComplete(selectedNode.id, linkTargetId).then(() => setLinkTargetId(''))}>
                      + Связь
                    </button>
                  </div>
                </div>
              </div>

              {selectedEdges.length > 0 && (
                <div className="insight-meta-details">
                  <strong>Связи ({selectedEdges.length}):</strong>
                  <ul style={{ margin: '0.3rem 0 0', paddingInlineStart: '1rem', display: 'grid', gap: '0.22rem' }}>
                    {selectedEdges.slice(0, 10).map((e) => {
                      const otherId = e.sourceId === selectedNode.id ? e.targetId : e.sourceId;
                      const other = nodes.find((n) => n.id === otherId);
                  return (
                        <li key={e.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '0.3rem' }}>
                          <button type="button" className="universe-crumb-btn" style={{ padding: 0, textAlign: 'left' }} onClick={() => other && focusNode(other.id)}>
                            {e.relationKind} → {other?.title || otherId}
                          </button>
                          <button type="button" className="universe-crumb-btn" aria-label={`Удалить связь с ${other?.title || otherId}`} onClick={() => void apiRequest(`/api/universe/edges/${e.id}`, { method: 'DELETE' }).then(() => loadGraph())}>×</button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              <div className="insight-meta-details">
                <strong>Объединить с другим объектом:</strong>
                <div style={{ display: 'flex', gap: '0.35rem', marginTop: '0.3rem' }}>
                  <select className="field-select" value={mergeTargetId} onChange={(e) => setMergeTargetId(e.target.value)}>
                    <option value="">Цель объединения...</option>
                    {nodes.filter((n) => n.id !== selectedNode.id && !n.archived).slice(0, 60).map((n) => (
                      <option key={n.id} value={n.id}>{n.title}</option>
                    ))}
                  </select>
                  <button type="button" className="universe-pill" disabled={!mergeTargetId} onClick={() => void handleMerge()}>Слить</button>
                </div>
              </div>

              <div className="insight-meta-details">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                  <strong>Astrocortex:</strong>
                  <button type="button" className="universe-crumb-btn" onClick={() => void toggleFavorite(selectedNode.id)}>
                    {favoriteIds.has(selectedNode.id) ? 'Убрать из избранного' : 'В избранное'}
                  </button>
                </div>
                <strong>Происхождение и история:</strong>
                <div style={{ marginTop: '0.25rem' }}>
                  Источник: {selectedNode.sourceKind} · {selectedNode.evidenceBasis || 'не указано'}
                </div>
                <ul style={{ margin: '0.3rem 0 0', paddingInlineStart: '1rem' }}>
                  {selectedNode.history.slice(-4).map((h, i) => (
                    <li key={i}>{h.at.slice(0, 10)} · {h.action}</li>
                  ))}
                </ul>
              </div>
            </aside>
          )}
        </div>
      )}

      {subMode === 'constellations' && (
        <PersonalityConstellationsView
          onFocusNodeInUniverse={(id) => focusNode(id)}
          onAddStarToLayer={async (layerId, title, description) => {
            await apiRequest('/api/universe/nodes', {
              method: 'POST',
              body: JSON.stringify({
                title,
                description,
                nodeKind: 'star',
                starType: 'observation',
                domainId: 'deep_personality_dynamics',
                personalityLayer: layerId,
                verificationStatus: 'reported',
              }),
            });
            await loadGraph();
          }}
        />
      )}

      {subMode === 'proposals' && (
        <div className="universe-panel-pad universe-enter" style={{ display: 'grid', gap: '1rem', maxWidth: '820px' }}>
          <div className="surface-card surface-card--elevated" style={{ display: 'grid', gap: '0.7rem' }}>
            <span className="card-kicker">Разбор вселенной по твоему запросу</span>
            <h2 className="card-heading">Напиши, что сейчас происходит</h2>
            <p className="muted-text" style={{ margin: 0 }}>
              ИИ не навязывает лишние гипотезы сам. Опиши ситуацию — и он поможет разложить её по сферам и предложить шаги, которые ты сам подтвердишь или отклонишь.
            </p>
            <form
              style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}
              onSubmit={(e) => {
                e.preventDefault();
                if (!aiDraftPrompt.trim()) return;
                void handleGenerateProposals();
              }}
            >
              <input
                type="text"
                className="life-rings-input"
                style={{ minHeight: '42px', fontSize: '0.88rem' }}
                placeholder="Например: постоянное напряжение в отношениях и с учёбой..."
                value={aiDraftPrompt}
                onChange={(e) => setAiDraftPrompt(e.target.value)}
              />
              <button type="submit" className="btn-accent" disabled={busyAi || !aiDraftPrompt.trim()}>
                {busyAi ? 'Разбираю...' : 'Разобрать с ИИ'}
              </button>
            </form>
          </div>

          {proposals.length > 0 && (
            <div style={{ display: 'grid', gap: '0.85rem' }}>
              {proposals.map((p) => (
                <article key={p.id} className="surface-card" style={{ display: 'grid', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem' }}>
                    <span className="card-kicker">{p.proposalKind} · {p.status} · confidence: {p.confidence}</span>
                    <span className="question-hint">{p.provenance}</span>
                  </div>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 600 }}>{p.title}</h3>
                  <p style={{ margin: 0, fontSize: '0.9rem' }}>{p.description}</p>
                  <div className="insight-meta-details">
                    <div><strong>За:</strong> {p.supportingEvidence.join('; ') || '—'}</div>
                    <div><strong>Против / ограничения:</strong> {p.counterevidence.join('; ') || '—'}</div>
                    <div><strong>Альтернативные объяснения:</strong> {p.alternativeExplanations.join('; ') || '—'}</div>
                  </div>
                  {p.status === 'pending' && (
                    <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                      <button type="button" className="universe-pill universe-pill--accent" onClick={() => void handleDecideProposal(p.id, 'accept')}>Принять как гипотезу</button>
                      <button type="button" className="universe-pill" onClick={() => void handleDecideProposal(p.id, 'dispute')}>Оспорить</button>
                      <button type="button" className="btn-danger-ghost" onClick={() => void handleDecideProposal(p.id, 'reject')}>Отвергнуть</button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Right-click context menu */}
      {contextMenu && (
        <div
          ref={menuRef}
          className="universe-context-menu"
          style={{ left: Math.min(contextMenu.x, window.innerWidth - 220), top: Math.min(contextMenu.y, window.innerHeight - 200) }}
          role="menu"
        >
          <button type="button" onClick={() => { focusNode(contextMenu.node.id); setContextMenu(null); }}>Открыть / Фокус</button>
          <button type="button" onClick={() => { setConnectSourceId(contextMenu.node.id); setContextMenu(null); }}>Связать с другим объектом</button>
          <button type="button" onClick={() => { setCreateParentId(contextMenu.node.id); setCreateKind('branch'); setShowCreateForm(true); setContextMenu(null); }}>Создать ветвь отсюда</button>
          <button type="button" onClick={() => { setCreateParentId(contextMenu.node.id); setCreateKind('subfolder'); setShowCreateForm(true); setContextMenu(null); }}>Создать подзвезду внутри</button>
          {!contextMenu.node.archived && (
            <button type="button" onClick={() => { void handleArchiveNode(contextMenu.node); setContextMenu(null); }}>Переместить в архив</button>
          )}
        </div>
      )}
    </main>
  );
};

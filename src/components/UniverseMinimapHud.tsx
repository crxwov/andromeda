import React, { useEffect, useRef } from 'react';
import type { UniverseNode } from '../../shared/types';

interface UniverseMinimapHudProps {
  nodes: UniverseNode[];
  selectedId: string | null;
  camera: { x: number; y: number; zoom: number };
  connectSourceId: string | null;
  displayedNodesCount: number;
  displayedEdgesCount: number;
  totalNodesCount?: number;
  truncated?: boolean;
  onCancelConnect: () => void;
}

const MAP_W = 1300;
const MAP_H = 1000;
const HALF_W = MAP_W / 2;
const HALF_H = MAP_H / 2;

const MinimapDotsCanvas: React.FC<{ nodes: UniverseNode[]; selectedId: string | null }> = React.memo(
  ({ nodes, selectedId }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const nLen = nodes.length;
      // Draw all nodes up to 4000 directly; beyond that stride-sample non-structural stars for instant <2ms redraw
      const stride = nLen > 4000 ? Math.ceil(nLen / 4000) : 1;
      for (let i = 0; i < nLen; i++) {
        const n = nodes[i];
        const isStruct = n.nodeKind === 'galaxy' || n.nodeKind === 'system' || n.id === selectedId;
        if (!isStruct && stride > 1 && i % stride !== 0) continue;
        const cx = ((n.posX + HALF_W) / MAP_W) * w;
        const cy = ((n.posY + HALF_H) / MAP_H) * h;
        if (cx < -4 || cx > w + 4 || cy < -4 || cy > h + 4) continue;
        ctx.fillStyle = n.id === selectedId ? '#ffffff' : 'rgba(255, 255, 255, 0.68)';
        ctx.globalAlpha = n.nodeKind === 'galaxy' ? 0.95 : 0.55;
        const r = n.nodeKind === 'galaxy' ? 3.2 : n.nodeKind === 'system' ? 1.8 : 1.1;
        ctx.fillRect(cx - r * 0.5, cy - r * 0.5, r, r);
      }
      ctx.globalAlpha = 1;
    }, [nodes, selectedId]);

    return (
      <canvas
        ref={canvasRef}
        width={195}
        height={150}
        style={{ position: 'absolute', inset: 0, inlineSize: '100%', blockSize: '100%', display: 'block' }}
      />
    );
  }
);
MinimapDotsCanvas.displayName = 'MinimapDotsCanvas';

export const UniverseMinimapHud: React.FC<UniverseMinimapHudProps> = ({
  nodes,
  selectedId,
  camera,
  connectSourceId,
  displayedNodesCount,
  displayedEdgesCount,
  totalNodesCount,
  truncated,
  onCancelConnect,
}) => (
  <div className="universe-hud-bottom">
    <div className="universe-minimap" aria-hidden="true" style={{ position: 'relative' }}>
      <MinimapDotsCanvas nodes={nodes} selectedId={selectedId} />
      <svg viewBox="-650 -500 1300 1000" style={{ position: 'absolute', inset: 0, inlineSize: '100%', blockSize: '100%' }}>
        <rect
          x={camera.x - 420 / Math.max(0.4, camera.zoom)}
          y={camera.y - 260 / Math.max(0.4, camera.zoom)}
          width={840 / Math.max(0.4, camera.zoom)}
          height={520 / Math.max(0.4, camera.zoom)}
          fill="none"
          stroke="rgba(255,255,255,0.78)"
          strokeWidth="12"
          rx="14"
        />
      </svg>
    </div>

    <div className="universe-hud-chip" title="Размер, яркость и связи не являются оценкой важности или доказанной причинностью">
      {connectSourceId ? (
        <>
          <span>Выберите вторую звезду для связи</span>
          <button type="button" className="universe-crumb-btn" onClick={onCancelConnect}>Отмена</button>
        </>
      ) : (
        <span>
          Масштаб: {Math.round(camera.zoom * 100)}% · {displayedNodesCount}
          {truncated && totalNodesCount && totalNodesCount > displayedNodesCount ? `/${totalNodesCount}` : ''} об. ·{' '}
          {displayedEdgesCount} св. · не причинность
        </span>
      )}
    </div>
  </div>
);

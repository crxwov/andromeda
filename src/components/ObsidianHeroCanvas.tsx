import React, { useEffect, useRef, useState } from 'react';
import { CoreEngine } from '../webgl/CoreEngine';
import {
  getHudConfig,
  subscribeHudConfig,
  subscribeHudRegrow,
  subscribeHudResetView,
} from '../webgl/hudStore';
import type { ExternalHubLabel, HeroSceneIndex, HubNodeMeta } from '../webgl/types';

export type ObsidianHeroSceneIndex = HeroSceneIndex;

export interface ObsidianHeroCanvasProps {
  activeScene: ObsidianHeroSceneIndex;
  paused?: boolean;
  className?: string;
  scrollParallax?: number;
  growthCap?: number;
  showLabels?: boolean;
  calmMode?: boolean;
  allowWheelPassThrough?: boolean;
  externalNodes?: ExternalHubLabel[];
  onFpsSample?: (fps: number) => void;
  onFocusNode?: (node: HubNodeMeta | null) => void;
  onHoverNode?: (node: HubNodeMeta | null) => void;
}

export const ObsidianHeroCanvas: React.FC<ObsidianHeroCanvasProps> = ({
  activeScene,
  paused = false,
  className,
  scrollParallax = 0,
  growthCap = 1.5,
  showLabels = true,
  calmMode = false,
  allowWheelPassThrough = true,
  externalNodes,
  onFpsSample,
  onFocusNode,
  onHoverNode,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const labelLayerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CoreEngine | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);

  // Keep latest callbacks in refs so engine never re-mounts on callback identity churn
  const onFpsRef = useRef(onFpsSample);
  const onFocusRef = useRef(onFocusNode);
  const onHoverRef = useRef(onHoverNode);
  const initialSceneRef = useRef(activeScene);
  const initialWheelRef = useRef(allowWheelPassThrough);

  onFpsRef.current = onFpsSample;
  onFocusRef.current = onFocusNode;
  onHoverRef.current = onHoverNode;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let engine: CoreEngine | null = null;
    try {
      engine = new CoreEngine(
        container,
        labelLayerRef.current,
        initialSceneRef.current,
        getHudConfig(),
        {
          onFpsSample: (fps) => onFpsRef.current?.(fps),
          onFocusChange: (node) => onFocusRef.current?.(node),
          onHoverChange: (node) => onHoverRef.current?.(node),
          onContextLostChange: (lost) => setContextLost(lost),
        },
        { allowWheelPassThrough: initialWheelRef.current }
      );
      engineRef.current = engine;
      setWebglError(null);
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL initialization failed');
      return;
    }

    const unsubCfg = subscribeHudConfig((cfg) => {
      engine?.applyConfig(cfg);
    });
    const unsubRegrow = subscribeHudRegrow(() => {
      engine?.triggerRegrow();
    });
    const unsubReset = subscribeHudResetView(() => {
      engine?.resetView();
    });

    return () => {
      unsubCfg();
      unsubRegrow();
      unsubReset();
      engine?.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setScene(activeScene);
  }, [activeScene]);

  useEffect(() => {
    engineRef.current?.setPaused(paused);
  }, [paused]);

  useEffect(() => {
    engineRef.current?.setScrollParallax(scrollParallax);
  }, [scrollParallax]);

  useEffect(() => {
    engineRef.current?.setGrowthCap(growthCap);
  }, [growthCap]);

  useEffect(() => {
    engineRef.current?.setLabelsEnabled(showLabels);
  }, [showLabels]);

  useEffect(() => {
    engineRef.current?.setCalmMode(calmMode);
  }, [calmMode]);

  useEffect(() => {
    engineRef.current?.setExternalHubLabels(externalNodes ?? null);
  }, [externalNodes]);

  return (
    <div
      className={className ? `obs-webgl-root ${className}` : 'obs-webgl-root'}
      style={{ position: 'relative', width: '100%', height: '100%', background: '#030303' }}
    >
      <div
        ref={containerRef}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      />
      <div
        ref={labelLayerRef}
        className="obs-3d-label-layer"
        aria-hidden="true"
      />
      {(webglError || contextLost) && (
        <div
          role="alert"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'rgba(255,255,255,0.72)',
            fontFamily: 'var(--font-mono)',
            fontSize: '0.72rem',
            letterSpacing: '0.14em',
            background: 'rgba(3,3,3,0.9)',
            pointerEvents: 'none',
          }}
        >
          {contextLost
            ? 'КОНТЕКСТ WEBGL ВРЕМЕННО ПОТЕРЯН — ВОССТАНАВЛИВАЕМ…'
            : `WEBGL UNAVAILABLE: ${webglError}`}
        </div>
      )}
    </div>
  );
};

export default ObsidianHeroCanvas;

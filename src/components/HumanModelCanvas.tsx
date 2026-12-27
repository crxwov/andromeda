import React, { useEffect, useRef, useState } from 'react';
import { BodyView3D, type HumanLayerId } from '../webgl/BodyView3D';

export type { HumanLayerId };

export interface HumanModelCanvasProps {
  activeLayer?: HumanLayerId | null;
  onSelectLayer?: (layer: HumanLayerId) => void;
  paused?: boolean;
  className?: string;
  height?: number | string;
}

export const HumanModelCanvas: React.FC<HumanModelCanvasProps> = ({
  activeLayer = 'state',
  onSelectLayer,
  paused = false,
  className,
  height = 520,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BodyView3D | null>(null);
  const onSelectRef = useRef(onSelectLayer);
  const initialLayerRef = useRef<HumanLayerId>(activeLayer ?? 'state');
  const [webglError, setWebglError] = useState<string | null>(null);

  onSelectRef.current = onSelectLayer;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    try {
      const engine = new BodyView3D(container, initialLayerRef.current, (layer) => {
        onSelectRef.current?.(layer);
      });
      engineRef.current = engine;
      setWebglError(null);
      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL initialization failed');
    }
  }, []);

  useEffect(() => {
    if (activeLayer) {
      engineRef.current?.setActiveLayer(activeLayer);
    }
  }, [activeLayer]);

  useEffect(() => {
    engineRef.current?.setPaused(paused);
  }, [paused]);

  return (
    <div
      className={className ? `obs-body3d-wrap ${className}` : 'obs-body3d-wrap'}
      style={{
        position: 'relative',
        width: '100%',
        height: typeof height === 'number' ? `${height}px` : height,
        minHeight: '420px',
        background: '#030303',
        overflow: 'hidden',
      }}
    >
      <div
        ref={containerRef}
        aria-label="Интерактивная 3D-голограмма модели человека"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      />

      <div className="obs-body3d-hud" aria-hidden="true">
        <span>3D HOLOGRAM · {activeLayer ? activeLayer.toUpperCase() : 'ALL'}</span>
        <span>DRAG TO ROTATE</span>
      </div>

      {webglError && (
        <div
          role="alert"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'rgba(255,255,255,0.6)',
            fontFamily: 'var(--font-mono)',
            fontSize: '0.7rem',
            letterSpacing: '0.12em',
            background: '#030303',
            pointerEvents: 'none',
          }}
        >
          WEBGL UNAVAILABLE: {webglError}
        </div>
      )}
    </div>
  );
};

export default HumanModelCanvas;

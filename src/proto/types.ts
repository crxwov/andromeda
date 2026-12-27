export type ScalePreset = 'universe' | 'galaxy' | 'constellation' | 'star';

export type QualityProfile = 'ULTRA' | 'HIGH' | 'BALANCED' | 'MOBILE' | 'REDUCED_MOTION';

export type DataOrigin =
  | 'real_catalog'
  | 'procedural_environment'
  | 'demo_psychological_node'
  | 'optical_effect';

export type StarSpectralClass = 'O' | 'B' | 'A' | 'F' | 'G' | 'K' | 'M';

export interface StarNodeData {
  id: string;
  name: string;
  designation: string;
  origin: DataOrigin;
  spectralClass: StarSpectralClass;
  temperatureK: number;
  magnitude: number;
  radiusScale: number;
  position: [number, number, number];
  distanceLy?: number;
  constellationTag: string;
  summary: string;
  /** Optional demo psychological domain tag (only for demo_psychological_node) */
  psychTag?: string;
}

export interface ConstellationLinkData {
  id: string;
  sourceId: string;
  targetId: string;
  origin: DataOrigin;
  label: string;
}

export interface DistantGalaxyDescriptor {
  id: string;
  name: string;
  origin: DataOrigin;
  type: 'spiral' | 'barred_spiral' | 'elliptical';
  position: [number, number, number];
  rotation: [number, number, number];
  radius: number;
  armCount: number;
  tilt: number;
  coreColorHex: string;
  armColorHex: string;
  starCountFactor: number;
}

export interface QualitySpec {
  id: QualityProfile;
  label: string;
  heroGalaxyStars: number;
  heroDustBillboards: number;
  backgroundStars: number;
  distantGalaxies: number;
  nebulaLayers: number;
  maxPixelRatio: number;
  bloomEnabled: boolean;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  freezeMotion: boolean;
}

export interface EngineTelemetry {
  fps: number;
  scale: ScalePreset;
  cameraDistance: number;
  quality: QualityProfile;
  starCountRendered: number;
  drawCalls: number;
  hdrEnabled: boolean;
  motionPaused: boolean;
}

export interface SelectedEntityInfo {
  node: StarNodeData;
  screenX: number;
  screenY: number;
}

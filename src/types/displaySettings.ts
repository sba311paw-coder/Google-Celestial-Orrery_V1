import { SurfaceColorMode } from '../three/proceduralTextures';

export interface OrreryDisplaySettings {
  showOrbits: boolean;
  showTrails: boolean;
  showLabels: boolean;
  showHabitableZone: boolean;
  showOrreryDial: boolean;
  showEclipticGrid: boolean;
  showGravityWell: boolean;
  showLagrangePoints: boolean;
  showL4L5Labels: boolean;
  showLagrangeContours: boolean;
  showHillSphere: boolean;
  showStabilityHeatmap: boolean;
  showHeliopause: boolean;
  parallaxView: boolean;
  sunIntensity: number;
  ambientLightEnabled: boolean;
  dynamicLighting: boolean;
  showVelocityVectors: boolean;
  showRings: boolean;
  showConstellations: boolean;
  showResonances: boolean;
  showSpectralClasses: boolean;
  showRotation: boolean;
  starClusterView: boolean;
  surfaceColorMode: SurfaceColorMode;
}

export type BooleanDisplaySettingKey = {
  [K in keyof OrreryDisplaySettings]: OrreryDisplaySettings[K] extends boolean ? K : never;
}[keyof OrreryDisplaySettings];

export const DEFAULT_DISPLAY_SETTINGS: OrreryDisplaySettings = {
  showOrbits: true,
  showTrails: true,
  showLabels: true,
  showHabitableZone: true,
  showOrreryDial: true,
  showEclipticGrid: false,
  showGravityWell: false,
  showLagrangePoints: false,
  showL4L5Labels: true,
  showLagrangeContours: false,
  showHillSphere: false,
  showStabilityHeatmap: false,
  showHeliopause: false,
  parallaxView: false,
  sunIntensity: 1.0,
  ambientLightEnabled: true,
  dynamicLighting: true,
  showVelocityVectors: false,
  showRings: true,
  showConstellations: false,
  showResonances: true,
  showSpectralClasses: false,
  showRotation: false,
  starClusterView: false,
  surfaceColorMode: 'true-color',
};

import { LightDelayScaleMode } from '../data/lightTravelDelay';
import {
  DEFAULT_LIGHTING_ENVIRONMENT,
  LightingEnvironmentPresetId,
} from '../data/lightingEnvironment';
import { SurfaceColorMode } from '../three/proceduralTextures';

export interface OrreryDisplaySettings {
  showOrbits: boolean;
  showCircularOrbits: boolean;
  showTrails: boolean;
  fadeOrbit: boolean;
  orbitColors: Record<string, string>;
  showLabels: boolean;
  showHabitableZone: boolean;
  showOrreryDial: boolean;
  showEclipticGrid: boolean;
  showGravityWell: boolean;
  showLagrangePoints: boolean;
  showSunEarthLagrange: boolean;
  showL4L5Labels: boolean;
  showLagrangeContours: boolean;
  showLagrangePath: boolean;
  showHillSphere: boolean;
  showStabilityHeatmap: boolean;
  showHeliopause: boolean;
  parallaxView: boolean;
  sunIntensity: number;
  starGlowIntensity: number;
  showBloomLensFlares: boolean;
  lightingEnvironment: LightingEnvironmentPresetId;
  ambientLightEnabled: boolean;
  dynamicLighting: boolean;
  showVelocityVectors: boolean;
  showTidalForces: boolean;
  showRings: boolean;
  showConstellations: boolean;
  showResonances: boolean;
  showResonanceMap: boolean;
  showPeriodHistogram: boolean;
  showCollisionProximity: boolean;
  showSpectralClasses: boolean;
  showRotation: boolean;
  starClusterView: boolean;
  lightTravelDelay: boolean;
  lightDelayScale: LightDelayScaleMode;
  surfaceColorMode: SurfaceColorMode;
}

export type BooleanDisplaySettingKey = {
  [K in keyof OrreryDisplaySettings]: OrreryDisplaySettings[K] extends boolean ? K : never;
}[keyof OrreryDisplaySettings];

export const DEFAULT_DISPLAY_SETTINGS: OrreryDisplaySettings = {
  showOrbits: true,
  showCircularOrbits: false,
  showTrails: true,
  fadeOrbit: false,
  orbitColors: {},
  showLabels: true,
  showHabitableZone: true,
  showOrreryDial: true,
  showEclipticGrid: false,
  showGravityWell: false,
  showLagrangePoints: false,
  showSunEarthLagrange: false,
  showL4L5Labels: true,
  showLagrangeContours: false,
  showLagrangePath: false,
  showHillSphere: false,
  showStabilityHeatmap: false,
  showHeliopause: false,
  parallaxView: false,
  sunIntensity: 1.0,
  starGlowIntensity: 1.0,
  showBloomLensFlares: true,
  lightingEnvironment: DEFAULT_LIGHTING_ENVIRONMENT,
  ambientLightEnabled: true,
  dynamicLighting: true,
  showVelocityVectors: false,
  showTidalForces: false,
  showRings: true,
  showConstellations: false,
  showResonances: true,
  showResonanceMap: false,
  showPeriodHistogram: false,
  showCollisionProximity: false,
  showSpectralClasses: false,
  showRotation: false,
  starClusterView: false,
  lightTravelDelay: false,
  lightDelayScale: 'visual',
  surfaceColorMode: 'true-color',
};

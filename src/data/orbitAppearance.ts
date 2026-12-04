import { CelestialBodyData, StarSystemData } from './systems';

export interface OrbitColorSwatch {
  hex: string;
  label: string;
}

/**
 * High-contrast, dark-space-legible astronomy palette for differentiating
 * planetary orbital paths and motion trails in dense multi-planet systems.
 */
export const ORBIT_COLOR_SWATCHES: readonly OrbitColorSwatch[] = [
  { hex: '#38bdf8', label: 'Cyan' },
  { hex: '#34d399', label: 'Emerald' },
  { hex: '#f59e0b', label: 'Amber' },
  { hex: '#f472b6', label: 'Magenta' },
  { hex: '#a78bfa', label: 'Violet' },
  { hex: '#fb7185', label: 'Crimson' },
  { hex: '#2dd4bf', label: 'Teal' },
  { hex: '#facc15', label: 'Gold' },
  { hex: '#fb923c', label: 'Coral' },
  { hex: '#818cf8', label: 'Indigo' },
];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidHexColor(value: string | undefined | null): value is string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value.trim());
}

export function normalizeHexColor(hex: string): string {
  return hex.trim().toLowerCase();
}

/**
 * Default orbit and trail hex color for a planet when no custom override is set.
 * Habitable-zone planets default to emerald (#34d399); all others use their swatch color.
 */
export function getDefaultOrbitColorHex(
  body: Pick<CelestialBodyData, 'inHabitableZone' | 'swatchColor'>
): string {
  if (body.inHabitableZone) return '#34d399';
  return isValidHexColor(body.swatchColor) ? normalizeHexColor(body.swatchColor) : '#38bdf8';
}

/**
 * Resolves the active orbit/trail hex color for a planet, applying any valid
 * user override from `customColors` and falling back to the planet's default color.
 */
export function resolveOrbitColorHex(
  body: Pick<CelestialBodyData, 'id' | 'inHabitableZone' | 'swatchColor'>,
  customColors: Record<string, string> | undefined
): string {
  const custom = customColors?.[body.id];
  if (isValidHexColor(custom)) {
    return normalizeHexColor(custom);
  }
  return getDefaultOrbitColorHex(body);
}

/**
 * Returns true if the planet currently has a valid custom color that differs
 * from its default orbital color.
 */
export function hasCustomOrbitColor(
  body: Pick<CelestialBodyData, 'id' | 'inHabitableZone' | 'swatchColor'>,
  customColors: Record<string, string> | undefined
): boolean {
  const custom = customColors?.[body.id];
  if (!isValidHexColor(custom)) return false;
  return normalizeHexColor(custom) !== getDefaultOrbitColorHex(body);
}

/**
 * Counts how many planets in the given star system have customized orbit colors.
 */
export function countCustomizedOrbitsInSystem(
  system: StarSystemData,
  customColors: Record<string, string> | undefined
): number {
  if (!customColors) return 0;
  let count = 0;
  for (let i = 0; i < system.planets.length; i++) {
    if (hasCustomOrbitColor(system.planets[i], customColors)) {
      count++;
    }
  }
  return count;
}

/**
 * Assigns a distinct high-contrast swatch to every planet in `system` while
 * preserving existing custom overrides for planets in other star systems.
 */
export function generateHighContrastSystemOrbitColors(
  system: StarSystemData,
  existingColors: Record<string, string> = {}
): Record<string, string> {
  const next: Record<string, string> = { ...existingColors };
  const paletteLen = ORBIT_COLOR_SWATCHES.length;
  for (let i = 0; i < system.planets.length; i++) {
    const planet = system.planets[i];
    next[planet.id] = ORBIT_COLOR_SWATCHES[i % paletteLen].hex;
  }
  return next;
}

/**
 * Clears all custom orbit color overrides for planets in `system` while
 * preserving overrides belonging to other star systems.
 */
export function clearSystemOrbitColors(
  system: StarSystemData,
  existingColors: Record<string, string> = {}
): Record<string, string> {
  const next: Record<string, string> = { ...existingColors };
  for (let i = 0; i < system.planets.length; i++) {
    delete next[system.planets[i].id];
  }
  return next;
}

/**
 * Computes the opacity multiplier (0..1) along a closed elliptical orbit path
 * as a function of orbital age behind the planet (`ageFraction` in [0, 1),
 * where 0 = planet's current position and values approaching 1 = oldest path segment).
 *
 * Matches the GLSL fragment shader in `buildPlanetGroup`.
 */
export function computeFadeOrbitPathAlpha(ageFraction: number, fadeOrbit: boolean): number {
  if (!fadeOrbit) return 1.0;
  const wrapped = ((ageFraction % 1) + 1) % 1;
  return 0.04 + 0.96 * Math.exp(-wrapped * 3.8);
}

/**
 * Computes the vertex intensity/opacity weight (0..1) for a swept orbital motion trail
 * where `tNorm = 0` is the oldest recorded sample and `tNorm = 1` is the planet's
 * current position.
 *
 * When `fadeOrbit` is enabled, older segments decay sharply to 0 for clean visual
 * clarity during long-term simulations.
 */
export function computeFadeOrbitTrailWeight(tNorm: number, fadeOrbit: boolean): number {
  const t = Math.max(0, Math.min(1, tNorm));
  if (!fadeOrbit) {
    return 0.04 + 0.96 * t * t;
  }
  return Math.pow(t, 3.8);
}

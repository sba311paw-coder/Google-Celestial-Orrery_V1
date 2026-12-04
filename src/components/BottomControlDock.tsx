import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Compass,
  Glasses,
  Navigation,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import {
  buildFastTravelDestinations,
  FastTravelTransitState,
  filterFastTravelDestinations,
  formatFastTravelDistanceAU,
  formatFastTravelPeriod,
} from '../data/fastTravel';
import { HabitabilityTier } from '../data/habitability';
import {
  clearSystemOrbitColors,
  countCustomizedOrbitsInSystem,
  generateHighContrastSystemOrbitColors,
  hasCustomOrbitColor,
  ORBIT_COLOR_SWATCHES,
  resolveOrbitColorHex,
} from '../data/orbitAppearance';
import {
  computeSpectralStarGlowPalette,
  DEFAULT_STAR_GLOW_INTENSITY,
  MAX_STAR_GLOW_INTENSITY,
  MIN_STAR_GLOW_INTENSITY,
} from '../data/starGlow';
import { LIGHTING_ENVIRONMENT_PRESETS } from '../data/lightingEnvironment';
import { computeLuminosityClassOpticalProfile } from '../data/stellarBloomOptics';
import { StarSystemData } from '../data/systems';
import { WebXrStatusSnapshot } from '../three/webXrController';
import {
  BooleanDisplaySettingKey,
  OrreryDisplaySettings,
} from '../types/displaySettings';
import { CameraViewMode } from './OrreryViewport';

interface BottomControlDockProps {
  system: StarSystemData;
  systems: StarSystemData[];
  focusedBodyId: string | null;
  onSelectBody: (bodyId: string | null) => void;
  onFastTravel: (systemId: string, planetId: string) => void;
  fastTravelTransit: FastTravelTransitState | null;
  onResetOverview: () => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  timeScaleDaysPerSec: number;
  onChangeTimeScale: (val: number) => void;
  onResetEpoch: () => void;
  displaySettings: OrreryDisplaySettings;
  onToggleSetting: (key: BooleanDisplaySettingKey) => void;
  onUpdateSettings: (patch: Partial<OrreryDisplaySettings>) => void;
  cameraViewMode: CameraViewMode;
  onChangeCameraViewMode: (mode: CameraViewMode) => void;
  discoveryMode?: boolean;
  discoveryMatchIds?: Record<string, HabitabilityTier>;
  dockCollapsed: boolean;
  onToggleDockCollapsed: () => void;
  webXrStatus: WebXrStatusSnapshot;
  onToggleVrMode: () => void;
  onDismissVrNotice: () => void;
}

const CAMERA_VIEW_MODES: Array<{ id: CameraViewMode; label: string }> = [
  { id: 'top-down', label: 'Top-Down' },
  { id: 'isometric', label: 'Isometric' },
  { id: 'system-follow', label: 'System Follow' },
];

const SPEED_PRESETS = [
  { label: '0.2 d/s', value: 0.2 },
  { label: '1 d/s', value: 1 },
  { label: '10 d/s', value: 10 },
  { label: '60 d/s', value: 60 },
  { label: '1 yr/s', value: 365.25 },
];

// Logarithmic slider mapping: slider [0..100] <-> [0.05 .. 730] days/sec
function speedToSlider(speed: number): number {
  const abs = Math.max(0.05, Math.min(730, Math.abs(speed)));
  return ((Math.log10(abs) - Math.log10(0.05)) / (Math.log10(730) - Math.log10(0.05))) * 100;
}

function sliderToSpeed(sliderVal: number): number {
  const t = Math.max(0, Math.min(100, sliderVal)) / 100;
  const minLog = Math.log10(0.05);
  const maxLog = Math.log10(730);
  return Math.pow(10, minLog + t * (maxLog - minLog));
}

function formatTimeScale(daysPerSec: number): string {
  const sign = daysPerSec < 0 ? '-' : '';
  const abs = Math.abs(daysPerSec);
  if (abs < 1) return `${sign}${abs.toFixed(2)} d/s`;
  if (abs < 10) return `${sign}${abs.toFixed(1)} d/s`;
  if (abs >= 360 && abs <= 370) return `${sign}1.0 yr/s`;
  if (abs > 370) return `${sign}${(abs / 365.25).toFixed(1)} yr/s`;
  return `${sign}${Math.round(abs)} d/s`;
}

export const BottomControlDock: React.FC<BottomControlDockProps> = ({
  system,
  systems,
  focusedBodyId,
  onSelectBody,
  onFastTravel,
  fastTravelTransit,
  onResetOverview,
  isPlaying,
  onTogglePlay,
  timeScaleDaysPerSec,
  onChangeTimeScale,
  onResetEpoch,
  displaySettings,
  onToggleSetting,
  onUpdateSettings,
  cameraViewMode,
  onChangeCameraViewMode,
  discoveryMode = false,
  discoveryMatchIds,
  dockCollapsed,
  onToggleDockCollapsed,
  webXrStatus,
  onToggleVrMode,
  onDismissVrNotice,
}) => {
  const [fastTravelOpen, setFastTravelOpen] = useState(false);
  const [fastTravelScope, setFastTravelScope] = useState<'current' | 'all'>('current');
  const [fastTravelQuery, setFastTravelQuery] = useState('');
  const fastTravelPopoverRef = useRef<HTMLDivElement | null>(null);
  const fastTravelBtnRef = useRef<HTMLButtonElement | null>(null);

  const [orbitColorsOpen, setOrbitColorsOpen] = useState(false);
  const orbitColorsPopoverRef = useRef<HTMLDivElement | null>(null);
  const orbitColorsBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (dockCollapsed) {
      setFastTravelOpen(false);
      setOrbitColorsOpen(false);
    }
  }, [dockCollapsed]);

  useEffect(() => {
    if (!fastTravelOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !fastTravelPopoverRef.current?.contains(target) &&
        !fastTravelBtnRef.current?.contains(target)
      ) {
        setFastTravelOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setFastTravelOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [fastTravelOpen]);

  useEffect(() => {
    if (!orbitColorsOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !orbitColorsPopoverRef.current?.contains(target) &&
        !orbitColorsBtnRef.current?.contains(target)
      ) {
        setOrbitColorsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOrbitColorsOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [orbitColorsOpen]);

  const fastTravelDestinations = useMemo(
    () => buildFastTravelDestinations(systems, system.id, fastTravelScope),
    [systems, system.id, fastTravelScope]
  );

  const visibleFastTravelDestinations = useMemo(
    () => filterFastTravelDestinations(fastTravelDestinations, fastTravelQuery),
    [fastTravelDestinations, fastTravelQuery]
  );
  const {
    showOrbits,
    showCircularOrbits,
    showTrails,
    fadeOrbit,
    orbitColors,
    showLabels,
    showHabitableZone,
    showOrreryDial,
    showEclipticGrid,
    showGravityWell,
    showLagrangePoints,
    showSunEarthLagrange,
    showL4L5Labels,
    showLagrangeContours,
    showLagrangePath,
    showHillSphere,
    showStabilityHeatmap,
    showHeliopause,
    parallaxView,
    sunIntensity,
    starGlowIntensity,
    showBloomLensFlares,
    lightingEnvironment,
    ambientLightEnabled,
    dynamicLighting,
    showVelocityVectors,
    showTidalForces,
    showRings,
    showConstellations,
    showResonances,
    showResonanceMap,
    showPeriodHistogram,
    showCollisionProximity,
    showSpectralClasses,
    showRotation,
    starClusterView,
    lightTravelDelay,
    lightDelayScale,
    surfaceColorMode,
  } = displaySettings;

  const direction = timeScaleDaysPerSec < 0 ? -1 : 1;
  const absSpeed = Math.abs(timeScaleDaysPerSec);
  const sliderVal = speedToSlider(absSpeed);

  const handleFlipDirection = () => {
    onChangeTimeScale(-timeScaleDaysPerSec);
  };

  const bodies = [system.star, ...system.planets];
  const activeStarGlow = useMemo(
    () => computeSpectralStarGlowPalette(system.star.spectralOrClass, system.starTempK),
    [system.star.spectralOrClass, system.starTempK]
  );
  const activeStarOptics = useMemo(
    () =>
      computeLuminosityClassOpticalProfile(
        system.star.spectralOrClass,
        system.starLuminositySolar
      ),
    [system.star.spectralOrClass, system.starLuminositySolar]
  );

  const customizedOrbitCount = useMemo(
    () => countCustomizedOrbitsInSystem(system, orbitColors),
    [system, orbitColors]
  );

  const handleSetPlanetOrbitColor = (planetId: string, hex: string) => {
    onUpdateSettings({
      orbitColors: {
        ...orbitColors,
        [planetId]: hex.toLowerCase(),
      },
    });
  };

  const handleResetPlanetOrbitColor = (planetId: string) => {
    const next = { ...orbitColors };
    delete next[planetId];
    onUpdateSettings({ orbitColors: next });
  };

  const handleAutoContrastOrbitColors = () => {
    onUpdateSettings({
      orbitColors: generateHighContrastSystemOrbitColors(system, orbitColors),
    });
  };

  const handleResetSystemOrbitColors = () => {
    onUpdateSettings({
      orbitColors: clearSystemOrbitColors(system, orbitColors),
    });
  };

  return (
    <div className="pointer-events-none fixed bottom-9 left-1/2 -translate-x-1/2 z-30 w-[min(1260px,calc(100vw-0.75rem))] sm:w-[min(1260px,96vw)]">
      {/* Fast Travel Destination Picker Popover (unclipped above the dock) */}
      {fastTravelOpen && !dockCollapsed && (
        <div className="flex justify-start mb-2 px-0.5">
          <div
            ref={fastTravelPopoverRef}
            role="dialog"
            aria-label="Fast Travel destination selector"
            className="pointer-events-auto w-[min(368px,calc(100vw-1.5rem))] rounded-xl border border-sky-400/50 bg-[#0a0f1c]/98 text-slate-100 shadow-2xl overflow-hidden"
          >
            {/* Popover Header */}
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90">
              <div className="flex items-center gap-2 min-w-0">
                <Navigation className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <h3 className="font-display text-xs font-semibold text-white truncate">
                    Fast Travel
                  </h3>
                  <p className="text-[10px] text-slate-400 truncate">
                    Select a planet to animate camera &amp; center frame
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFastTravelOpen(false)}
                aria-label="Close Fast Travel menu"
                className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Scope Toggle + Quick Filter */}
            <div className="px-3 py-2 space-y-2 border-b border-slate-800/80 bg-[#070b14]">
              <div
                role="group"
                aria-label="Fast Travel destination scope"
                className="flex items-center gap-1 p-0.5 rounded-lg border border-slate-800 bg-[#0a0f1c]"
              >
                <button
                  type="button"
                  aria-pressed={fastTravelScope === 'current'}
                  onClick={() => setFastTravelScope('current')}
                  className={`flex-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    fastTravelScope === 'current'
                      ? 'bg-sky-500/20 text-sky-100 border border-sky-400/55'
                      : 'text-slate-400 border border-transparent hover:text-slate-200'
                  }`}
                >
                  {system.shortLabel} ({system.planets.length})
                </button>
                <button
                  type="button"
                  aria-pressed={fastTravelScope === 'all'}
                  onClick={() => setFastTravelScope('all')}
                  className={`flex-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    fastTravelScope === 'all'
                      ? 'bg-sky-500/20 text-sky-100 border border-sky-400/55'
                      : 'text-slate-400 border border-transparent hover:text-slate-200'
                  }`}
                >
                  All Systems ({systems.reduce((sum, s) => sum + s.planets.length, 0)})
                </button>
              </div>

              {fastTravelScope === 'all' && (
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={fastTravelQuery}
                    onChange={(e) => setFastTravelQuery(e.target.value)}
                    placeholder="Filter planet or star system..."
                    aria-label="Filter destination planets"
                    className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-slate-800 bg-[#0a0f1c] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/65"
                  />
                  {fastTravelQuery && (
                    <button
                      type="button"
                      onClick={() => setFastTravelQuery('')}
                      aria-label="Clear planet filter"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Destination Planet List */}
            <div className="max-h-[240px] sm:max-h-[280px] overflow-y-auto orrery-scroll divide-y divide-slate-800/70">
              {visibleFastTravelDestinations.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-slate-400">
                  No destination planets match "{fastTravelQuery}".
                </div>
              ) : (
                visibleFastTravelDestinations.map((dest) => {
                  const isCurrentFocus =
                    dest.systemId === system.id && focusedBodyId === dest.planetId;
                  return (
                    <button
                      key={dest.key}
                      type="button"
                      onClick={() => {
                        setFastTravelOpen(false);
                        setFastTravelQuery('');
                        onFastTravel(dest.systemId, dest.planetId);
                      }}
                      className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2 text-left transition-colors cursor-pointer group ${
                        isCurrentFocus
                          ? 'bg-sky-500/15 text-white'
                          : 'hover:bg-slate-800/65 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-white/20"
                          style={{ backgroundColor: dest.swatchColor }}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-semibold text-white truncate">
                              {dest.planetName}
                            </span>
                            {dest.isHabitableZone && (
                              <span className="font-mono-tabular text-[9px] font-semibold text-emerald-300 shrink-0">
                                HZ
                              </span>
                            )}
                            {isCurrentFocus && (
                              <span className="font-mono-tabular text-[9px] text-sky-300 shrink-0">
                                Focused
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {fastTravelScope === 'all' && (
                              <span className="text-slate-300 font-medium">
                                {dest.systemShortLabel} ·{' '}
                              </span>
                            )}
                            <span>{dest.planetType}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right font-mono-tabular">
                          <div className="text-[11px] font-medium text-sky-300">
                            {formatFastTravelDistanceAU(dest.semiMajorAxisAU)}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {formatFastTravelPeriod(dest.orbitalPeriodDays)}
                          </div>
                        </div>
                        <ArrowRight
                          className="w-3.5 h-3.5 text-slate-600 group-hover:text-sky-300 transition-colors shrink-0"
                          aria-hidden="true"
                        />
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Planetary Orbital Path Color Picker Popover (unclipped above the dock) */}
      {orbitColorsOpen && !dockCollapsed && (
        <div className="flex justify-end mb-2 px-0.5">
          <div
            ref={orbitColorsPopoverRef}
            role="dialog"
            aria-label="Planetary orbital path color customization"
            className="pointer-events-auto w-[min(430px,calc(100vw-1.5rem))] rounded-xl border border-cyan-400/45 bg-[#0a0f1c]/98 text-slate-100 shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90">
              <div className="flex items-center gap-2 min-w-0">
                <Palette className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <h3 className="font-display text-xs font-semibold text-white truncate">
                    Orbital Path Colors
                  </h3>
                  <p className="text-[10px] text-slate-400 truncate">
                    {system.shortLabel} · Customize orbit ellipses &amp; swept trails
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOrbitColorsOpen(false)}
                aria-label="Close orbital path color picker"
                className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Quick System Actions */}
            <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-800/80 bg-slate-900/50">
              <span className="text-[10px] font-mono-tabular text-slate-400">
                {customizedOrbitCount > 0
                  ? `${customizedOrbitCount} of ${system.planets.length} customized`
                  : `${system.planets.length} planetary orbits`}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleAutoContrastOrbitColors}
                  title="Assign distinct high-contrast orbit colors to every planet in this system"
                  className="flex items-center gap-1 px-2 py-1 rounded-md border border-cyan-500/40 bg-cyan-500/12 hover:bg-cyan-500/22 text-[10px] font-medium text-cyan-200 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  <span>Auto-Contrast</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetSystemOrbitColors}
                  disabled={customizedOrbitCount === 0}
                  title="Reset all orbit colors in this system to default"
                  className={`flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-medium transition-colors ${
                    customizedOrbitCount > 0
                      ? 'border-slate-700 bg-slate-900/90 text-slate-200 hover:text-white hover:border-slate-600 cursor-pointer'
                      : 'border-slate-800/70 bg-slate-900/40 text-slate-600 cursor-not-allowed'
                  }`}
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {/* Per-Planet Color Controls */}
            <div className="max-h-[256px] overflow-y-auto orrery-scroll divide-y divide-slate-800/70">
              {system.planets.map((planet) => {
                const activeHex = resolveOrbitColorHex(planet, orbitColors);
                const isCustom = hasCustomOrbitColor(planet, orbitColors);
                return (
                  <div
                    key={planet.id}
                    className="flex items-center justify-between gap-2.5 px-3.5 py-2 hover:bg-slate-800/35 transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <label
                        className="relative w-6 h-6 rounded-md border border-slate-600/80 overflow-hidden shrink-0 cursor-pointer ring-1 ring-white/10 hover:ring-cyan-400/60 transition-shadow"
                        style={{ backgroundColor: activeHex }}
                        title={`Pick custom orbit color for ${planet.name}`}
                      >
                        <input
                          type="color"
                          value={activeHex}
                          aria-label={`${planet.name} orbital path color`}
                          onChange={(e) => handleSetPlanetOrbitColor(planet.id, e.target.value)}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        />
                      </label>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-medium text-slate-100 truncate">
                            {planet.name}
                          </span>
                          {planet.inHabitableZone && (
                            <span className="font-mono-tabular text-[9px] font-semibold text-emerald-300 shrink-0">
                              HZ
                            </span>
                          )}
                        </div>
                        <div className="font-mono-tabular text-[10px] text-slate-400 uppercase">
                          {activeHex}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {ORBIT_COLOR_SWATCHES.slice(0, 6).map((swatch) => {
                        const selected = activeHex === swatch.hex;
                        return (
                          <button
                            key={swatch.hex}
                            type="button"
                            onClick={() => handleSetPlanetOrbitColor(planet.id, swatch.hex)}
                            aria-label={`Set ${planet.name} orbit color to ${swatch.label}`}
                            title={swatch.label}
                            className={`w-4 h-4 rounded-sm transition-transform cursor-pointer ${
                              selected
                                ? 'ring-2 ring-white scale-110'
                                : 'ring-1 ring-white/15 hover:scale-110'
                            }`}
                            style={{ backgroundColor: swatch.hex }}
                          />
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => handleResetPlanetOrbitColor(planet.id)}
                        disabled={!isCustom}
                        aria-label={`Reset ${planet.name} orbit color to default`}
                        title={isCustom ? 'Reset to default color' : 'Using default color'}
                        className={`ml-1 p-1 rounded border transition-colors ${
                          isCustom
                            ? 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white hover:border-slate-500 cursor-pointer'
                            : 'border-transparent text-slate-700 cursor-default'
                        }`}
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Footer: Fade Orbit Quick Toggle */}
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 border-t border-slate-800/90 bg-slate-950/70">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-medium text-slate-200">Fade Orbit</span>
                  <span
                    aria-hidden="true"
                    className="h-1 w-14 rounded-full"
                    style={{
                      background: fadeOrbit
                        ? 'linear-gradient(90deg, rgba(56,189,248,0.06) 0%, rgba(56,189,248,0.95) 100%)'
                        : 'rgba(148,163,184,0.35)',
                    }}
                  />
                </div>
                <p className="text-[10px] text-slate-400 truncate">
                  Gradually fade older orbit &amp; trail segments (Shift+O)
                </p>
              </div>
              <button
                type="button"
                aria-pressed={fadeOrbit}
                onClick={() => onToggleSetting('fadeOrbit')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer shrink-0 ${
                  fadeOrbit
                    ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                    : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                {fadeOrbit ? 'On' : 'Off'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Fast Travel Camera Transit Indicator */}
      {fastTravelTransit && !fastTravelOpen && (
        <div className="flex justify-center mb-1.5 px-2">
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto flex items-center gap-2 px-3 py-1 rounded-lg border border-sky-400/50 bg-[#0a0f1c]/95 text-xs text-slate-100 shadow-lg"
          >
            <Navigation className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: fastTravelTransit.swatchColor }}
            />
            <span className="font-medium whitespace-nowrap">
              Fast traveling to {fastTravelTransit.planetName}
            </span>
            <span className="hidden sm:inline text-[11px] text-slate-400 font-mono-tabular">
              · {fastTravelTransit.systemShortLabel}
            </span>
          </div>
        </div>
      )}

      {webXrStatus.errorMessage && (
        <div className="flex justify-center mb-1.5 px-2">
          <div
            role="status"
            className="pointer-events-auto flex items-center gap-2 max-w-xl px-3 py-1.5 rounded-lg border border-violet-500/45 bg-[#0a0f1c]/95 text-xs text-slate-200 shadow-lg"
          >
            <Glasses className="w-3.5 h-3.5 text-violet-300 shrink-0" aria-hidden="true" />
            <span className="leading-snug">{webXrStatus.errorMessage}</span>
            <button
              type="button"
              onClick={onDismissVrNotice}
              aria-label="Dismiss VR status message"
              className="p-0.5 rounded text-slate-400 hover:text-white transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="overflow-hidden">
      <div
        className={`pb-1.5 sm:pb-2 transition-transform duration-300 ease-out ${
          dockCollapsed ? 'translate-y-[calc(100%-26px)]' : 'translate-y-0'
        }`}
      >
      {/* Collapse / Expand Tab */}
      <div className="flex justify-center">
        <button
          type="button"
          onClick={onToggleDockCollapsed}
          className="pointer-events-auto flex items-center gap-1.5 px-3 py-1 rounded-t-lg border border-b-0 border-slate-800/90 bg-[#0a0f1c]/95 text-[11px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5 text-cyan-400" />
              <span>Show Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              <span>Hide Controls</span>
            </>
          )}
        </button>
      </div>

      {/* Main Dock Container */}
      <div className="pointer-events-auto rounded-xl border border-slate-800/90 bg-[#0a0f1c]/95 px-2.5 sm:px-3.5 py-2 sm:py-2.5 shadow-2xl space-y-2 max-h-[44dvh] sm:max-h-[52dvh] lg:max-h-none overflow-y-auto lg:overflow-visible orrery-scroll">
        {/* Row 1: Body Quick-Focus Strip + Camera View Selector */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto orrery-scroll pb-0.5 w-full sm:w-auto sm:flex-1 min-w-0">
            <button
              type="button"
              onClick={onResetOverview}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                focusedBodyId === null
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/50'
                  : 'bg-slate-900/90 text-slate-300 border border-slate-800 hover:border-slate-700 hover:text-white'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Overview</span>
            </button>

            <button
              ref={fastTravelBtnRef}
              type="button"
              aria-expanded={fastTravelOpen}
              aria-haspopup="dialog"
              onClick={() => {
                setOrbitColorsOpen(false);
                setFastTravelOpen((open) => !open);
              }}
              title="Fast Travel to a destination planet with smooth centered camera transition"
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
                fastTravelOpen || fastTravelTransit
                  ? 'bg-sky-500/22 text-sky-100 border border-sky-400/60'
                  : 'bg-sky-500/10 text-sky-200 border border-sky-500/35 hover:bg-sky-500/20 hover:border-sky-400/55'
              }`}
            >
              <Navigation className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
              <span>{fastTravelTransit ? 'Traveling...' : 'Fast Travel'}</span>
            </button>

            <div className="w-px h-4 bg-slate-800 shrink-0 mx-0.5" />

            {bodies.map((body) => {
              const active = focusedBodyId === body.id;
              const matchTier = discoveryMode ? discoveryMatchIds?.[body.id] : undefined;
              const isDimmed = discoveryMode && body.kind !== 'star' && !matchTier && !active;
              const bodyBtnClass = active
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/60'
                : matchTier === 'earth-like'
                  ? 'bg-emerald-500/15 text-emerald-100 border border-emerald-400/60 hover:bg-emerald-500/25'
                  : matchTier === 'hz-exomoon'
                    ? 'bg-sky-500/15 text-sky-100 border border-sky-400/55 hover:bg-sky-500/25'
                    : matchTier === 'hz-edge'
                      ? 'bg-amber-500/15 text-amber-100 border border-amber-400/55 hover:bg-amber-500/25'
                      : isDimmed
                        ? 'bg-slate-900/50 text-slate-400 border border-slate-800/70 opacity-45 hover:opacity-90 hover:text-white'
                        : 'bg-slate-900/70 text-slate-300 border border-slate-800/80 hover:border-slate-700 hover:text-white';
              return (
                <button
                  key={body.id}
                  type="button"
                  onClick={() => onSelectBody(body.id)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${bodyBtnClass}`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: body.swatchColor }}
                  />
                  <span>{body.name.replace('TRAPPIST-1 ', 'T1-').replace('Kepler-186 ', 'K186-').replace('55 Cancri ', '55 Cnc ')}</span>
                  {matchTier && (
                    <span
                      className={`font-mono-tabular text-[10px] ${
                        matchTier === 'earth-like'
                          ? 'text-emerald-300'
                          : matchTier === 'hz-exomoon'
                            ? 'text-sky-300'
                            : 'text-amber-300'
                      }`}
                    >
                      HZ
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="hidden sm:block w-px h-5 bg-slate-800 shrink-0" />

          {/* Camera Perspective Selector + Immersive WebXR VR Mode Toggle */}
          <div className="flex items-center gap-1.5 self-start sm:self-auto shrink-0 flex-wrap sm:flex-nowrap">
            <div
              role="group"
              aria-label="Camera perspective"
              className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14] shrink-0"
            >
              {CAMERA_VIEW_MODES.map((mode) => {
                const active = cameraViewMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => onChangeCameraViewMode(mode.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                        : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                    }`}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onToggleVrMode}
              disabled={webXrStatus.isTransitioning}
              aria-pressed={webXrStatus.isPresenting}
              title={
                webXrStatus.isPresenting
                  ? `Exit immersive WebXR VR view of ${system.name}`
                  : webXrStatus.support === 'supported'
                    ? `Enter immersive WebXR VR view of ${system.name}`
                    : 'Toggle immersive WebXR VR mode (requires WebXR headset)'
              }
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 ${
                webXrStatus.isPresenting
                  ? 'bg-violet-500/25 border-violet-400/70 text-violet-100'
                  : webXrStatus.support === 'supported'
                    ? 'bg-violet-500/12 border-violet-500/45 text-violet-200 hover:bg-violet-500/22 hover:border-violet-400/60'
                    : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
              }`}
            >
              <Glasses
                className={`w-3.5 h-3.5 shrink-0 ${
                  webXrStatus.isPresenting
                    ? 'text-violet-200'
                    : webXrStatus.support === 'supported'
                      ? 'text-violet-300'
                      : 'text-slate-400'
                }`}
                aria-hidden="true"
              />
              <span>{webXrStatus.isTransitioning ? 'VR...' : 'VR Mode'}</span>
              {!webXrStatus.isTransitioning && (
                <span
                  className={`font-mono-tabular ${
                    webXrStatus.isPresenting
                      ? 'text-violet-200'
                      : webXrStatus.support === 'supported'
                        ? 'text-violet-300'
                        : 'text-slate-500'
                  }`}
                >
                  {webXrStatus.isPresenting ? 'On' : 'Off'}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Row 2: Time-Scale Playback & Layer Visibility Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1.5 border-t border-slate-800/80">
          {/* Playback & Speed Group */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onTogglePlay}
              title={isPlaying ? 'Pause simulation (Space)' : 'Play simulation (Space)'}
              className="flex items-center justify-center w-8 h-8 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-medium transition-colors shrink-0 cursor-pointer"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>

            <button
              type="button"
              onClick={handleFlipDirection}
              title="Reverse time direction (R)"
              className={`px-2 py-1 rounded-md text-[11px] font-mono-tabular border transition-colors shrink-0 cursor-pointer whitespace-nowrap ${
                direction < 0
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              {direction < 0 ? 'REV' : 'FWD'}
            </button>

            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={100}
                step={0.5}
                value={sliderVal}
                aria-label="Simulation time scale"
                onChange={(e) => {
                  const nextMag = sliderToSpeed(Number(e.target.value));
                  onChangeTimeScale(nextMag * direction);
                }}
                className="orrery-slider w-24 sm:w-32"
              />
              <span
                className={`font-mono-tabular text-xs font-medium w-[68px] text-right whitespace-nowrap transition-colors ${
                  isPlaying && absSpeed > 500 ? 'text-fuchsia-300' : 'text-cyan-300'
                }`}
              >
                {isPlaying ? formatTimeScale(timeScaleDaysPerSec) : 'Paused'}
              </span>
            </div>

            <div className="hidden md:flex items-center gap-1 pl-1">
              {SPEED_PRESETS.map((preset) => {
                const isSelected = Math.abs(absSpeed - preset.value) / preset.value < 0.08;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onChangeTimeScale(preset.value * direction)}
                    className={`px-2 py-1 rounded text-[11px] font-mono-tabular transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-slate-700 text-white'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/70'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onResetEpoch}
              title="Reset orbital epoch (0)"
              className="p-1.5 rounded-md border border-slate-800 bg-slate-900/90 text-slate-400 hover:text-white hover:border-slate-700 transition-colors cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Layer Visibility Toggles */}
          <div className="flex flex-nowrap sm:flex-wrap items-center gap-1 overflow-x-auto sm:overflow-visible orrery-scroll w-full sm:w-auto pb-0.5 sm:pb-0">
            {(
              [
                { label: 'Orbits', shortcut: 'O', active: showOrbits, key: 'showOrbits' },
                { label: 'Trails', shortcut: 'T', active: showTrails, key: 'showTrails' },
                { label: 'Fade Orbit', shortcut: 'Shift+O', active: fadeOrbit, key: 'fadeOrbit' },
                { label: 'Labels', shortcut: 'L', active: showLabels, key: 'showLabels' },
                { label: 'HZ Band', shortcut: 'Z', active: showHabitableZone, key: 'showHabitableZone' },
                { label: 'Dial', shortcut: 'D', active: showOrreryDial, key: 'showOrreryDial' },
                { label: 'Ecliptic Grid', shortcut: 'E', active: showEclipticGrid, key: 'showEclipticGrid' },
              ] as Array<{
                label: string;
                shortcut: string;
                active: boolean;
                key: BooleanDisplaySettingKey;
              }>
            ).map((item) => (
              <button
                key={item.label}
                type="button"
                aria-pressed={item.active}
                onClick={() => onToggleSetting(item.key)}
                title={
                  item.key === 'fadeOrbit'
                    ? 'Gradually reduce opacity of older orbital path & trail segments (Shift+O)'
                    : `Toggle ${item.label} (${item.shortcut})`
                }
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  item.active
                    ? item.key === 'fadeOrbit'
                      ? 'bg-cyan-500/18 border-cyan-400/55 text-cyan-200'
                      : 'bg-slate-800 border-slate-600 text-slate-100'
                    : 'bg-slate-900/60 border-slate-800/80 text-slate-500 hover:text-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}

            <button
              type="button"
              aria-pressed={showCircularOrbits}
              onClick={() => onToggleSetting('showCircularOrbits')}
              title="Overlay dashed ideal circular orbit (e = 0) versus actual Keplerian elliptical orbit to visualize orbital eccentricity (Shift+E)"
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                showCircularOrbits
                  ? 'bg-amber-500/20 border-amber-400/60 text-amber-100'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              <svg
                viewBox="0 0 16 16"
                className="w-3.5 h-3.5 shrink-0"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  cx="8"
                  cy="8"
                  r="5.5"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  strokeDasharray="2.2 1.8"
                  strokeOpacity="0.85"
                />
                <ellipse
                  cx="6.8"
                  cy="8"
                  rx="6.1"
                  ry="4.3"
                  stroke="currentColor"
                  strokeWidth="1.2"
                />
                <circle cx="8" cy="8" r="1.2" fill="currentColor" />
              </svg>
              <span>Ideal Circle</span>
              <span
                className={`font-mono-tabular ${
                  showCircularOrbits ? 'text-amber-300' : 'text-slate-500'
                }`}
              >
                {showCircularOrbits ? 'On' : 'Off'}
              </span>
            </button>

            <button
              ref={orbitColorsBtnRef}
              type="button"
              aria-expanded={orbitColorsOpen}
              aria-haspopup="dialog"
              onClick={() => {
                setFastTravelOpen(false);
                setOrbitColorsOpen((open) => !open);
              }}
              title="Customize planetary orbital path and trail colors"
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                orbitColorsOpen || customizedOrbitCount > 0
                  ? 'bg-cyan-500/18 border-cyan-400/55 text-cyan-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              <Palette className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Orbit Colors</span>
              {customizedOrbitCount > 0 && (
                <span className="font-mono-tabular text-[10px] text-cyan-300">
                  · {customizedOrbitCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Row 3: Global Scene Lighting, Surface Albedo Mapping & Analytical Overlays */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-1.5 pt-1.5 border-t border-slate-800/80">
          <div className="flex flex-nowrap sm:flex-wrap items-center gap-2 overflow-x-auto sm:overflow-visible orrery-scroll w-full sm:w-auto min-w-0 pb-0.5 sm:pb-0">
            <label
              htmlFor="sun-intensity-slider"
              className="flex items-center gap-1.5 text-xs text-slate-300 whitespace-nowrap shrink-0"
            >
              <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
              <span>Sun</span>
              <input
                id="sun-intensity-slider"
                type="range"
                min={0}
                max={2.5}
                step={0.05}
                value={sunIntensity}
                aria-label="Sun light intensity"
                onChange={(e) => onUpdateSettings({ sunIntensity: Number(e.target.value) })}
                className="orrery-slider w-14 sm:w-16"
              />
              <span className="font-mono-tabular text-xs font-medium text-amber-300 w-9 text-right whitespace-nowrap">
                {Math.round(sunIntensity * 100)}%
              </span>
            </label>

            <div className="hidden sm:block w-px h-3.5 bg-slate-800 shrink-0" />

            <label
              htmlFor="star-glow-intensity-slider"
              title={`Adjust star glow intensity · ${activeStarGlow.mkCode} ${activeStarGlow.hueLabel} (${activeStarGlow.innerGlowHex}). Double-click value to reset to 100%.`}
              className="flex items-center gap-1.5 text-xs text-slate-300 whitespace-nowrap shrink-0"
            >
              <span
                aria-hidden="true"
                className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/20"
                style={{
                  background: `radial-gradient(circle at 42% 42%, ${activeStarGlow.coreHex} 0%, ${activeStarGlow.innerGlowHex} 52%, ${activeStarGlow.outerGlowHex} 100%)`,
                  opacity: Math.max(0.32, Math.min(1, 0.35 + starGlowIntensity * 0.45)),
                  boxShadow:
                    starGlowIntensity > 0.05
                      ? `0 0 ${Math.round(3 + starGlowIntensity * 4)}px ${activeStarGlow.innerGlowHex}`
                      : 'none',
                }}
              />
              <span>Star Glow</span>
              <input
                id="star-glow-intensity-slider"
                type="range"
                min={MIN_STAR_GLOW_INTENSITY}
                max={MAX_STAR_GLOW_INTENSITY}
                step={0.05}
                value={starGlowIntensity}
                aria-label="Star glow intensity"
                onChange={(e) => onUpdateSettings({ starGlowIntensity: Number(e.target.value) })}
                className="orrery-slider w-14 sm:w-16"
              />
              <button
                type="button"
                onDoubleClick={() =>
                  onUpdateSettings({ starGlowIntensity: DEFAULT_STAR_GLOW_INTENSITY })
                }
                title="Double-click to reset star glow to 100%"
                className="font-mono-tabular text-xs font-medium w-9 text-right whitespace-nowrap cursor-pointer hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400 rounded"
                style={{ color: activeStarGlow.innerGlowHex }}
              >
                {Math.round(starGlowIntensity * 100)}%
              </button>
              <span className="hidden md:inline font-mono-tabular text-[10px] text-slate-400 whitespace-nowrap">
                {activeStarGlow.mkCode}
              </span>
            </label>

            <button
              type="button"
              onClick={() => onToggleSetting('showBloomLensFlares')}
              aria-pressed={showBloomLensFlares}
              title={`Toggle HDR post-processing bloom & dynamic camera-angle lens flares · ${activeStarOptics.shortLabel} (Shift+B)`}
              className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                showBloomLensFlares
                  ? 'bg-amber-500/15 text-amber-200 border border-amber-400/40'
                  : 'bg-[#070b14] text-slate-400 border border-slate-800 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Bloom &amp; Flares</span>
              <span className="hidden lg:inline font-mono-tabular text-[10px] opacity-80">
                {activeStarOptics.luminosityClass}
              </span>
            </button>

            <div className="hidden sm:block w-px h-3.5 bg-slate-800 shrink-0" />

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap shrink-0">
                Lighting Environment
              </span>
              <div
                role="group"
                aria-label="Lighting environment presets"
                className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14] shrink-0"
              >
                {LIGHTING_ENVIRONMENT_PRESETS.map((preset) => {
                  const isActive = lightingEnvironment === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onUpdateSettings({ lightingEnvironment: preset.id })}
                      aria-pressed={isActive}
                      title={`${preset.label} — ${preset.description} (Shift+L)`}
                      className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                        isActive
                          ? preset.activeButtonClass
                          : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/25"
                        style={{
                          background: `linear-gradient(135deg, ${preset.swatchColors[0]} 0%, ${preset.swatchColors[0]} 48%, ${preset.swatchColors[1]} 52%, ${preset.swatchColors[1]} 100%)`,
                        }}
                      />
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="hidden sm:block w-px h-3.5 bg-slate-800 shrink-0" />

            <div
              role="group"
              aria-label="Planetary surface color mode"
              className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14] shrink-0"
            >
              <button
                type="button"
                onClick={() => onUpdateSettings({ surfaceColorMode: 'true-color' })}
                aria-pressed={surfaceColorMode === 'true-color'}
                title="Render planets in natural True Surface Color (M)"
                className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                  surfaceColorMode === 'true-color'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                    : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                True Surface Color
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ surfaceColorMode: 'false-albedo' })}
                aria-pressed={surfaceColorMode === 'false-albedo'}
                title="Switch to False Color Albedo Mapping to highlight geological surface features (M)"
                className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                  surfaceColorMode === 'false-albedo'
                    ? 'bg-amber-500/20 text-amber-200 border border-amber-400/55'
                    : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                False Color Albedo Mapping
              </button>
            </div>
          </div>

          <div className="flex flex-nowrap sm:flex-wrap items-center gap-1 overflow-x-auto sm:overflow-visible orrery-scroll w-full sm:w-auto min-w-0 pb-0.5 sm:pb-0">
            <button
              type="button"
              onClick={() => onToggleSetting('showGravityWell')}
              aria-pressed={showGravityWell}
              title="Toggle 3D spacetime curvature gravity wells around massive bodies (F)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 ${
                showGravityWell
                  ? 'bg-violet-500/20 border-violet-400/60 text-violet-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Gravity Well</span>
              <span
                className={`font-mono-tabular ${
                  showGravityWell ? 'text-violet-300' : 'text-slate-500'
                }`}
              >
                {showGravityWell ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('showHillSphere')}
              aria-pressed={showHillSphere}
              title="Toggle Hill sphere, Roche lobe & SOI boundaries; hover any body to measure capacity & radii (K)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                showHillSphere
                  ? 'bg-indigo-500/20 border-indigo-400/55 text-indigo-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Hill Sphere</span>
              <span
                className={`font-mono-tabular ${
                  showHillSphere ? 'text-indigo-300' : 'text-slate-500'
                }`}
              >
                {showHillSphere ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('showStabilityHeatmap')}
              aria-pressed={showStabilityHeatmap}
              title="Toggle Hill sphere gravitational stability heatmap gradient (cool blue stable basin to pulsed-red Roche limit) (,)"
              className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
                showStabilityHeatmap
                  ? showHillSphere
                    ? 'bg-sky-500/18 border-sky-400/60 text-sky-100'
                    : 'bg-sky-500/8 border-sky-500/35 text-sky-300/80'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span
                aria-hidden="true"
                className="w-2.5 h-1.5 rounded-sm shrink-0"
                style={{
                  background: 'linear-gradient(90deg, #2563eb 0%, #38bdf8 45%, #ef4444 100%)',
                }}
              />
              <span>Stability Heatmap</span>
              <span
                className={`font-mono-tabular ${
                  showStabilityHeatmap
                    ? showHillSphere
                      ? 'text-sky-300'
                      : 'text-sky-400/70'
                    : 'text-slate-500'
                }`}
              >
                {showStabilityHeatmap ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('showHeliopause')}
              aria-pressed={showHeliopause}
              title="Toggle heliopause & termination shock spherical boundary (B)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                showHeliopause
                  ? 'bg-sky-500/15 border-sky-400/55 text-sky-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Heliopause</span>
              <span
                className={`font-mono-tabular ${
                  showHeliopause ? 'text-sky-300' : 'text-slate-500'
                }`}
              >
                {showHeliopause ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('showLagrangePoints')}
              aria-pressed={showLagrangePoints}
              title="Toggle L1–L5 Lagrange gravitational stability points (G)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                showLagrangePoints
                  ? 'bg-emerald-500/15 border-emerald-400/55 text-emerald-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>L1–L5 Points</span>
              <span
                className={`font-mono-tabular ${
                  showLagrangePoints ? 'text-emerald-300' : 'text-slate-500'
                }`}
              >
                {showLagrangePoints ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('showSunEarthLagrange')}
              aria-pressed={showSunEarthLagrange}
              title="Overlay Sun–Earth L1–L5 gravity-balanced Lagrange point marker icons in the Solar System (Shift+G)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300/60 ${
                showSunEarthLagrange
                  ? 'bg-teal-500/20 border-teal-300/60 text-teal-100'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Sun–Earth L1–L5</span>
              <span
                className={`font-mono-tabular ${
                  showSunEarthLagrange ? 'text-teal-300' : 'text-slate-500'
                }`}
              >
                {showSunEarthLagrange ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('showL4L5Labels')}
              aria-pressed={showL4L5Labels}
              title="Independently toggle persistent camera-facing L4 & L5 Trojan labels"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 ${
                showL4L5Labels
                  ? showLagrangePoints
                    ? 'bg-emerald-500/15 border-emerald-400/55 text-emerald-200'
                    : 'bg-emerald-500/8 border-emerald-500/30 text-emerald-300/75'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>L4/L5 Labels</span>
              <span
                className={`font-mono-tabular ${
                  showL4L5Labels
                    ? showLagrangePoints
                      ? 'text-emerald-300'
                      : 'text-emerald-400/70'
                    : 'text-slate-500'
                }`}
              >
                {showL4L5Labels ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('showLagrangeContours')}
              aria-pressed={showLagrangeContours}
              title="Toggle dynamic L1–L5 Lagrange stability contour plots around gas giants & host star (J)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400/60 ${
                showLagrangeContours
                  ? 'bg-teal-500/20 border-teal-400/60 text-teal-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>L1–L5 Contours</span>
              <span
                className={`font-mono-tabular ${
                  showLagrangeContours ? 'text-teal-300' : 'text-slate-500'
                }`}
              >
                {showLagrangeContours ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('showLagrangePath')}
              aria-pressed={showLagrangePath}
              title="Toggle Lagrange Point Path mission trajectory & stability regions around primary and secondary bodies (Shift+J)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 ${
                showLagrangePath
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-100'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Lagrange Path</span>
              <span
                className={`font-mono-tabular ${
                  showLagrangePath ? 'text-emerald-300' : 'text-slate-500'
                }`}
              >
                {showLagrangePath ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('parallaxView')}
              aria-pressed={parallaxView}
              title="Toggle stellar parallax displacement visualization (P)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                parallaxView
                  ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Parallax View</span>
              <span
                className={`font-mono-tabular ${
                  parallaxView ? 'text-cyan-300' : 'text-slate-500'
                }`}
              >
                {parallaxView ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('showVelocityVectors')}
              aria-pressed={showVelocityVectors}
              title="Toggle visible velocity vector arrow & trailing lines for the focused planetary body (W)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 ${
                showVelocityVectors
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Velocity Vectors</span>
              <span
                className={`font-mono-tabular ${
                  showVelocityVectors ? 'text-emerald-300' : 'text-slate-500'
                }`}
              >
                {showVelocityVectors ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('showTidalForces')}
              aria-pressed={showTidalForces}
              title="Overlay real-time 3D tidal force vector lines from the primary star & nearby moons on the focused planet (Shift+T)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-400/60 ${
                showTidalForces
                  ? 'bg-fuchsia-500/20 border-fuchsia-400/60 text-fuchsia-100'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Tidal Forces</span>
              <span
                className={`font-mono-tabular ${
                  showTidalForces ? 'text-fuchsia-300' : 'text-slate-500'
                }`}
              >
                {showTidalForces ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('dynamicLighting')}
              aria-pressed={dynamicLighting}
              title="Toggle ray-traced planetary, ring & moon eclipse shadows (Y)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                dynamicLighting
                  ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Dynamic Lighting</span>
              <span
                className={`font-mono-tabular ${
                  dynamicLighting ? 'text-amber-300' : 'text-slate-500'
                }`}
              >
                {dynamicLighting ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('ambientLightEnabled')}
              aria-pressed={ambientLightEnabled}
              title="Toggle ambient starlight fill on planet night sides (A)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                ambientLightEnabled
                  ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Ambient Starlight</span>
              <span
                className={`font-mono-tabular ${
                  ambientLightEnabled ? 'text-cyan-300' : 'text-slate-500'
                }`}
              >
                {ambientLightEnabled ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('showRings')}
              aria-pressed={showRings}
              title="Toggle procedural 3D ring systems for gas & ice giants (I)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                showRings
                  ? 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Show Rings</span>
              <span
                className={`font-mono-tabular ${
                  showRings ? 'text-amber-300' : 'text-slate-500'
                }`}
              >
                {showRings ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('showConstellations')}
              aria-pressed={showConstellations}
              title="Toggle constellation lines and star names in the 3D viewport (U)"
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
                showConstellations
                  ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              <svg
                viewBox="0 0 16 16"
                className="w-3.5 h-3.5 shrink-0"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M2.5 11.5L6.5 6.5L10.5 9L13.5 3.5"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeOpacity="0.85"
                />
                <circle cx="2.5" cy="11.5" r="1.4" fill="currentColor" />
                <circle cx="6.5" cy="6.5" r="1.5" fill="currentColor" />
                <circle cx="10.5" cy="9" r="1.3" fill="currentColor" />
                <circle cx="13.5" cy="3.5" r="1.6" fill="currentColor" />
              </svg>
              <span>Constellations &amp; Stars</span>
              <span
                className={`font-mono-tabular ${
                  showConstellations ? 'text-sky-300' : 'text-slate-500'
                }`}
              >
                {showConstellations ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('showResonances')}
              aria-pressed={showResonances}
              title="Toggle orbital resonance synchronization beams & conjunction indicators (X)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                showResonances
                  ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Resonances</span>
              <span
                className={`font-mono-tabular ${
                  showResonances ? 'text-amber-300' : 'text-slate-500'
                }`}
              >
                {showResonances ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('showResonanceMap')}
              aria-pressed={showResonanceMap}
              title="Overlay a color-coded 3D visual map of stable orbital resonance arcs (2:1, 3:2, etc.) across coupled planets (Shift+X)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 ${
                showResonanceMap
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-100'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Resonance Map</span>
              <span
                className={`font-mono-tabular ${
                  showResonanceMap ? 'text-emerald-300' : 'text-slate-500'
                }`}
              >
                {showResonanceMap ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('showPeriodHistogram')}
              aria-pressed={showPeriodHistogram}
              title="Toggle orbital Period Histogram overlay to visualize relative periods & harmonic ratios across the system (Shift+P)"
              className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 ${
                showPeriodHistogram
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-100'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <BarChart3 className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Period Histogram</span>
              <span
                className={`font-mono-tabular ${
                  showPeriodHistogram ? 'text-emerald-300' : 'text-slate-500'
                }`}
              >
                {showPeriodHistogram ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('showCollisionProximity')}
              aria-pressed={showCollisionProximity}
              title="Draw color-coded 3D distance markers between bodies entering dynamically calculated close-approach & gravitational instability thresholds (Shift+C)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/60 ${
                showCollisionProximity
                  ? 'bg-rose-500/20 border-rose-400/60 text-rose-100'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Collision Proximity</span>
              <span
                className={`font-mono-tabular ${
                  showCollisionProximity ? 'text-rose-300' : 'text-slate-500'
                }`}
              >
                {showCollisionProximity ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('showSpectralClasses')}
              aria-pressed={showSpectralClasses}
              title="Toggle color-coded spectral classification halos around stars (Q)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400/60 ${
                showSpectralClasses
                  ? 'bg-yellow-500/20 border-yellow-400/60 text-yellow-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Show Spectral Classes</span>
              <span
                className={`font-mono-tabular ${
                  showSpectralClasses ? 'text-yellow-300' : 'text-slate-500'
                }`}
              >
                {showSpectralClasses ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('showRotation')}
              aria-pressed={showRotation}
              title="Toggle 3D sidereal rotation & day/night terminator cycle visualizer (;)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                showRotation
                  ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Show Rotation</span>
              <span
                className={`font-mono-tabular ${
                  showRotation ? 'text-cyan-300' : 'text-slate-500'
                }`}
              >
                {showRotation ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('starClusterView')}
              aria-pressed={starClusterView}
              title="Toggle Star Cluster View navigational neighboring-stars background layer (\)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60 ${
                starClusterView
                  ? 'bg-indigo-500/22 border-indigo-400/60 text-indigo-100'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Star Cluster</span>
              <span
                className={`font-mono-tabular ${
                  starClusterView ? 'text-indigo-300' : 'text-slate-500'
                }`}
              >
                {starClusterView ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSetting('lightTravelDelay')}
              aria-pressed={lightTravelDelay}
              title="Simulate finite light-travel delay from the host star, shifting planetary positions to their apparent observer locations (.)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                lightTravelDelay
                  ? 'bg-amber-500/20 border-amber-400/65 text-amber-100'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Light Delay</span>
              <span
                className={`font-mono-tabular ${
                  lightTravelDelay ? 'text-amber-300' : 'text-slate-500'
                }`}
              >
                {lightTravelDelay ? 'On' : 'Off'}
              </span>
            </button>

            {lightTravelDelay && (
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    lightDelayScale: lightDelayScale === 'visual' ? 'exact' : 'visual',
                  })
                }
                title={
                  lightDelayScale === 'visual'
                    ? 'Currently exaggerating light delay (c/1500) so orbital lag is clearly visible. Click to switch to exact 1c speed of light.'
                    : 'Currently simulating exact 1c speed of light. Click to switch to exaggerated visual scale (c/1500).'
                }
                className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-mono-tabular font-medium border border-amber-400/45 bg-amber-500/12 text-amber-200 hover:bg-amber-500/22 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
              >
                <span>{lightDelayScale === 'visual' ? 'c/1500' : '1c Exact'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
      </div>
      </div>
    </div>
  );
};

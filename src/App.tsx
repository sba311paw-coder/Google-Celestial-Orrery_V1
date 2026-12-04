/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  BookOpen,
  Camera,
  Check,
  Eye,
  EyeOff,
  Keyboard,
  Network,
  Radar,
  Ruler,
  Search,
  X,
} from 'lucide-react';
import { BottomControlDock } from './components/BottomControlDock';
import { DiscoveryPanel } from './components/DiscoveryPanel';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { LightCurveModal } from './components/LightCurveModal';
import { MoonPhasesPanel } from './components/MoonPhasesPanel';
import { OrbitalEventTicker } from './components/OrbitalEventTicker';
import { CameraViewMode, LiveBodyTelemetry, OrreryViewport } from './components/OrreryViewport';
import { ParallaxPanel } from './components/ParallaxPanel';
import { PeriodHistogramOverlay } from './components/PeriodHistogramOverlay';
import { ResonanceNotificationPanel } from './components/ResonanceNotificationPanel';
import { ScaleComparisonOverlay } from './components/ScaleComparisonOverlay';
import { SolarSystemNotesModal } from './components/SolarSystemNotesModal';
import { StarClusterPanel } from './components/StarClusterPanel';
import { SystemComparisonModal } from './components/SystemComparisonModal';
import { TelemetryCard } from './components/TelemetryCard';
import { FastTravelTransitState } from './data/fastTravel';
import {
  buildDiscoveryCatalog,
  DEFAULT_DISCOVERY_FILTERS,
  DiscoveryFilters,
} from './data/habitability';
import {
  computeStarRelativeLayout,
  DEFAULT_STAR_CLUSTER_FILTERS,
  DEFAULT_STAR_CLUSTER_OPTIONS,
  filterStarClusterNodes,
  StarClusterFilters,
  StarClusterLayerOptions,
} from './data/starClusterCatalog';
import {
  ActiveEclipseTelemetry,
  computeUpcomingOrbitalEvents,
  detectActiveEclipses,
  getEventLookaheadDays,
  OrbitalEvent,
} from './data/orbitalEvents';
import { ParallaxLiveTelemetry } from './data/parallax';
import {
  createRecentSearchEntry,
  loadRecentSearches,
  RecentSearchEntry,
  recordRecentSearch,
  removeRecentSearch,
  saveRecentSearches,
} from './data/recentSearches';
import { STAR_SYSTEMS, StarSystemData } from './data/systems';
import { detectSystemResonances } from './data/resonances';
import {
  ActiveResonanceNotification,
  createResonanceNotificationTracker,
  evaluateResonanceApproaches,
  MAX_VISIBLE_RESONANCE_NOTIFICATIONS,
  selectNewResonanceNotifications,
} from './data/resonanceNotifications';
import {
  extractStarSpectralCode,
  extractStarSpectralLetter,
  filterStarSystems,
  getSpectralCodeTextClass,
} from './data/systemSearch';
import { pickDefaultTidalFocusPlanet } from './data/tidalForces';
import { getNextLightingEnvironmentPreset } from './data/lightingEnvironment';
import { DEFAULT_WEBXR_STATUS, WebXrStatusSnapshot } from './three/webXrController';
import {
  BooleanDisplaySettingKey,
  DEFAULT_DISPLAY_SETTINGS,
  OrreryDisplaySettings,
} from './types/displaySettings';

// J2000 reference epoch: Jan 1, 2000 12:00 UTC
const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);
const INITIAL_SOLAR_OFFSET_DAYS = 9825; // ~Nov 2026 epoch offset from J2000

function formatSimEpoch(simDays: number): string {
  const date = new Date(J2000_MS + simDays * 86400000);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  if (y < 1 || y > 9999) {
    return '';
  }
  return `${String(y).padStart(4, '0')}-${m}-${d}`;
}

function parseEpochDateToSimDays(dateStr: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const utcDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  utcDate.setUTCFullYear(year);
  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== month - 1 ||
    utcDate.getUTCDate() !== day
  ) {
    return null;
  }
  return (utcDate.getTime() - J2000_MS) / 86400000;
}

function getDefaultTimeScaleForSystem(systemId: string): number {
  switch (systemId) {
    case 'trappist1':
    case 'hd189733':
      return 0.5;
    case 'kepler186':
      return 2.0;
    case 'cancri55':
      return 1.5;
    case 'solar':
    default:
      return 5.0;
  }
}

export default function App() {
  const [activeSystemId, setActiveSystemId] = useState<string>('solar');
  const [systemSearchQuery, setSystemSearchQuery] = useState<string>('');
  const [focusedBodyId, setFocusedBodyId] = useState<string | null>(null);
  const [focusedMoonId, setFocusedMoonId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [timeScaleDaysPerSec, setTimeScaleDaysPerSec] = useState<number>(5.0);
  const filteredStarSystems = useMemo(
    () => filterStarSystems(STAR_SYSTEMS, systemSearchQuery),
    [systemSearchQuery]
  );
  const [displaySettings, setDisplaySettings] = useState<OrreryDisplaySettings>(
    DEFAULT_DISPLAY_SETTINGS
  );
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [zenMode, setZenMode] = useState<boolean>(false);
  const [comparisonOpen, setComparisonOpen] = useState<boolean>(false);
  const [scaleComparisonOpen, setScaleComparisonOpen] = useState<boolean>(false);
  const [lightCurveOpen, setLightCurveOpen] = useState<boolean>(false);
  const [notesOpen, setNotesOpen] = useState<boolean>(false);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [discoveryMode, setDiscoveryMode] = useState<boolean>(false);
  const [discoveryFilters, setDiscoveryFilters] = useState<DiscoveryFilters>(
    DEFAULT_DISCOVERY_FILTERS
  );
  const [recentSearches, setRecentSearches] = useState<RecentSearchEntry[]>(() =>
    loadRecentSearches(STAR_SYSTEMS)
  );
  const hasTrackedInitialFocusRef = useRef<boolean>(false);
  const [selectedClusterStarId, setSelectedClusterStarId] = useState<string | null>(null);
  const [clusterFilters, setClusterFilters] = useState<StarClusterFilters>(
    DEFAULT_STAR_CLUSTER_FILTERS
  );
  const [clusterLayerOptions, setClusterLayerOptions] = useState<StarClusterLayerOptions>(
    DEFAULT_STAR_CLUSTER_OPTIONS
  );
  const [aimClusterStarSignal, setAimClusterStarSignal] = useState<number>(0);
  const [cameraViewMode, setCameraViewMode] = useState<CameraViewMode>('system-follow');
  const [cameraViewSignal, setCameraViewSignal] = useState<number>(0);
  const [overviewSignal, setOverviewSignal] = useState<number>(0);
  const [focusSignal, setFocusSignal] = useState<number>(0);
  const [fastTravelSignal, setFastTravelSignal] = useState<number>(0);
  const [fastTravelTransit, setFastTravelTransit] = useState<FastTravelTransitState | null>(null);
  const [resetTrailsSignal, setResetTrailsSignal] = useState<number>(0);

  const [webXrStatus, setWebXrStatus] = useState<WebXrStatusSnapshot>(DEFAULT_WEBXR_STATUS);

  const simDaysRef = useRef<number>(INITIAL_SOLAR_OFFSET_DAYS);
  const screenshotCaptureRef = useRef<((filename?: string) => boolean) | null>(null);
  const toggleVrSessionRef = useRef<(() => Promise<void>) | null>(null);
  const screenshotTimerRef = useRef<number | null>(null);
  const eclipseHoldRef = useRef<{
    eclipses: ActiveEclipseTelemetry[];
    expiresAtMs: number;
  } | null>(null);
  const isPlayingRef = useRef<boolean>(isPlaying);
  isPlayingRef.current = isPlaying;
  const [displayDays, setDisplayDays] = useState<number>(INITIAL_SOLAR_OFFSET_DAYS);
  const [eventAnchorDays, setEventAnchorDays] = useState<number>(INITIAL_SOLAR_OFFSET_DAYS);
  const [liveTelemetry, setLiveTelemetry] = useState<Record<string, LiveBodyTelemetry>>({});
  const [activeEclipses, setActiveEclipses] = useState<ActiveEclipseTelemetry[]>(() =>
    detectActiveEclipses(STAR_SYSTEMS[0], INITIAL_SOLAR_OFFSET_DAYS)
  );
  const [parallaxTelemetry, setParallaxTelemetry] = useState<ParallaxLiveTelemetry | null>(null);
  const [isEditingDate, setIsEditingDate] = useState<boolean>(false);
  const [draftDate, setDraftDate] = useState<string>('');
  const [screenshotSaved, setScreenshotSaved] = useState<boolean>(false);
  const [resonanceNotifications, setResonanceNotifications] = useState<
    ActiveResonanceNotification[]
  >([]);
  const resonanceTrackerRef = useRef(createResonanceNotificationTracker());
  const prevResonanceDaysRef = useRef<number | null>(null);

  const activeSystem: StarSystemData = useMemo(
    () => STAR_SYSTEMS.find((s) => s.id === activeSystemId) ?? STAR_SYSTEMS[0],
    [activeSystemId]
  );

  const activeSystemResonances = useMemo(
    () => detectSystemResonances(activeSystem, 2.5),
    [activeSystem]
  );

  const discoveryCatalog = useMemo(
    () => buildDiscoveryCatalog(STAR_SYSTEMS, discoveryFilters, activeSystem.id),
    [discoveryFilters, activeSystem.id]
  );

  const activeDiscoveryMatchIds = discoveryCatalog.matchingIdsBySystem[activeSystem.id];
  const activeDiscoveryEsiMap = discoveryCatalog.esiBySystem[activeSystem.id];

  const starClusterNodes = useMemo(
    () => computeStarRelativeLayout(activeSystem.id),
    [activeSystem.id]
  );

  const filteredStarClusterNodes = useMemo(
    () => filterStarClusterNodes(starClusterNodes, clusterFilters),
    [starClusterNodes, clusterFilters]
  );

  const visibleClusterStarIds = useMemo(
    () => new Set(filteredStarClusterNodes.map((n) => n.star.id)),
    [filteredStarClusterNodes]
  );

  const focusedPlanetWithMoons = useMemo(() => {
    if (!focusedBodyId) return null;
    const found = activeSystem.planets.find((p) => p.id === focusedBodyId);
    return found && found.moons && found.moons.length > 0 ? found : null;
  }, [activeSystem, focusedBodyId]);

  const formattedEpoch = useMemo(() => formatSimEpoch(displayDays), [displayDays]);

  const lookaheadDays = useMemo(() => getEventLookaheadDays(activeSystem), [activeSystem]);

  useEffect(() => {
    if (
      displayDays < eventAnchorDays - 0.05 ||
      displayDays > eventAnchorDays + lookaheadDays * 0.35
    ) {
      setEventAnchorDays(displayDays);
    }
  }, [displayDays, eventAnchorDays, lookaheadDays]);

  const upcomingEvents = useMemo(
    () => computeUpcomingOrbitalEvents(activeSystem, eventAnchorDays, 24),
    [activeSystem, eventAnchorDays]
  );

  const visibleUpcomingEvents = useMemo(
    () => upcomingEvents.filter((ev) => ev.simDays >= displayDays - 0.02),
    [upcomingEvents, displayDays]
  );

  useEffect(() => {
    if (!isPlaying) {
      eclipseHoldRef.current = null;
      setActiveEclipses(detectActiveEclipses(activeSystem, simDaysRef.current));
    }
  }, [isPlaying, activeSystem]);

  const syncEclipsesForEpoch = useCallback((system: StarSystemData, simDays: number) => {
    eclipseHoldRef.current = null;
    setActiveEclipses(detectActiveEclipses(system, simDays));
  }, []);

  // Reset resonance notification state cleanly when switching star systems
  useEffect(() => {
    resonanceTrackerRef.current = createResonanceNotificationTracker();
    prevResonanceDaysRef.current = null;
    setResonanceNotifications([]);
  }, [activeSystem.id]);

  // Monitor approaching orbital resonance points in the currently viewed system
  useEffect(() => {
    if (activeSystemResonances.length === 0) {
      prevResonanceDaysRef.current = displayDays;
      return;
    }

    const prevDays = prevResonanceDaysRef.current;
    prevResonanceDaysRef.current = displayDays;

    // Ignore large manual epoch jumps for interval sign-crossing checks so single-point eval is used
    const jumped =
      prevDays !== null && Math.abs(displayDays - prevDays) > Math.max(45, Math.abs(timeScaleDaysPerSec) * 2.5);

    const approaches = evaluateResonanceApproaches(activeSystem, displayDays, {
      prevSimDays: prevDays !== null && !jumped ? prevDays : undefined,
      timeDirection: timeScaleDaysPerSec < 0 ? -1 : 1,
      resonances: activeSystemResonances,
    });

    const newlyTriggered = selectNewResonanceNotifications(
      approaches,
      resonanceTrackerRef.current,
      performance.now()
    );

    if (newlyTriggered.length > 0 && !zenMode) {
      setResonanceNotifications((prev) => {
        const incomingKeys = new Set(newlyTriggered.map((n) => n.key));
        const kept = prev.filter((item) => !incomingKeys.has(item.key));
        return [...kept, ...newlyTriggered].slice(-MAX_VISIBLE_RESONANCE_NOTIFICATIONS);
      });
    }
  }, [activeSystem, activeSystemResonances, displayDays, timeScaleDaysPerSec, zenMode]);

  const handleDismissResonanceNotification = useCallback((toastId: string) => {
    setResonanceNotifications((prev) => prev.filter((n) => n.toastId !== toastId));
  }, []);

  const handleSelectSystem = useCallback(
    (systemId: string) => {
      const startDays = systemId === 'solar' ? INITIAL_SOLAR_OFFSET_DAYS : 0;
      const targetSys = STAR_SYSTEMS.find((s) => s.id === systemId) ?? STAR_SYSTEMS[0];
      setActiveSystemId(systemId);
      setFastTravelTransit(null);
      setFocusedBodyId(null);
      setFocusedMoonId(null);
      setSelectedClusterStarId((prev) => {
        if (!prev) return null;
        const matched = computeStarRelativeLayout(systemId).find(
          (n) => n.star.id === prev && !n.isCurrentOrigin
        );
        return matched ? prev : null;
      });
      setTimeScaleDaysPerSec(getDefaultTimeScaleForSystem(systemId));
      simDaysRef.current = startDays;
      setDisplayDays(startDays);
      setEventAnchorDays(startDays);
      setIsEditingDate(false);
      syncEclipsesForEpoch(targetSys, startDays);
    },
    [syncEclipsesForEpoch]
  );

  const handleSelectBody = useCallback((bodyId: string | null) => {
    setFastTravelTransit(null);
    setFocusedBodyId(bodyId);
    setFocusedMoonId(null);
    setFocusSignal((n) => n + 1);
  }, []);

  const handleFastTravel = useCallback(
    (systemId: string, planetId: string) => {
      const targetSys = STAR_SYSTEMS.find((s) => s.id === systemId) ?? STAR_SYSTEMS[0];
      const targetPlanet = targetSys.planets.find((p) => p.id === planetId);
      if (!targetPlanet) return;

      if (systemId !== activeSystemId) {
        const startDays = systemId === 'solar' ? INITIAL_SOLAR_OFFSET_DAYS : 0;
        setActiveSystemId(systemId);
        setTimeScaleDaysPerSec(getDefaultTimeScaleForSystem(systemId));
        simDaysRef.current = startDays;
        setDisplayDays(startDays);
        setEventAnchorDays(startDays);
        setIsEditingDate(false);
        syncEclipsesForEpoch(targetSys, startDays);
      }

      setFocusedBodyId(targetPlanet.id);
      setFocusedMoonId(null);
      setFastTravelTransit({
        systemId: targetSys.id,
        planetId: targetPlanet.id,
        planetName: targetPlanet.name,
        systemShortLabel: targetSys.shortLabel,
        swatchColor: targetPlanet.swatchColor,
      });
      setFastTravelSignal((n) => n + 1);
    },
    [activeSystemId, syncEclipsesForEpoch]
  );

  const handleFastTravelComplete = useCallback(() => {
    setFastTravelTransit(null);
  }, []);

  const handleToggleDisplaySetting = useCallback(
    (key: BooleanDisplaySettingKey) => {
      setDisplaySettings((prev) => {
        const nextVal = !prev[key];
        if (key === 'showStabilityHeatmap' && nextVal) {
          return { ...prev, showStabilityHeatmap: true, showHillSphere: true };
        }
        if (key === 'starClusterView' && nextVal) {
          setSelectedClusterStarId((cur) => {
            if (cur) return cur;
            const nearest = starClusterNodes.find((n) => !n.isCurrentOrigin);
            return nearest ? nearest.star.id : null;
          });
        }
        if (key === 'showTidalForces' && nextVal) {
          const isStarOrOverview = !focusedBodyId || focusedBodyId === activeSystem.star.id;
          if (isStarOrOverview) {
            const defaultPlanet = pickDefaultTidalFocusPlanet(activeSystem);
            if (defaultPlanet) {
              setFocusedBodyId(defaultPlanet.id);
              setFocusedMoonId(null);
              setFocusSignal((n) => n + 1);
            }
          }
        }
        return { ...prev, [key]: nextVal };
      });
    },
    [activeSystem, focusedBodyId, starClusterNodes]
  );

  const handleUpdateDisplaySettings = useCallback((patch: Partial<OrreryDisplaySettings>) => {
    setDisplaySettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleToggleDiscoveryMode = useCallback(() => {
    setDiscoveryMode((prev) => {
      const next = !prev;
      if (next) {
        setDisplaySettings((ds) => (ds.showHabitableZone ? ds : { ...ds, showHabitableZone: true }));
      }
      return next;
    });
  }, []);

  const handleToggleStarClusterView = useCallback(() => {
    setDisplaySettings((prev) => {
      const next = !prev.starClusterView;
      if (next) {
        setSelectedClusterStarId((cur) => {
          if (cur) return cur;
          const nearest = starClusterNodes.find((n) => !n.isCurrentOrigin);
          return nearest ? nearest.star.id : null;
        });
      }
      return { ...prev, starClusterView: next };
    });
  }, [starClusterNodes]);

  const handleUpdateClusterLayerOptions = useCallback(
    (patch: Partial<StarClusterLayerOptions>) => {
      setClusterLayerOptions((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const handleAimAtClusterStar = useCallback((starId: string) => {
    setSelectedClusterStarId(starId);
    setFocusedBodyId(null);
    setFocusedMoonId(null);
    setAimClusterStarSignal((n) => n + 1);
  }, []);

  const handleSelectMoon = useCallback((bodyId: string, moonId: string) => {
    setFocusedBodyId(bodyId);
    setFocusedMoonId(moonId);
    setFocusSignal((n) => n + 1);
  }, []);

  const handleResetOverview = useCallback(() => {
    setFastTravelTransit(null);
    setFocusedBodyId(null);
    setFocusedMoonId(null);
    setOverviewSignal((n) => n + 1);
  }, []);

  const handleResetEpoch = useCallback(() => {
    const resetDays = activeSystemId === 'solar' ? INITIAL_SOLAR_OFFSET_DAYS : 0;
    simDaysRef.current = resetDays;
    setDisplayDays(resetDays);
    setEventAnchorDays(resetDays);
    setIsEditingDate(false);
    setResetTrailsSignal((n) => n + 1);
    syncEclipsesForEpoch(activeSystem, resetDays);
  }, [activeSystem, activeSystemId, syncEclipsesForEpoch]);

  const handleJumpToDate = useCallback(
    (dateStr: string) => {
      const targetDays = parseEpochDateToSimDays(dateStr);
      if (targetDays === null) return;
      simDaysRef.current = targetDays;
      setDisplayDays(targetDays);
      setEventAnchorDays(targetDays);
      setResetTrailsSignal((n) => n + 1);
      syncEclipsesForEpoch(activeSystem, targetDays);
    },
    [activeSystem, syncEclipsesForEpoch]
  );

  const handleJumpToEvent = useCallback(
    (ev: OrbitalEvent) => {
      simDaysRef.current = ev.simDays;
      setDisplayDays(ev.simDays);
      setEventAnchorDays(ev.simDays);
      setIsEditingDate(false);
      setResetTrailsSignal((n) => n + 1);
      syncEclipsesForEpoch(activeSystem, ev.simDays);
      if (ev.moonId) {
        setFocusedBodyId(ev.primaryBodyId);
        setFocusedMoonId(null);
        setFocusSignal((n) => n + 1);
      }
    },
    [activeSystem, syncEclipsesForEpoch]
  );

  const handleSeekSimDays = useCallback(
    (targetSimDays: number, autoPlay?: boolean) => {
      if (!Number.isFinite(targetSimDays)) return;
      simDaysRef.current = targetSimDays;
      setDisplayDays(targetSimDays);
      setEventAnchorDays(targetSimDays);
      setIsEditingDate(false);
      setResetTrailsSignal((n) => n + 1);
      syncEclipsesForEpoch(activeSystem, targetSimDays);
      if (autoPlay) {
        setIsPlaying(true);
      }
    },
    [activeSystem, syncEclipsesForEpoch]
  );

  const handleSelectActiveEclipse = useCallback((eclipse: ActiveEclipseTelemetry) => {
    setFocusedBodyId(eclipse.planetId);
    setFocusedMoonId(null);
    setFocusSignal((n) => n + 1);
  }, []);

  const handleHalfOrbitJump = useCallback(
    (halfPeriodDays: number) => {
      if (!Number.isFinite(halfPeriodDays) || halfPeriodDays <= 0) return;
      const nextDays = simDaysRef.current + halfPeriodDays;
      simDaysRef.current = nextDays;
      setDisplayDays(nextDays);
      setEventAnchorDays(nextDays);
      setIsEditingDate(false);
      setResetTrailsSignal((n) => n + 1);
      syncEclipsesForEpoch(activeSystem, nextDays);
    },
    [activeSystem, syncEclipsesForEpoch]
  );

  const handleTelemetryUpdate = useCallback(
    (
      simDays: number,
      telemetry: Record<string, LiveBodyTelemetry>,
      detectedEclipses: ActiveEclipseTelemetry[]
    ) => {
      setDisplayDays(simDays);
      setLiveTelemetry(telemetry);
      const now = performance.now();
      if (detectedEclipses.length > 0) {
        eclipseHoldRef.current = {
          eclipses: detectedEclipses,
          expiresAtMs: now + 2400,
        };
        setActiveEclipses(detectedEclipses);
      } else if (
        isPlayingRef.current &&
        eclipseHoldRef.current &&
        now < eclipseHoldRef.current.expiresAtMs
      ) {
        setActiveEclipses(eclipseHoldRef.current.eclipses);
      } else {
        eclipseHoldRef.current = null;
        setActiveEclipses((prev) => (prev.length === 0 ? prev : []));
      }
    },
    []
  );

  const handleChangeCameraViewMode = useCallback((mode: CameraViewMode) => {
    setCameraViewMode(mode);
    setCameraViewSignal((n) => n + 1);
  }, []);

  const handleExportScreenshot = useCallback(() => {
    const capture = screenshotCaptureRef.current;
    if (!capture) return;
    const epochPart = formattedEpoch || 'snapshot';
    const filename = `celestial-orrery-${activeSystem.id}-${epochPart}.png`;
    if (capture(filename)) {
      setScreenshotSaved(true);
      if (screenshotTimerRef.current !== null) {
        window.clearTimeout(screenshotTimerRef.current);
      }
      screenshotTimerRef.current = window.setTimeout(() => {
        setScreenshotSaved(false);
        screenshotTimerRef.current = null;
      }, 1500);
    }
  }, [activeSystem.id, formattedEpoch]);

  useEffect(() => {
    return () => {
      if (screenshotTimerRef.current !== null) {
        window.clearTimeout(screenshotTimerRef.current);
      }
    };
  }, []);

  const handleToggleVrMode = useCallback(() => {
    const toggle = toggleVrSessionRef.current;
    if (!toggle) return;
    void toggle();
  }, []);

  const handleDismissVrNotice = useCallback(() => {
    setWebXrStatus((prev) => (prev.errorMessage ? { ...prev, errorMessage: null } : prev));
  }, []);

  const handleInspectFromModal = useCallback(
    (systemId: string, bodyId?: string) => {
      if (systemId !== activeSystemId) {
        const startDays = systemId === 'solar' ? INITIAL_SOLAR_OFFSET_DAYS : 0;
        const targetSys = STAR_SYSTEMS.find((s) => s.id === systemId) ?? STAR_SYSTEMS[0];
        setActiveSystemId(systemId);
        setTimeScaleDaysPerSec(getDefaultTimeScaleForSystem(systemId));
        simDaysRef.current = startDays;
        setDisplayDays(startDays);
        setEventAnchorDays(startDays);
        syncEclipsesForEpoch(targetSys, startDays);
      }
      setFocusedBodyId(bodyId ?? null);
      setFocusedMoonId(null);
      if (bodyId) {
        setFocusSignal((n) => n + 1);
      } else {
        setOverviewSignal((n) => n + 1);
      }
      setComparisonOpen(false);
      setNotesOpen(false);
      setLightCurveOpen(false);
    },
    [activeSystemId, syncEclipsesForEpoch]
  );

  const handleInspectFromScaleOverlay = useCallback(
    (systemId: string, bodyId: string) => {
      if (systemId !== activeSystemId) {
        const startDays = systemId === 'solar' ? INITIAL_SOLAR_OFFSET_DAYS : 0;
        const targetSys = STAR_SYSTEMS.find((s) => s.id === systemId) ?? STAR_SYSTEMS[0];
        setActiveSystemId(systemId);
        setTimeScaleDaysPerSec(getDefaultTimeScaleForSystem(systemId));
        simDaysRef.current = startDays;
        setDisplayDays(startDays);
        setEventAnchorDays(startDays);
        syncEclipsesForEpoch(targetSys, startDays);
      }
      setFocusedBodyId(bodyId);
      setFocusedMoonId(null);
      setFocusSignal((n) => n + 1);
    },
    [activeSystemId, syncEclipsesForEpoch]
  );

  const handleInspectMoonFromModal = useCallback(
    (systemId: string, bodyId: string, moonId: string) => {
      if (systemId !== activeSystemId) {
        const startDays = systemId === 'solar' ? INITIAL_SOLAR_OFFSET_DAYS : 0;
        const targetSys = STAR_SYSTEMS.find((s) => s.id === systemId) ?? STAR_SYSTEMS[0];
        setActiveSystemId(systemId);
        setTimeScaleDaysPerSec(getDefaultTimeScaleForSystem(systemId));
        simDaysRef.current = startDays;
        setDisplayDays(startDays);
        setEventAnchorDays(startDays);
        syncEclipsesForEpoch(targetSys, startDays);
      }
      setFocusedBodyId(bodyId);
      setFocusedMoonId(moonId);
      setFocusSignal((n) => n + 1);
      setComparisonOpen(false);
      setNotesOpen(false);
      setLightCurveOpen(false);
    },
    [activeSystemId, syncEclipsesForEpoch]
  );

  const pushRecentFocus = useCallback((systemId: string, bodyId: string | null) => {
    const entry = createRecentSearchEntry(STAR_SYSTEMS, systemId, bodyId);
    if (!entry) return;
    setRecentSearches((prev) => {
      const next = recordRecentSearch(prev, entry);
      saveRecentSearches(next);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!hasTrackedInitialFocusRef.current) {
      hasTrackedInitialFocusRef.current = true;
      return;
    }
    pushRecentFocus(activeSystemId, focusedBodyId);
  }, [activeSystemId, focusedBodyId, pushRecentFocus]);

  const handleSelectRecentSearch = useCallback(
    (entry: RecentSearchEntry) => {
      if (entry.kind === 'planet' && entry.bodyId) {
        handleInspectFromModal(entry.systemId, entry.bodyId);
        pushRecentFocus(entry.systemId, entry.bodyId);
      } else {
        if (entry.systemId === activeSystemId) {
          handleResetOverview();
        } else {
          handleSelectSystem(entry.systemId);
        }
        pushRecentFocus(entry.systemId, null);
      }
    },
    [
      activeSystemId,
      handleInspectFromModal,
      handleResetOverview,
      handleSelectSystem,
      pushRecentFocus,
    ]
  );

  const handleRemoveRecentSearch = useCallback((entryId: string) => {
    setRecentSearches((prev) => {
      const next = removeRecentSearch(prev, entryId);
      saveRecentSearches(next);
      return next;
    });
  }, []);

  const handleClearRecentSearches = useCallback(() => {
    setRecentSearches([]);
    saveRecentSearches([]);
  }, []);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const viewOrder: CameraViewMode[] = ['system-follow', 'top-down', 'isometric'];
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Escape') {
        if (shortcutsOpen) {
          setShortcutsOpen(false);
        } else if (lightCurveOpen) {
          setLightCurveOpen(false);
        } else if (notesOpen) {
          setNotesOpen(false);
        } else if (comparisonOpen) {
          setComparisonOpen(false);
        } else if (scaleComparisonOpen) {
          setScaleComparisonOpen(false);
        } else {
          handleResetOverview();
        }
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        setComparisonOpen(false);
        setNotesOpen(false);
        setLightCurveOpen(false);
        setShortcutsOpen((o) => !o);
        return;
      }

      if ((e.key === 'c' || e.key === 'C') && !e.shiftKey) {
        setShortcutsOpen(false);
        setNotesOpen(false);
        setLightCurveOpen(false);
        setComparisonOpen((o) => !o);
        return;
      }

      if (e.key === 'n' || e.key === 'N') {
        setShortcutsOpen(false);
        setComparisonOpen(false);
        setLightCurveOpen(false);
        setNotesOpen((o) => !o);
        return;
      }

      if (e.key === 'F' && e.shiftKey) {
        e.preventDefault();
        setShortcutsOpen(false);
        setComparisonOpen(false);
        setNotesOpen(false);
        setLightCurveOpen((o) => !o);
        return;
      }

      if (comparisonOpen || shortcutsOpen || notesOpen || lightCurveOpen) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key === 'h' || e.key === 'H') {
        setZenMode((z) => !z);
      } else if (e.key === 'r' || e.key === 'R') {
        setTimeScaleDaysPerSec((s) => -s);
      } else if (e.key === '[') {
        setTimeScaleDaysPerSec((s) => {
          const sign = s < 0 ? -1 : 1;
          return sign * Math.max(0.05, Math.abs(s) * 0.5);
        });
      } else if (e.key === ']') {
        setTimeScaleDaysPerSec((s) => {
          const sign = s < 0 ? -1 : 1;
          return sign * Math.min(730, Math.abs(s) * 2);
        });
      } else if (e.key === '0') {
        handleResetEpoch();
      } else if (e.key >= '1' && e.key <= '5') {
        const target = STAR_SYSTEMS[Number(e.key) - 1];
        if (target) handleSelectSystem(target.id);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const bodies = [activeSystem.star, ...activeSystem.planets];
        if (bodies.length === 0) return;
        const dir = e.key === 'ArrowRight' ? 1 : -1;
        const curIdx = focusedBodyId ? bodies.findIndex((b) => b.id === focusedBodyId) : -1;
        const nextIdx =
          curIdx === -1
            ? dir > 0
              ? 1 % bodies.length
              : bodies.length - 1
            : (curIdx + dir + bodies.length) % bodies.length;
        setFocusedBodyId(bodies[nextIdx].id);
        setFocusedMoonId(null);
        setFocusSignal((n) => n + 1);
      } else if (e.key === 'v' || e.key === 'V') {
        const nextMode = viewOrder[(viewOrder.indexOf(cameraViewMode) + 1) % viewOrder.length];
        handleChangeCameraViewMode(nextMode);
      } else if (e.key === 'O' && e.shiftKey) {
        handleToggleDisplaySetting('fadeOrbit');
      } else if ((e.key === 'o' || e.key === 'O') && !e.shiftKey) {
        handleToggleDisplaySetting('showOrbits');
      } else if (e.key === 'T' && e.shiftKey) {
        handleToggleDisplaySetting('showTidalForces');
      } else if ((e.key === 't' || e.key === 'T') && !e.shiftKey) {
        handleToggleDisplaySetting('showTrails');
      } else if (e.key === 'L' && e.shiftKey) {
        setDisplaySettings((prev) => ({
          ...prev,
          lightingEnvironment: getNextLightingEnvironmentPreset(prev.lightingEnvironment),
        }));
      } else if ((e.key === 'l' || e.key === 'L') && !e.shiftKey) {
        handleToggleDisplaySetting('showLabels');
      } else if (e.key === 'z' || e.key === 'Z') {
        handleToggleDisplaySetting('showHabitableZone');
      } else if (e.key === 'd' || e.key === 'D') {
        handleToggleDisplaySetting('showOrreryDial');
      } else if (e.key === 'E' && e.shiftKey) {
        handleToggleDisplaySetting('showCircularOrbits');
      } else if ((e.key === 'e' || e.key === 'E') && !e.shiftKey) {
        handleToggleDisplaySetting('showEclipticGrid');
      } else if ((e.key === 'f' || e.key === 'F') && !e.shiftKey) {
        handleToggleDisplaySetting('showGravityWell');
      } else if (e.key === 'B' && e.shiftKey) {
        handleToggleDisplaySetting('showBloomLensFlares');
      } else if ((e.key === 'b' || e.key === 'B') && !e.shiftKey) {
        handleToggleDisplaySetting('showHeliopause');
      } else if (e.key === 'k' || e.key === 'K') {
        handleToggleDisplaySetting('showHillSphere');
      } else if (e.key === ',') {
        handleToggleDisplaySetting('showStabilityHeatmap');
      } else if (e.key === 'G' && e.shiftKey) {
        handleToggleDisplaySetting('showSunEarthLagrange');
      } else if ((e.key === 'g' || e.key === 'G') && !e.shiftKey) {
        handleToggleDisplaySetting('showLagrangePoints');
      } else if (e.key === 'J' && e.shiftKey) {
        handleToggleDisplaySetting('showLagrangePath');
      } else if ((e.key === 'j' || e.key === 'J') && !e.shiftKey) {
        handleToggleDisplaySetting('showLagrangeContours');
      } else if (e.key === 'P' && e.shiftKey) {
        handleToggleDisplaySetting('showPeriodHistogram');
      } else if ((e.key === 'p' || e.key === 'P') && !e.shiftKey) {
        handleToggleDisplaySetting('parallaxView');
      } else if (e.key === 'w' || e.key === 'W') {
        handleToggleDisplaySetting('showVelocityVectors');
      } else if (e.key === 'y' || e.key === 'Y') {
        handleToggleDisplaySetting('dynamicLighting');
      } else if (e.key === 'm' || e.key === 'M') {
        setDisplaySettings((prev) => ({
          ...prev,
          surfaceColorMode:
            prev.surfaceColorMode === 'true-color' ? 'false-albedo' : 'true-color',
        }));
      } else if (e.key === 'a' || e.key === 'A') {
        handleToggleDisplaySetting('ambientLightEnabled');
      } else if (e.key === 'i' || e.key === 'I') {
        handleToggleDisplaySetting('showRings');
      } else if (e.key === 'u' || e.key === 'U') {
        handleToggleDisplaySetting('showConstellations');
      } else if (e.key === 'C' && e.shiftKey) {
        handleToggleDisplaySetting('showCollisionProximity');
      } else if (e.key === 'X' && e.shiftKey) {
        handleToggleDisplaySetting('showResonanceMap');
      } else if (e.key === 'x' || e.key === 'X') {
        handleToggleDisplaySetting('showResonances');
      } else if (e.key === 'q' || e.key === 'Q') {
        handleToggleDisplaySetting('showSpectralClasses');
      } else if (e.key === ';') {
        handleToggleDisplaySetting('showRotation');
      } else if (e.key === '/') {
        e.preventDefault();
        handleToggleDiscoveryMode();
      } else if (e.key === '\\') {
        e.preventDefault();
        handleToggleStarClusterView();
      } else if (e.key === '=') {
        e.preventDefault();
        setScaleComparisonOpen((o) => !o);
      } else if (e.key === '.') {
        handleToggleDisplaySetting('lightTravelDelay');
      } else if (e.key === 's' || e.key === 'S') {
        handleExportScreenshot();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeSystem,
    cameraViewMode,
    comparisonOpen,
    focusedBodyId,
    handleChangeCameraViewMode,
    handleExportScreenshot,
    handleResetEpoch,
    handleResetOverview,
    handleSelectSystem,
    handleToggleDiscoveryMode,
    handleToggleDisplaySetting,
    handleToggleStarClusterView,
    lightCurveOpen,
    notesOpen,
    scaleComparisonOpen,
    shortcutsOpen,
  ]);

  return (
    <main className="relative w-screen h-[100dvh] overflow-hidden bg-[#05070d] text-slate-100">
      {/* Full-Bleed Interactive 3D Three.js Orrery */}
      <OrreryViewport
        system={activeSystem}
        focusedBodyId={focusedBodyId}
        focusedMoonId={focusedMoonId}
        onSelectBody={handleSelectBody}
        onSelectMoon={handleSelectMoon}
        isPlaying={isPlaying}
        timeScaleDaysPerSec={timeScaleDaysPerSec}
        simDaysRef={simDaysRef}
        displaySettings={displaySettings}
        zenMode={zenMode}
        discoveryMode={discoveryMode}
        discoveryMatchIds={activeDiscoveryMatchIds}
        discoveryEsiMap={activeDiscoveryEsiMap}
        starClusterNodes={starClusterNodes}
        starClusterVisibleIds={visibleClusterStarIds}
        selectedClusterStarId={selectedClusterStarId}
        starClusterOptions={clusterLayerOptions}
        aimClusterStarSignal={aimClusterStarSignal}
        onSelectClusterStar={setSelectedClusterStarId}
        onJumpToSystem={handleSelectSystem}
        cameraViewMode={cameraViewMode}
        cameraViewSignal={cameraViewSignal}
        overviewSignal={overviewSignal}
        focusSignal={focusSignal}
        fastTravelSignal={fastTravelSignal}
        resetTrailsSignal={resetTrailsSignal}
        captureScreenshotRef={screenshotCaptureRef}
        toggleVrSessionRef={toggleVrSessionRef}
        onTelemetryUpdate={handleTelemetryUpdate}
        onParallaxUpdate={setParallaxTelemetry}
        onWebXrStatusChange={setWebXrStatus}
        onFastTravelComplete={handleFastTravelComplete}
      />

      {/* Top Navigation & System Switcher Ribbon */}
      <header className="pointer-events-none fixed top-0 left-0 right-0 z-30 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-1.5 lg:gap-4 px-3 sm:px-6 pt-[max(0.5rem,env(safe-area-inset-top))] pb-1.5 lg:py-3">
        {/* Top Row Wrapper on Mobile/Tablet (transparent via lg:contents on Desktop) */}
        <div className="flex items-center justify-between gap-2 min-w-0 lg:contents">
          {/* Zone 1: Brand Wordmark */}
          <div className="pointer-events-auto flex items-center gap-3 shrink-0 lg:order-1">
            <button
              type="button"
              onClick={handleResetOverview}
              className="font-display text-sm sm:text-base lg:text-lg font-semibold tracking-tight text-white hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Celestial Orrery
            </button>
          </div>

          {/* Zone 3: Epoch Clock, Mode Toggles & HUD Visibility (horizontally scrollable on phones) */}
          <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 min-w-0 overflow-x-auto orrery-scroll lg:overflow-visible lg:shrink-0 lg:order-3">
            <div
              aria-hidden={zenMode}
              className={`flex items-center gap-1.5 sm:gap-2 shrink-0 zen-hud-layer ${
                zenMode ? 'zen-hud-hidden zen-hud-offset-top' : 'zen-hud-visible'
              }`}
            >
              <label
                htmlFor="epoch-date-picker"
                title="Jump to a specific calendar date (UTC)"
                className="hidden md:flex items-center gap-2 px-2.5 py-1 rounded-lg border border-slate-800/90 bg-[#0a0f1c]/92 hover:border-slate-700 focus-within:border-cyan-400/70 focus-within:ring-1 focus-within:ring-cyan-400/30 text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span className="text-slate-400 select-none">Epoch</span>
                <input
                  id="epoch-date-picker"
                  type="date"
                  min="0001-01-01"
                  max="9999-12-31"
                  aria-label="Jump to simulation epoch date"
                  value={isEditingDate ? draftDate : formattedEpoch}
                  onFocus={() => {
                    setIsEditingDate(true);
                    setDraftDate(formattedEpoch);
                  }}
                  onBlur={() => {
                    setIsEditingDate(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur();
                    }
                  }}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setDraftDate(nextVal);
                    handleJumpToDate(nextVal);
                  }}
                  className="orrery-date-input bg-transparent font-mono-tabular font-medium text-slate-100 text-xs focus:outline-none cursor-pointer"
                />
              </label>

              <button
                type="button"
                aria-pressed={discoveryMode}
                onClick={handleToggleDiscoveryMode}
                title="Toggle Habitable Zone Discovery Mode (/)"
                className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 ${
                  discoveryMode
                    ? 'border-emerald-400/65 bg-emerald-500/20 text-emerald-100'
                    : 'border-slate-800/90 bg-[#0a0f1c]/92 text-emerald-300 hover:text-emerald-200 hover:border-emerald-500/45'
                }`}
              >
                <Radar className="w-3.5 h-3.5" />
                <span>Discovery</span>
                {discoveryMode && (
                  <span className="font-mono-tabular text-[11px] text-emerald-300">
                    {discoveryCatalog.candidates.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                aria-pressed={displaySettings.starClusterView}
                onClick={handleToggleStarClusterView}
                title="Toggle Star Cluster View navigational neighboring stars (\)"
                className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60 ${
                  displaySettings.starClusterView
                    ? 'border-indigo-400/65 bg-indigo-500/22 text-indigo-100'
                    : 'border-slate-800/90 bg-[#0a0f1c]/92 text-indigo-300 hover:text-indigo-200 hover:border-indigo-500/45'
                }`}
              >
                <Network className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Star Cluster</span>
                <span className="lg:hidden">Cluster</span>
              </button>

              <button
                type="button"
                aria-pressed={scaleComparisonOpen}
                onClick={() => setScaleComparisonOpen((o) => !o)}
                title="Toggle Scale Comparison D3 silhouette & orbit overlay (=)"
                className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
                  scaleComparisonOpen
                    ? 'border-sky-400/65 bg-sky-500/22 text-sky-100'
                    : 'border-slate-800/90 bg-[#0a0f1c]/92 text-sky-300 hover:text-sky-200 hover:border-sky-500/45'
                }`}
              >
                <Ruler className="w-3.5 h-3.5" />
                <span>Scale</span>
              </button>

              <button
                type="button"
                aria-pressed={lightCurveOpen}
                onClick={() => setLightCurveOpen((o) => !o)}
                title="Open Light Curve transit photometry modal (Shift+F)"
                className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                  lightCurveOpen
                    ? 'border-cyan-400/65 bg-cyan-500/22 text-cyan-100'
                    : 'border-slate-800/90 bg-[#0a0f1c]/92 text-cyan-300 hover:text-cyan-200 hover:border-cyan-500/45'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Light Curve</span>
                <span className="md:hidden">Flux</span>
              </button>

              <button
                type="button"
                onClick={() => setComparisonOpen(true)}
                className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border border-slate-800/90 bg-[#0a0f1c]/92 text-xs font-medium text-cyan-300 hover:text-cyan-200 hover:border-cyan-500/40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>Compare</span>
              </button>

              <button
                type="button"
                onClick={() => setNotesOpen(true)}
                title="Open Solar System visualization & reference notes (N)"
                className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border border-slate-800/90 bg-[#0a0f1c]/92 text-xs font-medium text-amber-300 hover:text-amber-200 hover:border-amber-500/40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Review Notes</span>
              </button>
            </div>

          <button
            type="button"
            onClick={handleExportScreenshot}
            title="Export current 3D view as PNG screenshot"
            aria-label="Export current 3D view as PNG screenshot"
            className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border bg-[#0a0f1c]/92 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
              screenshotSaved
                ? 'border-emerald-400/60 text-emerald-300'
                : 'border-slate-800/90 text-slate-300 hover:text-white hover:border-slate-700'
            }`}
          >
            {screenshotSaved ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="hidden sm:inline">Saved</span>
              </>
            ) : (
              <>
                <Camera className="w-3.5 h-3.5 text-cyan-400" />
                <span className="hidden sm:inline">Screenshot</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            title="Keyboard shortcuts (?)"
            aria-label="Open keyboard shortcuts"
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-800/90 bg-[#0a0f1c]/92 text-xs font-medium text-slate-300 hover:text-white hover:border-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60"
          >
            <Keyboard className="w-3.5 h-3.5 text-slate-400" />
            <span className="hidden xl:inline">Shortcuts</span>
          </button>

          <button
            type="button"
            onClick={() => setZenMode((z) => !z)}
            title={zenMode ? 'Show HUD (H)' : 'Hide HUD for clean view (H)'}
            className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border border-slate-800/90 bg-[#0a0f1c]/92 text-xs font-medium text-slate-300 hover:text-white hover:border-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {zenMode ? (
              <>
                <Eye className="w-3.5 h-3.5 text-cyan-400" />
                <span className="hidden sm:inline">Show HUD</span>
              </>
            ) : (
              <>
                <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                <span className="hidden sm:inline">Zen</span>
              </>
            )}
          </button>
          </div>
        </div>

        {/* Zone 2: Star System Switcher Ribbon with Name & Spectral Class Filter */}
        <nav
          aria-label="Star Systems"
          aria-hidden={zenMode}
          className={`pointer-events-auto flex items-center gap-1.5 p-1 rounded-lg border border-slate-800/90 bg-[#0a0f1c]/92 w-full lg:w-auto lg:max-w-[50vw] lg:order-2 min-w-0 zen-hud-layer ${
            zenMode ? 'zen-hud-hidden zen-hud-offset-top' : 'zen-hud-visible'
          }`}
        >
            {/* Compact Pinned Search Input */}
            <div className="flex items-center gap-1.5 px-2 py-1 rounded-md border border-slate-800/90 bg-slate-950/85 focus-within:border-cyan-400/65 focus-within:ring-1 focus-within:ring-cyan-400/25 w-[138px] sm:w-[158px] shrink-0 transition-colors">
              <Search className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
              <input
                type="text"
                role="searchbox"
                value={systemSearchQuery}
                onChange={(e) => setSystemSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    if (systemSearchQuery) {
                      setSystemSearchQuery('');
                    } else {
                      e.currentTarget.blur();
                    }
                  } else if (e.key === 'Enter' && filteredStarSystems.length > 0) {
                    e.preventDefault();
                    handleSelectSystem(filteredStarSystems[0].id);
                    e.currentTarget.blur();
                  }
                }}
                autoComplete="off"
                spellCheck={false}
                placeholder="Name or class…"
                aria-label="Filter star systems by name or spectral class"
                title="Filter star systems by name or spectral class (e.g. TRAPPIST, G2V, M, K2V)"
                className="bg-transparent text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none min-w-0 flex-1"
              />
              {systemSearchQuery.trim().length > 0 && (
                <>
                  <span
                    aria-live="polite"
                    className="font-mono-tabular text-[10px] text-slate-400 shrink-0 select-none"
                  >
                    {filteredStarSystems.length}/{STAR_SYSTEMS.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSystemSearchQuery('')}
                    aria-label="Clear star system filter"
                    title="Clear filter"
                    className="p-0.5 rounded text-slate-400 hover:text-white transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>

            <div className="h-4 w-px bg-slate-800/90 shrink-0" aria-hidden="true" />

            {/* Scrollable Filtered Star System Tabs */}
            <div className="flex items-center gap-1 overflow-x-auto orrery-scroll min-w-0 flex-1">
              {filteredStarSystems.length === 0 ? (
                <div className="flex items-center gap-2 px-2 py-1 text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                  <span>No matching systems</span>
                  <button
                    type="button"
                    onClick={() => setSystemSearchQuery('')}
                    className="text-cyan-300 hover:text-cyan-200 underline underline-offset-2 transition-colors cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
              ) : (
                filteredStarSystems.map((sys) => {
                  const isSelected = sys.id === activeSystem.id;
                  const spectralCode = extractStarSpectralCode(sys);
                  const spectralLetter = extractStarSpectralLetter(sys);
                  const spectralColorClass = getSpectralCodeTextClass(spectralLetter);
                  const summary = discoveryCatalog.systemSummaries.find(
                    (s) => s.system.id === sys.id
                  );
                  const matchCount = summary?.matchingCount ?? 0;
                  const hasMatches = matchCount > 0;
                  const navBtnClass = discoveryMode
                    ? isSelected
                      ? hasMatches
                        ? 'bg-emerald-500/25 text-emerald-100 border border-emerald-400/75'
                        : 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                      : hasMatches
                        ? 'bg-emerald-500/12 text-emerald-200 border border-emerald-400/45 hover:bg-emerald-500/20 hover:text-white'
                        : 'text-slate-400 border border-transparent opacity-40 hover:opacity-85 hover:text-slate-200 hover:bg-slate-800/60'
                    : isSelected
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                      : 'text-slate-300 border border-transparent hover:text-white hover:bg-slate-800/70';
                  return (
                    <button
                      key={sys.id}
                      type="button"
                      onClick={() => handleSelectSystem(sys.id)}
                      title={
                        discoveryMode
                          ? hasMatches
                            ? `${sys.name} (${sys.star.spectralOrClass}): ${matchCount} habitable-zone candidate${matchCount === 1 ? '' : 's'} matching filter`
                            : `${sys.name} (${sys.star.spectralOrClass}): no candidates match current Discovery filter`
                          : `${sys.name} · ${sys.star.spectralOrClass}`
                      }
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${navBtnClass}`}
                    >
                      <span>{sys.shortLabel}</span>
                      <span
                        className={`font-mono-tabular text-[10px] font-normal ${
                          isSelected ? 'text-cyan-300/90' : spectralColorClass
                        }`}
                      >
                        {spectralCode}
                      </span>
                      {discoveryMode && (
                        <span
                          className={`font-mono-tabular text-[10px] ${
                            hasMatches ? 'text-emerald-300' : 'text-slate-500'
                          }`}
                        >
                          · {matchCount}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </nav>
      </header>

      {/* Orbital Telemetry Card (Top-Left, Collapsible) */}
      <div
        aria-hidden={zenMode}
        className={`pointer-events-none fixed top-[96px] lg:top-[60px] left-3 sm:left-6 z-20 zen-hud-layer ${
          zenMode ? 'zen-hud-hidden zen-hud-offset-left' : 'zen-hud-visible'
        }`}
      >
        <TelemetryCard
          system={activeSystem}
          focusedBodyId={focusedBodyId}
          focusedMoonId={focusedMoonId}
          liveTelemetry={liveTelemetry}
          lightTravelDelay={displaySettings.lightTravelDelay}
          lightDelayScale={displaySettings.lightDelayScale}
          onChangeLightDelayScale={(scale) =>
            handleUpdateDisplaySettings({ lightDelayScale: scale })
          }
          onSelectBody={handleSelectBody}
          onSelectMoon={handleSelectMoon}
          onResetOverview={handleResetOverview}
          onOpenCompare={() => setComparisonOpen(true)}
          onOpenNotes={() => setNotesOpen(true)}
        />
      </div>

      {/* Top-Right Telemetry Stack: Period Histogram, Star Cluster View, Discovery Mode, Parallax Measurement & Moon Phases */}
      {(displaySettings.showPeriodHistogram ||
        displaySettings.starClusterView ||
        discoveryMode ||
        displaySettings.parallaxView ||
        focusedPlanetWithMoons) && (
        <div
          aria-hidden={zenMode}
          className={`pointer-events-none fixed top-[96px] lg:top-[60px] right-3 sm:right-6 z-20 flex flex-col items-end gap-2.5 max-h-[calc(100dvh-205px)] lg:max-h-[calc(100vh-235px)] zen-hud-layer ${
            zenMode ? 'zen-hud-hidden zen-hud-offset-right' : 'zen-hud-visible'
          }`}
        >
          {displaySettings.showPeriodHistogram && (
            <PeriodHistogramOverlay
              system={activeSystem}
              focusedBodyId={focusedBodyId}
              focusedMoonId={focusedMoonId}
              onSelectBody={handleSelectBody}
              onSelectMoon={handleSelectMoon}
              onClose={() => handleUpdateDisplaySettings({ showPeriodHistogram: false })}
            />
          )}
          {displaySettings.starClusterView && (
            <StarClusterPanel
              originSystemName={activeSystem.shortLabel}
              allNodes={starClusterNodes}
              filteredNodes={filteredStarClusterNodes}
              selectedStarId={selectedClusterStarId}
              filters={clusterFilters}
              layerOptions={clusterLayerOptions}
              onChangeFilters={setClusterFilters}
              onChangeLayerOptions={handleUpdateClusterLayerOptions}
              onSelectStar={setSelectedClusterStarId}
              onAimAtStar={handleAimAtClusterStar}
              onJumpToSystem={handleSelectSystem}
              onClose={() => handleUpdateDisplaySettings({ starClusterView: false })}
            />
          )}
          {discoveryMode && (
            <DiscoveryPanel
              catalog={discoveryCatalog}
              filters={discoveryFilters}
              activeSystemId={activeSystem.id}
              focusedBodyId={focusedBodyId}
              recentSearches={recentSearches}
              onChangeFilters={setDiscoveryFilters}
              onSelectSystem={handleSelectSystem}
              onSelectCandidate={(sysId, bodyId) => handleInspectFromModal(sysId, bodyId)}
              onSelectRecentSearch={handleSelectRecentSearch}
              onRemoveRecentSearch={handleRemoveRecentSearch}
              onClearRecentSearches={handleClearRecentSearches}
              onClose={() => setDiscoveryMode(false)}
            />
          )}
          {displaySettings.parallaxView && (
            <ParallaxPanel
              telemetry={parallaxTelemetry}
              onHalfOrbitJump={handleHalfOrbitJump}
              onClose={() => handleUpdateDisplaySettings({ parallaxView: false })}
            />
          )}
          {focusedPlanetWithMoons && (
            <MoonPhasesPanel
              system={activeSystem}
              planet={focusedPlanetWithMoons}
              focusedMoonId={focusedMoonId}
              simDays={displayDays}
              isPlaying={isPlaying}
              timeScaleDaysPerSec={timeScaleDaysPerSec}
              activeEclipses={activeEclipses}
              onSelectMoon={handleSelectMoon}
              onSelectPlanet={(planetId) => handleSelectBody(planetId)}
              onSetTimeScale={setTimeScaleDaysPerSec}
            />
          )}
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock */}
      <div
        aria-hidden={zenMode}
        className={`pointer-events-none fixed inset-0 z-30 zen-hud-layer ${
          zenMode ? 'zen-hud-hidden zen-hud-offset-bottom' : 'zen-hud-visible'
        }`}
      >
        <BottomControlDock
          system={activeSystem}
          systems={STAR_SYSTEMS}
          focusedBodyId={focusedBodyId}
          onSelectBody={handleSelectBody}
          onFastTravel={handleFastTravel}
          fastTravelTransit={fastTravelTransit}
          onResetOverview={handleResetOverview}
          isPlaying={isPlaying}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          timeScaleDaysPerSec={timeScaleDaysPerSec}
          onChangeTimeScale={setTimeScaleDaysPerSec}
          onResetEpoch={handleResetEpoch}
          displaySettings={displaySettings}
          onToggleSetting={handleToggleDisplaySetting}
          onUpdateSettings={handleUpdateDisplaySettings}
          cameraViewMode={cameraViewMode}
          onChangeCameraViewMode={handleChangeCameraViewMode}
          discoveryMode={discoveryMode}
          discoveryMatchIds={activeDiscoveryMatchIds}
          dockCollapsed={dockCollapsed}
          onToggleDockCollapsed={() => setDockCollapsed((c) => !c)}
          webXrStatus={webXrStatus}
          onToggleVrMode={handleToggleVrMode}
          onDismissVrNotice={handleDismissVrNotice}
        />
      </div>

      {/* Persistent Bottom Orbital Events Timeline Ticker */}
      <div
        aria-hidden={zenMode}
        className={`pointer-events-none fixed inset-0 z-40 zen-hud-layer ${
          zenMode ? 'zen-hud-hidden zen-hud-offset-bottom' : 'zen-hud-visible'
        }`}
      >
        <OrbitalEventTicker
          systemLabel={activeSystem.shortLabel}
          events={visibleUpcomingEvents}
          activeEclipses={activeEclipses}
          focusedBodyId={focusedBodyId}
          currentSimDays={displayDays}
          isPlaying={isPlaying}
          formatEpochDate={formatSimEpoch}
          onJumpToEvent={handleJumpToEvent}
          onSelectActiveEclipse={handleSelectActiveEclipse}
        />
      </div>

      {/* Bottom-Right Orbital Resonance Approach Notification Stack */}
      <ResonanceNotificationPanel
        notifications={resonanceNotifications}
        dockCollapsed={dockCollapsed}
        zenMode={zenMode}
        onDismiss={handleDismissResonanceNotification}
        onFocusBody={handleSelectBody}
      />

      {/* D3 Planetary Scale Comparison Floating Overlay */}
      <div
        aria-hidden={zenMode}
        className={`pointer-events-none fixed inset-0 z-30 zen-hud-layer ${
          zenMode ? 'zen-hud-hidden zen-hud-offset-top' : 'zen-hud-visible'
        }`}
      >
        <ScaleComparisonOverlay
          isOpen={scaleComparisonOpen}
          activeSystemId={activeSystem.id}
          focusedBodyId={focusedBodyId}
          onInspectBody={handleInspectFromScaleOverlay}
          onClose={() => setScaleComparisonOpen(false)}
        />
      </div>

      {/* Side-by-Side Planetary System Comparison Modal */}
      <SystemComparisonModal
        isOpen={comparisonOpen}
        initialSystemId={activeSystem.id}
        onClose={() => setComparisonOpen(false)}
        onInspectSystem={handleInspectFromModal}
      />

      {/* Planetary Visualization & Reference Notes Modal */}
      <SolarSystemNotesModal
        isOpen={notesOpen}
        activeSystem={activeSystem}
        focusedBodyId={focusedBodyId}
        onClose={() => setNotesOpen(false)}
        onFocusBody={handleInspectFromModal}
        onFocusMoon={handleInspectMoonFromModal}
      />

      {/* Live Exoplanet Transit Photometry Light Curve Modal */}
      <LightCurveModal
        isOpen={lightCurveOpen}
        system={activeSystem}
        systems={STAR_SYSTEMS}
        focusedBodyId={focusedBodyId}
        simDaysRef={simDaysRef}
        isPlaying={isPlaying}
        onTogglePlay={() => setIsPlaying((p) => !p)}
        onSeekSimDays={handleSeekSimDays}
        onSelectSystem={handleSelectSystem}
        onFocusBody={handleInspectFromModal}
        onClose={() => setLightCurveOpen(false)}
      />

      {/* Keyboard Shortcuts Reference Modal */}
      <KeyboardShortcutsModal
        isOpen={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </main>
  );
}

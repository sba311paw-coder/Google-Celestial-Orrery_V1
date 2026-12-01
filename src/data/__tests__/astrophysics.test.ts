import { describe, expect, it } from 'vitest';
import {
  buildDiscoveryCatalog,
  computeEarthSimilarityIndex,
  computeHabitabilityProfile,
  DEFAULT_DISCOVERY_FILTERS,
  isDistanceInHabitableZone,
} from '../habitability';
import {
  createRecentSearchEntry,
  formatRelativeVisitTime,
  MAX_RECENT_SEARCHES,
  RecentSearchEntry,
  recordRecentSearch,
  removeRecentSearch,
} from '../recentSearches';
import {
  buildCollisionProximityPairs,
  computeMutualHillRadiusAU,
  evaluatePairProximity,
  formatProximityDistanceAU,
  PROXIMITY_LEGEND_ITEMS,
} from '../collisionProximity';
import {
  classifyTidalPhase,
  computeMoonTidalAccelerationMs2,
  computeStarTidalAccelerationMs2,
  computeTidalVectorLength,
  evaluateNormalizedTidalBulgePotential,
  evaluateQuadrupoleFieldAtNormal,
  formatTidalAcceleration,
  pickDefaultTidalFocusPlanet,
  TIDAL_FORCE_LEGEND_ITEMS,
  TidalSourceVector,
} from '../tidalForces';
import {
  computeSunEarthLagrangePositions,
  SUN_EARTH_HILL_RADIUS_AU,
  SUN_EARTH_LAGRANGE_POINTS,
  SUN_EARTH_MASS_RATIO,
  Vec3Like,
} from '../sunEarthLagrange';
import {
  computeSpectralStarGlowPalette,
  computeStarGlowShaderParams,
  DEFAULT_STAR_GLOW_INTENSITY,
  MAX_STAR_GLOW_INTENSITY,
  MIN_STAR_GLOW_INTENSITY,
} from '../starGlow';
import { computePlanetHillMetrics, computeStarHillMetrics } from '../hillSphereMetrics';
import {
  computeUpcomingOrbitalEvents,
  detectActiveEclipses,
  getEventLookaheadDays,
} from '../orbitalEvents';
import {
  computeResonanceArcControlPoint,
  detectSystemResonances,
  getNeighborPeriodComparisons,
  getResonanceHarmonicStyle,
  RESONANCE_MAP_LEGEND_ITEMS,
} from '../resonances';
import {
  computeKeplerianState,
  computeKeplerianVelocityDir,
  evaluateApparentRetrograde,
  getSpectralClassFromTemp,
  getStarColorFromTemperature,
  STAR_SYSTEMS,
} from '../systems';
import {
  classifyAxialOrientation,
  classifyOrbitalInclination,
  computeRetrogradeVisualMetrics,
  computeSiderealPeriodDays,
  formatMass,
  formatPeriod,
} from '../telemetryFormatters';
import {
  buildStarClusterLinks,
  CLUSTER_SHELL_MAX_RADIUS,
  CLUSTER_SHELL_MIN_RADIUS,
  computeStarRelativeLayout,
  DEFAULT_STAR_CLUSTER_FILTERS,
  equatorialToEclipticCartesianLy,
  filterStarClusterNodes,
  mapDistanceLyToSceneRadius,
} from '../starClusterCatalog';
import {
  buildStarClusterChartDataset,
  computeClassPackLayout,
  computeHRBubbleLayout,
  computeLuminosityBubbleRadius,
  formatLogLuminosityTick,
  formatSolarLuminosity,
  SPECTRAL_CLASS_SEQUENCE,
} from '../starClusterChart';
import {
  buildScaleComparisonBodies,
  computePairwiseScaleMetrics,
  formatScaleMultiplier,
  resolveDefaultComparisonPair,
  SCALE_COMPARISON_PRESETS,
} from '../scaleComparison';
import {
  buildBriefingCacheKey,
  extractDisplayDomain,
  parseBriefingBlocks,
  parseInlineBoldSegments,
} from '../astronomyBriefing';
import {
  formatAudioClock,
  getRealAudioRecordingForBody,
  REAL_SPACECRAFT_RECORDINGS,
} from '../realSpaceAudio';
import {
  computeVrFlightSpeed,
  computeVrRigYawRadians,
  getVrUnavailableReason,
} from '../../three/webXrController';
import { computeFastTravelFlightParams } from '../../three/cameraController';
import {
  buildFastTravelDestinations,
  filterFastTravelDestinations,
  formatFastTravelDistanceAU,
  formatFastTravelPeriod,
} from '../fastTravel';
import {
  buildD3TransitLightCurveGeometry,
  formatTransitHourOffset,
  formatTransitPeriodCompact,
} from '../transitLightCurve';
import {
  computeCompositionBarChartLayout,
  formatCompositionPercent,
  getPlanetaryCompositionProfile,
} from '../planetaryComposition';
import {
  computeAtmospherePieChartLayout,
  getAtmosphericCompositionProfile,
} from '../atmosphericComposition';
import {
  computeLightTimeSeconds,
  evaluateLightTravelDelay,
  formatLightTimeCompact,
  formatLightTimeDetailed,
  LIGHT_SECONDS_PER_AU,
} from '../lightTravelDelay';

const solarSystem = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
const trappist1 = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
const kepler186 = STAR_SYSTEMS.find((s) => s.id === 'kepler186')!;
const cancri55 = STAR_SYSTEMS.find((s) => s.id === 'cancri55')!;
const hd189733 = STAR_SYSTEMS.find((s) => s.id === 'hd189733')!;

describe('Keplerian orbital mechanics & stellar classification', () => {
  it('computes Earth heliocentric distance and vis-viva velocity within astronomical tolerances', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const state = computeKeplerianState(earth, 0, solarSystem.starMassSolar);

    // Earth semi-major axis = 1.000 AU, eccentricity = 0.0167 -> r in [0.983, 1.017] AU
    expect(state.distanceAU).toBeGreaterThanOrEqual(0.98);
    expect(state.distanceAU).toBeLessThanOrEqual(1.02);
    // Earth mean orbital speed is 29.78 km/s (perihelion ~30.29, aphelion ~29.29)
    expect(state.velocityKmS).toBeGreaterThan(29.0);
    expect(state.velocityKmS).toBeLessThan(30.6);
  });

  it('respects eccentricity perihelion and aphelion bounds for Mercury across a full orbit', () => {
    const mercury = solarSystem.planets.find((p) => p.id === 'mercury')!;
    const expectedPeriAU = mercury.semiMajorAxisAU * (1 - mercury.eccentricity);
    const expectedApoAU = mercury.semiMajorAxisAU * (1 + mercury.eccentricity);

    let minDist = Infinity;
    let maxDist = -Infinity;
    let maxVel = -Infinity;
    let minVel = Infinity;

    for (let step = 0; step < 36; step++) {
      const t = (step / 36) * mercury.orbitalPeriodDays;
      const st = computeKeplerianState(mercury, t, solarSystem.starMassSolar);
      minDist = Math.min(minDist, st.distanceAU);
      maxDist = Math.max(maxDist, st.distanceAU);
      minVel = Math.min(minVel, st.velocityKmS);
      maxVel = Math.max(maxVel, st.velocityKmS);
    }

    expect(minDist).toBeCloseTo(expectedPeriAU, 2);
    expect(maxDist).toBeCloseTo(expectedApoAU, 2);
    // Kepler's 2nd law: faster at perihelion than aphelion
    expect(maxVel).toBeGreaterThan(minVel * 1.4);
  });

  it('produces a unit-length 3D orbital velocity tangent vector', () => {
    const mars = solarSystem.planets.find((p) => p.id === 'mars')!;
    const out = { x: 0, y: 0, z: 0 };
    const ok = computeKeplerianVelocityDir(mars, 120, out);
    expect(ok).toBe(true);
    const mag = Math.hypot(out.x, out.y, out.z);
    expect(mag).toBeCloseTo(1.0, 5);
  });

  it('maps host star temperatures to Harvard spectral classes and color profiles', () => {
    expect(getSpectralClassFromTemp(solarSystem.starTempK)).toBe('G');
    expect(getSpectralClassFromTemp(trappist1.starTempK)).toBe('M');
    expect(getSpectralClassFromTemp(hd189733.starTempK)).toBe('K');
    expect(getSpectralClassFromTemp(35000)).toBe('O');

    const sunProfile = getStarColorFromTemperature(5778);
    expect(sunProfile.spectralClass).toBe('G');
    expect(sunProfile.baseLightIntensity).toBeGreaterThan(0);
  });
});

describe('Habitability scoring (ESI) & Discovery Mode catalog', () => {
  it('assigns ESI = 1.00 to Earth and classifies it as an Earth-like HZ world', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const esiResult = computeEarthSimilarityIndex(earth);
    expect(esiResult.esi).toBe(1.0);

    const profile = computeHabitabilityProfile(solarSystem, earth);
    expect(profile.tier).toBe('earth-like');
    expect(profile.inConservativeHZ).toBe(true);
    expect(profile.insolationEarth).toBeCloseTo(1.0, 1);
    expect(isDistanceInHabitableZone(solarSystem, 1.0)).toBe(true);
    expect(isDistanceInHabitableZone(solarSystem, 5.2)).toBe(false);
  });

  it('ranks TRAPPIST-1 e and Kepler-186 f as high-ESI habitable-zone candidates while excluding Hot Jupiters', () => {
    const t1e = trappist1.planets.find((p) => p.id === 'trappist-e')!;
    const k186f = kepler186.planets.find((p) => p.id === 'kepler186-f')!;
    const hotJup = hd189733.planets[0];

    const t1eProfile = computeHabitabilityProfile(trappist1, t1e);
    const k186fProfile = computeHabitabilityProfile(kepler186, k186f);
    const hotJupProfile = computeHabitabilityProfile(hd189733, hotJup);

    expect(t1eProfile.tier).toBe('earth-like');
    expect(t1eProfile.esi).toBeGreaterThanOrEqual(0.8);
    expect(k186fProfile.tier).toBe('earth-like');
    expect(k186fProfile.esi).toBeGreaterThanOrEqual(0.6);
    expect(hotJupProfile.tier).toBe('outside');
    expect(hotJupProfile.esi).toBeLessThan(0.35);
  });

  it('filters Discovery catalog cleanly by star spectral class and preset', () => {
    const mDwarfCatalog = buildDiscoveryCatalog(
      STAR_SYSTEMS,
      { ...DEFAULT_DISCOVERY_FILTERS, starClass: 'M', minEsi: 0.5 },
      'solar'
    );
    expect(mDwarfCatalog.candidates.length).toBeGreaterThan(0);
    expect(mDwarfCatalog.candidates.every((c) => c.starSpectralClass === 'M')).toBe(true);
    // Candidates must be sorted descending by ESI
    for (let i = 1; i < mDwarfCatalog.candidates.length; i++) {
      expect(mDwarfCatalog.candidates[i - 1].esi).toBeGreaterThanOrEqual(
        mDwarfCatalog.candidates[i].esi
      );
    }
  });
});

describe('Orbital resonance detection', () => {
  it('detects the resonant chain in TRAPPIST-1 and the 3:1 resonance in 55 Cancri', () => {
    const t1Resonances = detectSystemResonances(trappist1);
    expect(t1Resonances.length).toBeGreaterThanOrEqual(3);
    expect(t1Resonances.some((r) => r.ratioLabel === '3:2')).toBe(true);

    const c55Resonances = detectSystemResonances(cancri55);
    expect(c55Resonances.some((r) => r.ratioLabel === '3:1')).toBe(true);
  });

  it('computes immediate inner and outer neighbor period ratios', () => {
    const neighbors = getNeighborPeriodComparisons(solarSystem, 'earth');
    expect(neighbors).toHaveLength(2);
    expect(neighbors.find((n) => n.position === 'inner')?.neighbor.id).toBe('venus');
    expect(neighbors.find((n) => n.position === 'outer')?.neighbor.id).toBe('mars');
  });
});

describe('Hill sphere, Roche lobe & SOI gravitational metrics', () => {
  it('computes Earth Hill sphere radius near 0.010 AU (~1.50M km) and orders Roche < Hill', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const jupiter = solarSystem.planets.find((p) => p.id === 'jupiter')!;

    const earthHill = computePlanetHillMetrics(solarSystem, earth, 1.0);
    const jupiterHill = computePlanetHillMetrics(solarSystem, jupiter, jupiter.semiMajorAxisAU);

    expect(earthHill.hillRadiusAU).toBeCloseTo(0.01, 3);
    expect(earthHill.fluidRocheLimitKm).toBeLessThan(earthHill.rocheLobeKm);
    expect(earthHill.rocheLobeKm).toBeLessThan(earthHill.hillRadiusKm);
    expect(jupiterHill.hillRadiusAU).toBeGreaterThan(earthHill.hillRadiusAU * 30);

    const starHill = computeStarHillMetrics(solarSystem);
    expect(starHill.hillRadiusAU).toBeGreaterThan(0);
    expect(starHill.soiRadiusAU).toBeGreaterThanOrEqual(starHill.hillRadiusAU);
  });
});

describe('Orbital event & eclipse prediction', () => {
  it('predicts chronologically ordered orbital events within the system lookahead window', () => {
    const lookahead = getEventLookaheadDays(solarSystem);
    expect(lookahead).toBeGreaterThan(100);

    const events = computeUpcomingOrbitalEvents(solarSystem, 9825, 16);
    expect(events.length).toBeGreaterThan(0);

    for (let i = 1; i < events.length; i++) {
      expect(events[i].simDays).toBeGreaterThanOrEqual(events[i - 1].simDays);
    }

    // If an eclipse event is predicted, detectActiveEclipses at that epoch should detect it
    const eclipseEvent = events.find((e) => e.kind === 'eclipse');
    if (eclipseEvent) {
      const detected = detectActiveEclipses(solarSystem, eclipseEvent.simDays);
      expect(detected.length).toBeGreaterThan(0);
    }
  });
});

describe('Telemetry formatters & orientation classifiers', () => {
  it('computes Kepler third-law sidereal orbital period for Earth', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const periodDays = computeSiderealPeriodDays(earth, solarSystem.starMassSolar);
    expect(periodDays).toBeCloseTo(365.256, 1);
    expect(computeSiderealPeriodDays(solarSystem.star, solarSystem.starMassSolar)).toBe(0);
  });

  it('classifies Venus inverted retrograde spin, Uranus sideways tilt, and polar orbits', () => {
    const venus = solarSystem.planets.find((p) => p.id === 'venus')!;
    const uranus = solarSystem.planets.find((p) => p.id === 'uranus')!;
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;

    expect(classifyAxialOrientation(venus.axialTiltDeg, venus.rotationPeriodHours).tier).toBe(
      'inverted'
    );
    expect(classifyAxialOrientation(uranus.axialTiltDeg, uranus.rotationPeriodHours).tier).toBe(
      'extreme-tilt'
    );
    expect(classifyAxialOrientation(earth.axialTiltDeg, earth.rotationPeriodHours).tier).toBe(
      'standard'
    );

    expect(classifyOrbitalInclination(1.85).tier).toBe('coplanar');
    expect(classifyOrbitalInclination(7.0).tier).toBe('elevated');
    expect(classifyOrbitalInclination(90.0).tier).toBe('polar');

    expect(formatPeriod(0.5)).toBe('12.00 hr');
    expect(formatPeriod(365.25)).toBe('365.25 d');
    expect(formatMass(1.0)).toBe('1.000 M⊕');
  });
});

describe('Star Cluster View catalogue & navigational astrometry', () => {
  it('preserves Euclidean distance under J2000 equatorial-to-ecliptic transformation', () => {
    const vec = equatorialToEclipticCartesianLy(14.4953, -62.6795, 4.2465);
    const norm = Math.hypot(vec.x, vec.y, vec.z);
    expect(norm).toBeCloseTo(4.2465, 4);
  });

  it('re-centers the star catalogue around the active system with exact reciprocal distances', () => {
    const solarLayout = computeStarRelativeLayout('solar');
    const originSol = solarLayout.find((n) => n.isCurrentOrigin);
    expect(originSol?.star.linkedSystemId).toBe('solar');
    expect(originSol?.distanceFromOriginLy).toBe(0);

    const proximaFromSol = solarLayout.find((n) => n.star.id === 'cat-proxima')!;
    expect(proximaFromSol.distanceFromOriginLy).toBeCloseTo(4.2465, 3);

    const t1Layout = computeStarRelativeLayout('trappist1');
    const solFromT1 = t1Layout.find((n) => n.star.id === 'cat-sol')!;
    const t1FromSol = solarLayout.find((n) => n.star.id === 'cat-trappist1')!;
    expect(solFromT1.distanceFromOriginLy).toBeCloseTo(t1FromSol.distanceFromOriginLy, 3);
    expect(solFromT1.distanceFromOriginLy).toBeCloseTo(40.66, 2);
  });

  it('maps interstellar distances monotonically into the surrounding 3D shell and builds valid nav links', () => {
    const rNear = mapDistanceLyToSceneRadius(4.25);
    const rMid = mapDistanceLyToSceneRadius(40.66);
    const rFar = mapDistanceLyToSceneRadius(582);

    expect(rNear).toBeGreaterThanOrEqual(CLUSTER_SHELL_MIN_RADIUS);
    expect(rNear).toBeLessThan(rMid);
    expect(rMid).toBeLessThan(rFar);
    expect(rFar).toBeLessThanOrEqual(CLUSTER_SHELL_MAX_RADIUS);

    const layout = computeStarRelativeLayout('solar');
    const simulatedOnly = filterStarClusterNodes(layout, {
      ...DEFAULT_STAR_CLUSTER_FILTERS,
      shell: 'simulated',
    });
    // 4 other simulated star systems visible from Sol
    expect(simulatedOnly).toHaveLength(4);
    expect(simulatedOnly.every((n) => Boolean(n.star.linkedSystemId))).toBe(true);

    const links = buildStarClusterLinks(layout, 2);
    expect(links.length).toBeGreaterThan(20);
    expect(links.every((l) => l.separationLy > 0 && l.fromId !== l.toId)).toBe(true);
  });
});

describe('Scale Comparison catalog & pairwise ratios', () => {
  it('resolves every curated preset to valid planets across all star systems', () => {
    const catalog = buildScaleComparisonBodies(STAR_SYSTEMS);
    const totalPlanets = STAR_SYSTEMS.reduce((sum, sys) => sum + sys.planets.length, 0);
    expect(catalog).toHaveLength(totalPlanets);

    const byKey = new Map(catalog.map((b) => [b.key, b]));
    for (const preset of SCALE_COMPARISON_PRESETS) {
      expect(byKey.has(preset.leftKey)).toBe(true);
      expect(byKey.has(preset.rightKey)).toBe(true);
    }
  });

  it('computes accurate diameter, volume, and orbital distance ratios for Earth vs Jupiter and Earth vs TRAPPIST-1 e', () => {
    const catalog = buildScaleComparisonBodies(STAR_SYSTEMS);
    const earth = catalog.find((b) => b.key === 'solar:earth')!;
    const jupiter = catalog.find((b) => b.key === 'solar:jupiter')!;
    const t1e = catalog.find((b) => b.key === 'trappist1:trappist-e')!;

    const ej = computePairwiseScaleMetrics(earth, jupiter);
    expect(ej.radiusRatioBtoA).toBeCloseTo(10.97, 1);
    expect(ej.volumeRatioBtoA).toBeCloseTo(Math.pow(ej.radiusRatioBtoA, 3), 2);
    expect(ej.orbitRatioBtoA).toBeCloseTo(5.2044, 3);
    expect(formatScaleMultiplier(ej.volumeRatioBtoA)).toBe('1,321×');

    const et = computePairwiseScaleMetrics(earth, t1e);
    expect(et.radiusRatioBtoA).toBeCloseTo(5860 / 6371, 3);
    expect(et.orbitRatioBtoA).toBeCloseTo(0.02925, 4);
    expect(t1e.periapsisAU).toBeLessThanOrEqual(t1e.body.semiMajorAxisAU);
    expect(t1e.apoapsisAU).toBeGreaterThanOrEqual(t1e.body.semiMajorAxisAU);
  });

  it('resolves smart default comparison pairs based on focused planet and active system', () => {
    const catalog = buildScaleComparisonBodies(STAR_SYSTEMS);

    const fromFocusedMars = resolveDefaultComparisonPair('solar', 'mars', catalog);
    expect(fromFocusedMars).toEqual({ leftKey: 'solar:earth', rightKey: 'solar:mars' });

    const fromKeplerOverview = resolveDefaultComparisonPair('kepler186', null, catalog);
    expect(fromKeplerOverview).toEqual({
      leftKey: 'solar:earth',
      rightKey: 'kepler186:kepler186-f',
    });
  });
});

describe('Google Search Grounding briefing helpers', () => {
  it('parses markdown headings, bullets, paragraphs, and bold segments safely', () => {
    const sample = [
      '## Latest JWST Results',
      'Recent **MIRI** observations constrained thermal emission.',
      '- **TRAPPIST-1 e** remains a top temperate rocky candidate.',
      '* Follow-up transit spectra are underway.',
    ].join('\n');

    const blocks = parseBriefingBlocks(sample);
    expect(blocks).toHaveLength(4);
    expect(blocks[0]).toEqual({ type: 'heading', text: 'Latest JWST Results' });
    expect(blocks[1].type).toBe('paragraph');
    expect(blocks[2].type).toBe('bullet');
    expect(blocks[3].type).toBe('bullet');

    const segments = parseInlineBoldSegments('Recent **MIRI** data on **TRAPPIST-1 e**.');
    expect(segments).toEqual([
      { text: 'Recent ', bold: false },
      { text: 'MIRI', bold: true },
      { text: ' data on ', bold: false },
      { text: 'TRAPPIST-1 e', bold: true },
      { text: '.', bold: false },
    ]);
  });

  it('extracts safe http/https domains and normalizes cache keys', () => {
    expect(extractDisplayDomain('https://www.nasa.gov/missions/webb/trappist-1')).toBe('nasa.gov');
    expect(extractDisplayDomain('javascript:alert(1)')).toBe('');
    expect(extractDisplayDomain('not-a-url')).toBe('');

    const k1 = buildBriefingCacheKey({
      systemName: 'TRAPPIST-1',
      bodyName: 'TRAPPIST-1 e',
      topic: 'discoveries',
    });
    const k2 = buildBriefingCacheKey({
      systemName: ' trappist-1 ',
      bodyName: 'trappist-1 e',
      topic: 'discoveries',
    });
    expect(k1).toBe(k2);
  });
});

describe('Real spacecraft audio recordings catalog', () => {
  it('provides verified HTTPS mp3/wav spacecraft recordings only for recorded Solar System bodies', () => {
    expect(REAL_SPACECRAFT_RECORDINGS.length).toBeGreaterThanOrEqual(5);

    for (const rec of REAL_SPACECRAFT_RECORDINGS) {
      expect(rec.audioUrl).toMatch(/^https:\/\/.+\.(mp3|wav)$/i);
      expect(rec.sourceUrl).toMatch(/^https:\/\//i);
      expect(rec.mission.length).toBeGreaterThan(3);
    }

    const marsRec = getRealAudioRecordingForBody('solar', 'mars');
    expect(marsRec).not.toBeNull();
    expect(marsRec?.captureType).toBe('acoustic-microphone');

    const saturnRec = getRealAudioRecordingForBody('solar', 'saturn');
    expect(saturnRec).not.toBeNull();
    expect(saturnRec?.captureType).toBe('radio-plasma-wave');

    const europaRec = getRealAudioRecordingForBody('solar', 'jupiter', 'europa');
    expect(europaRec).not.toBeNull();
    expect(europaRec?.moonId).toBe('europa');

    expect(formatAudioClock(0)).toBe('0:00');
    expect(formatAudioClock(73.4)).toBe('1:13');
    expect(formatAudioClock(Number.NaN)).toBe('0:00');
  });

  it('returns null for unrecorded bodies, moons, and all exoplanet systems', () => {
    expect(getRealAudioRecordingForBody('solar', 'mercury')).toBeNull();
    expect(getRealAudioRecordingForBody('solar', 'uranus')).toBeNull();
    expect(getRealAudioRecordingForBody('solar', 'neptune')).toBeNull();
    expect(getRealAudioRecordingForBody('solar', 'jupiter', 'io')).toBeNull();
    expect(getRealAudioRecordingForBody('solar', null)).toBeNull();

    for (const sys of STAR_SYSTEMS) {
      if (sys.id === 'solar') continue;
      expect(getRealAudioRecordingForBody(sys.id, sys.star.id)).toBeNull();
      for (const planet of sys.planets) {
        expect(getRealAudioRecordingForBody(sys.id, planet.id)).toBeNull();
      }
    }
  });
});

describe('WebXR VR camera rig & locomotion helpers', () => {
  it('computes strictly horizontal rig yaw so -Z faces the target star or planet', () => {
    // Rig at +Z looking toward origin (0, 0): default -Z already faces origin -> yaw = 0
    expect(computeVrRigYawRadians({ x: 0, z: 40 }, { x: 0, z: 0 })).toBeCloseTo(0, 5);
    // Rig at +X looking toward origin: -Z rotated by +PI/2 points toward -X
    expect(computeVrRigYawRadians({ x: 40, z: 0 }, { x: 0, z: 0 })).toBeCloseTo(Math.PI / 2, 5);
    // Rig at -X looking toward origin: -Z rotated by -PI/2 points toward +X
    expect(computeVrRigYawRadians({ x: -40, z: 0 }, { x: 0, z: 0 })).toBeCloseTo(-Math.PI / 2, 5);
  });

  it('scales VR thumbstick flight speed monotonically and clamps within comfortable bounds', () => {
    const closeSpeed = computeVrFlightSpeed(2);
    const midSpeed = computeVrFlightSpeed(60);
    const farSpeed = computeVrFlightSpeed(400);

    expect(closeSpeed).toBeGreaterThanOrEqual(4.5);
    expect(midSpeed).toBeGreaterThan(closeSpeed);
    expect(farSpeed).toBeLessThanOrEqual(48);
    expect(getVrUnavailableReason('insecure-context')).toMatch(/HTTPS/i);
    expect(getVrUnavailableReason('unsupported')).toMatch(/WebXR/i);
  });
});

describe('Light-travel delay planetary position simulation', () => {
  it('computes accurate physical light-travel times scaling linearly with stellar distance', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const jupiter = solarSystem.planets.find((p) => p.id === 'jupiter')!;
    const neptune = solarSystem.planets.find((p) => p.id === 'neptune')!;

    expect(computeLightTimeSeconds(1.0)).toBeCloseTo(LIGHT_SECONDS_PER_AU, 2);
    expect(formatLightTimeCompact(computeLightTimeSeconds(1.0))).toBe('8m 19s');
    expect(formatLightTimeDetailed(computeLightTimeSeconds(30.11))).toBe('4h 10m 25s');

    const earthEval = evaluateLightTravelDelay(earth, 9825, solarSystem.starMassSolar, 'exact', 1);
    const jupiterEval = evaluateLightTravelDelay(jupiter, 9825, solarSystem.starMassSolar, 'exact', 1);
    const neptuneEval = evaluateLightTravelDelay(neptune, 9825, solarSystem.starMassSolar, 'exact', 1);

    // Light-travel time increases strictly with distance from the star
    expect(earthEval.telemetry.lightTimeSec).toBeGreaterThan(485);
    expect(earthEval.telemetry.lightTimeSec).toBeLessThan(515);
    expect(jupiterEval.telemetry.lightTimeSec).toBeGreaterThan(earthEval.telemetry.lightTimeSec * 4.5);
    expect(neptuneEval.telemetry.lightTimeSec).toBeGreaterThan(jupiterEval.telemetry.lightTimeSec * 5.0);

    // Retarded emission epoch always precedes the current observation epoch
    expect(earthEval.telemetry.retardedSimDays).toBeLessThan(9825);
    expect(neptuneEval.telemetry.retardedSimDays).toBeLessThan(earthEval.telemetry.retardedSimDays);
  });

  it('produces visible orbital lag in visual mode, preserves true 1c telemetry, and collapses to zero at blend = 0', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const visualEval = evaluateLightTravelDelay(earth, 9825, solarSystem.starMassSolar, 'visual', 1);
    const exactEval = evaluateLightTravelDelay(earth, 9825, solarSystem.starMassSolar, 'exact', 1);
    const offEval = evaluateLightTravelDelay(earth, 9825, solarSystem.starMassSolar, 'visual', 0);

    expect(visualEval.telemetry.apparentLagDeg).toBeGreaterThan(5);
    expect(visualEval.telemetry.apparentLagDeg).toBeLessThan(30);
    // Exact 1c physical telemetry remains identical regardless of visual scale mode
    expect(visualEval.telemetry.lightTimeSec).toBeCloseTo(exactEval.telemetry.lightTimeSec, 4);
    expect(visualEval.telemetry.physicalLagKm).toBeCloseTo(exactEval.telemetry.physicalLagKm, 2);

    // At blend = 0, apparent position equals true instantaneous position
    expect(offEval.apparentState.x).toBeCloseTo(offEval.trueState.x, 6);
    expect(offEval.apparentState.z).toBeCloseTo(offEval.trueState.z, 6);
    expect(offEval.telemetry.apparentLagDeg).toBeCloseTo(0, 6);
  });
});

describe('Star Cluster D3 spectral & luminosity bubble chart', () => {
  it('anchors the active system origin star and buckets filtered neighbors across O..M classes', () => {
    const solAll = computeStarRelativeLayout('solar');
    const solFiltered = filterStarClusterNodes(solAll, DEFAULT_STAR_CLUSTER_FILTERS);
    const dataset = buildStarClusterChartDataset(solAll, solFiltered);

    expect(dataset.originNode?.star.id).toBe('cat-sol');
    expect(dataset.nodes.length).toBe(solFiltered.length + 1);
    expect(dataset.buckets.map((b) => b.spectralClass)).toEqual([...SPECTRAL_CLASS_SEQUENCE]);

    const sumBucketCounts = dataset.buckets.reduce((sum, b) => sum + b.count, 0);
    expect(sumBucketCounts).toBe(dataset.nodes.length);
    expect(dataset.logDomain[0]).toBeGreaterThan(0);
    expect(dataset.logDomain[1]).toBeGreaterThan(dataset.logDomain[0]);
    expect(dataset.logTicks.length).toBeGreaterThanOrEqual(2);

    // Switching systems re-anchors the origin node cleanly
    const trappistAll = computeStarRelativeLayout('trappist1');
    const trappistNear = filterStarClusterNodes(trappistAll, {
      ...DEFAULT_STAR_CLUSTER_FILTERS,
      shell: 'nearby-25',
    });
    const trappistDataset = buildStarClusterChartDataset(trappistAll, trappistNear);
    expect(trappistDataset.originNode?.star.id).toBe('cat-trappist1');
    expect(trappistDataset.buckets.find((b) => b.spectralClass === 'M')?.hasOrigin).toBe(true);
  });

  it('computes finite, bounded H-R and Class Pack D3 bubble layouts with monotonic luminosity radii', () => {
    const allNodes = computeStarRelativeLayout('solar');
    const filtered = filterStarClusterNodes(allNodes, DEFAULT_STAR_CLUSTER_FILTERS);
    const dataset = buildStarClusterChartDataset(allNodes, filtered);

    expect(computeLuminosityBubbleRadius(0.00055)).toBeLessThan(computeLuminosityBubbleRadius(1.0));
    expect(computeLuminosityBubbleRadius(1.0)).toBeLessThan(computeLuminosityBubbleRadius(170));
    expect(formatSolarLuminosity(0.000553)).toBe('0.00055 L☉');
    expect(formatSolarLuminosity(1.0)).toBe('1.00 L☉');
    expect(formatSolarLuminosity(20500)).toBe('20.5k L☉');
    expect(formatLogLuminosityTick(1)).toBe('1');
    expect(formatLogLuminosityTick(0.01)).toBe('10⁻²');

    const hr = computeHRBubbleLayout(dataset, 328, 178);
    expect(hr.bubbles.length).toBe(dataset.nodes.length);
    for (const b of hr.bubbles) {
      expect(Number.isFinite(b.x)).toBe(true);
      expect(Number.isFinite(b.y)).toBe(true);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x).toBeLessThanOrEqual(hr.width);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeLessThanOrEqual(hr.height);
      expect(b.r).toBeGreaterThan(2);
    }

    const pack = computeClassPackLayout(dataset, 328, 178);
    expect(pack.bubbles.length).toBe(dataset.nodes.length);
    expect(pack.clusters.length).toBe(dataset.activeBuckets.length);
    for (const b of pack.bubbles) {
      expect(Number.isFinite(b.x)).toBe(true);
      expect(Number.isFinite(b.y)).toBe(true);
      expect(b.r).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('Fast Travel destination catalog & camera flight parameters', () => {
  it('lists active-system planets in orbital order and prioritizes active system in all-systems scope', () => {
    const solarOnly = buildFastTravelDestinations(STAR_SYSTEMS, 'solar', 'current');
    expect(solarOnly.length).toBe(solarSystem.planets.length);
    expect(solarOnly[0].planetId).toBe('mercury');
    expect(solarOnly[solarOnly.length - 1].planetId).toBe('neptune');
    expect(solarOnly.find((d) => d.planetId === 'earth')?.isHabitableZone).toBe(true);
    expect(solarOnly.find((d) => d.planetId === 'saturn')?.hasRings).toBe(true);

    const allDests = buildFastTravelDestinations(STAR_SYSTEMS, 'trappist1', 'all');
    const totalPlanets = STAR_SYSTEMS.reduce((sum, s) => sum + s.planets.length, 0);
    expect(allDests.length).toBe(totalPlanets);
    expect(allDests[0].systemId).toBe('trappist1');
    expect(allDests[0].isActiveSystem).toBe(true);

    const filtered = filterFastTravelDestinations(allDests, 'kepler-186 f');
    expect(filtered.length).toBe(1);
    expect(filtered[0].planetId).toBe('kepler186-f');

    expect(formatFastTravelDistanceAU(0.02925)).toBe('0.0293 AU');
    expect(formatFastTravelDistanceAU(1.0)).toBe('1.00 AU');
    expect(formatFastTravelDistanceAU(30.11)).toBe('30.1 AU');
    expect(formatFastTravelPeriod(6.1)).toBe('6.10 d');
    expect(formatFastTravelPeriod(365.25)).toBe('365.3 d');
    expect(formatFastTravelPeriod(4332.59)).toBe('11.9 yr');
  });

  it('computes bounded smooth Fast Travel flight duration and arc height with reduced-motion support', () => {
    const nearFlight = computeFastTravelFlightParams(10, 8, false);
    const farFlight = computeFastTravelFlightParams(140, 90, false);
    const reducedFlight = computeFastTravelFlightParams(140, 90, true);

    expect(nearFlight.duration).toBeGreaterThanOrEqual(1.1);
    expect(farFlight.duration).toBeGreaterThan(nearFlight.duration);
    expect(farFlight.duration).toBeLessThanOrEqual(1.85);
    expect(farFlight.arcHeight).toBeGreaterThan(nearFlight.arcHeight);
    expect(farFlight.arcHeight).toBeLessThanOrEqual(18);
    expect(reducedFlight.duration).toBeCloseTo(0.28, 5);
    expect(reducedFlight.arcHeight).toBe(0);
  });
});

describe('MoonPhasesPanel D3 mini transit light-curve geometry', () => {
  it('generates valid D3 line/area SVG paths and scales transit duration & depth from orbital period', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const jupiter = solarSystem.planets.find((p) => p.id === 'jupiter')!;

    const earthGeom = buildD3TransitLightCurveGeometry(earth, solarSystem.star, 264, 104);
    const jupiterGeom = buildD3TransitLightCurveGeometry(jupiter, solarSystem.star, 264, 104);

    expect(earthGeom.linePath.startsWith('M')).toBe(true);
    expect(earthGeom.dipAreaPath.startsWith('M')).toBe(true);
    expect(earthGeom.points.length).toBe(81);
    expect(earthGeom.ingressX).toBeLessThan(earthGeom.midX);
    expect(earthGeom.midX).toBeLessThan(earthGeom.egressX);
    expect(earthGeom.dipFloorY).toBeGreaterThan(earthGeom.baselineY);

    // Jupiter produces a substantially deeper transit dip & longer duration than Earth
    expect(jupiterGeom.curve.depthFraction).toBeGreaterThan(earthGeom.curve.depthFraction * 80);
    expect(jupiterGeom.curve.durationHours).toBeGreaterThan(earthGeom.curve.durationHours * 1.8);
    expect(earthGeom.dutyCyclePercent).toBeGreaterThan(0);
    expect(earthGeom.dutyCyclePercent).toBeLessThan(1);

    // InvertX round-trip maps midX cleanly back to 0h
    expect(earthGeom.invertXToHours(earthGeom.midX)).toBeCloseTo(0, 4);
    expect(formatTransitHourOffset(0)).toBe('0h');
    expect(formatTransitHourOffset(-6.5)).toBe('−6.5h');
    expect(formatTransitHourOffset(0.5)).toBe('+30m');
    expect(formatTransitPeriodCompact(365.25)).toBe('365.3 d');
    expect(formatTransitPeriodCompact(4332.59)).toBe('11.86 yr');
  });
});

describe('Planetary chemical composition D3 bar chart', () => {
  it('returns normalized 100% composition profiles across every star and planet in all 5 systems', () => {
    for (const sys of STAR_SYSTEMS) {
      for (const body of [sys.star, ...sys.planets]) {
        const profile = getPlanetaryCompositionProfile(body, sys);
        const total = profile.components.reduce((sum, c) => sum + c.percent, 0);
        expect(profile.components.length).toBe(5);
        expect(total).toBeCloseTo(100, 0);
        expect(profile.dominantComponent.percent).toBeGreaterThan(25);
      }
    }

    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const mercury = solarSystem.planets.find((p) => p.id === 'mercury')!;
    const uranus = solarSystem.planets.find((p) => p.id === 'uranus')!;
    const jupiter = solarSystem.planets.find((p) => p.id === 'jupiter')!;

    expect(getPlanetaryCompositionProfile(earth, solarSystem).dominantComponent.key).toBe('silicates');
    expect(getPlanetaryCompositionProfile(mercury, solarSystem).dominantComponent.key).toBe('metals');
    expect(getPlanetaryCompositionProfile(uranus, solarSystem).dominantComponent.key).toBe('h2o');
    expect(getPlanetaryCompositionProfile(jupiter, solarSystem).dominantComponent.key).toBe('gas');
  });

  it('computes bounded, non-overlapping D3 band bars with monotonic height scaling', () => {
    const uranus = solarSystem.planets.find((p) => p.id === 'uranus')!;
    const profile = getPlanetaryCompositionProfile(uranus, solarSystem);
    const layout = computeCompositionBarChartLayout(profile, 520, 236);

    expect(layout.bars.length).toBe(5);
    for (const bar of layout.bars) {
      expect(bar.width).toBeGreaterThan(20);
      expect(bar.x).toBeGreaterThanOrEqual(layout.margin.left);
      expect(bar.x + bar.width).toBeLessThanOrEqual(layout.width - layout.margin.right + 0.5);
      expect(bar.y).toBeGreaterThanOrEqual(layout.margin.top - 0.5);
      expect(bar.y + bar.height).toBeCloseTo(layout.baselineY, 4);
    }

    const h2oBar = layout.bars.find((b) => b.component.key === 'h2o')!;
    const metalsBar = layout.bars.find((b) => b.component.key === 'metals')!;
    expect(h2oBar.height).toBeGreaterThan(metalsBar.height * 5);
    expect(formatCompositionPercent(0)).toBe('0%');
    expect(formatCompositionPercent(0.05)).toBe('<0.1%');
    expect(formatCompositionPercent(66)).toBe('66.0%');
  });
});

describe('Apparent retrograde motion visual indicator metrics', () => {
  it('maps retrograde, stationary, and prograde drift rates onto bounded visual gauge positions', () => {
    const marsRetro = computeRetrogradeVisualMetrics(-0.38, 687, 'retrograde');
    expect(marsRetro.isRetrograde).toBe(true);
    expect(marsRetro.normalizedDrift).toBeLessThan(-0.15);
    expect(marsRetro.markerPercent).toBeGreaterThanOrEqual(6);
    expect(marsRetro.markerPercent).toBeLessThan(45);
    expect(marsRetro.formattedRate).toBe('−0.38°/d');
    expect(marsRetro.directionLabel).toMatch(/Westward/i);

    const uranusRetro = computeRetrogradeVisualMetrics(-0.0422, 30687, 'retrograde');
    expect(uranusRetro.isRetrograde).toBe(true);
    expect(uranusRetro.markerPercent).toBeLessThan(35);
    expect(uranusRetro.formattedRate).toBe('−2.53′/d');

    const stationary = computeRetrogradeVisualMetrics(-0.002, 687, 'stationary');
    expect(stationary.isStationary).toBe(true);
    expect(stationary.markerPercent).toBeGreaterThan(45);
    expect(stationary.markerPercent).toBeLessThan(55);

    const marsPrograde = computeRetrogradeVisualMetrics(0.62, 687, 'prograde');
    expect(marsPrograde.isRetrograde).toBe(false);
    expect(marsPrograde.normalizedDrift).toBeGreaterThan(0.15);
    expect(marsPrograde.markerPercent).toBeGreaterThan(55);
    expect(marsPrograde.markerPercent).toBeLessThanOrEqual(94);
    expect(marsPrograde.formattedRate).toBe('+0.62°/d');
  });

  it('detects real apparent retrograde and prograde epochs for Mars over a synodic cycle', () => {
    const mars = solarSystem.planets.find((p) => p.id === 'mars')!;
    let sawRetrograde = false;
    let sawPrograde = false;

    for (let day = 0; day <= 800; day += 5) {
      const am = evaluateApparentRetrograde(solarSystem, mars, day);
      expect(am).not.toBeNull();
      if (am?.state === 'retrograde') {
        sawRetrograde = true;
        expect(am.angularRateDegPerDay).toBeLessThan(0);
      } else if (am?.state === 'prograde') {
        sawPrograde = true;
        expect(am.angularRateDegPerDay).toBeGreaterThan(0);
      }
    }

    expect(sawRetrograde).toBe(true);
    expect(sawPrograde).toBe(true);
    expect(evaluateApparentRetrograde(solarSystem, solarSystem.star, 0)).toBeNull();
  });
});

describe('DiscoveryPanel recent searches history', () => {
  it('builds normalized exoplanet and star system entries and maps host-star focus to system', () => {
    const trappistE = createRecentSearchEntry(STAR_SYSTEMS, 'trappist1', 'trappist-e', 1_000_000);
    expect(trappistE).not.toBeNull();
    expect(trappistE?.kind).toBe('planet');
    expect(trappistE?.isExoplanet).toBe(true);
    expect(trappistE?.esi).toBeGreaterThan(0.75);
    expect(trappistE?.id).toBe('planet:trappist1:trappist-e');

    const keplerSys = createRecentSearchEntry(STAR_SYSTEMS, 'kepler186', null, 1_000_100);
    expect(keplerSys?.kind).toBe('system');
    expect(keplerSys?.id).toBe('system:kepler186');

    const keplerStar = createRecentSearchEntry(STAR_SYSTEMS, 'kepler186', 'kepler186-star', 1_000_200);
    expect(keplerStar?.kind).toBe('system');
    expect(keplerStar?.id).toBe('system:kepler186');

    expect(createRecentSearchEntry(STAR_SYSTEMS, 'unknown-sys', null)).toBeNull();
    expect(createRecentSearchEntry(STAR_SYSTEMS, 'solar', 'nonexistent-planet')).toBeNull();
  });

  it('deduplicates revisited items, promotes them to the front, and caps history at 5', () => {
    let history: RecentSearchEntry[] = [];
    const sequence: Array<[string, string | null]> = [
      ['solar', 'mars'],
      ['trappist1', 'trappist-e'],
      ['kepler186', 'kepler186-f'],
      ['cancri55', null],
      ['cancri55', 'cancri-e'],
      ['trappist1', null],
    ];

    sequence.forEach(([sysId, bodyId], idx) => {
      const entry = createRecentSearchEntry(STAR_SYSTEMS, sysId, bodyId, 10_000 + idx * 1000)!;
      expect(entry).not.toBeNull();
      history = recordRecentSearch(history, entry);
    });

    expect(history.length).toBe(MAX_RECENT_SEARCHES);
    expect(history.length).toBe(5);
    // Oldest entry (solar:mars) was evicted once the 6th unique target was focused
    expect(history.some((e) => e.id === 'planet:solar:mars')).toBe(false);
    expect(history[0].id).toBe('system:trappist1');

    // Revisiting an existing entry promotes it to index 0 without growing length
    const revisitKepler = createRecentSearchEntry(STAR_SYSTEMS, 'kepler186', 'kepler186-f', 99_000)!;
    history = recordRecentSearch(history, revisitKepler);
    expect(history.length).toBe(5);
    expect(history[0].id).toBe('planet:kepler186:kepler186-f');

    const pruned = removeRecentSearch(history, 'system:cancri55');
    expect(pruned.length).toBe(4);
    expect(pruned.some((e) => e.id === 'system:cancri55')).toBe(false);

    expect(formatRelativeVisitTime(100_000, 120_000)).toBe('now');
    expect(formatRelativeVisitTime(100_000, 100_000 + 5 * 60_000)).toBe('5m');
    expect(formatRelativeVisitTime(100_000, 100_000 + 3 * 3600_000)).toBe('3h');
    expect(formatRelativeVisitTime(100_000, 100_000 + 2 * 86400_000)).toBe('2d');
  });
});

describe('Orbital resonance map color coding and 3D harmonic arcs', () => {
  it('assigns distinct color families and stability tiers across 2:1, 3:2, 4:3, 3:1, and 5:2 resonances', () => {
    const r21 = getResonanceHarmonicStyle(2, 1, 0.3);
    const r32 = getResonanceHarmonicStyle(3, 2, 0.8);
    const r43 = getResonanceHarmonicStyle(4, 3, 1.5);
    const r31 = getResonanceHarmonicStyle(3, 1, 0.4);
    const r52 = getResonanceHarmonicStyle(5, 2, 0.7);

    expect(r21.family).toBe('2:1');
    expect(r21.stabilityTier).toBe('locked');
    expect(r32.family).toBe('3:2');
    expect(r32.stabilityTier).toBe('strong');
    expect(r43.family).toBe('tight-first');
    expect(r43.stabilityTier).toBe('near');
    expect(r31.family).toBe('second-order');
    expect(r52.family).toBe('higher-order');

    const distinctColors = new Set([r21.cssHex, r32.cssHex, r43.cssHex, r31.cssHex, r52.cssHex]);
    expect(distinctColors.size).toBe(5);
    expect(RESONANCE_MAP_LEGEND_ITEMS.length).toBe(5);
  });

  it('computes elevated, star-avoiding 3D quadratic arc control points even for antipodal planets', () => {
    const ctrlSameSide = { x: 0, y: 0, z: 0 };
    computeResonanceArcControlPoint(
      { x: 10, y: 0, z: 0 },
      { x: 18, y: 0, z: 2 },
      0,
      ctrlSameSide
    );
    expect(ctrlSameSide.y).toBeGreaterThan(1.5);
    expect(Math.hypot(ctrlSameSide.x, ctrlSameSide.z)).toBeGreaterThan(13);

    // Opposite sides of the star: straight midpoint would be near (0,0,0),
    // but star-avoiding control point must bow cleanly outside the host star
    const ctrlOpposite = { x: 0, y: 0, z: 0 };
    computeResonanceArcControlPoint(
      { x: 12, y: 0, z: 0 },
      { x: -16, y: 0, z: 0 },
      1,
      ctrlOpposite
    );
    expect(ctrlOpposite.y).toBeGreaterThan(5);
    expect(Math.hypot(ctrlOpposite.x, ctrlOpposite.z)).toBeGreaterThan(13);
  });
});

describe('Collision Proximity dynamic close-approach & instability metrics', () => {
  it('computes physical mutual Hill radii and builds valid close-approach pairs for every system', () => {
    const venus = solarSystem.planets.find((p) => p.id === 'venus')!;
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const jupiter = solarSystem.planets.find((p) => p.id === 'jupiter')!;
    const saturn = solarSystem.planets.find((p) => p.id === 'saturn')!;

    const rHVenusEarth = computeMutualHillRadiusAU(venus, earth, solarSystem.starMassSolar);
    expect(rHVenusEarth).toBeGreaterThan(0.009);
    expect(rHVenusEarth).toBeLessThan(0.012);

    const rHJupSat = computeMutualHillRadiusAU(jupiter, saturn, solarSystem.starMassSolar);
    expect(rHJupSat).toBeGreaterThan(0.5);
    expect(rHJupSat).toBeLessThan(0.62);

    for (const sys of STAR_SYSTEMS) {
      const pairs = buildCollisionProximityPairs(sys);
      expect(pairs.length).toBeGreaterThanOrEqual(1);
      for (const pair of pairs) {
        expect(pair.mutualHillAU).toBeGreaterThan(0);
        expect(pair.thresholdAU).toBeGreaterThan(pair.minExpectedGapAU * 0.9);
      }
    }

    const hdSys = STAR_SYSTEMS.find((s) => s.id === 'hd189733')!;
    const hdPairs = buildCollisionProximityPairs(hdSys);
    expect(hdPairs.length).toBe(1);
    expect(hdPairs[0].isStarPair).toBe(true);
  });

  it('classifies close-approach severity monotonically from critical to advisory and outside threshold', () => {
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const pairs = buildCollisionProximityPairs(trappist);
    const bcPair = pairs.find((p) => p.bodyA.id === 'trappist-b' && p.bodyB.id === 'trappist-c')!;
    expect(bcPair).toBeDefined();

    const critical = evaluatePairProximity(bcPair, bcPair.minExpectedGapAU);
    expect(critical.isWithinThreshold).toBe(true);
    expect(critical.severity).toBe('critical');
    expect(critical.style.cssHex).toBe('#f43f5e');

    const outerEdge = evaluatePairProximity(bcPair, bcPair.thresholdAU * 0.99);
    expect(outerEdge.isWithinThreshold).toBe(true);

    const clear = evaluatePairProximity(bcPair, bcPair.thresholdAU * 1.45);
    expect(clear.isWithinThreshold).toBe(false);

    expect(PROXIMITY_LEGEND_ITEMS.length).toBe(3);
    expect(formatProximityDistanceAU(0.00426)).toBe('0.0043 AU');
    expect(formatProximityDistanceAU(0.278)).toBe('0.28 AU');
    expect(formatProximityDistanceAU(12.4)).toBe('12.4 AU');
  });
});

describe('Real-time tidal force vector astrophysics (primary star + nearby moons)', () => {
  it('computes accurate inverse-cube star and moon tidal accelerations matching real Solar System ratios', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const luna = earth.moons!.find((m) => m.id === 'moon')!;
    const jupiter = solarSystem.planets.find((p) => p.id === 'jupiter')!;
    const io = jupiter.moons!.find((m) => m.id === 'io')!;
    const callisto = jupiter.moons!.find((m) => m.id === 'callisto')!;

    // Earth: Solar tide ~5.05e-7 m/s^2, Lunar tide ~1.10e-6 m/s^2 (~2.18x Solar)
    const earthSunTide = computeStarTidalAccelerationMs2(solarSystem.starMassSolar, earth.radiusKm, 1.0);
    const earthMoonTide = computeMoonTidalAccelerationMs2(luna, earth);
    expect(earthSunTide).toBeGreaterThan(4.8e-7);
    expect(earthSunTide).toBeLessThan(5.3e-7);
    expect(earthMoonTide).toBeGreaterThan(1.05e-6);
    expect(earthMoonTide).toBeLessThan(1.15e-6);
    expect(earthMoonTide / earthSunTide).toBeGreaterThan(2.05);
    expect(earthMoonTide / earthSunTide).toBeLessThan(2.3);

    // Exact inverse-cube scaling: halving distance increases tidal force by 8x
    const halfDistTide = computeStarTidalAccelerationMs2(solarSystem.starMassSolar, earth.radiusKm, 0.5);
    expect(halfDistTide / earthSunTide).toBeCloseTo(8.0, 5);

    // Jupiter: Io dominates both solar tides and outer moon Callisto
    const jupSunTide = computeStarTidalAccelerationMs2(
      solarSystem.starMassSolar,
      jupiter.radiusKm,
      jupiter.semiMajorAxisAU
    );
    const jupIoTide = computeMoonTidalAccelerationMs2(io, jupiter);
    const jupCallistoTide = computeMoonTidalAccelerationMs2(callisto, jupiter);
    expect(jupIoTide).toBeGreaterThan(jupSunTide * 25);
    expect(jupIoTide).toBeGreaterThan(jupCallistoTide * 40);

    // Visual length scaling preserves relative dominance monotonically
    const maxEarth = Math.max(earthSunTide, earthMoonTide);
    expect(computeTidalVectorLength(earthMoonTide, maxEarth, earth.visualRadius)).toBeGreaterThan(
      computeTidalVectorLength(earthSunTide, maxEarth, earth.visualRadius)
    );
  });

  it('evaluates superposed quadrupole stretch/compression vectors and Spring vs Neap tidal phases', () => {
    const sources: TidalSourceVector[] = [
      { id: 'star', name: 'Sol', kind: 'star', dirX: 1, dirY: 0, dirZ: 0, accelMs2: 5.05e-7 },
      { id: 'moon', name: 'Luna', kind: 'moon', dirX: 1, dirY: 0, dirZ: 0, accelMs2: 1.1e-6 },
    ];
    const out = { x: 0, y: 0, z: 0 };

    // Aligned (Spring Tide): sub-body (+X) and anti-body (-X) experience outward stretch (+peak),
    // while quadrature (+Z) experiences inward compression (-0.5 * peak)
    const radialSub = evaluateQuadrupoleFieldAtNormal(1, 0, 0, sources, 2, out);
    expect(radialSub).toBeCloseTo(5.05e-7 + 1.1e-6, 12);
    expect(out.x).toBeGreaterThan(0);

    const radialAnti = evaluateQuadrupoleFieldAtNormal(-1, 0, 0, sources, 2, out);
    expect(radialAnti).toBeCloseTo(5.05e-7 + 1.1e-6, 12);
    expect(out.x).toBeLessThan(0);

    const radialQuad = evaluateQuadrupoleFieldAtNormal(0, 0, 1, sources, 2, out);
    expect(radialQuad).toBeCloseTo(-0.5 * (5.05e-7 + 1.1e-6), 12);
    expect(out.z).toBeLessThan(0);

    // Quadrupole bulge potential is +1 at syzygy poles and -0.5 at quadrature
    const totalPeak = 5.05e-7 + 1.1e-6;
    expect(evaluateNormalizedTidalBulgePotential(1, 0, 0, sources, 2, totalPeak)).toBeCloseTo(1.0, 5);
    expect(evaluateNormalizedTidalBulgePotential(0, 0, 1, sources, 2, totalPeak)).toBeCloseTo(-0.5, 5);

    // Phase classification
    expect(classifyTidalPhase({ x: 1, y: 0, z: 0 }, { x: -0.98, y: 0, z: 0.2 }).phase).toBe('spring');
    expect(classifyTidalPhase({ x: 1, y: 0, z: 0 }, { x: 0.1, y: 0, z: 0.995 }).phase).toBe('neap');
    expect(classifyTidalPhase({ x: 1, y: 0, z: 0 }, { x: 0.6, y: 0, z: 0.8 }).phase).toBe('intermediate');
    expect(classifyTidalPhase({ x: 1, y: 0, z: 0 }, null).phase).toBe('stellar-only');

    expect(pickDefaultTidalFocusPlanet(solarSystem)?.id).toBe('earth');
    expect(TIDAL_FORCE_LEGEND_ITEMS.length).toBe(4);
    expect(formatTidalAcceleration(1.1e-6)).toBe('1.10e-6 m/s²');
    expect(formatTidalAcceleration(0.245)).toBe('0.24 m/s²');
  });
});

describe('Atmospheric gas breakdown D3 pie chart', () => {
  it('returns normalized 100% atmospheric gas profiles across every star and exoplanet in all 5 systems', () => {
    for (const sys of STAR_SYSTEMS) {
      for (const body of [sys.star, ...sys.planets]) {
        const atmo = getAtmosphericCompositionProfile(body, sys);
        const total = atmo.gases.reduce((sum, g) => sum + g.percent, 0);
        expect(atmo.gases.length).toBeGreaterThanOrEqual(3);
        expect(total).toBeCloseTo(100, 0);
        expect(atmo.dominantGas.percent).toBeGreaterThan(25);
        expect(atmo.pressureEstimate.length).toBeGreaterThan(2);
      }
    }

    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const venus = solarSystem.planets.find((p) => p.id === 'venus')!;
    const trappistE = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!.planets.find(
      (p) => p.id === 'trappist-e'
    )!;
    const cancriE = STAR_SYSTEMS.find((s) => s.id === 'cancri55')!.planets.find(
      (p) => p.id === 'cancri-e'
    )!;
    const hdB = STAR_SYSTEMS.find((s) => s.id === 'hd189733')!.planets[0];

    const earthAtmo = getAtmosphericCompositionProfile(earth, solarSystem);
    expect(earthAtmo.dominantGas.key).toBe('n2');
    expect(earthAtmo.gases.find((g) => g.key === 'o2')?.percent).toBeCloseTo(20.95, 1);

    expect(getAtmosphericCompositionProfile(venus, solarSystem).dominantGas.key).toBe('co2');
    expect(
      getAtmosphericCompositionProfile(
        trappistE,
        STAR_SYSTEMS.find((s) => s.id === 'trappist1')!
      ).dominantGas.key
    ).toBe('n2');
    expect(
      getAtmosphericCompositionProfile(
        cancriE,
        STAR_SYSTEMS.find((s) => s.id === 'cancri55')!
      ).dominantGas.key
    ).toBe('co');
    expect(
      getAtmosphericCompositionProfile(
        hdB,
        STAR_SYSTEMS.find((s) => s.id === 'hd189733')!
      ).dominantGas.key
    ).toBe('h2');
  });

  it('computes valid full-circle D3 pie/donut SVG arc paths sorted descending by share', () => {
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const trappistE = trappist.planets.find((p) => p.id === 'trappist-e')!;
    const profile = getAtmosphericCompositionProfile(trappistE, trappist);
    const layout = computeAtmospherePieChartLayout(profile, 228);

    expect(layout.slices.length).toBe(profile.gases.length);
    let totalSpan = 0;
    for (let i = 0; i < layout.slices.length; i++) {
      const s = layout.slices[i];
      expect(s.path.startsWith('M')).toBe(true);
      expect(s.hoverPath.startsWith('M')).toBe(true);
      expect(Number.isFinite(s.centroidX)).toBe(true);
      expect(Number.isFinite(s.centroidY)).toBe(true);
      expect(s.endAngle).toBeGreaterThan(s.startAngle);
      totalSpan += s.endAngle - s.startAngle;
      if (i > 0) {
        expect(layout.slices[i - 1].gas.percent).toBeGreaterThanOrEqual(s.gas.percent);
      }
    }
    expect(totalSpan).toBeCloseTo(Math.PI * 2, 4);
  });
});

describe('Sun–Earth L1–L5 Lagrange equilibrium points (Solar System)', () => {
  it('defines accurate Sun–Earth mass ratio, Hill sphere radius, and metadata for all 5 points', () => {
    expect(SUN_EARTH_MASS_RATIO).toBeCloseTo(3.003e-6, 8);
    expect(SUN_EARTH_HILL_RADIUS_AU).toBeCloseTo(0.01001, 4);

    expect(SUN_EARTH_LAGRANGE_POINTS.length).toBe(5);
    expect(SUN_EARTH_LAGRANGE_POINTS.map((p) => p.id)).toEqual(['L1', 'L2', 'L3', 'L4', 'L5']);

    const saddles = SUN_EARTH_LAGRANGE_POINTS.filter((p) => p.stability === 'saddle');
    const stables = SUN_EARTH_LAGRANGE_POINTS.filter((p) => p.stability === 'stable');
    expect(saddles.map((p) => p.id)).toEqual(['L1', 'L2', 'L3']);
    expect(stables.map((p) => p.id)).toEqual(['L4', 'L5']);

    for (const pt of SUN_EARTH_LAGRANGE_POINTS) {
      expect(pt.distanceFromEarthLabel.length).toBeGreaterThan(4);
      expect(pt.notableOccupants.length).toBeGreaterThan(4);
    }
  });

  it('computes collinear L1–L3 with Luna orbit clearance and exact equilateral 60° L4/L5 positions', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const luna = earth.moons!.find((m) => m.id === 'moon')!;
    const state = computeKeplerianState(earth, 42.5, solarSystem.starMassSolar);
    const ahead = computeKeplerianState(earth, 42.5 + 0.365, solarSystem.starMassSolar);

    const out: Vec3Like[] = Array.from({ length: 5 }, () => ({ x: 0, y: 0, z: 0 }));
    const ok = computeSunEarthLagrangePositions(
      state,
      ahead,
      earth.visualRadius,
      luna.orbitRadiusScene,
      out
    );
    expect(ok).toBe(true);

    const [pL1, pL2, pL3, pL4, pL5] = out;
    const rEarth = Math.hypot(state.x, state.y, state.z);
    const dist = (a: Vec3Like, b: Vec3Like) =>
      Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    const origin: Vec3Like = { x: 0, y: 0, z: 0 };

    // L1 is sunward of Earth and outside Luna's orbit; L2 is anti-sunward and outside Luna's orbit
    const rL1 = dist(pL1, origin);
    const rL2 = dist(pL2, origin);
    expect(rL1).toBeLessThan(rEarth);
    expect(rL2).toBeGreaterThan(rEarth);
    expect(dist(pL1, state)).toBeGreaterThan(luna.orbitRadiusScene);
    expect(dist(pL2, state)).toBeGreaterThan(luna.orbitRadiusScene);

    // L3 is opposite Earth across the Sun at ~1 AU
    expect(dist(pL3, origin)).toBeCloseTo(rEarth, 2);
    const dotL3 =
      (pL3.x * state.x + pL3.y * state.y + pL3.z * state.z) / (dist(pL3, origin) * rEarth);
    expect(dotL3).toBeCloseTo(-1, 5);

    // L4 and L5 form exact equilateral triangles with the Sun and Earth
    expect(dist(pL4, origin)).toBeCloseTo(rEarth, 4);
    expect(dist(pL4, state)).toBeCloseTo(rEarth, 4);
    expect(dist(pL5, origin)).toBeCloseTo(rEarth, 4);
    expect(dist(pL5, state)).toBeCloseTo(rEarth, 4);

    // L4 leads along Earth's direction of motion while L5 trails
    const vx = ahead.x - state.x;
    const vy = ahead.y - state.y;
    const vz = ahead.z - state.z;
    const leadDotL4 = pL4.x * vx + pL4.y * vy + pL4.z * vz;
    const leadDotL5 = pL5.x * vx + pL5.y * vy + pL5.z * vz;
    expect(leadDotL4).toBeGreaterThan(0);
    expect(leadDotL5).toBeLessThan(0);
  });
});

describe('Spectral-class star glow color & adjustable intensity parameters', () => {
  const hexToRgb = (hex: string): [number, number, number] => [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];

  it('dynamically calculates blue-white glow for O-type stars and deeper orange-red glow for M-dwarfs', () => {
    const oStar = computeSpectralStarGlowPalette('O5V', 40000);
    const gStar = computeSpectralStarGlowPalette('G2V', 5772);
    const kStar = computeSpectralStarGlowPalette('K1V', 4875);
    const mEarly = computeSpectralStarGlowPalette('M1V', 3755);
    const mLate = computeSpectralStarGlowPalette('M8V', 2566);

    expect(oStar.spectralClass).toBe('O');
    expect(oStar.hueLabel).toMatch(/Blue-White/i);
    const [oR, oG, oB] = hexToRgb(oStar.outerGlowHex);
    const [oCoreR, oCoreG, oCoreB] = hexToRgb(oStar.coreHex);
    // O-type outer glow is strongly blue-dominant and core is bright blue-white
    expect(oB).toBeGreaterThan(oR + 100);
    expect(oCoreB).toBeGreaterThanOrEqual(oCoreR);
    expect(oCoreG).toBeGreaterThan(235);

    expect(mLate.spectralClass).toBe('M');
    expect(mLate.hueLabel).toMatch(/Orange-Red/i);
    const [mLateR, mLateG, mLateB] = hexToRgb(mLate.innerGlowHex);
    const [mEarlyR, mEarlyG] = hexToRgb(mEarly.innerGlowHex);
    // M-dwarf inner glow is deeply red-orange (R >> G > B), and M8V is deeper red-shifted than M1V
    expect(mLateR).toBeGreaterThan(220);
    expect(mLateG).toBeLessThan(90);
    expect(mLateB).toBeLessThan(50);
    expect(mLateG).toBeLessThan(mEarlyG);
    expect(mEarlyR).toBeGreaterThan(220);

    // G-type (Sol) golden-amber sits warmer than O-type and brighter/yellower than K/M stars
    const [gR, gG, gB] = hexToRgb(gStar.innerGlowHex);
    const [, kG] = hexToRgb(kStar.innerGlowHex);
    expect(gR).toBeGreaterThan(230);
    expect(gG).toBeGreaterThan(kG);
    expect(gG).toBeGreaterThan(gB + 60);
  });

  it('scales star glow shader, corona, halo, bloom, and cluster parameters monotonically with intensity', () => {
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const palette = computeSpectralStarGlowPalette(
      trappist.star.spectralOrClass,
      trappist.starTempK
    );

    const off = computeStarGlowShaderParams(MIN_STAR_GLOW_INTENSITY, 1.0, palette, 0);
    const nominal = computeStarGlowShaderParams(DEFAULT_STAR_GLOW_INTENSITY, 1.0, palette, 0);
    const max = computeStarGlowShaderParams(MAX_STAR_GLOW_INTENSITY, 1.0, palette, 0);

    expect(off.innerCoronaOpacity).toBe(0);
    expect(off.outerHaloOpacity).toBe(0);
    expect(off.chromosphereIntensity).toBe(0);
    expect(off.lensFlareMultiplier).toBe(0);

    expect(nominal.innerCoronaOpacity).toBeGreaterThan(0.4);
    expect(nominal.outerHaloOpacity).toBeGreaterThan(0.25);
    expect(nominal.chromosphereIntensity).toBeGreaterThan(0.8);
    expect(nominal.bloomStrength).toBeGreaterThan(off.bloomStrength);

    expect(max.innerCoronaOpacity).toBeGreaterThan(nominal.innerCoronaOpacity);
    expect(max.outerHaloScaleMult).toBeGreaterThan(nominal.outerHaloScaleMult);
    expect(max.chromosphereIntensity).toBeGreaterThan(nominal.chromosphereIntensity);
    expect(max.bloomStrength).toBeGreaterThan(nominal.bloomStrength);
    expect(max.clusterGlowGain).toBeGreaterThan(nominal.clusterGlowGain);
    expect(max.starfieldBrightness).toBeGreaterThan(nominal.starfieldBrightness);
  });
});


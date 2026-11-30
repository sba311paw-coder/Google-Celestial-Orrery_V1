import { describe, expect, it } from 'vitest';
import {
  buildDiscoveryCatalog,
  computeEarthSimilarityIndex,
  computeHabitabilityProfile,
  DEFAULT_DISCOVERY_FILTERS,
  isDistanceInHabitableZone,
} from '../habitability';
import { computePlanetHillMetrics, computeStarHillMetrics } from '../hillSphereMetrics';
import {
  computeUpcomingOrbitalEvents,
  detectActiveEclipses,
  getEventLookaheadDays,
} from '../orbitalEvents';
import { detectSystemResonances, getNeighborPeriodComparisons } from '../resonances';
import {
  computeKeplerianState,
  computeKeplerianVelocityDir,
  getSpectralClassFromTemp,
  getStarColorFromTemperature,
  STAR_SYSTEMS,
} from '../systems';
import {
  classifyAxialOrientation,
  classifyOrbitalInclination,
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
  buildScaleComparisonBodies,
  computePairwiseScaleMetrics,
  formatScaleMultiplier,
  resolveDefaultComparisonPair,
  SCALE_COMPARISON_PRESETS,
} from '../scaleComparison';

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


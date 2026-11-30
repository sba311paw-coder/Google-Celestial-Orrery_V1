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

import * as d3 from 'd3';
import { CelestialBodyData } from './systems';

const AU_IN_KM = 149_597_870.7;

export interface TransitCurveSample {
  /** Normalized transit phase where -1 = ingress T1, 0 = mid-transit, +1 = egress T4 */
  phaseNorm: number;
  /** Relative stellar flux (1.0 = baseline out-of-transit) */
  flux: number;
}

export interface TransitLightCurveData {
  samples: TransitCurveSample[];
  radiusRatio: number;
  depthFraction: number;
  minFlux: number;
  depthLabel: string;
  durationHours: number;
  durationLabel: string;
  impactParam: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Evaluates normalized stellar flux (1.0 = out of transit) at normalized transit
 * phase `phaseNorm` (where [-1, +1] spans T1..T4 contact) using exact circle
 * overlap and quadratic stellar limb darkening (u1 = 0.40, u2 = 0.24).
 */
export function evaluateTransitFluxAtPhase(
  phaseNorm: number,
  radiusRatio: number,
  impactParam: number
): number {
  const k = clamp(radiusRatio, 0.001, 0.45);
  const b = clamp(impactParam, 0, 0.88);
  const xSpan = Math.sqrt(Math.max(0.01, (1 + k) * (1 + k) - b * b));
  const z = Math.hypot(phaseNorm * xSpan, b);

  if (z >= 1 + k) {
    return 1;
  }

  let overlapNorm: number;
  if (z <= Math.max(0, 1 - k)) {
    overlapNorm = k * k;
  } else {
    const c1 = clamp((z * z - k * k + 1) / (2 * z), -1, 1);
    const c2 = clamp((z * z + k * k - 1) / (2 * z * k), -1, 1);
    const alpha = Math.acos(c1);
    const beta = Math.acos(c2);
    const term = Math.max(0, (-z + 1 + k) * (z + 1 - k) * (z - 1 + k) * (z + 1 + k));
    const area = alpha + k * k * beta - 0.5 * Math.sqrt(term);
    overlapNorm = area / Math.PI;
  }

  // Quadratic limb darkening weighted by effective occulted stellar radial coordinate
  const rEff = clamp(z / (1 + k * 0.25), 0, 0.995);
  const mu = Math.sqrt(Math.max(0, 1 - rEff * rEff));
  const u1 = 0.4;
  const u2 = 0.24;
  const meanIntensity = 1 - u1 / 3 - u2 / 6;
  const localIntensity = 1 - u1 * (1 - mu) - u2 * (1 - mu) * (1 - mu);

  return Math.max(0, 1 - overlapNorm * (localIntensity / meanIntensity));
}

export function formatTransitDepth(depthFraction: number): string {
  const pct = depthFraction * 100;
  if (pct >= 0.1) return `-${pct.toFixed(2)}%`;
  if (pct >= 0.01) return `-${pct.toFixed(3)}%`;
  return `-${Math.max(1, Math.round(depthFraction * 1_000_000))} ppm`;
}

export function formatTransitDuration(hours: number): string {
  if (hours <= 0) return '—';
  if (hours < 1) return `${Math.round(hours * 60)} min`;
  return `${hours.toFixed(1)} hr`;
}

export function formatTransitPeriodCompact(periodDays: number): string {
  const abs = Math.abs(periodDays);
  if (abs <= 0) return '—';
  if (abs < 10) return `${abs.toFixed(2)} d`;
  if (abs < 730) return `${abs.toFixed(1)} d`;
  return `${(abs / 365.25).toFixed(2)} yr`;
}

export function formatTransitHourOffset(offsetHours: number): string {
  if (Math.abs(offsetHours) < 0.05) return '0h';
  const sign = offsetHours > 0 ? '+' : '−';
  const abs = Math.abs(offsetHours);
  if (abs < 1) {
    return `${sign}${Math.round(abs * 60)}m`;
  }
  return `${sign}${abs >= 10 ? abs.toFixed(0) : abs.toFixed(1)}h`;
}

export function computeTheoreticalTransitCurve(
  planet: CelestialBodyData,
  star: CelestialBodyData,
  numSamples = 73
): TransitLightCurveData {
  const starR = Math.max(1, star.radiusKm);
  const k = clamp(planet.radiusKm / starR, 0.001, 0.45);
  const impactParam = clamp(0.18 + (planet.inclinationDeg / 10) * 0.28, 0.15, 0.65);

  const aKm = Math.max(starR * 1.5, planet.semiMajorAxisAU * AU_IN_KM);
  const sinArg = clamp(
    (starR * Math.sqrt(Math.max(0.05, (1 + k) * (1 + k) - impactParam * impactParam))) / aKm,
    0,
    0.999
  );
  const durationHours =
    planet.orbitalPeriodDays > 0
      ? ((planet.orbitalPeriodDays * 24) / Math.PI) * Math.asin(sinArg)
      : 0;

  const phaseHalfWindow = 1.85;
  const samples: TransitCurveSample[] = [];
  let minFlux = 1;

  for (let i = 0; i < numSamples; i++) {
    const t = i / (numSamples - 1);
    const phaseNorm = -phaseHalfWindow + t * (phaseHalfWindow * 2);
    const flux = evaluateTransitFluxAtPhase(phaseNorm, k, impactParam);
    if (flux < minFlux) minFlux = flux;
    samples.push({ phaseNorm, flux });
  }

  const depthFraction = Math.max(1e-7, 1 - minFlux);

  return {
    samples,
    radiusRatio: k,
    depthFraction,
    minFlux,
    depthLabel: formatTransitDepth(depthFraction),
    durationHours,
    durationLabel: formatTransitDuration(durationHours),
    impactParam,
  };
}

export interface D3TransitPoint {
  phaseNorm: number;
  offsetHours: number;
  flux: number;
  x: number;
  y: number;
}

export interface D3TransitLightCurveGeometry {
  curve: TransitLightCurveData;
  width: number;
  height: number;
  margin: { top: number; right: number; bottom: number; left: number };
  halfWindowHours: number;
  ingressX: number;
  midX: number;
  egressX: number;
  baselineY: number;
  dipFloorY: number;
  linePath: string;
  dipAreaPath: string;
  points: D3TransitPoint[];
  xTicks: Array<{ offsetHours: number; x: number; label: string }>;
  orbitalPeriodDays: number;
  dutyCyclePercent: number;
  invertXToHours: (svgX: number) => number;
  fluxToY: (flux: number) => number;
  hoursToX: (offsetHours: number) => number;
}

/**
 * Builds D3 linear scales, SVG line/area paths, and physical time-axis ticks
 * for a compact transit light-curve visualization driven by orbital period & transit duration.
 */
export function buildD3TransitLightCurveGeometry(
  planet: CelestialBodyData,
  star: CelestialBodyData,
  width = 264,
  height = 104,
  numSamples = 81
): D3TransitLightCurveGeometry {
  const curve = computeTheoreticalTransitCurve(planet, star, numSamples);
  const margin = { top: 10, right: 10, bottom: 20, left: 36 };
  const innerLeft = margin.left;
  const innerRight = width - margin.right;
  const innerTop = margin.top;
  const innerBottom = height - margin.bottom;

  const safeDurationHr = Math.max(0.25, curve.durationHours);
  const halfDurationHr = safeDurationHr / 2;
  const phaseHalfWindow = 1.85;
  const halfWindowHours = phaseHalfWindow * halfDurationHr;

  const xScale = d3
    .scaleLinear()
    .domain([-halfWindowHours, halfWindowHours])
    .range([innerLeft, innerRight])
    .clamp(true);

  const padBottom = curve.depthFraction * 0.24;
  const padTop = curve.depthFraction * 0.14;
  const yScale = d3
    .scaleLinear()
    .domain([curve.minFlux - padBottom, 1 + padTop])
    .range([innerBottom, innerTop]);

  const points: D3TransitPoint[] = curve.samples.map((s) => {
    const offsetHours = s.phaseNorm * halfDurationHr;
    return {
      phaseNorm: s.phaseNorm,
      offsetHours,
      flux: s.flux,
      x: xScale(offsetHours),
      y: yScale(s.flux),
    };
  });

  const baselineY = yScale(1);
  const dipFloorY = yScale(curve.minFlux);

  const lineGenerator = d3
    .line<D3TransitPoint>()
    .x((d) => d.x)
    .y((d) => d.y)
    .curve(d3.curveMonotoneX);

  const areaGenerator = d3
    .area<D3TransitPoint>()
    .x((d) => d.x)
    .y0(baselineY)
    .y1((d) => d.y)
    .curve(d3.curveMonotoneX);

  const linePath = lineGenerator(points) ?? '';
  const dipAreaPath = areaGenerator(points) ?? '';

  const ingressX = xScale(-halfDurationHr);
  const midX = xScale(0);
  const egressX = xScale(halfDurationHr);

  const xTicks = [
    {
      offsetHours: -halfDurationHr,
      x: ingressX,
      label: formatTransitHourOffset(-halfDurationHr),
    },
    {
      offsetHours: 0,
      x: midX,
      label: '0h',
    },
    {
      offsetHours: halfDurationHr,
      x: egressX,
      label: formatTransitHourOffset(halfDurationHr),
    },
  ];

  const periodHours = Math.max(0.01, planet.orbitalPeriodDays * 24);
  const dutyCyclePercent = Math.min(100, (curve.durationHours / periodHours) * 100);

  return {
    curve,
    width,
    height,
    margin,
    halfWindowHours,
    ingressX,
    midX,
    egressX,
    baselineY,
    dipFloorY,
    linePath,
    dipAreaPath,
    points,
    xTicks,
    orbitalPeriodDays: planet.orbitalPeriodDays,
    dutyCyclePercent,
    invertXToHours: (svgX: number) =>
      clamp(xScale.invert(clamp(svgX, innerLeft, innerRight)), -halfWindowHours, halfWindowHours),
    fluxToY: (flux: number) => yScale(flux),
    hoursToX: (offsetHours: number) => xScale(offsetHours),
  };
}


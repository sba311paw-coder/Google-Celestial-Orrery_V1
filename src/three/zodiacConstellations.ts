import * as THREE from 'three';

export interface ZodiacConstellationMeta {
  id: string;
  name: string;
  symbol: string;
  eclipticLonRange: string;
}

export interface ZodiacConstellationLabelAnchor extends ZodiacConstellationMeta {
  dir: THREE.Vector3;
}

export interface ConstellationStarLabelMeta {
  id: string;
  name: string;
  constellationId: string;
  constellationName: string;
  mag: number;
  hue: 'warm' | 'cool' | 'white';
}

export interface ConstellationStarLabelAnchor extends ConstellationStarLabelMeta {
  dir: THREE.Vector3;
}

export interface BuiltZodiacConstellationsOverlay {
  root: THREE.Group;
  labels: ZodiacConstellationLabelAnchor[];
  starLabels: ConstellationStarLabelAnchor[];
}

interface ConstellationStarDef {
  name: string;
  lonDeg: number;
  latDeg: number;
  mag: number; // lower = brighter visual point
  hue?: 'warm' | 'cool' | 'white';
  labelStar?: boolean;
}

interface ConstellationDef {
  id: string;
  name: string;
  symbol: string;
  eclipticLonRange: string;
  stars: ConstellationStarDef[];
  segments: Array<[number, number]>;
}

const DEG_TO_RAD = Math.PI / 180;
export const CONSTELLATION_SKY_RADIUS = 330;

function eclipticToDir(lonDeg: number, latDeg: number, out = new THREE.Vector3()): THREE.Vector3 {
  const lon = lonDeg * DEG_TO_RAD;
  const lat = latDeg * DEG_TO_RAD;
  const cosLat = Math.cos(lat);
  out.set(cosLat * Math.cos(lon), Math.sin(lat), cosLat * Math.sin(lon));
  return out;
}

const ZODIAC_DEFS: ConstellationDef[] = [
  {
    id: 'aries',
    name: 'Aries',
    symbol: '♈',
    eclipticLonRange: '0°–30°',
    stars: [
      { name: 'Mesarthim', lonDeg: 33.1, latDeg: 7.1, mag: 3.8, hue: 'white' },
      { name: 'Sheratan', lonDeg: 34.0, latDeg: 8.5, mag: 2.6, hue: 'white', labelStar: true },
      { name: 'Hamal', lonDeg: 37.6, latDeg: 10.0, mag: 2.0, hue: 'warm', labelStar: true },
      { name: '41 Ari', lonDeg: 48.1, latDeg: 10.4, mag: 3.6, hue: 'cool' },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [2, 3],
    ],
  },
  {
    id: 'taurus',
    name: 'Taurus',
    symbol: '♉',
    eclipticLonRange: '30°–60°',
    stars: [
      { name: 'Aldebaran', lonDeg: 69.8, latDeg: -5.5, mag: 0.85, hue: 'warm', labelStar: true },
      { name: 'Ain', lonDeg: 68.5, latDeg: -2.6, mag: 3.5, hue: 'warm' },
      { name: 'Hyadum I', lonDeg: 65.8, latDeg: -4.0, mag: 3.6, hue: 'white' },
      { name: 'Theta Tau', lonDeg: 67.3, latDeg: -5.8, mag: 3.8, hue: 'white' },
      { name: 'Elnath', lonDeg: 82.6, latDeg: 5.4, mag: 1.65, hue: 'cool', labelStar: true },
      { name: 'Tianguan', lonDeg: 84.8, latDeg: -2.2, mag: 3.0, hue: 'cool' },
      { name: 'Alcyone', lonDeg: 60.0, latDeg: 4.0, mag: 2.8, hue: 'cool', labelStar: true },
      { name: 'Lambda Tau', lonDeg: 57.5, latDeg: -7.5, mag: 3.9, hue: 'white' },
    ],
    segments: [
      [0, 3],
      [3, 2],
      [2, 1],
      [1, 4],
      [0, 5],
      [2, 7],
      [1, 6],
    ],
  },
  {
    id: 'gemini',
    name: 'Gemini',
    symbol: '♊',
    eclipticLonRange: '60°–90°',
    stars: [
      { name: 'Castor', lonDeg: 110.2, latDeg: 10.1, mag: 1.58, hue: 'white', labelStar: true },
      { name: 'Pollux', lonDeg: 113.2, latDeg: 6.7, mag: 1.14, hue: 'warm', labelStar: true },
      { name: 'Mebsuta', lonDeg: 100.0, latDeg: 3.1, mag: 3.0, hue: 'warm' },
      { name: 'Tejat', lonDeg: 93.5, latDeg: -0.9, mag: 2.9, hue: 'warm' },
      { name: 'Wasat', lonDeg: 108.5, latDeg: -0.2, mag: 3.5, hue: 'white' },
      { name: 'Alhena', lonDeg: 99.1, latDeg: -6.8, mag: 1.9, hue: 'white', labelStar: true },
      { name: 'Mekbuda', lonDeg: 105.0, latDeg: -2.0, mag: 3.8, hue: 'warm' },
    ],
    segments: [
      [0, 2],
      [2, 3],
      [0, 1],
      [1, 4],
      [4, 6],
      [6, 5],
      [2, 4],
    ],
  },
  {
    id: 'cancer',
    name: 'Cancer',
    symbol: '♋',
    eclipticLonRange: '90°–120°',
    stars: [
      { name: 'Iota Cnc', lonDeg: 126.2, latDeg: 10.4, mag: 4.0, hue: 'warm' },
      { name: 'Asellus Borealis', lonDeg: 127.5, latDeg: 3.2, mag: 4.6, hue: 'warm' },
      { name: 'Asellus Australis', lonDeg: 128.7, latDeg: 0.1, mag: 3.9, hue: 'warm' },
      { name: 'Al Tarf', lonDeg: 124.2, latDeg: -10.3, mag: 3.5, hue: 'warm', labelStar: true },
      { name: 'Acubens', lonDeg: 133.6, latDeg: -5.1, mag: 4.2, hue: 'white', labelStar: true },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [2, 3],
      [2, 4],
    ],
  },
  {
    id: 'leo',
    name: 'Leo',
    symbol: '♌',
    eclipticLonRange: '120°–150°',
    stars: [
      { name: 'Regulus', lonDeg: 149.8, latDeg: 0.5, mag: 1.35, hue: 'cool', labelStar: true },
      { name: 'Eta Leo', lonDeg: 147.8, latDeg: 4.9, mag: 3.5, hue: 'cool' },
      { name: 'Algieba', lonDeg: 149.6, latDeg: 8.8, mag: 2.0, hue: 'warm', labelStar: true },
      { name: 'Adhafera', lonDeg: 147.6, latDeg: 11.9, mag: 3.4, hue: 'white' },
      { name: 'Rasalas', lonDeg: 140.7, latDeg: 9.7, mag: 3.9, hue: 'warm' },
      { name: 'Zosma', lonDeg: 161.3, latDeg: 14.3, mag: 2.56, hue: 'white' },
      { name: 'Chertan', lonDeg: 163.4, latDeg: 9.7, mag: 3.3, hue: 'white' },
      { name: 'Denebola', lonDeg: 171.6, latDeg: 12.3, mag: 2.14, hue: 'white', labelStar: true },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [2, 5],
      [5, 7],
      [7, 6],
      [6, 0],
      [5, 6],
    ],
  },
  {
    id: 'virgo',
    name: 'Virgo',
    symbol: '♍',
    eclipticLonRange: '150°–180°',
    stars: [
      { name: 'Spica', lonDeg: 203.8, latDeg: -2.1, mag: 0.98, hue: 'cool', labelStar: true },
      { name: 'Porrima', lonDeg: 190.2, latDeg: 2.8, mag: 2.74, hue: 'white', labelStar: true },
      { name: 'Zaniah', lonDeg: 185.0, latDeg: 1.4, mag: 3.9, hue: 'white' },
      { name: 'Zavijava', lonDeg: 177.2, latDeg: 0.7, mag: 3.6, hue: 'white' },
      { name: 'Vindemiatrix', lonDeg: 189.9, latDeg: 16.2, mag: 2.83, hue: 'warm', labelStar: true },
      { name: 'Heze', lonDeg: 202.2, latDeg: 8.7, mag: 3.38, hue: 'white' },
      { name: 'Syrma', lonDeg: 214.0, latDeg: 7.3, mag: 4.1, hue: 'warm' },
    ],
    segments: [
      [3, 2],
      [2, 1],
      [1, 4],
      [1, 5],
      [5, 0],
      [0, 1],
      [5, 6],
    ],
  },
  {
    id: 'libra',
    name: 'Libra',
    symbol: '♎',
    eclipticLonRange: '180°–210°',
    stars: [
      { name: 'Zubenelgenubi', lonDeg: 225.1, latDeg: 0.3, mag: 2.75, hue: 'white', labelStar: true },
      { name: 'Zubeneschamali', lonDeg: 229.4, latDeg: 8.5, mag: 2.61, hue: 'cool', labelStar: true },
      { name: 'Zubenelakrab', lonDeg: 235.2, latDeg: -4.4, mag: 3.9, hue: 'warm' },
      { name: 'Brachium', lonDeg: 231.0, latDeg: -7.6, mag: 3.29, hue: 'warm' },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [0, 2],
    ],
  },
  {
    id: 'scorpio',
    name: 'Scorpio',
    symbol: '♏',
    eclipticLonRange: '210°–240°',
    stars: [
      { name: 'Graffias', lonDeg: 243.2, latDeg: 1.0, mag: 2.62, hue: 'cool' },
      { name: 'Dschubba', lonDeg: 242.6, latDeg: -1.9, mag: 2.32, hue: 'cool' },
      { name: 'Pi Sco', lonDeg: 242.9, latDeg: -5.4, mag: 2.89, hue: 'cool' },
      { name: 'Antares', lonDeg: 249.8, latDeg: -4.6, mag: 0.96, hue: 'warm', labelStar: true },
      { name: 'Larawag', lonDeg: 255.4, latDeg: -11.7, mag: 2.29, hue: 'warm' },
      { name: 'Sargas', lonDeg: 263.6, latDeg: -19.6, mag: 1.87, hue: 'white' },
      { name: 'Shaula', lonDeg: 264.6, latDeg: -13.8, mag: 1.63, hue: 'cool', labelStar: true },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [1, 3],
      [3, 4],
      [4, 5],
      [5, 6],
    ],
  },
  {
    id: 'sagittarius',
    name: 'Sagittarius',
    symbol: '♐',
    eclipticLonRange: '240°–270°',
    stars: [
      { name: 'Alnasl', lonDeg: 271.2, latDeg: -7.1, mag: 2.99, hue: 'warm' },
      { name: 'Kaus Media', lonDeg: 274.6, latDeg: -6.5, mag: 2.7, hue: 'warm' },
      { name: 'Kaus Australis', lonDeg: 275.1, latDeg: -11.0, mag: 1.85, hue: 'cool', labelStar: true },
      { name: 'Kaus Borealis', lonDeg: 276.3, latDeg: -2.1, mag: 2.81, hue: 'warm' },
      { name: 'Nunki', lonDeg: 282.4, latDeg: -3.4, mag: 2.02, hue: 'cool', labelStar: true },
      { name: 'Ascella', lonDeg: 283.6, latDeg: -7.2, mag: 2.6, hue: 'white' },
      { name: 'Tau Sgr', lonDeg: 284.8, latDeg: -5.0, mag: 3.3, hue: 'warm' },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [2, 5],
      [5, 1],
      [1, 3],
      [3, 4],
      [4, 6],
      [6, 5],
    ],
  },
  {
    id: 'capricornus',
    name: 'Capricornus',
    symbol: '♑',
    eclipticLonRange: '270°–300°',
    stars: [
      { name: 'Algedi', lonDeg: 303.8, latDeg: 6.9, mag: 3.57, hue: 'warm' },
      { name: 'Dabih', lonDeg: 304.0, latDeg: 4.6, mag: 3.08, hue: 'warm', labelStar: true },
      { name: 'Omega Cap', lonDeg: 313.5, latDeg: -10.3, mag: 4.1, hue: 'warm' },
      { name: 'Zeta Cap', lonDeg: 317.8, latDeg: -7.0, mag: 3.74, hue: 'warm' },
      { name: 'Nashira', lonDeg: 321.8, latDeg: -2.5, mag: 3.68, hue: 'white' },
      { name: 'Deneb Algedi', lonDeg: 323.5, latDeg: -2.6, mag: 2.87, hue: 'white', labelStar: true },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 5],
      [5, 4],
      [4, 1],
    ],
  },
  {
    id: 'aquarius',
    name: 'Aquarius',
    symbol: '♒',
    eclipticLonRange: '300°–330°',
    stars: [
      { name: 'Sadalsuud', lonDeg: 323.4, latDeg: 8.6, mag: 2.91, hue: 'warm', labelStar: true },
      { name: 'Sadalmelik', lonDeg: 333.4, latDeg: 10.7, mag: 2.96, hue: 'warm', labelStar: true },
      { name: 'Sadachbia', lonDeg: 336.7, latDeg: 8.2, mag: 3.84, hue: 'white' },
      { name: 'Skat', lonDeg: 338.9, latDeg: -8.2, mag: 3.27, hue: 'white' },
      { name: 'Phi Aqr', lonDeg: 344.2, latDeg: -1.1, mag: 3.74, hue: 'warm' },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [2, 4],
      [4, 3],
      [1, 4],
    ],
  },
  {
    id: 'pisces',
    name: 'Pisces',
    symbol: '♓',
    eclipticLonRange: '330°–360°',
    stars: [
      { name: 'Gamma Psc', lonDeg: 350.0, latDeg: 7.4, mag: 3.7, hue: 'warm' },
      { name: 'Theta Psc', lonDeg: 354.5, latDeg: 9.2, mag: 4.1, hue: 'white' },
      { name: 'Lambda Psc', lonDeg: 355.0, latDeg: 5.5, mag: 4.0, hue: 'white' },
      { name: 'Epsilon Psc', lonDeg: 16.0, latDeg: -2.8, mag: 4.1, hue: 'white' },
      { name: 'Alrescha', lonDeg: 29.4, latDeg: -9.1, mag: 3.82, hue: 'white', labelStar: true },
      { name: 'Alpherg', lonDeg: 26.9, latDeg: 5.4, mag: 3.62, hue: 'warm', labelStar: true },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [2, 0],
      [2, 3],
      [3, 4],
      [4, 5],
    ],
  },
];

export const ZODIAC_CONSTELLATION_LABELS: ZodiacConstellationMeta[] = ZODIAC_DEFS.map(
  ({ id, name, symbol, eclipticLonRange }) => ({
    id,
    name,
    symbol,
    eclipticLonRange,
  })
);

export const CONSTELLATION_NAMED_STARS: ConstellationStarLabelMeta[] = ZODIAC_DEFS.flatMap(
  (cDef) =>
    cDef.stars
      .map((s, idx) => ({ star: s, idx }))
      .filter(({ star }) => Boolean(star.labelStar))
      .map(({ star, idx }) => ({
        id: `${cDef.id}-star-${idx}`,
        name: star.name,
        constellationId: cDef.id,
        constellationName: cDef.name,
        mag: star.mag,
        hue: star.hue ?? 'white',
      }))
);

export function buildZodiacConstellationsOverlay(): BuiltZodiacConstellationsOverlay {
  const root = new THREE.Group();
  root.name = 'zodiac-constellations-sphere';
  root.visible = false;

  const R = CONSTELLATION_SKY_RADIUS;

  // 1. Subtle Ecliptic Great Circle Band (0..360 deg around XZ plane)
  const eclipticSegments = 180;
  const eclipticVerts = new Float32Array((eclipticSegments + 1) * 3);
  for (let i = 0; i <= eclipticSegments; i++) {
    const a = (i / eclipticSegments) * Math.PI * 2;
    eclipticVerts[i * 3] = Math.cos(a) * R;
    eclipticVerts[i * 3 + 1] = 0;
    eclipticVerts[i * 3 + 2] = Math.sin(a) * R;
  }
  const eclipticGeo = new THREE.BufferGeometry();
  eclipticGeo.setAttribute('position', new THREE.BufferAttribute(eclipticVerts, 3));
  const eclipticLine = new THREE.LineLoop(
    eclipticGeo,
    new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      fog: false,
    })
  );
  eclipticLine.renderOrder = -2;
  root.add(eclipticLine);

  // 2. 30-degree Zodiac House Meridian Ticks (+/- 14 deg ecliptic latitude)
  const tickCoords: number[] = [];
  const tmpDir = new THREE.Vector3();
  for (let house = 0; house < 12; house++) {
    const lon = house * 30;
    const pLow = eclipticToDir(lon, -14, tmpDir).clone().multiplyScalar(R);
    const pHigh = eclipticToDir(lon, 14, tmpDir).clone().multiplyScalar(R);
    tickCoords.push(pLow.x, pLow.y, pLow.z, pHigh.x, pHigh.y, pHigh.z);
  }
  const tickGeo = new THREE.BufferGeometry();
  tickGeo.setAttribute('position', new THREE.Float32BufferAttribute(tickCoords, 3));
  const tickLines = new THREE.LineSegments(
    tickGeo,
    new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      fog: false,
    })
  );
  tickLines.renderOrder = -2;
  root.add(tickLines);

  // 3. Constellation Asterism Stick-Figures & Anchor Stars
  const linePositions: number[] = [];
  const starPositions: number[] = [];
  const starColors: number[] = [];
  const starSizes: number[] = [];
  const labels: ZodiacConstellationLabelAnchor[] = [];
  const starLabels: ConstellationStarLabelAnchor[] = [];

  const warmColor = new THREE.Color('#fde68a');
  const coolColor = new THREE.Color('#bae6fd');
  const whiteColor = new THREE.Color('#f1f5f9');

  for (const cDef of ZODIAC_DEFS) {
    const starVecs: THREE.Vector3[] = [];
    const centroid = new THREE.Vector3();

    for (let sIdx = 0; sIdx < cDef.stars.length; sIdx++) {
      const s = cDef.stars[sIdx];
      const dir = eclipticToDir(s.lonDeg, s.latDeg);
      starVecs.push(dir.clone().multiplyScalar(R));
      centroid.add(dir);

      const pos = starVecs[starVecs.length - 1];
      starPositions.push(pos.x, pos.y, pos.z);

      const col = s.hue === 'warm' ? warmColor : s.hue === 'cool' ? coolColor : whiteColor;
      const brightness = THREE.MathUtils.clamp(1.25 - s.mag * 0.14, 0.55, 1.25);
      starColors.push(col.r * brightness, col.g * brightness, col.b * brightness);
      starSizes.push(THREE.MathUtils.clamp(6.8 - s.mag * 1.1, 2.4, 6.2));

      if (s.labelStar) {
        starLabels.push({
          id: `${cDef.id}-star-${sIdx}`,
          name: s.name,
          constellationId: cDef.id,
          constellationName: cDef.name,
          mag: s.mag,
          hue: s.hue ?? 'white',
          dir: dir.clone().normalize(),
        });
      }
    }

    for (const [a, b] of cDef.segments) {
      const va = starVecs[a];
      const vb = starVecs[b];
      if (!va || !vb) continue;
      linePositions.push(va.x, va.y, va.z, vb.x, vb.y, vb.z);
    }

    centroid.normalize();
    // Place label slightly above centroid (+3 deg latitude) so it sits clear of connecting lines
    const latOffset = Math.asin(THREE.MathUtils.clamp(centroid.y, -0.95, 0.95)) / DEG_TO_RAD;
    const lonCentroid = Math.atan2(centroid.z, centroid.x) / DEG_TO_RAD;
    const labelDir = eclipticToDir(lonCentroid, latOffset + 3.2);

    labels.push({
      id: cDef.id,
      name: cDef.name,
      symbol: cDef.symbol,
      eclipticLonRange: cDef.eclipticLonRange,
      dir: labelDir,
    });
  }

  const asterismGeo = new THREE.BufferGeometry();
  asterismGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
  const asterismLines = new THREE.LineSegments(
    asterismGeo,
    new THREE.LineBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      fog: false,
    })
  );
  asterismLines.renderOrder = -2;
  root.add(asterismLines);

  // Soft circular star nodes shader so stars render cleanly with halo instead of square points
  const starsGeo = new THREE.BufferGeometry();
  starsGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
  starsGeo.setAttribute('color', new THREE.Float32BufferAttribute(starColors, 3));
  starsGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(starSizes, 1));

  const starsMat = new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: Math.min(typeof window !== 'undefined' ? window.devicePixelRatio : 1, 2) },
    },
    vertexShader: `
      attribute float aSize;
      attribute vec3 color;
      varying vec3 vColor;
      uniform float uPixelRatio;
      void main() {
        vColor = color;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uPixelRatio * 2.2;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv);
        if (d > 0.5) discard;
        float core = smoothstep(0.24, 0.0, d);
        float halo = pow(clamp(1.0 - d * 2.0, 0.0, 1.0), 2.2) * 0.75;
        float alpha = clamp(core + halo, 0.0, 1.0);
        gl_FragColor = vec4(vColor * (0.9 + core * 0.6), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });

  const starPoints = new THREE.Points(starsGeo, starsMat);
  starPoints.renderOrder = -1;
  root.add(starPoints);

  return {
    root,
    labels,
    starLabels,
  };
}

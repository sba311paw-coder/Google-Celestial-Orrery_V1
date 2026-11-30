import {
  getSpectralClassFromTemp,
  StarSystemData,
  StellarColorProfile,
} from '../data/systems';

export type StarSpectralClass = StellarColorProfile['spectralClass'];

export interface StarAcousticProfile {
  spectralClass: StarSpectralClass;
  timbreLabel: string;
  baseFundamentalHz: number;
  chordRatios: [number, number, number];
  overtoneScale: number[];
  filterRangeHz: [number, number];
  windBandHz: [number, number];
  lfoRateHz: number;
  harmonicWave: OscillatorType;
}

export interface SoundscapeTelemetry {
  spectralClass: StarSpectralClass;
  timbreLabel: string;
  fundamentalHz: number;
  filterCutoffHz: number;
  effectiveGainPct: number;
  zoomPct: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Maps a star system's effective temperature and spectral class to a distinct,
 * harmonically grounded Web Audio synthesis profile.
 */
export function getStarAcousticProfile(system: StarSystemData): StarAcousticProfile {
  const spectralClass = getSpectralClassFromTemp(system.starTempK);
  const tempK = system.starTempK;

  switch (spectralClass) {
    case 'M': {
      // Ultra-cool M8V (~2566 K) -> 55 Hz (A1); warmer M1V (~3755 K) -> 65.4 Hz (C2)
      const t = clamp((tempK - 2400) / 1400, 0, 1);
      return {
        spectralClass,
        timbreLabel: tempK < 3000 ? 'Ultra-Cool Ember Drone' : 'Red Dwarf Sub-Harmonic',
        baseFundamentalHz: lerp(55.0, 65.41, t),
        chordRatios: [1.0, 1.5, 2.0],
        overtoneScale: [2.0, 2.5, 3.0, 3.75, 4.0, 5.0],
        filterRangeHz: [185, 920],
        windBandHz: [140, 520],
        lfoRateHz: 0.085,
        harmonicWave: 'triangle',
      };
    }
    case 'K': {
      // K-type orange dwarf (~3700-5200 K) -> resonant D2-E2 suspended timbre
      const t = clamp((tempK - 3700) / 1500, 0, 1);
      return {
        spectralClass,
        timbreLabel: 'Orange Dwarf Resonance',
        baseFundamentalHz: lerp(69.3, 77.78, t),
        chordRatios: [1.0, 1.3333, 1.5],
        overtoneScale: [2.0, 2.25, 3.0, 4.0, 4.5, 6.0],
        filterRangeHz: [240, 1320],
        windBandHz: [210, 780],
        lfoRateHz: 0.13,
        harmonicWave: 'triangle',
      };
    }
    case 'G': {
      // Solar-type G dwarf (~5200-6000 K) -> radiant E2 (82.4 Hz) to G2 (98.0 Hz)
      const t = clamp((tempK - 5100) / 900, 0, 1);
      return {
        spectralClass,
        timbreLabel: 'Solar Harmonic Field',
        baseFundamentalHz: lerp(82.41, 98.0, t),
        chordRatios: [1.0, 1.5, 2.0],
        overtoneScale: [2.0, 2.5, 3.0, 4.0, 4.5, 5.0, 6.0],
        filterRangeHz: [280, 1680],
        windBandHz: [240, 960],
        lfoRateHz: 0.075,
        harmonicWave: 'sine',
      };
    }
    case 'F':
    case 'A':
    case 'B':
    case 'O':
    default: {
      // Hotter white/blue stars -> brighter crystalline harmonic register
      const t = clamp((tempK - 6000) / 14000, 0, 1);
      return {
        spectralClass,
        timbreLabel: 'Luminous Stellar Shimmer',
        baseFundamentalHz: lerp(110.0, 146.83, t),
        chordRatios: [1.0, 1.5, 2.25],
        overtoneScale: [2.0, 3.0, 3.75, 4.5, 6.0, 7.5],
        filterRangeHz: [380, 2400],
        windBandHz: [320, 1350],
        lfoRateHz: 0.11,
        harmonicWave: 'sine',
      };
    }
  }
}

/**
 * Generates a seamless pink-noise AudioBuffer using Paul Kellet's filter approximation
 * for warm, organic solar-wind ambience without harsh high-frequency hiss.
 */
function createPinkNoiseBuffer(ctx: AudioContext, durationSec = 4): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;

    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
      b6 = white * 0.115926;
      data[i] = clamp(pink, -0.95, 0.95);
    }

    // Smooth loop boundary crossfade over last 0.25s to prevent seam clicks
    const fadeSamples = Math.min(Math.floor(sampleRate * 0.25), Math.floor(length / 4));
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const idx = length - fadeSamples + i;
      data[idx] = data[idx] * (1 - t) + data[i] * t;
    }
  }

  return buffer;
}

/**
 * Procedural Web Audio API generative ambient soundscape engine.
 * Modulates harmonic frequencies, filter brightness, solar-wind resonance,
 * and dynamic volume in real time based on host star spectral type and orbital zoom level.
 */
export class AmbientSoundscapeEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private zoomBusGain: GainNode | null = null;
  private droneFilter: BiquadFilterNode | null = null;
  private droneGain: GainNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private fifthOsc: OscillatorNode | null = null;
  private octaveOsc: OscillatorNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private lfoOsc: OscillatorNode | null = null;
  private lfoDepthGain: GainNode | null = null;
  private shimmerBus: GainNode | null = null;
  private shimmerTimer: number | null = null;

  private isEnabled = false;
  private isDisposed = false;
  private userVolume = 0.6;
  private zoomNorm = 0.45;
  private starProximity = 0.45;
  private simSpeedAbs = 14;
  private profile: StarAcousticProfile;
  private shimmerStep = 0;

  private currentFundamentalHz = 98;
  private currentFilterCutoffHz = 720;
  private currentEffectiveGain = 0.4;

  constructor(initialSystem: StarSystemData) {
    this.profile = getStarAcousticProfile(initialSystem);
    this.recomputeAcousticTargets();
  }

  private ensureAudioGraph(): AudioContext | null {
    if (this.isDisposed || typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    // Master limiter -> destination
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, now);
    compressor.knee.setValueAtTime(18, now);
    compressor.ratio.setValueAtTime(3.5, now);
    compressor.attack.setValueAtTime(0.015, now);
    compressor.release.setValueAtTime(0.25, now);
    compressor.connect(ctx.destination);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.connect(compressor);

    const zoomBusGain = ctx.createGain();
    zoomBusGain.gain.setValueAtTime(0.5, now);
    zoomBusGain.connect(masterGain);

    // Stereo cross-feedback delay wash for deep orbital space
    const delayL = ctx.createDelay(1.2);
    const delayR = ctx.createDelay(1.2);
    delayL.delayTime.setValueAtTime(0.43, now);
    delayR.delayTime.setValueAtTime(0.67, now);

    const fbFilterL = ctx.createBiquadFilter();
    fbFilterL.type = 'lowpass';
    fbFilterL.frequency.setValueAtTime(1450, now);

    const fbFilterR = ctx.createBiquadFilter();
    fbFilterR.type = 'lowpass';
    fbFilterR.frequency.setValueAtTime(1320, now);

    const fbGainL = ctx.createGain();
    const fbGainR = ctx.createGain();
    fbGainL.gain.setValueAtTime(0.36, now);
    fbGainR.gain.setValueAtTime(0.36, now);

    const panL = ctx.createStereoPanner();
    const panR = ctx.createStereoPanner();
    panL.pan.setValueAtTime(-0.55, now);
    panR.pan.setValueAtTime(0.55, now);

    const wetReturn = ctx.createGain();
    wetReturn.gain.setValueAtTime(0.42, now);
    wetReturn.connect(zoomBusGain);

    delayL.connect(fbFilterL);
    fbFilterL.connect(panL);
    panL.connect(wetReturn);
    fbFilterL.connect(fbGainL);
    fbGainL.connect(delayR);

    delayR.connect(fbFilterR);
    fbFilterR.connect(panR);
    panR.connect(wetReturn);
    fbFilterR.connect(fbGainR);
    fbGainR.connect(delayL);

    // Layer 1: Stellar Harmonic Drone Triad
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.setValueAtTime(this.currentFilterCutoffHz, now);
    droneFilter.Q.setValueAtTime(1.4, now);

    const droneGain = ctx.createGain();
    droneGain.gain.setValueAtTime(0.34, now);
    droneFilter.connect(droneGain);
    droneGain.connect(zoomBusGain);
    droneGain.connect(delayL);

    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.48, now);
    subOsc.connect(subGain);
    subGain.connect(droneFilter);

    const fifthOsc = ctx.createOscillator();
    fifthOsc.type = this.profile.harmonicWave;
    fifthOsc.detune.setValueAtTime(1.8, now);
    const fifthGain = ctx.createGain();
    fifthGain.gain.setValueAtTime(0.24, now);
    fifthOsc.connect(fifthGain);
    fifthGain.connect(droneFilter);

    const octaveOsc = ctx.createOscillator();
    octaveOsc.type = 'sine';
    octaveOsc.detune.setValueAtTime(-1.6, now);
    const octaveGain = ctx.createGain();
    octaveGain.gain.setValueAtTime(0.22, now);
    octaveOsc.connect(octaveGain);
    octaveGain.connect(droneFilter);

    // Slow breathing LFO modulating the drone filter cutoff
    const lfoOsc = ctx.createOscillator();
    lfoOsc.type = 'sine';
    lfoOsc.frequency.setValueAtTime(this.profile.lfoRateHz, now);
    const lfoDepthGain = ctx.createGain();
    lfoDepthGain.gain.setValueAtTime(75, now);
    lfoOsc.connect(lfoDepthGain);
    lfoDepthGain.connect(droneFilter.frequency);

    // Layer 2: Solar Corona / Interplanetary Wind Pink Noise
    const noiseBuffer = createPinkNoiseBuffer(ctx, 4);
    const windSource = ctx.createBufferSource();
    windSource.buffer = noiseBuffer;
    windSource.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.setValueAtTime(340, now);
    windFilter.Q.setValueAtTime(1.6, now);

    const windGain = ctx.createGain();
    windGain.gain.setValueAtTime(0.14, now);

    windSource.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(zoomBusGain);
    windGain.connect(delayR);

    // Layer 3: Generative Shimmer Bus (routed dry + stereo delay)
    const shimmerBus = ctx.createGain();
    shimmerBus.gain.setValueAtTime(0.28, now);
    shimmerBus.connect(zoomBusGain);
    shimmerBus.connect(delayL);
    shimmerBus.connect(delayR);

    subOsc.start(now);
    fifthOsc.start(now);
    octaveOsc.start(now);
    lfoOsc.start(now);
    windSource.start(now);

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.zoomBusGain = zoomBusGain;
    this.droneFilter = droneFilter;
    this.droneGain = droneGain;
    this.subOsc = subOsc;
    this.fifthOsc = fifthOsc;
    this.octaveOsc = octaveOsc;
    this.windFilter = windFilter;
    this.windGain = windGain;
    this.windSource = windSource;
    this.lfoOsc = lfoOsc;
    this.lfoDepthGain = lfoDepthGain;
    this.shimmerBus = shimmerBus;

    this.applyAudioParams(0.05);
    return ctx;
  }

  private recomputeAcousticTargets(): void {
    // Pitch gently glides (~±1.2 semitones) with orbital zoom depth
    const pitchZoomFactor = 0.93 + 0.15 * this.zoomNorm;
    this.currentFundamentalHz = this.profile.baseFundamentalHz * pitchZoomFactor;

    // Exponential filter sweep with orbital zoom level
    const [minCut, maxCut] = this.profile.filterRangeHz;
    const cutoffRatio = maxCut / Math.max(40, minCut);
    this.currentFilterCutoffHz = minCut * Math.pow(cutoffRatio, clamp(this.zoomNorm, 0, 1));

    // Volume presence rises smoothly as camera zooms into the orbital plane
    const zoomPresence = 0.34 + 0.66 * Math.pow(clamp(this.zoomNorm, 0, 1), 0.85);
    this.currentEffectiveGain = clamp(this.userVolume * zoomPresence, 0, 1);
  }

  private applyAudioParams(timeConstant = 0.16): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const [r1, r2, r3] = this.profile.chordRatios;

    if (this.subOsc) {
      this.subOsc.frequency.setTargetAtTime(this.currentFundamentalHz * r1, now, timeConstant);
    }
    if (this.fifthOsc) {
      this.fifthOsc.frequency.setTargetAtTime(this.currentFundamentalHz * r2, now, timeConstant);
    }
    if (this.octaveOsc) {
      this.octaveOsc.frequency.setTargetAtTime(this.currentFundamentalHz * r3, now, timeConstant);
    }

    if (this.droneFilter) {
      this.droneFilter.frequency.setTargetAtTime(this.currentFilterCutoffHz, now, timeConstant);
      const qTarget = lerp(0.95, 2.2, this.zoomNorm);
      this.droneFilter.Q.setTargetAtTime(qTarget, now, timeConstant);
    }

    if (this.lfoOsc && this.lfoDepthGain) {
      const speedMod = 1 + Math.min(0.85, Math.log10(1 + this.simSpeedAbs) * 0.25);
      this.lfoOsc.frequency.setTargetAtTime(this.profile.lfoRateHz * speedMod, now, 0.4);
      this.lfoDepthGain.gain.setTargetAtTime(
        this.currentFilterCutoffHz * (0.1 + 0.08 * this.zoomNorm),
        now,
        0.3
      );
    }

    if (this.windFilter && this.windGain) {
      const [minW, maxW] = this.profile.windBandHz;
      const windFreq = minW * Math.pow(maxW / Math.max(40, minW), this.starProximity);
      this.windFilter.frequency.setTargetAtTime(windFreq, now, timeConstant);
      // Solar wind swells subtly when diving close to the host star or inner orbits
      const windLevel = lerp(0.06, 0.26, clamp(this.starProximity * 0.75 + this.zoomNorm * 0.25, 0, 1));
      this.windGain.gain.setTargetAtTime(windLevel, now, timeConstant);
    }

    if (this.zoomBusGain) {
      const zoomPresence = 0.34 + 0.66 * Math.pow(clamp(this.zoomNorm, 0, 1), 0.85);
      this.zoomBusGain.gain.setTargetAtTime(zoomPresence, now, timeConstant);
    }

    if (this.masterGain) {
      const targetMaster = this.isEnabled ? Math.max(0.0001, this.userVolume * 0.85) : 0.0001;
      this.masterGain.gain.setTargetAtTime(targetMaster, now, this.isEnabled ? 0.14 : 0.1);
    }
  }

  private scheduleNextShimmer(): void {
    if (this.shimmerTimer !== null) {
      window.clearTimeout(this.shimmerTimer);
      this.shimmerTimer = null;
    }
    if (!this.isEnabled || this.isDisposed) return;

    // Slightly denser harmonic partials when zoomed in or at higher time scales
    const baseMs = lerp(4200, 2100, this.zoomNorm);
    const jitterMs = (Math.random() - 0.35) * 1400;
    const delayMs = clamp(baseMs + jitterMs, 1400, 5600);

    this.shimmerTimer = window.setTimeout(() => {
      this.triggerShimmerPartial();
      this.scheduleNextShimmer();
    }, delayMs);
  }

  private triggerShimmerPartial(): void {
    if (!this.isEnabled || !this.ctx || !this.shimmerBus || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const scale = this.profile.overtoneScale;
    // Choose a harmonic interval organically weighted by zoom level
    const idx =
      (this.shimmerStep + Math.floor(Math.random() * Math.min(3, scale.length))) % scale.length;
    this.shimmerStep = (this.shimmerStep + 1) % scale.length;
    const ratio = scale[idx];

    // Higher ethereal register at wide zoom; warmer mid-harmonic presence when zoomed close
    const octaveLift = this.zoomNorm < 0.32 && ratio < 3.5 ? 2.0 : 1.0;
    const freq = clamp(this.currentFundamentalHz * ratio * octaveLift, 110, 1950);

    const osc = this.ctx.createOscillator();
    osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.detune.setValueAtTime((Math.random() - 0.5) * 6, now);

    const env = this.ctx.createGain();
    const peakGain = lerp(0.045, 0.11, this.zoomNorm);
    const attack = lerp(1.1, 0.65, this.zoomNorm);
    const release = lerp(4.2, 2.8, this.zoomNorm);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(peakGain, now + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, now + attack + release);

    const panner = this.ctx.createStereoPanner();
    panner.pan.setValueAtTime((Math.random() * 2 - 1) * 0.72, now);

    osc.connect(env);
    env.connect(panner);
    panner.connect(this.shimmerBus);

    osc.start(now);
    osc.stop(now + attack + release + 0.08);
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
      panner.disconnect();
    };
  }

  public start(): boolean {
    if (this.isDisposed) return false;
    const ctx = this.ensureAudioGraph();
    if (!ctx) return false;

    this.isEnabled = true;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    this.recomputeAcousticTargets();
    this.applyAudioParams(0.22);
    this.scheduleNextShimmer();
    return true;
  }

  public stop(): void {
    this.isEnabled = false;
    if (this.shimmerTimer !== null) {
      window.clearTimeout(this.shimmerTimer);
      this.shimmerTimer = null;
    }
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.09);
    }
  }

  public setEnabled(enabled: boolean): boolean {
    if (enabled) {
      return this.start();
    }
    this.stop();
    return false;
  }

  public setSystem(system: StarSystemData): void {
    this.profile = getStarAcousticProfile(system);
    if (this.fifthOsc) {
      this.fifthOsc.type = this.profile.harmonicWave;
    }
    this.recomputeAcousticTargets();
    // Smooth long cross-glide between star spectral classes
    this.applyAudioParams(0.75);
  }

  public setVolume(volume: number): void {
    this.userVolume = clamp(volume, 0, 1);
    this.recomputeAcousticTargets();
    this.applyAudioParams(0.08);
  }

  public updateOrbitalState(zoomNorm: number, starProximity: number, simSpeedAbs: number): void {
    this.zoomNorm = clamp(zoomNorm, 0, 1);
    this.starProximity = clamp(starProximity, 0, 1);
    this.simSpeedAbs = Math.max(0, simSpeedAbs);
    this.recomputeAcousticTargets();
    if (this.isEnabled && this.ctx) {
      this.applyAudioParams(0.14);
    }
  }

  public getTelemetry(): SoundscapeTelemetry {
    return {
      spectralClass: this.profile.spectralClass,
      timbreLabel: this.profile.timbreLabel,
      fundamentalHz: this.currentFundamentalHz,
      filterCutoffHz: this.currentFilterCutoffHz,
      effectiveGainPct: Math.round(this.currentEffectiveGain * 100),
      zoomPct: Math.round(this.zoomNorm * 100),
    };
  }

  public dispose(): void {
    this.isDisposed = true;
    this.stop();
    try {
      this.subOsc?.stop();
      this.fifthOsc?.stop();
      this.octaveOsc?.stop();
      this.lfoOsc?.stop();
      this.windSource?.stop();
    } catch {
      // Ignore already-stopped nodes
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

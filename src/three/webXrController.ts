import * as THREE from 'three';

export type WebXrSupportState =
  | 'checking'
  | 'supported'
  | 'unsupported'
  | 'insecure-context';

export interface WebXrStatusSnapshot {
  support: WebXrSupportState;
  isPresenting: boolean;
  isTransitioning: boolean;
  errorMessage: string | null;
}

export const DEFAULT_WEBXR_STATUS: WebXrStatusSnapshot = {
  support: 'checking',
  isPresenting: false,
  isTransitioning: false,
  errorMessage: null,
};

export interface WebXrNavigatorLike {
  xr?: {
    isSessionSupported?: (mode: string) => Promise<boolean>;
    requestSession?: (
      mode: string,
      options?: { optionalFeatures?: string[]; requiredFeatures?: string[] }
    ) => Promise<XRSession>;
  };
}

export function getNavigatorXr(): WebXrNavigatorLike['xr'] | undefined {
  if (typeof navigator === 'undefined') return undefined;
  return (navigator as unknown as WebXrNavigatorLike).xr;
}

/**
 * Probes whether immersive-vr WebXR sessions are available in the current browser context.
 */
export async function probeWebXrSupport(): Promise<WebXrSupportState> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'unsupported';
  }
  if (!window.isSecureContext) {
    return 'insecure-context';
  }
  const xr = getNavigatorXr();
  if (!xr || typeof xr.isSessionSupported !== 'function') {
    return 'unsupported';
  }
  try {
    const supported = await xr.isSessionSupported('immersive-vr');
    return supported ? 'supported' : 'unsupported';
  } catch {
    return 'unsupported';
  }
}

export function getVrUnavailableReason(support: WebXrSupportState): string {
  if (support === 'insecure-context') {
    return 'WebXR VR requires a secure HTTPS connection or localhost.';
  }
  return 'No WebXR VR headset detected. Open this app in a WebXR-capable headset browser (such as Meta Quest, Apple Vision Pro, or PCVR) to enter immersive VR.';
}

/**
 * Computes a strictly level horizontal yaw angle (radians around +Y) so that
 * an XR camera rig's default forward direction (-Z) looks directly toward targetPos
 * without introducing horizon roll or pitch.
 */
export function computeVrRigYawRadians(
  rigPos: { x: number; z: number },
  targetPos: { x: number; z: number }
): number {
  const dx = targetPos.x - rigPos.x;
  const dz = targetPos.z - rigPos.z;
  if (Math.hypot(dx, dz) < 1e-5) {
    return 0;
  }
  return Math.atan2(-dx, -dz);
}

/**
 * Scales XR thumbstick flight velocity smoothly based on radial distance from
 * the host star so inspecting close moons and traversing outer gas-giant orbits
 * both feel responsive and comfortable.
 */
export function computeVrFlightSpeed(distanceFromOrigin: number): number {
  const safeDist = Math.max(0, Number.isFinite(distanceFromOrigin) ? distanceFromOrigin : 0);
  return THREE.MathUtils.clamp(4.5 + safeDist * 0.24, 4.5, 48.0);
}

export interface BuiltVrControllerRay {
  root: THREE.Group;
  dispose: () => void;
}

/**
 * Builds a minimal cyan laser pointer ray and emitter halo attached to a WebXR controller.
 */
export function buildVrControllerPointerRay(length = 16): BuiltVrControllerRay {
  const root = new THREE.Group();
  root.name = 'vr-controller-ray';
  root.visible = false;

  const lineGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, -length),
  ]);
  const lineMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const rayLine = new THREE.Line(lineGeo, lineMat);
  root.add(rayLine);

  const ringGeo = new THREE.RingGeometry(0.014, 0.022, 20);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const emitterRing = new THREE.Mesh(ringGeo, ringMat);
  emitterRing.position.set(0, 0, -0.02);
  root.add(emitterRing);

  return {
    root,
    dispose: () => {
      lineGeo.dispose();
      lineMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
    },
  };
}

const _vrForward = new THREE.Vector3();
const _vrRight = new THREE.Vector3();
const _vrWorldUp = new THREE.Vector3(0, 1, 0);
const _vrMoveDelta = new THREE.Vector3();

/**
 * Reads active WebXR tracked-pointer gamepad thumbsticks to fly smoothly through
 * the 3D star system in VR (left stick: forward/strafe along head gaze;
 * right stick: vertical elevation + smooth yaw turning).
 * Returns true if the user applied locomotion input this frame.
 */
export function applyXrThumbstickLocomotion(
  session: XRSession | null,
  xrRig: THREE.Group,
  xrCamera: THREE.Camera,
  dt: number
): boolean {
  if (!session || dt <= 0) return false;
  const sources = session.inputSources;
  if (!sources) return false;

  const deadzone = 0.14;
  let strafe = 0;
  let forward = 0;
  let yawInput = 0;
  let liftInput = 0;

  for (let i = 0; i < sources.length; i++) {
    const src = sources[i];
    const gp = src.gamepad;
    if (!gp || gp.axes.length < 2) continue;

    // WebXR standard xr-standard gamepad maps thumbstick to axes [2, 3], fallback [0, 1]
    const axX = gp.axes.length >= 4 ? gp.axes[2] : gp.axes[0];
    const axY = gp.axes.length >= 4 ? gp.axes[3] : gp.axes[1];
    const xVal = Math.abs(axX) > deadzone ? axX : 0;
    const yVal = Math.abs(axY) > deadzone ? axY : 0;

    if (src.handedness === 'right') {
      yawInput += xVal;
      liftInput -= yVal;
    } else {
      strafe += xVal;
      forward -= yVal;
    }
  }

  const hasInput =
    strafe !== 0 || forward !== 0 || yawInput !== 0 || liftInput !== 0;
  if (!hasInput) return false;

  if (yawInput !== 0) {
    xrRig.rotation.y -= yawInput * 1.35 * dt;
  }

  const speed = computeVrFlightSpeed(xrRig.position.length());
  xrCamera.getWorldDirection(_vrForward);
  if (_vrForward.lengthSq() < 1e-6) {
    _vrForward.set(0, 0, -1);
  } else {
    _vrForward.normalize();
  }
  _vrRight.crossVectors(_vrForward, _vrWorldUp);
  if (_vrRight.lengthSq() < 1e-6) {
    _vrRight.set(1, 0, 0);
  } else {
    _vrRight.normalize();
  }

  _vrMoveDelta.set(0, 0, 0);
  if (forward !== 0) {
    _vrMoveDelta.addScaledVector(_vrForward, forward * speed * dt);
  }
  if (strafe !== 0) {
    _vrMoveDelta.addScaledVector(_vrRight, strafe * speed * dt);
  }
  if (liftInput !== 0) {
    _vrMoveDelta.y += liftInput * speed * 0.72 * dt;
  }

  xrRig.position.add(_vrMoveDelta);

  // Keep user within the surrounding star cluster / heliosphere envelope
  const maxRadius = 310;
  const curLenSq = xrRig.position.lengthSq();
  if (curLenSq > maxRadius * maxRadius) {
    xrRig.position.multiplyScalar(maxRadius / Math.sqrt(curLenSq));
  }
  return true;
}

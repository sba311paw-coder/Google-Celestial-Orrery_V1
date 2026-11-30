import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { StarSystemData } from '../data/systems';
import { BuiltMoon, BuiltPlanet, BuiltStar } from './celestialModels';

export type CameraViewMode = 'top-down' | 'isometric' | 'system-follow';

export interface CameraFlightState {
  pendingInit: boolean;
  active: boolean;
  progress: number;
  duration: number;
  arcHeight: number;
  startPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  useCustomGoal: boolean;
  customGoalPos: THREE.Vector3;
  customGoalTarget: THREE.Vector3;
}

export interface CameraGoalInput {
  system: StarSystemData;
  viewMode: CameraViewMode;
  focusedBodyId: string | null;
  focusedPlanet: BuiltPlanet | null;
  focusedMoon: BuiltMoon | null;
  builtStar: BuiltStar | null;
  showHillSphere: boolean;
  showHeliopause: boolean;
  showVelocityVectors: boolean;
  showRings: boolean;
  hillRadiusScene: number;
}

// Pre-allocated scratch vectors (zero GC per frame)
const _camRadial = new THREE.Vector3();
const _camTangent = new THREE.Vector3();
const _camDelta = new THREE.Vector3();
const _moonWorld = new THREE.Vector3();

export function createCameraFlightState(): CameraFlightState {
  return {
    pendingInit: false,
    active: false,
    progress: 0,
    duration: 1.2,
    arcHeight: 0,
    startPos: new THREE.Vector3(),
    startTarget: new THREE.Vector3(),
    useCustomGoal: false,
    customGoalPos: new THREE.Vector3(),
    customGoalTarget: new THREE.Vector3(),
  };
}

export function computeCameraGoalPose(
  input: CameraGoalInput,
  outTarget: THREE.Vector3,
  outPos: THREE.Vector3
): void {
  const {
    system,
    viewMode,
    focusedBodyId,
    focusedPlanet,
    focusedMoon,
    builtStar,
    showHillSphere,
    showHeliopause,
    showVelocityVectors,
    showRings,
    hillRadiusScene,
  } = input;

  if (focusedMoon && focusedPlanet && !showHillSphere) {
    focusedPlanet.root.updateMatrixWorld(true);
    focusedMoon.mesh.getWorldPosition(_moonWorld);
    outTarget.copy(_moonWorld);
    const mDist = Math.max(focusedMoon.spec.radiusScene * 9.5, 2.15);

    if (viewMode === 'top-down') {
      outPos.set(_moonWorld.x, _moonWorld.y + mDist * 1.45, _moonWorld.z + 0.01);
    } else if (viewMode === 'isometric') {
      outPos.set(
        _moonWorld.x + mDist * 0.82,
        _moonWorld.y + mDist * 0.68,
        _moonWorld.z + mDist * 0.82
      );
    } else {
      _camRadial.copy(_moonWorld).normalize();
      if (_camRadial.lengthSq() < 0.001) _camRadial.set(0, 0, 1);
      _camTangent.set(-_camRadial.z, 0, _camRadial.x).normalize();
      outPos
        .copy(_moonWorld)
        .addScaledVector(_camRadial, mDist * 0.62)
        .addScaledVector(_camTangent, mDist * 0.72);
      outPos.y += mDist * 0.34;
    }
    return;
  }

  if (focusedPlanet) {
    const curPos = focusedPlanet.root.position;
    outTarget.copy(curPos);
    const ringFactor =
      focusedPlanet.data.rings && showRings
        ? focusedPlanet.data.rings.outerScale * 1.15
        : 1.0;
    const baseDist = Math.max(focusedPlanet.data.visualRadius * 3.8 * ringFactor, 3.1);
    const velDistMin = showVelocityVectors
      ? focusedPlanet.data.visualRadius * 3.2 + 5.8
      : 0;
    const dist = Math.max(baseDist, hillRadiusScene * 2.85, velDistMin);

    if (viewMode === 'top-down') {
      outPos.set(curPos.x, curPos.y + dist * 1.45, curPos.z + 0.01);
    } else if (viewMode === 'isometric') {
      outPos.set(
        curPos.x + dist * 0.82,
        curPos.y + dist * 0.72,
        curPos.z + dist * 0.82
      );
    } else {
      _camRadial.copy(curPos).normalize();
      if (_camRadial.lengthSq() < 0.001) _camRadial.set(0, 0, 1);
      _camTangent.set(-_camRadial.z, 0, _camRadial.x).normalize();

      outPos
        .copy(curPos)
        .addScaledVector(_camRadial, dist * 0.65)
        .addScaledVector(_camTangent, dist * 0.72);
      outPos.y += dist * 0.36;
    }
    return;
  }

  if (focusedBodyId && builtStar && focusedBodyId === builtStar.data.id) {
    outTarget.set(0, 0, 0);
    const starDist = builtStar.data.visualRadius * 4.6;
    if (viewMode === 'top-down') {
      outPos.set(0, starDist * 1.35, 0.01);
    } else if (viewMode === 'isometric') {
      outPos.set(starDist * 0.74, starDist * 0.64, starDist * 0.74);
    } else {
      outPos.set(0, starDist * 0.42, starDist);
    }
    return;
  }

  outTarget.set(0, 0, 0);
  const hpR = system.heliosphere.heliopauseScene;
  if (viewMode === 'top-down') {
    const topY = showHeliopause
      ? Math.max(system.orreryOuterRadius * 1.85, hpR * 2.95)
      : system.orreryOuterRadius * 1.85;
    outPos.set(0, topY, 0.01);
  } else if (viewMode === 'isometric') {
    const isoDist = showHeliopause
      ? Math.max(system.orreryOuterRadius * 0.98, hpR * 1.68)
      : system.orreryOuterRadius * 0.98;
    outPos.set(isoDist, isoDist * 0.82, isoDist);
  } else {
    const [dx, dy, dz] = system.defaultCameraPos;
    if (showHeliopause) {
      const baseLen = Math.max(1, Math.hypot(dx, dy, dz));
      const scale = Math.max(1.25, (hpR * 2.85) / baseLen);
      outPos.set(dx * scale, dy * scale, dz * scale);
    } else {
      outPos.set(dx, dy, dz);
    }
  }
}

export function stepCameraFlightAndTracking(params: {
  flight: CameraFlightState;
  goalInput: CameraGoalInput;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  dt: number;
  isSoftwareGl: boolean;
  prefersReducedMotion: boolean;
  prevPlanetPos: Map<string, THREE.Vector3>;
  prevMoonPos: Map<string, THREE.Vector3>;
  goalTargetScratch: THREE.Vector3;
  goalPosScratch: THREE.Vector3;
}): void {
  const {
    flight,
    goalInput,
    camera,
    controls,
    dt,
    isSoftwareGl,
    prefersReducedMotion,
    prevPlanetPos,
    prevMoonPos,
    goalTargetScratch,
    goalPosScratch,
  } = params;

  if (flight.pendingInit) {
    flight.pendingInit = false;
    if (flight.useCustomGoal) {
      goalTargetScratch.copy(flight.customGoalTarget);
      goalPosScratch.copy(flight.customGoalPos);
    } else {
      computeCameraGoalPose(goalInput, goalTargetScratch, goalPosScratch);
    }
    flight.startPos.copy(camera.position);
    flight.startTarget.copy(controls.target);
    const travelDist = flight.startPos.distanceTo(goalPosScratch);
    const targetShift = flight.startTarget.distanceTo(goalTargetScratch);

    if (travelDist < 0.05 && targetShift < 0.05) {
      flight.active = false;
      flight.useCustomGoal = false;
    } else {
      flight.active = true;
      flight.progress = 0;
      flight.duration = prefersReducedMotion
        ? 0.25
        : THREE.MathUtils.clamp(0.85 + travelDist * 0.011, 0.95, 1.75);
      flight.arcHeight =
        prefersReducedMotion || targetShift < 4 ? 0 : Math.min(travelDist * 0.14, 14);
    }
  }

  if (flight.active) {
    if (flight.useCustomGoal) {
      goalTargetScratch.copy(flight.customGoalTarget);
      goalPosScratch.copy(flight.customGoalPos);
    } else {
      computeCameraGoalPose(goalInput, goalTargetScratch, goalPosScratch);
    }
    flight.progress = Math.min(1, flight.progress + dt / flight.duration);
    const t = flight.progress;
    const eased = t * t * t * (t * (t * 6 - 15) + 10);

    controls.target.lerpVectors(flight.startTarget, goalTargetScratch, eased);
    camera.position.lerpVectors(flight.startPos, goalPosScratch, eased);
    if (flight.arcHeight > 0) {
      camera.position.y += Math.sin(Math.PI * eased) * flight.arcHeight;
    }

    controls.enableDamping = false;
    controls.update();

    if (t >= 1) {
      flight.active = false;
      flight.useCustomGoal = false;
      controls.enableDamping = !isSoftwareGl;
    }
    return;
  }

  const { focusedMoon, focusedPlanet, showHillSphere } = goalInput;
  if (focusedMoon && focusedPlanet && !showHillSphere) {
    focusedMoon.mesh.getWorldPosition(_moonWorld);
    const prevM = prevMoonPos.get(focusedMoon.spec.id);
    if (prevM) {
      _camDelta.copy(_moonWorld).sub(prevM);
      controls.target.add(_camDelta);
      camera.position.add(_camDelta);
    }
  } else if (focusedPlanet) {
    const curPos = focusedPlanet.root.position;
    const prev = prevPlanetPos.get(focusedPlanet.data.id);
    if (prev) {
      _camDelta.copy(curPos).sub(prev);
      controls.target.add(_camDelta);
      camera.position.add(_camDelta);
    }
  }
  controls.enableDamping = !isSoftwareGl;
  controls.update();
}

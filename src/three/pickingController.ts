import * as THREE from 'three';
import { BuiltPlanet, BuiltStar } from './celestialModels';

export interface PickedCelestialTarget {
  bodyId: string;
  moonId?: string;
}

const _pickWorld = new THREE.Vector3();
const _pickProj = new THREE.Vector3();
const _pointerNdc = new THREE.Vector2();

/**
 * Performs Layer-1 raycasting against proxy spheres followed by a screen-space
 * proximity fallback so small orbiting moons and planets remain easy to select.
 */
export function pickCelestialTargetAtPointer(params: {
  event: PointerEvent;
  domElement: HTMLCanvasElement;
  camera: THREE.PerspectiveCamera;
  raycaster: THREE.Raycaster;
  rayTargets: THREE.Object3D[];
  builtPlanets: BuiltPlanet[];
  builtStar: BuiltStar | null;
  focusedBodyId: string | null;
}): PickedCelestialTarget | null {
  const {
    event,
    domElement,
    camera,
    raycaster,
    rayTargets,
    builtPlanets,
    builtStar,
    focusedBodyId,
  } = params;

  const rect = domElement.getBoundingClientRect();
  _pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  _pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(_pointerNdc, camera);
  const hits = raycaster.intersectObjects(rayTargets, false);

  if (hits.length > 0) {
    const moonHit = hits.find((h) => {
      const mId = h.object.userData.moonId as string | undefined;
      const bId = h.object.userData.bodyId as string | undefined;
      if (!mId || !bId) return false;
      return focusedBodyId === bId || h.distance < 22;
    });
    if (moonHit) {
      return {
        bodyId: moonHit.object.userData.bodyId as string,
        moonId: moonHit.object.userData.moonId as string,
      };
    }

    const planetOrStarHit = hits.find(
      (h) => !h.object.userData.moonId && h.object.userData.bodyId
    );
    if (planetOrStarHit) {
      return { bodyId: planetOrStarHit.object.userData.bodyId as string };
    }

    const firstBodyId = hits[0].object.userData.bodyId as string | undefined;
    if (firstBodyId) {
      return { bodyId: firstBodyId };
    }
  }

  const clickX = event.clientX - rect.left;
  const clickY = event.clientY - rect.top;
  const halfFovTan = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));

  if (focusedBodyId) {
    const curBp = builtPlanets.find((bp) => bp.data.id === focusedBodyId);
    if (curBp && curBp.moons.length > 0) {
      curBp.root.updateMatrixWorld(true);
      let bestMoonId: string | null = null;
      let bestMoonDistPx = Infinity;
      for (let m = 0; m < curBp.moons.length; m++) {
        const bm = curBp.moons[m];
        bm.mesh.getWorldPosition(_pickWorld);
        _pickProj.copy(_pickWorld).project(camera);
        if (_pickProj.z < -1 || _pickProj.z > 1) continue;
        const sx = ((_pickProj.x + 1) / 2) * rect.width;
        const sy = ((-_pickProj.y + 1) / 2) * rect.height;
        const dPx = Math.hypot(clickX - sx, clickY - sy);
        const camDist = Math.max(0.5, camera.position.distanceTo(_pickWorld));
        const pxPerUnit = rect.height / (2 * camDist * halfFovTan);
        const hitR = Math.max(18, bm.spec.radiusScene * pxPerUnit * 2.1 + 8);
        if (dPx <= hitR && dPx < bestMoonDistPx) {
          bestMoonDistPx = dPx;
          bestMoonId = bm.spec.id;
        }
      }
      if (bestMoonId) {
        return { bodyId: curBp.data.id, moonId: bestMoonId };
      }
    }
  }

  let bestId: string | null = null;
  let bestDistPx = Infinity;

  const testCandidate = (id: string, wx: number, wy: number, wz: number, visRadius: number) => {
    _pickProj.set(wx, wy, wz).project(camera);
    if (_pickProj.z < -1 || _pickProj.z > 1) return;

    const sx = ((_pickProj.x + 1) / 2) * rect.width;
    const sy = ((-_pickProj.y + 1) / 2) * rect.height;
    const dPx = Math.hypot(clickX - sx, clickY - sy);

    const camDist = Math.max(0.5, camera.position.distanceTo(_pickWorld.set(wx, wy, wz)));
    const pxPerUnit = rect.height / (2 * camDist * halfFovTan);
    const hitRadiusPx = Math.max(24, visRadius * pxPerUnit * 1.65 + 10);

    if (dPx <= hitRadiusPx && dPx < bestDistPx) {
      bestDistPx = dPx;
      bestId = id;
    }
  };

  for (let i = 0; i < builtPlanets.length; i++) {
    const bp = builtPlanets[i];
    const p = bp.root.position;
    testCandidate(bp.data.id, p.x, p.y, p.z, bp.data.visualRadius);
  }
  if (builtStar) {
    testCandidate(builtStar.data.id, 0, 0, 0, builtStar.data.visualRadius);
  }

  return bestId ? { bodyId: bestId } : null;
}

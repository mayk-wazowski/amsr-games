import * as THREE from 'three';

// Areas in face-box coordinates: u = -1..1 across the face (+ is the customer's left,
// which is screen right), v = -1..1 from chin to crown.
export const DEFAULT_AREA_UV = {
  forehead: [0, 0.52],
  nose: [0, 0.02],
  leftCheek: [0.44, -0.1],
  rightCheek: [-0.44, -0.1],
  chin: [0, -0.66],
};

export const AREA_LABELS = {
  forehead: 'Forehead',
  nose: 'Nose',
  leftCheek: 'Left cheek',
  rightCheek: 'Right cheek',
  chin: 'Chin',
};

/** The same five places on a back. */
export const BACK_LABELS = {
  forehead: 'Upper back',
  nose: 'Middle',
  leftCheek: 'Left side',
  rightCheek: 'Right side',
  chin: 'Lower back',
};

const ray = new THREE.Raycaster();

/** Box around the skin meshes only, in world space. */
export function skinBox(skinMeshes) {
  const box = new THREE.Box3();
  skinMeshes.forEach((m) => box.expandByObject(m));
  return box;
}

/**
 * Find each area's real surface point and normal by casting rays from in front of the face.
 * `uvOverrides` lets the asset manifest nudge areas for a specific model.
 */
export function computeFaceAreas(root, skinMeshes, uvOverrides = {}) {
  root.updateMatrixWorld(true);
  const box = skinBox(skinMeshes);
  const c = box.getCenter(new THREE.Vector3());
  const s = box.getSize(new THREE.Vector3());
  const areas = {};
  const uvs = { ...DEFAULT_AREA_UV, ...uvOverrides };
  for (const [name, [u, v]] of Object.entries(uvs)) {
    const x = c.x + (u * s.x) / 2;
    const y = c.y + (v * s.y) / 2;
    ray.set(new THREE.Vector3(x, y, box.max.z + 0.5), new THREE.Vector3(0, 0, -1));
    const hit = ray.intersectObjects(skinMeshes, false)[0];
    if (hit) {
      const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(0, 0, 1);
      areas[name] = { point: hit.point.clone(), normal: n.normalize(), uv: hit.uv?.clone() || null, object: hit.object };
    } else {
      areas[name] = { point: new THREE.Vector3(x, y, box.max.z - s.z * 0.1), normal: new THREE.Vector3(0, 0, 1), uv: null, object: null };
    }
  }
  return { areas, box };
}

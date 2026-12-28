import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, Component } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { assetUrl } from '../../app/assetUrl.js';
import { useGame } from '../../app/gameStore.js';
import { makeScarf, makeTinsel } from './neckWrap.js';


class Quiet extends Component {
  constructor(p) {
    super(p);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e) {
    console.warn('[outfit] piece failed to load:', e?.message || e);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const _box = new THREE.Box3();
const _v = new THREE.Vector3();

/** Box of the given meshes in `space`'s local coordinates (skinned meshes use their posed vertices). */
function boxIn(space, meshes) {
  const out = new THREE.Box3();
  const inv = new THREE.Matrix4().copy(space.matrixWorld).invert();
  for (const m of meshes) {
    if (!m.geometry) continue;
    _box.makeEmpty();
    _box.expandByObject(m, true); // world space, follows skinning and morphs
    if (_box.isEmpty()) continue;
    out.union(_box.applyMatrix4(inv));
  }
  return out;
}

// pieces that are shaped around the neck: how, and which of the model's materials each part uses
const WRAPS = {
  christmas_scarf: { make: makeScarf, materials: ['Knit_Christmas'] },
  newyear_boa: { make: makeTinsel, materials: ['Gold_Sparkle', 'Gold_Feather'] },
};

function wrapNeck(g, { make, materials }, { space, root, shadows, ...fit }) {
  const mats = {};
  g.traverse((o) => {
    if (o.isMesh) mats[o.material.name] = o.material;
  });
  const body = [];
  root.traverse((o) => o.isMesh && !/hair/i.test(o.name) && body.push(o));
  const holder = new THREE.Group();
  make({ space, meshes: body, ...fit }).forEach((geo, i) => {
    const m = new THREE.Mesh(geo, mats[materials[Math.min(i, materials.length - 1)]]);
    m.material.side = THREE.DoubleSide;
    m.castShadow = shadows;
    m.receiveShadow = true;
    m.raycast = () => {};
    holder.add(m);
  });
  g.clear();
  g.position.set(0, 0, 0);
  g.rotation.set(0, 0, 0);
  g.scale.set(1, 1, 1);
  g.add(holder);
}

function Piece({ id, url, fit, yOffset = 0, shadows, slot, rootRef }) {
  const { scene } = useGLTF(assetUrl(url), assetUrl('/draco/'));
  const obj = useMemo(() => {
    const c = scene.clone(true);
    c.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = shadows;
        o.receiveShadow = true;
        o.raycast = () => {}; // hats and scarves never catch a tool or click
        // smooth shading: knit and fur looked faceted and crumpled with hard normals
        try {
          const g = mergeVertices(o.geometry.clone(), 1e-4);
          g.computeVertexNormals();
          o.geometry = g;
        } catch {
          /* keep the original */
        }
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) if (m) { m.flatShading = false; m.needsUpdate = true; }
      }
    });
    return c;
  }, [scene, shadows]);
  const p = fit?.position || [0, 0, 0];
  const group = useRef();
  const fitted = useRef(false);
  // Snug fit, worked out from this head: the hat brim sits just above the hairline and is
  // as wide as the hair; the scarf sits under the chin at a sensible thickness.
  useFrame(() => {
    const root = rootRef?.current;
    const g = group.current;
    if (fitted.current || !g || !root?.userData?.areas || !g.parent) return;
    fitted.current = true;
    g.parent.updateMatrixWorld(true);
    const space = g.parent;
    const skins = root.userData.skinMeshes?.length ? root.userData.skinMeshes : [];
    const hair = [];
    root.traverse((o) => o.isMesh && /hair/i.test(o.name) && hair.push(o));
    const areas = root.userData.areas;
    const toLocal = (pt) => space.worldToLocal(_v.copy(pt));
    const fh = areas.forehead?.point && toLocal(areas.forehead.point).clone();
    const chin = areas.chin?.point && toLocal(areas.chin.point).clone();
    if (!fh || !chin) return;
    const headH = Math.max(0.12, (fh.y - chin.y) / 0.62);
    const head = boxIn(space, [...skins, ...hair]);
    const hairBox = hair.length ? boxIn(space, hair) : null;
    const piece = boxIn(space, (() => { const a = []; g.traverse((o) => o.isMesh && a.push(o)); return a; })());
    if (piece.isEmpty() || head.isEmpty()) return;
    const pSize = piece.getSize(new THREE.Vector3());
    if (slot === 'crown') {
      const top = Math.max(head.max.y, hairBox ? hairBox.max.y : -Infinity);
      const width = Math.max(hairBox ? hairBox.max.x - hairBox.min.x : 0, headH * 0.66);
      const k = THREE.MathUtils.clamp((width * 0.98) / Math.max(1e-3, pSize.x), 0.6, 1.6);
      g.scale.multiplyScalar(k);
      g.updateMatrixWorld(true);
      const pb = boxIn(space, (() => { const a = []; g.traverse((o) => o.isMesh && a.push(o)); return a; })());
      // brim about a third of the way from the forehead point to the top of the head
      const brimY = fh.y + (top - fh.y) * 0.2;
      g.position.y += brimY - pb.min.y;
      if (typeof localStorage !== 'undefined' && localStorage.getItem('pp.debug')) (window.__hat = g), console.warn('[outfit-fit]', JSON.stringify({ fh: fh.toArray().map((x) => +x.toFixed(3)), chin: chin.toArray().map((x) => +x.toFixed(3)), headTop: +head.max.y.toFixed(3), hairTop: hairBox ? +hairBox.max.y.toFixed(3) : null, headMin: +head.min.y.toFixed(3), brimY: +brimY.toFixed(3), pbMin: +pb.min.y.toFixed(3), pbMax: +pb.max.y.toFixed(3), k: +k.toFixed(2), nHair: hair.length, nSkin: skins.length }));
      const cx = (head.min.x + head.max.x) / 2;
      const cz = (hairBox ? (hairBox.min.z + hairBox.max.z) / 2 : (head.min.z + head.max.z) / 2) - headH * 0.02;
      g.position.x += cx - (pb.min.x + pb.max.x) / 2;
      g.position.z += cz - (pb.min.z + pb.max.z) / 2;
    } else if (slot === 'crownTop') {
      // small party hat: sit it on top of the hair
      const top = Math.max(head.max.y, hairBox ? hairBox.max.y : -Infinity);
      g.position.y += top - headH * 0.05 - piece.min.y;
    } else if (slot === 'neck') {
      const wrap = WRAPS[id];
      if (wrap) {
        wrapNeck(g, wrap, { space, root, chinY: chin.y, headH, cz: p[2], shadows });
        return;
      }
      g.scale.set(g.scale.x * 0.84, g.scale.y * 0.6, g.scale.z * 0.84);
      g.traverse((o) => { if (/fringe/i.test(o.name)) o.visible = false; }); // the hanging block read as a box
      g.updateMatrixWorld(true);
      const pb = boxIn(space, (() => { const a = []; g.traverse((o) => o.isMesh && a.push(o)); return a; })());
      const topY = chin.y - headH * 0.09;
      g.position.y += topY - pb.max.y;
    }
  });
  // set the base transform once, by hand, so a re-render never undoes the fit below
  useLayoutEffect(() => {
    const g = group.current;
    if (!g) return;
    const r = fit?.rotation || [0, 0, 0];
    const sc = fit?.scale || [1, 1, 1];
    g.position.set(p[0], p[1] + yOffset, p[2]);
    g.rotation.set(r[0], r[1], r[2]);
    g.scale.set(sc[0], sc[1], sc[2]);
    fitted.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fit, yOffset]);
  // these shapes were made for this one head: they go with it
  useEffect(() => {
    const g = group.current;
    return () => [g, obj].forEach((x) => x?.traverse((o) => o.geometry?.dispose()));
  }, [obj]);
  return (
    <group ref={group}>
      <primitive object={obj} />
    </group>
  );
}

/** Holiday pieces for one face, placed with that face's fits. Sits beside (not inside) the character root. */
export default function Outfit({ outfits, eventId, modelId, shadows = true, rootRef }) {
  const ev = outfits?.events?.[eventId];
  const fits = outfits?.fits?.[modelId] || outfits?.fits?.head;
  const screen = useGame((s) => s.screen);
  // hats come off for the whole treatment (and the before/after photos) so the face is always clear; scarves stay on
  const working = screen === 'treatment' || screen === 'results';
  if (!ev || !fits) return null;
  return (
    <group name={`Outfit_${eventId}`}>
      {ev.pieces.map((pc) =>
        fits[pc.slot] && !(working && pc.slot.startsWith('crown')) ? (
          <Quiet key={pc.id}>
            <Suspense fallback={null}>
              <Piece key={`${modelId}-${pc.id}`} id={pc.id} url={pc.url} fit={fits[pc.slot]} yOffset={pc.yOffset || 0} shadows={shadows} slot={pc.slot} rootRef={rootRef} />
            </Suspense>
          </Quiet>
        ) : null
      )}
    </group>
  );
}

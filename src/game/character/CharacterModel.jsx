import { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { voiceFor } from './voices.js';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import * as THREE from 'three';
import { fastRaycast } from '../treatment/fastRaycast.js';
import PlaceholderHead, { Robe } from './PlaceholderHead.jsx';
import Outfit from './Outfit.jsx';
import { useOutfitChoice, resolveOutfit } from './outfits.js';
import { setupCharacterMaterials } from './skinMaterials.js';
import { computeFaceAreas, skinBox } from './faceAreas.js';
import { smoothHead } from './smoothHead.js';
import { fitEyelids } from './eyelids.js';
import { setSkinZones } from './skinDetail.js';
import { FaceShelf } from './faceShelf.js';

import { assetUrl } from '../../app/assetUrl.js';
import { PHONE } from '../../app/device.js';

const BASE = import.meta.env.BASE_URL || '/';
const abs = assetUrl;
const DRACO = `${BASE}draco/`;

let manifestPromise = null;
/** Reads public/assets/characters/manifest.json once. Missing manifest = placeholder head. */
export function loadCharacterManifest() {
  if (!manifestPromise) {
    manifestPromise = fetch(`${BASE}assets/characters/manifest.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
  }
  return manifestPromise;
}

const TARGET_HEAD_HEIGHT = 0.24;

class ModelErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error) {
    console.error('[CharacterModel] model failed to load:', error);
    this.props.onError?.(error);
  }
  render() {
    return this.state.error ? this.props.fallback : this.props.children;
  }
}

function finalize(root, entry, quality, shadows, isPlaceholder) {
  const skinMeshes = isPlaceholder
    ? (() => {
        const list = [];
        root.traverse((o) => o.isMesh && o.userData.isSkin && list.push(o));
        return list;
      })()
    : setupCharacterMaterials(root, { faceMeshName: entry?.faceMeshName, quality, shadows });
  const faceMesh = skinMeshes.find((m) => m.name === entry?.faceMeshName) || skinMeshes[0] || null;
  fastRaycast(faceMesh);
  let { areas, box } = computeFaceAreas(root, faceMesh ? [faceMesh] : skinMeshes, entry?.areas || {});
  // Anchors measured on the real surface by ASSETS win over our raycast guesses.
  if (entry?.anchors) {
    root.updateMatrixWorld(true);
    for (const [name, a] of Object.entries(entry.anchors)) {
      if (!a?.point) continue;
      const p = root.localToWorld(new THREE.Vector3(...a.point));
      const n = new THREE.Vector3(...(a.normal || [0, 0, 1])).transformDirection(root.matrixWorld).normalize();
      areas[name] = { point: p, normal: n, uv: null, object: faceMesh, spread: a.spread };
    }
  }
  if (entry?.headHeight) {
    // bust models: face box from the head height, not the shoulders
    const c = box.getCenter(new THREE.Vector3());
    box = box.clone();
    box.min.y = Math.max(box.min.y, c.y - entry.headHeight);
  }
  root.userData.isBack = !!entry?.isBack; // a back instead of a face: no nose, no eyes (character/back/make_back.py)
  root.userData.faceMesh = faceMesh;
  root.userData.skinMeshes = skinMeshes;
  root.userData.areas = areas;
  root.userData.characterId = entry?.id || null;
  root.userData.voice = voiceFor(entry?.id, entry);
  root.userData.faceBox = box;
  // Head height drives the size of the towel, tools and blemishes. Face meshes often include the
  // neck or shoulders, so measure the face itself: forehead-to-chin is about 62% of a head's height.
  const fh = areas.forehead?.point;
  const ch = areas.chin?.point;
  const fromFace = fh && ch ? (fh.y - ch.y) / 0.62 : 0;
  root.userData.headHeight = entry?.headHeight || (fromFace > 0.12 && fromFace < 0.4 ? fromFace : Math.min(box.getSize(new THREE.Vector3()).y, 0.26));
  if (!isPlaceholder) {
    skinMeshes.forEach((m) => setSkinZones(m, entry?.isBack ? null : areas, root.userData.headHeight, !!entry?.paleNostrils));
  }
  root.userData.isPlaceholder = !!isPlaceholder;
  root.userData.manifestEntry = entry || null;
  return root;
}

// phones get the light files: a third of the download and much less graphics memory

// only the face on screen stays in memory
const shelf = new FaceShelf((url) => useGLTF.clear(url));
const DRAWN = 5; // pictures with the new face before the old one goes

function GLBHead({ entry, quality, shadows, onReady }) {
  const url = (quality === 'low' || PHONE) && entry.urlLite ? entry.urlLite : entry.url;
  shelf.want(abs(url));
  const gltf = useGLTF(abs(url), DRACO);
  const holder = useRef();
  const [neck, setNeck] = useState(null);
  const outfitChoice = useOutfitChoice();
  const outfitId = resolveOutfit(outfitChoice);

  const model = useMemo(() => {
    const obj = skeletonClone(gltf.scene);
    if (!entry.isBack) {
      smoothHead(obj, entry);
      fitEyelids(obj.getObjectByName(entry.faceMeshName), obj.getObjectByName('Hair'));
    }
    // Fit the model: manifest values win, otherwise scale the head to ~24 cm and center it.
    if (entry.rotation) obj.rotation.set(...entry.rotation.map((d) => (Math.abs(d) > 6.3 ? THREE.MathUtils.degToRad(d) : d)));
    obj.updateMatrixWorld(true);
    if (entry.scale != null) {
      const s = Array.isArray(entry.scale) ? entry.scale : [entry.scale, entry.scale, entry.scale];
      obj.scale.set(...s);
    } else {
      const b = new THREE.Box3().setFromObject(obj);
      const h = b.getSize(new THREE.Vector3()).y || 1;
      obj.scale.setScalar((entry.targetHeight || TARGET_HEAD_HEIGHT) / h);
    }
    obj.updateMatrixWorld(true);
    if (entry.position) obj.position.set(...entry.position);
    else {
      const b = new THREE.Box3().setFromObject(obj);
      const c = b.getCenter(new THREE.Vector3());
      obj.position.sub(c);
    }
    obj.updateMatrixWorld(true);
    return obj;
  }, [gltf, entry]);

  useEffect(() => {
    const root = holder.current;
    if (!root) return;
    root.updateMatrixWorld(true);
    finalize(root, entry, quality, shadows, false);
    const minY = entry.bounds?.min?.[1] ?? entry.bounds?.mn?.[1];
    const hasBody = entry.hasBody ?? (minY != null && minY < -0.2) ?? !!entry.extraMeshes?.length;
    if (!hasBody) {
      const b = skinBox(root.userData.skinMeshes);
      setNeck({ y: b.min.y + 0.012, z: (b.min.z + b.max.z) / 2 - 0.01, r: Math.max(0.045, (b.max.x - b.min.x) * 0.3) });
    }
    onReady?.(root);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, quality, shadows, entry]);
  // this face leaves, and the next one is still on its way
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => onReady?.(null), []);

  const drawn = useRef(0);
  useEffect(() => {
    drawn.current = 0;
    return shelf.put(abs(url), [gltf.scene, model]);
  }, [url, gltf, model]);
  useFrame(() => {
    if (drawn.current <= DRAWN && ++drawn.current > DRAWN) shelf.tidy(abs(url));
  });

  // Blend-shape (morph target) facial expressions, if the model has them.
  useEffect(() => {
    const root = holder.current;
    if (!root) return;
    const morphMeshes = [];
    root.traverse((o) => o.isMesh && o.morphTargetDictionary && morphMeshes.push(o));
    root.userData.setExpression = (weights = {}) => {
      morphMeshes.forEach((m) => {
        for (const [k, w] of Object.entries(weights)) {
          const idx = m.morphTargetDictionary[k];
          if (idx != null) m.morphTargetInfluences[idx] = w;
        }
      });
    };
    root.userData.morphNames = [...new Set(morphMeshes.flatMap((m) => Object.keys(m.morphTargetDictionary)))];
  }, [model]);

  return (
    <group>
      <group ref={holder} name="CharacterRoot">
        <primitive object={model} />
      </group>
      {neck && <Robe neckY={neck.y - 0.06} neckZ={neck.z} neckRadius={neck.r} />}
      {outfitId && entry.outfits && !entry.isBack && <Outfit outfits={entry.outfits} eventId={outfitId} modelId={entry.id} shadows={shadows} rootRef={holder} />}
    </group>
  );
}

function Placeholder({ quality, onReady, reason }) {
  return (
    <PlaceholderHead
      quality={quality}
      onBuilt={(g) => {
        g.updateMatrixWorld(true);
        finalize(g, { faceMeshName: 'Face_Placeholder' }, quality, true, true);
        g.userData.placeholderReason = reason;
        onReady?.(g);
      }}
    />
  );
}

/**
 * <CharacterModel url onReady={(root)=>{}} />
 * - url: optional GLB url; otherwise reads public/assets/characters/manifest.json
 *   (entry `model` if given, else `head`).
 * - onReady(root): root.userData has faceMesh, skinMeshes, areas, faceBox, isPlaceholder.
 */
/** Picks the manifest entry: explicit pick, then the customer's suggested face, then `model`, then 'head'. */
export function resolveCharacterEntry(m, { pick, customerId, model = 'head' } = {}) {
  if (!m) return null;
  const pool = { ...(m.models || {}) };
  for (const [k, v] of Object.entries(m)) {
    if (!v || typeof v !== 'object' || !v.url) continue;
    // a top-level entry (older manifest layout) fills in what the models entry leaves out, e.g. anchors
    pool[k] = pool[k] ? { ...v, ...pool[k], anchors: pool[k].anchors || v.anchors, headHeight: pool[k].headHeight || v.headHeight } : v;
  }
  const id = [pick, customerId && m.customerModels?.[customerId], model, 'head'].find((x) => x && pool[x]?.url);
  return id ? { id, ...pool[id], outfits: m.outfits || null } : null;
}

// Model detail (lite model, skin materials) is chosen once per page load, so switching the
// graphics setting later never reloads the head or recompiles its shaders.
let loadQuality = null;

export default function CharacterModel({ url, model = 'head', pick = null, customerId = null, quality: liveQuality = 'medium', shadows: _shadows = true, onReady, onError, onStatus }) {
  if (!loadQuality) loadQuality = liveQuality;
  const quality = loadQuality;
  const shadows = true;
  void _shadows;
  const [entry, setEntry] = useState(url ? { url } : undefined);
  const [failed, setFailed] = useState(null);

  useEffect(() => {
    if (url) {
      setEntry({ url });
      return;
    }
    let live = true;
    loadCharacterManifest().then((m) => {
      if (!live) return;
      const e = resolveCharacterEntry(m, { pick, customerId, model });
      setEntry(e && e.url ? e : null);
      setFailed(null); // one face that didn't load must not keep the next one away
    });
    return () => {
      live = false;
    };
  }, [url, model, pick, customerId]);

  useEffect(() => {
    if (entry === undefined) onStatus?.('loading');
    else if (entry === null) onStatus?.('placeholder');
    else if (failed) onStatus?.('error');
    else onStatus?.('model');
  }, [entry, failed, onStatus]);

  if (entry === undefined) return null;
  if (entry === null || failed) {
    return <Placeholder key={`ph-${quality}`} quality={quality} onReady={onReady} reason={failed ? 'error' : 'missing'} />;
  }
  return (
    <ModelErrorBoundary
      key={entry.url}
      onError={(e) => {
        setFailed(e);
        onError?.(e);
      }}
      fallback={null}
    >
      <Suspense fallback={null}>
        <GLBHead entry={entry} quality={quality} shadows={shadows} onReady={onReady} />
      </Suspense>
    </ModelErrorBoundary>
  );
}

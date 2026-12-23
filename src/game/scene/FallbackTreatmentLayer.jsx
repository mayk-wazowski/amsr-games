import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { cameraApi } from './cameraApi.js';

// CORE's built-in stand-in for the TREATMENT thread's <TreatmentLayer>.
// Used only while src/game/treatment/TreatmentLayer.jsx does not exist, so the
// whole flow stays playable. Same props and events as the contract.

const TOOL_FOR = { whitehead: 'extractor', blackhead: 'vacuum', flake: 'brush' };
const COLOR_FOR = { whitehead: '#f6ead0', blackhead: '#3b2c25', flake: '#efdccd' };
const HOLD_MS = { extractor: 900, vacuum: 1200, brush: 1000 };

const ray = new THREE.Raycaster();
const tmp = new THREE.Vector3();

function placeBlemishes(target, customer) {
  const areas = target?.userData?.areas || {};
  const face = target?.userData?.faceMesh;
  const out = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const h = target?.userData?.headHeight || 0.24;
  (customer?.conditions || []).forEach((c, ci) => {
    const a = areas[c.area] || areas.nose;
    if (!a) return;
    for (let i = 0; i < (c.count || 1); i++) {
      const jitter = new THREE.Vector3((rnd() - 0.5) * h * 0.14, (rnd() - 0.5) * h * 0.1, 0);
      const origin = a.point.clone().add(jitter).addScaledVector(a.normal, 0.08);
      ray.set(origin, a.normal.clone().negate());
      const hit = face ? ray.intersectObject(face, false)[0] : null;
      const point = hit ? hit.point.clone() : a.point.clone().add(jitter);
      const normal = hit?.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : a.normal.clone();
      out.push({ id: `b${ci}-${i}`, type: c.type, tool: TOOL_FOR[c.type] || 'extractor', point, normal, size: 0.0035 + rnd() * 0.002, progress: 0, done: false });
    }
  });
  return out;
}

function Blemish({ b, hovered }) {
  const ref = useRef();
  const q = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.normal), [b.normal]);
  useFrame(() => {
    if (!ref.current) return;
    const s = b.done ? Math.max(0, ref.current.scale.x - 0.08) : 1 - b.progress * 0.6;
    ref.current.scale.setScalar(Math.max(0.001, s));
  });
  const color = COLOR_FOR[b.type] || '#f0e0c8';
  return (
    <group position={b.point} quaternion={q}>
      <group ref={ref}>
        {/* inflamed base */}
        <mesh position={[0, 0.0003, 0]} scale={[b.size * 2.2, b.size * 0.35, b.size * 2.2]}>
          <sphereGeometry args={[1, 20, 12]} />
          <meshStandardMaterial color="#d9827a" roughness={0.6} transparent opacity={b.type === 'flake' ? 0.25 : 0.55} />
        </mesh>
        <mesh position={[0, b.size * 0.35, 0]} scale={[b.size, b.type === 'flake' ? b.size * 0.15 : b.size * 0.7, b.size]} userData={{ blemishId: b.id }}>
          <sphereGeometry args={[1, 20, 14]} />
          <meshPhysicalMaterial color={color} roughness={b.type === 'blackhead' ? 0.5 : 0.3} clearcoat={0.4} />
        </mesh>
      </group>
      {hovered && !b.done && (
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.0015, 0]}>
          <ringGeometry args={[b.size * 2.6, b.size * 3.1, 32]} />
          <meshBasicMaterial color="#7fe0c4" transparent opacity={0.9} depthTest={false} />
        </mesh>
      )}
    </group>
  );
}

export default function FallbackTreatmentLayer({ target, customer, activeTool, stage = 'treat', onEvent }) {
  const [blemishes, setBlemishes] = useState([]);
  const [hoverId, setHoverId] = useState(null);
  const hold = useRef(null);
  const wipe = useRef({ cells: new Set(), last: null });
  const stats = useRef({ mistakes: 0, start: performance.now() });
  const cursor = useRef();
  const emit = (e) => onEvent?.(e);

  useEffect(() => {
    if (!target) return;
    setBlemishes(placeBlemishes(target, customer));
    stats.current = { mistakes: 0, start: performance.now() };
  }, [target, customer]);

  useEffect(() => {
    wipe.current = { cells: new Set(), last: null };
  }, [stage]);

  const total = blemishes.length;
  const doneCount = blemishes.filter((b) => b.done).length;

  useFrame((_, dt) => {
    const h = hold.current;
    if (!h) return;
    const b = blemishes.find((x) => x.id === h.id);
    if (!b || b.done) return;
    b.progress = Math.min(1, b.progress + (dt * 1000) / (HOLD_MS[b.tool] || 1000));
    emit({ type: 'progress', stage: 'treat', value: (doneCount + b.progress) / Math.max(1, total), blemishId: b.id });
    if (b.progress >= 1) {
      b.done = true;
      hold.current = null;
      cameraApi.unlock();
      const nowDone = doneCount + 1;
      emit({ type: 'blemishDone', id: b.id, blemishType: b.type, tool: b.tool });
      emit({ type: 'reaction', mood: 'relief' });
      setBlemishes((list) => [...list]);
      if (nowDone >= total) {
        const timeMs = performance.now() - stats.current.start;
        const m = stats.current.mistakes;
        emit({ type: 'stageDone', stage: 'treat' });
        emit({ type: 'treatmentDone', stats: { completed: nowDone, total, mistakes: m, accuracy: total / (total + m), timeMs } });
      }
    }
  });

  if (!target) return null;
  const face = target.userData.faceMesh;
  const wipeStage = stage === 'prep' || stage === 'clean' || stage === 'finish';

  const onFaceMove = (e) => {
    if (cursor.current) {
      cursor.current.position.copy(e.point);
      cursor.current.visible = !!activeTool;
    }
    if (!wipeStage || !wipe.current.down) return;
    const key = `${Math.round(e.point.x * 60)},${Math.round(e.point.y * 60)}`;
    wipe.current.cells.add(key);
    const value = Math.min(1, wipe.current.cells.size / 70);
    emit({ type: 'progress', stage, value });
    if (value >= 1 && !wipe.current.finished) {
      wipe.current.finished = true;
      emit({ type: 'stageDone', stage });
    }
  };

  return (
    <group>
      {face && (
        <mesh
          geometry={face.geometry}
          matrixAutoUpdate={false}
          matrix={face.matrixWorld}
          visible={false}
          onPointerMove={onFaceMove}
          onPointerDown={(e) => {
            if (!wipeStage || !activeTool) return;
            e.stopPropagation();
            wipe.current.down = true;
            cameraApi.lock();
          }}
          onPointerUp={() => {
            if (wipe.current.down) cameraApi.unlock();
            wipe.current.down = false;
          }}
          onPointerLeave={() => {
            if (cursor.current) cursor.current.visible = false;
            if (wipe.current.down) cameraApi.unlock();
            wipe.current.down = false;
          }}
        />
      )}
      {stage === 'treat' &&
        blemishes.map((b) => (
          <group
            key={b.id}
            onPointerOver={(e) => {
              e.stopPropagation();
              setHoverId(b.id);
            }}
            onPointerOut={() => setHoverId((h) => (h === b.id ? null : h))}
            onPointerDown={(e) => {
              if (b.done) return;
              e.stopPropagation();
              if (activeTool !== b.tool) {
                stats.current.mistakes += 1;
                emit({ type: 'mistake', reason: 'wrongTool', expected: b.tool, blemishId: b.id });
                emit({ type: 'reaction', mood: 'wince' });
                return;
              }
              hold.current = { id: b.id };
              cameraApi.lock();
            }}
            onPointerUp={() => {
              if (hold.current) cameraApi.unlock();
              hold.current = null;
            }}
          >
            <Blemish b={b} hovered={hoverId === b.id} />
            {/* larger invisible hit target for fingers */}
            <mesh position={b.point.clone().sub(tmp.set(0, 0, 0))} visible={false}>
              <sphereGeometry args={[b.size * 3.2, 8, 8]} />
            </mesh>
          </group>
        ))}
      <mesh ref={cursor} visible={false}>
        <sphereGeometry args={[0.004, 12, 12]} />
        <meshBasicMaterial color="#7fe0c4" transparent opacity={0.8} depthTest={false} />
      </mesh>
    </group>
  );
}

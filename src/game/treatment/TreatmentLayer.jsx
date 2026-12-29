// <TreatmentLayer> (TREATMENT thread). Mount it inside CORE's <Canvas>, next to
// the character:
//
//   <TreatmentLayer
//     target={rootObject3D}      // from <CharacterModel onReady>
//     customer={customerDef}     // CUSTOMERS entry: conditions [{type,count,area}], difficulty, parTimeSec, quotes
//     activeTool={toolId}        // 'towel' | 'extractor' | 'vacuum' | 'brush' | 'cleanser' | 'serum' | null
//     stage={stage}              // 'examine' | 'prep' | 'treat' | 'clean' | 'finish'
//     sandbox={false} quality="high" toolLevels={{ extractor: 2 }}
//     onEvent={(evt) => {}}      // see README.md in this folder
//     autoTool={false}           // pressing a case picks the right tool by itself
//     ref={layerRef}             // optional: layerRef.current.nextCase()
//   />
//
// All per-frame work happens in TreatmentController; React only wires props.

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { TreatmentController } from './TreatmentController.js';

export const TreatmentLayer = forwardRef(function TreatmentLayer(
  { target, customer, activeTool = null, onEvent, stage = 'treat', sandbox = false, quality = 'high', toolLevels, free = false, autoTool = false, watch = false },
  ref,
) {
  const ctl = useMemo(() => new TreatmentController(), []);
  const { camera, gl, size } = useThree();
  const eventRef = useRef(onEvent);
  eventRef.current = onEvent;

  // events always go to the latest handler
  ctl.onEvent = (e) => eventRef.current?.(e);

  useEffect(() => {
    ctl.customer = customer || null;
    ctl.stage = stage || 'treat';
    ctl.tool = activeTool || null;
    ctl.setOptions({ sandbox, quality, toolLevels, free });
    ctl.attach({ root: target || null, camera, gl, size });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctl, target, gl]);

  useEffect(() => () => ctl.dispose(), [ctl]);
  useEffect(() => { ctl.setOptions({ sandbox, quality, toolLevels, free }); }, [ctl, sandbox, quality, toolLevels, free]);
  useEffect(() => { ctl.autoTool = !!(autoTool || watch); ctl.refreshMarkers(); }, [ctl, autoTool, watch]); // "Just watch" plays by itself, so it takes the tools itself
  useEffect(() => { ctl.setAuto(watch); }, [ctl, watch]);
  useEffect(() => { ctl.setCustomer(customer || null); }, [ctl, customer]);
  useEffect(() => { ctl.setStage(stage); }, [ctl, stage]);
  useEffect(() => { ctl.setTool(activeTool || null); }, [ctl, activeTool]);

  useFrame((state, dt) => ctl.update(dt, state));

  useImperativeHandle(ref, () => ({
    focusNext: () => ctl.focusNext(),
    nextCase: () => ctl.nextCase(),
    addCases: (conditions) => ctl.addCases(conditions),
    addLiveSpot: (conditions, by) => ctl.addLiveSpot(conditions, by),
    roomForMore: () => ctl.roomForMore(),
    setPlugs: (plugs) => ctl.setPlugs(plugs),
    preparePlugs: (plugs) => ctl.preparePlugs(plugs),
    shiftClock: (ms) => ctl.shiftClock(ms),
    showpiece: () => ctl.showpiece(),
    tidy: () => ctl.tidy(),
    getSummary: () => ctl.summary(),
    controller: ctl,
  }), [ctl]);

  return <primitive object={ctl.group} />;
});

export default TreatmentLayer;

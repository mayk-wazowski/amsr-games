// The stages the treatment layer understands, in order, with the tool each one
// uses and what finishes it. CORE's screen drives the flow through the `stage` prop.
export const STAGES = [
  { id: 'examine', name: 'Examine', tool: null, goal: 'Look over every blemish (hover or tap each one).' },
  { id: 'prep', name: 'Prepare', tool: 'towel', goal: 'Hold the warm towel on the face until the meter fills.' },
  { id: 'treat', name: 'Treat', tool: ['extractor', 'vacuum', 'brush'], goal: 'Clear every blemish with the right tool.' },
  { id: 'clean', name: 'Clean', tool: 'cleanser', goal: 'Lather every glowing zone, then it rinses itself.' },
  { id: 'finish', name: 'Finish', tool: 'serum', goal: 'Drop and smooth serum over every glowing zone.' },
];
export const STAGE_IDS = STAGES.map((s) => s.id);

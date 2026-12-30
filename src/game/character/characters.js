import { assetUrl } from '../../app/assetUrl.js';
import { loadCharacterManifest } from './CharacterModel.jsx';
import { CUSTOMERS } from '../../app/modules.js';

// Faces are shown by a person's name, never by a file id.
const SPARE_NAMES = ['Nora Ellis', 'Sam Rivera', 'Priya Nair', 'Owen Brooks', 'Lucia Moreno', 'Ben Carter', 'Hana Sato', 'Felix Weber'];

const SKIP = new Set(['extras', 'customers', 'moreHeads', 'notes', 'version', 'pickerNote', 'customerModels', 'models']);

/** The face ASSETS suggests for a customer id, or null. */
export async function suggestedCharacter(customerId) {
  const m = await loadCharacterManifest();
  return (customerId && m?.customerModels?.[customerId]) || null;
}

/**
 * Every head in public/assets/characters/manifest.json that has a model url:
 * [{ id, label, portrait, attribution, isPlaceholder }]. Empty list = procedural placeholder only.
 */
export async function loadCharacters() {
  const m = await loadCharacterManifest();
  if (!m) return [];
  const labels = Object.fromEntries((m.customers || []).map((c) => [c.model || c.id, c.label]));
  const list = [];
  const pool = { ...(m.models || {}) };
  for (const [k, v] of Object.entries(m)) if (!SKIP.has(k) && k !== 'models' && k !== 'customerModels' && !pool[k]) pool[k] = v;
  // customer name for each face, from the suggested pairing (first customer wins)
  const nameFor = {};
  for (const [cid, model] of Object.entries(m.customerModels || {})) {
    const c = CUSTOMERS.find((x) => x.id === cid);
    if (c && typeof model === 'string' && !nameFor[model]) nameFor[model] = c.name;
  }
  let spare = 0;
  for (const [id, v] of Object.entries(pool)) {
    if (SKIP.has(id) || !v || typeof v !== 'object' || !v.url) continue;
    const name = v.displayName || nameFor[id] || SPARE_NAMES[spare++ % SPARE_NAMES.length];
    list.push({
      id,
      name,
      label: name,
      look: v.label || labels[id] || '',
      portrait: v.portrait ? assetUrl(v.portrait) : null,
      url: assetUrl(v.url),
      urlLite: v.urlLite ? assetUrl(v.urlLite) : null,
      attribution: v.attribution || null,
      isPlaceholder: !!v.isPlaceholder,
      isBack: !!v.isBack,
    });
  }
  // extra heads may also be listed in an array
  for (const c of m.characters || []) {
    if (c?.url && !list.some((x) => x.id === c.id)) list.push({ id: c.id, name: c.displayName || SPARE_NAMES[spare % SPARE_NAMES.length], label: c.displayName || SPARE_NAMES[spare++ % SPARE_NAMES.length], look: c.label || '', portrait: c.portrait ? assetUrl(c.portrait) : null, attribution: c.attribution || null });
  }
  return list;
}

import { useEffect, useState } from 'react';
import { assetUrl } from './assetUrl.js';

// Tool icons from public/assets/tools/manifest.json (ASSETS). Falls back to each tool's emoji.
let cache = null;
let promise = null;
export function loadToolIcons() {
  if (!promise) {
    promise = fetch(assetUrl('assets/tools/manifest.json'))
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => {
        cache = {};
        (m?.tools || []).forEach((t) => t.icon && (cache[t.id] = assetUrl(t.icon)));
        // ASSETS names a few tools differently from the game
        for (const [game, asset] of Object.entries({ strip: 'poreStrip', swabs: 'swab', mask: 'clayMask' })) if (!cache[game] && cache[asset]) cache[game] = cache[asset];
        return cache;
      })
      .catch(() => (cache = {}));
  }
  return promise;
}
export function useToolIcons() {
  const [icons, setIcons] = useState(cache || {});
  useEffect(() => {
    let live = true;
    loadToolIcons().then((c) => live && setIcons(c));
    return () => {
      live = false;
    };
  }, []);
  return icons;
}

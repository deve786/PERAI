import { FLEET_SHIPS, KNOWN_SHIPS, shipKeyOf } from './shipLogic';
import { loadShipData } from './shipTracker';

export interface ShipChoice {
  key: string | null;
  name: string | null;
}

/** "MV Corals" → "Corals". */
export const stripPrefix = (name: string) => name.replace(/^(MV|MT|MSV|HSC|LCT)\s+/i, '');

/** The known fleet plus every ship the channels have named, so a ship list is never empty. */
export async function loadShipChoices(): Promise<ShipChoice[]> {
  const map = new Map<string, string>();
  for (const n of [...KNOWN_SHIPS, ...FLEET_SHIPS]) map.set(shipKeyOf(stripPrefix(n)), n);
  try {
    const d = await loadShipData();
    for (const e of d.events) if (!map.has(e.shipKey)) map.set(e.shipKey, e.shipName);
  } catch {
    // The fleet list alone is fine.
  }
  return [...map].map(([key, name]) => ({ key, name })).sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
}

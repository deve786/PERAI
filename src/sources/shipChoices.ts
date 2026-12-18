import { FLEET_SHIPS, KNOWN_SHIPS, isPassengerShip, shipKeyOf } from './shipLogic';
import { loadShipData } from './shipTracker';

export interface ShipChoice {
  key: string | null;
  name: string | null;
}

/** "MV Corals" → "Corals". */
export const stripPrefix = (name: string) => name.replace(/^(MV|MT|MSV|HSC|LCT)\s+/i, '');

/**
 * The passenger ships (MV and HSC) the app knows, plus any the channels have named, so the list is
 * never empty. Cargo and sailing vessels (MT, MSV) are left out: tickets are not sold for them.
 */
export async function loadShipChoices(): Promise<ShipChoice[]> {
  const map = new Map<string, string>();
  for (const n of [...KNOWN_SHIPS, ...FLEET_SHIPS]) map.set(shipKeyOf(stripPrefix(n)), n);
  try {
    const d = await loadShipData();
    for (const e of d.events) if (!map.has(e.shipKey)) map.set(e.shipKey, e.shipName);
  } catch {
    // The fleet list alone is fine.
  }
  return [...map]
    .filter(([, name]) => isPassengerShip(name))
    .map(([key, name]) => ({ key, name }))
    .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
}

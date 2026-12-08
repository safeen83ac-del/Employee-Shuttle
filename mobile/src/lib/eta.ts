// Rough arrival time without any outside map service: distance along the remaining stops,
// times a road-winding factor, at the bus's recent speed (or a town-driving default).
export type Point = { lat: number; lng: number };

export function distanceM(a: Point, b: Point): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const ROAD_FACTOR = 1.3;
const DEFAULT_SPEED_MPS = 30 / 3.6; // 30 km/h
const ARRIVED_M = 150;

/**
 * Minutes until the bus reaches `target`, passing through `via` stops first (in order).
 * Returns 0 when the bus is already at the stop.
 */
export function etaMinutes(bus: Point, via: Point[], target: Point, speedMps?: number | null): number {
  if (distanceM(bus, target) < ARRIVED_M) return 0;
  let d = 0;
  let from = bus;
  for (const p of [...via, target]) {
    d += distanceM(from, p);
    from = p;
  }
  const v = speedMps && speedMps > 3 ? Math.min(speedMps, 25) : DEFAULT_SPEED_MPS;
  return Math.max(1, Math.round((d * ROAD_FACTOR) / v / 60));
}

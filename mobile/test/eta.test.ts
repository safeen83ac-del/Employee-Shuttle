import assert from "node:assert/strict";
import { test } from "node:test";
import { distanceM, etaMinutes } from "../src/lib/eta.ts";

test("distance is about right", () => {
  const d = distanceM({ lat: 36.19, lng: 44.01 }, { lat: 36.2, lng: 44.01 });
  assert.ok(d > 1100 && d < 1120, String(d));
});

test("eta at the stop is zero", () => {
  assert.equal(etaMinutes({ lat: 36.19, lng: 44.01 }, [], { lat: 36.1901, lng: 44.0101 }), 0);
});

test("eta goes through stops in between and uses a default speed", () => {
  const bus = { lat: 36.19, lng: 44.01 };
  const target = { lat: 36.21, lng: 44.01 };
  const direct = etaMinutes(bus, [], target, null); // ~2.2 km * 1.3 at 30 km/h = ~6 min
  assert.ok(direct >= 5 && direct <= 7, String(direct));
  const detour = etaMinutes(bus, [{ lat: 36.2, lng: 44.05 }], target, null);
  assert.ok(detour > direct);
});

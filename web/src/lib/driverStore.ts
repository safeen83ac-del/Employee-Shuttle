// The driver's working copy of a trip: stops, passengers and their QR secrets.
// Loaded from the server when there is signal, kept on the phone, and changed locally at once
// when the driver acts, so the page never waits for the network.
import { useSyncExternalStore } from "react";
import { verify } from "./qr";
import { enqueue, flush } from "./queue";
import { sortStops, supabase, TRIP_SELECT, type BoardingStatus, type Passenger, type Trip } from "./supabase";

export type DriverTrip = { trip: Trip; passengers: Passenger[]; secrets: Record<string, string> };

const cacheKey = (id: string) => `shuttle.driverTrip.${id}`;
const state = new Map<string, DriverTrip>();
const listeners = new Set<() => void>();

function save(id: string, dt: DriverTrip) {
  state.set(id, dt);
  localStorage.setItem(cacheKey(id), JSON.stringify(dt));
  listeners.forEach((l) => l());
}

function update(id: string, fn: (dt: DriverTrip) => DriverTrip) {
  const cur = state.get(id);
  if (cur) save(id, fn(cur));
}

function fromCache(id: string): DriverTrip | null {
  const raw = localStorage.getItem(cacheKey(id));
  if (!raw) return null;
  const dt = JSON.parse(raw) as DriverTrip;
  save(id, dt);
  return dt;
}

export async function loadTrip(id: string): Promise<DriverTrip | null> {
  // Send anything waiting first. If some actions could not be sent, the phone's copy is newer.
  const unsent = await flush();
  if (unsent > 0) return state.get(id) ?? fromCache(id);
  const [tripRes, paxRes, secRes] = await Promise.all([
    supabase.from("trips").select(TRIP_SELECT).eq("id", id).single(),
    supabase.from("boardings").select("employee_id, stop_id, status, method, employee:profiles(full_name, staff_id, phone)").eq("trip_id", id),
    supabase.from("employee_qr_secrets").select("employee_id, secret"),
  ]);
  if (tripRes.error || paxRes.error) return state.get(id) ?? fromCache(id); // offline
  const secrets: Record<string, string> = {};
  for (const r of secRes.data ?? []) secrets[r.employee_id] = r.secret;
  const dt: DriverTrip = {
    trip: sortStops(tripRes.data as unknown as Trip),
    passengers: (paxRes.data as unknown as Passenger[]).sort((a, b) => a.employee.full_name.localeCompare(b.employee.full_name)),
    secrets,
  };
  save(id, dt);
  return dt;
}

export function useDriverTrip(id: string): DriverTrip | undefined {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state.get(id),
  );
}

const setStatus = (id: string, employee: string, status: BoardingStatus, method: Passenger["method"]) =>
  update(id, (dt) => ({ ...dt, passengers: dt.passengers.map((p) => (p.employee_id === employee ? { ...p, status, method } : p)) }));

export function startTrip(id: string) {
  update(id, (dt) => ({ ...dt, trip: { ...dt.trip, status: "active" } }));
  enqueue({ kind: "start", trip: id });
}

export function tapBoard(id: string, employee: string) {
  const p = state.get(id)?.passengers.find((x) => x.employee_id === employee);
  if (!p) return;
  if (p.status === "boarded") {
    setStatus(id, employee, "pending", null);
    enqueue({ kind: "unboard", trip: id, employee });
  } else if (p.status === "pending" || p.status === "excused") {
    setStatus(id, employee, "boarded", "tap");
    enqueue({ kind: "board", trip: id, employee, method: "tap", at: new Date().toISOString(), code: null });
  }
}

export type ScanResult = { ok: true; name: string } | { ok: false; reason: "invalid" | "not_on_trip" };

// Checks the QR code on the phone itself (works without signal), then records the boarding.
export function qrBoard(id: string, employee: string, code: string): ScanResult {
  const dt = state.get(id);
  const p = dt?.passengers.find((x) => x.employee_id === employee);
  if (!dt || !p) return { ok: false, reason: "not_on_trip" };
  const secret = dt.secrets[employee];
  if (!secret || !verify(code, secret)) return { ok: false, reason: "invalid" };
  if (p.status !== "boarded") {
    setStatus(id, employee, "boarded", "qr");
    enqueue({ kind: "board", trip: id, employee, method: "qr", at: new Date().toISOString(), code });
  }
  return { ok: true, name: p.employee.full_name };
}

// Same rules as depart_stop() on the server, applied to the phone's copy straight away.
export function departStop(id: string, seq: number) {
  update(id, (dt) => {
    const stops = dt.trip.route.route_stops;
    const stop = stops.find((rs) => rs.seq === seq)?.stop;
    const toPlant = dt.trip.route.direction === "to_plant";
    const first = Math.min(...stops.map((r) => r.seq));
    const passengers = dt.passengers.map((p) => {
      if (toPlant && p.stop_id === stop?.id && p.status === "pending") return { ...p, status: "missed" as const };
      if (!toPlant && seq === first && p.status === "pending") return { ...p, status: "missed" as const };
      if (!toPlant && seq !== first && p.stop_id === stop?.id && p.status === "boarded") return { ...p, status: "dropped_off" as const };
      return p;
    });
    return { ...dt, passengers, trip: { ...dt.trip, current_seq: Math.max(dt.trip.current_seq, seq) } };
  });
  enqueue({ kind: "depart", trip: id, seq });
}

export function endTrip(id: string) {
  update(id, (dt) => ({ ...dt, trip: { ...dt.trip, status: "done" } }));
  enqueue({ kind: "end", trip: id });
}

export function reportIssue(id: string, issue: "delay" | "breakdown" | "sos", note: string | null) {
  enqueue({ kind: "issue", trip: id, issue, note });
}

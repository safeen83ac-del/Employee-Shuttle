// Driver's working copy of a trip: stops, passengers and their QR secrets.
// Loaded from the server when there is signal, cached on the phone, and updated locally
// at once when the driver acts, so the screens never wait for the network.
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { useSyncExternalStore } from "react";
import { enqueue, flush } from "./queue";
import { verify } from "./qr";
import { supabase, sortStops, TRIP_SELECT, type BoardingStatus, type Passenger, type Trip } from "./supabase";

export type DriverTrip = { trip: Trip; passengers: Passenger[]; secrets: Record<string, string>; loadedAt: string };

const cacheKey = (id: string) => `driverTrip.${id}`;
const state = new Map<string, DriverTrip>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

async function save(id: string, dt: DriverTrip) {
  state.set(id, dt);
  emit();
  await AsyncStorage.setItem(cacheKey(id), JSON.stringify(dt));
}

function update(id: string, fn: (dt: DriverTrip) => DriverTrip) {
  const cur = state.get(id);
  if (cur) return save(id, fn(cur));
}

export async function loadTrip(id: string): Promise<DriverTrip | null> {
  // Send anything waiting first. If some actions could not be sent, the phone's copy is newer.
  const unsent = await flush();
  if (unsent > 0 && state.has(id)) return state.get(id)!;
  const [tripRes, paxRes, secRes] = await Promise.all([
    supabase.from("trips").select(TRIP_SELECT).eq("id", id).single(),
    supabase.from("boardings").select("employee_id, stop_id, status, method, employee:profiles(full_name, staff_id)").eq("trip_id", id),
    supabase.from("employee_qr_secrets").select("employee_id, secret"),
  ]);
  if (tripRes.error || paxRes.error) {
    const raw = await AsyncStorage.getItem(cacheKey(id)); // offline: use the cached copy
    if (!raw) return null;
    const cached = JSON.parse(raw) as DriverTrip;
    state.set(id, cached);
    emit();
    return cached;
  }
  const secrets: Record<string, string> = {};
  for (const r of secRes.data ?? []) secrets[r.employee_id] = r.secret;
  const dt: DriverTrip = {
    trip: sortStops(tripRes.data as unknown as Trip),
    passengers: (paxRes.data as unknown as Passenger[]).sort((a, b) => a.employee.full_name.localeCompare(b.employee.full_name)),
    secrets,
    loadedAt: new Date().toISOString(),
  };
  await save(id, dt);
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

async function here(): Promise<{ lat: number | null; lng: number | null }> {
  try {
    const l = (await Location.getLastKnownPositionAsync()) ?? (await Location.getCurrentPositionAsync());
    return { lat: l?.coords.latitude ?? null, lng: l?.coords.longitude ?? null };
  } catch {
    return { lat: null, lng: null };
  }
}

const setStatus = (id: string, employee: string, status: BoardingStatus, method: Passenger["method"]) =>
  update(id, (dt) => ({
    ...dt,
    passengers: dt.passengers.map((p) => (p.employee_id === employee ? { ...p, status, method } : p)),
  }));

export async function startTrip(id: string) {
  await update(id, (dt) => ({ ...dt, trip: { ...dt.trip, status: "active" } }));
  await enqueue({ kind: "start", trip: id });
  flush();
}

export async function tapBoard(id: string, employee: string) {
  const dt = state.get(id);
  const p = dt?.passengers.find((x) => x.employee_id === employee);
  if (!p) return;
  if (p.status === "boarded") {
    await setStatus(id, employee, "pending", null);
    await enqueue({ kind: "unboard", trip: id, employee });
  } else if (p.status === "pending" || p.status === "excused") {
    await setStatus(id, employee, "boarded", "tap");
    await enqueue({ kind: "board", trip: id, employee, method: "tap", at: new Date().toISOString(), ...(await here()), code: null });
  }
  flush();
}

export type ScanResult = { ok: true; name: string } | { ok: false; reason: "invalid" | "not_on_trip" };

// Checks the QR code on the phone itself (works without signal), then records the boarding.
export async function qrBoard(id: string, employee: string, code: string): Promise<ScanResult> {
  const dt = state.get(id);
  const p = dt?.passengers.find((x) => x.employee_id === employee);
  if (!dt || !p) return { ok: false, reason: "not_on_trip" };
  const secret = dt.secrets[employee];
  if (!secret || !verify(code, secret)) return { ok: false, reason: "invalid" };
  if (p.status !== "boarded") {
    await setStatus(id, employee, "boarded", "qr");
    await enqueue({ kind: "board", trip: id, employee, method: "qr", at: new Date().toISOString(), ...(await here()), code });
    flush();
  }
  return { ok: true, name: p.employee.full_name };
}

export async function departStop(id: string, seq: number) {
  await update(id, (dt) => {
    const stop = dt.trip.route.route_stops.find((rs) => rs.seq === seq)?.stop;
    const toPlant = dt.trip.route.direction === "to_plant";
    const first = Math.min(...dt.trip.route.route_stops.map((r) => r.seq));
    const passengers = dt.passengers.map((p) => {
      if (toPlant && p.stop_id === stop?.id && p.status === "pending") return { ...p, status: "missed" as const };
      if (!toPlant && seq === first && p.status === "pending") return { ...p, status: "missed" as const };
      if (!toPlant && seq !== first && p.stop_id === stop?.id && p.status === "boarded") return { ...p, status: "dropped_off" as const };
      return p;
    });
    return { ...dt, passengers, trip: { ...dt.trip, current_seq: Math.max(dt.trip.current_seq, seq) } };
  });
  await enqueue({ kind: "depart", trip: id, seq });
  flush();
}

export async function endTrip(id: string) {
  await update(id, (dt) => ({ ...dt, trip: { ...dt.trip, status: "done" } }));
  await enqueue({ kind: "end", trip: id });
  flush();
}

export async function reportIssue(id: string, issue: "delay" | "breakdown" | "sos", note: string | null) {
  await enqueue({ kind: "issue", trip: id, issue, note, ...(await here()) });
  flush();
}
